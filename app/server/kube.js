// The lab's Kubernetes cluster: a 3-node k3s cluster (1 control plane + 2
// workers) that k3d runs as containers inside the lab's Docker engine.
//
// It is created on demand (the first Kubernetes lesson asks for it) because it
// needs a few hundred MB of RAM that Docker-only learners should not pay for.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  ADMIN_KUBECONFIG, CLUSTER, INGRESS_HTTP_PORT, INGRESS_HTTPS_PORT, K3S_IMAGE, KUBE_PROXY_PORT, labEnv, REGISTRY_MIRROR, RUN_DIR,
} from './config.js';
import { engine } from './engine.js';
import { hash, log, run, sleep } from './util.js';

const SYSTEM_NS = new Set(['kube-system', 'kube-public', 'kube-node-lease']);

// ------------------------------------------------------------------ API access
// `kubectl proxy` gives us the API on plain localhost HTTP and takes care of
// certificates. It uses a private admin kubeconfig, so the picture keeps
// working whatever the learner does to their own ~/.kube/config.
function api(pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: KUBE_PROXY_PORT, path: pathname, timeout: 8000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`${pathname}: HTTP ${res.statusCode}`));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('kube api timeout')));
    req.on('error', reject);
  });
}
// resourceVersion=0 lets the API server answer from its cache: cheap to poll.
const list = async (p) => (await api(`${p}?resourceVersion=0`)).items || [];

// ------------------------------------------------------------------ slimming
const meta = (o) => ({
  ns: o.metadata.namespace,
  name: o.metadata.name,
  uid: o.metadata.uid,
  created: o.metadata.creationTimestamp,
  ...(SYSTEM_NS.has(o.metadata.namespace) ? { system: true } : {}),
});
const owner = (o) => {
  const r = (o.metadata.ownerReferences || []).find((x) => x.controller) || o.metadata.ownerReferences?.[0];
  return r ? { kind: r.kind, name: r.name, uid: r.uid } : null;
};
const images = (spec) => (spec?.containers || []).map((c) => c.image);

/** The same one-word status `kubectl get pods` prints. */
function podStatus(p) {
  const st = p.status || {};
  let reason = st.reason || st.phase || 'Unknown';
  const inits = st.initContainerStatuses || [];
  const specInits = p.spec.initContainers || [];
  let initializing = false;
  for (let i = 0; i < inits.length; i++) {
    const c = inits[i];
    const sidecar = specInits.find((x) => x.name === c.name)?.restartPolicy === 'Always';
    if (c.state?.terminated?.exitCode === 0) continue;
    if (sidecar && c.started) continue;
    if (c.state?.terminated) reason = `Init:${c.state.terminated.reason || `ExitCode:${c.state.terminated.exitCode}`}`;
    else if (c.state?.waiting?.reason && c.state.waiting.reason !== 'PodInitializing') reason = `Init:${c.state.waiting.reason}`;
    else reason = `Init:${i}/${specInits.length}`;
    initializing = true;
    break;
  }
  if (!initializing) {
    let running = false;
    const cs = st.containerStatuses || [];
    for (let i = cs.length - 1; i >= 0; i--) {
      const c = cs[i];
      if (c.state?.waiting?.reason) reason = c.state.waiting.reason;
      else if (c.state?.terminated?.reason) reason = c.state.terminated.reason;
      else if (c.state?.terminated) reason = `ExitCode:${c.state.terminated.exitCode}`;
      else if (c.ready && c.state?.running) running = true;
    }
    if (reason === 'Completed' && running) {
      const ready = (st.conditions || []).some((x) => x.type === 'Ready' && x.status === 'True');
      reason = ready ? 'Running' : 'NotReady';
    }
  }
  if (p.metadata.deletionTimestamp) reason = 'Terminating';
  return reason;
}

const slim = {
  node: (o) => {
    const labels = o.metadata.labels || {};
    const roles = Object.keys(labels).filter((k) => k.startsWith('node-role.kubernetes.io/')).map((k) => k.split('/')[1]);
    const custom = Object.fromEntries(
      Object.entries(labels).filter(([k]) => !/(kubernetes\.io|k3s\.io|k8s\.io)\//.test(k) && !k.startsWith('egress.k3s')),
    );
    return {
      name: o.metadata.name,
      roles: roles.length ? roles : ['worker'],
      controlPlane: roles.includes('control-plane') || roles.includes('master'),
      ready: (o.status.conditions || []).some((c) => c.type === 'Ready' && c.status === 'True'),
      unschedulable: !!o.spec.unschedulable,
      taints: (o.spec.taints || []).map((t) => ({ key: t.key, value: t.value || '', effect: t.effect })),
      labels: custom,
      cpu: o.status.capacity?.cpu,
      memory: o.status.capacity?.memory,
      version: o.status.nodeInfo?.kubeletVersion,
      ip: (o.status.addresses || []).find((a) => a.type === 'InternalIP')?.address,
    };
  },
  pod: (o) => {
    const cs = o.status.containerStatuses || [];
    return {
      ...meta(o),
      node: o.spec.nodeName || null,
      status: podStatus(o),
      phase: o.status.phase,
      ready: cs.filter((c) => c.ready).length,
      total: o.spec.containers.length,
      restarts: cs.reduce((n, c) => n + (c.restartCount || 0), 0),
      ip: o.status.podIP || null,
      labels: o.metadata.labels || {},
      owner: owner(o),
      containers: o.spec.containers.map((c) => ({ name: c.name, image: c.image })),
      inits: (o.spec.initContainers || []).length,
      qos: o.status.qosClass,
      sa: o.spec.serviceAccountName,
    };
  },
  workload: (o) => ({
    ...meta(o),
    replicas: o.spec.replicas ?? 0,
    ready: o.status.readyReplicas || 0,
    updated: o.status.updatedReplicas || 0,
    available: o.status.availableReplicas || 0,
    selector: o.spec.selector?.matchLabels || {},
    images: images(o.spec.template?.spec),
    strategy: o.spec.strategy?.type || o.spec.updateStrategy?.type || null,
    revision: o.metadata.annotations?.['deployment.kubernetes.io/revision'] || null,
    paused: !!o.spec.paused,
    owner: owner(o),
  }),
  daemonset: (o) => ({
    ...meta(o),
    replicas: o.status.desiredNumberScheduled || 0,
    ready: o.status.numberReady || 0,
    selector: o.spec.selector?.matchLabels || {},
    images: images(o.spec.template?.spec),
  }),
  job: (o) => ({
    ...meta(o),
    completions: o.spec.completions ?? 1,
    parallelism: o.spec.parallelism ?? 1,
    succeeded: o.status.succeeded || 0,
    failed: o.status.failed || 0,
    active: o.status.active || 0,
    done: (o.status.conditions || []).some((c) => c.type === 'Complete' && c.status === 'True'),
    failedOut: (o.status.conditions || []).some((c) => c.type === 'Failed' && c.status === 'True'),
    owner: owner(o),
  }),
  cronjob: (o) => ({
    ...meta(o), schedule: o.spec.schedule, suspend: !!o.spec.suspend, lastRun: o.status.lastScheduleTime || null, active: (o.status.active || []).length,
  }),
  service: (o) => ({
    ...meta(o),
    type: o.spec.type,
    clusterIP: o.spec.clusterIP,
    headless: o.spec.clusterIP === 'None',
    ports: (o.spec.ports || []).map((p) => ({ name: p.name, port: p.port, target: p.targetPort, nodePort: p.nodePort || null, proto: p.protocol })),
    selector: o.spec.selector || null,
    external: (o.status.loadBalancer?.ingress || []).map((i) => i.ip || i.hostname),
  }),
  ingress: (o) => ({
    ...meta(o),
    class: o.spec.ingressClassName || null,
    tls: (o.spec.tls || []).length > 0,
    rules: (o.spec.rules || []).map((r) => ({
      host: r.host || '*',
      paths: (r.http?.paths || []).map((p) => ({
        path: p.path || '/', type: p.pathType, service: p.backend?.service?.name, port: p.backend?.service?.port?.number ?? p.backend?.service?.port?.name,
      })),
    })),
  }),
  netpol: (o) => ({
    ...meta(o),
    selector: o.spec.podSelector?.matchLabels || {},
    types: o.spec.policyTypes || [],
    ingress: (o.spec.ingress || []).length,
    egress: (o.spec.egress || []).length,
  }),
  configmap: (o) => ({ ...meta(o), keys: Object.keys(o.data || {}), immutable: !!o.immutable }),
  secret: (o) => ({ ...meta(o), type: o.type, keys: Object.keys(o.data || {}) }),
  pvc: (o) => ({
    ...meta(o), status: o.status.phase, volume: o.spec.volumeName || null, size: o.spec.resources?.requests?.storage, class: o.spec.storageClassName || null, modes: o.spec.accessModes || [],
  }),
  pv: (o) => ({
    name: o.metadata.name, status: o.status.phase, size: o.spec.capacity?.storage, class: o.spec.storageClassName || null,
    reclaim: o.spec.persistentVolumeReclaimPolicy, claim: o.spec.claimRef ? `${o.spec.claimRef.namespace}/${o.spec.claimRef.name}` : null,
  }),
  hpa: (o) => ({
    ...meta(o), target: `${o.spec.scaleTargetRef.kind}/${o.spec.scaleTargetRef.name}`, min: o.spec.minReplicas ?? 1, max: o.spec.maxReplicas,
    current: o.status.currentReplicas || 0, desired: o.status.desiredReplicas || 0,
    cpu: o.status.currentMetrics?.find((m) => m.resource?.name === 'cpu')?.resource?.current?.averageUtilization ?? null,
    cpuTarget: o.spec.metrics?.find((m) => m.resource?.name === 'cpu')?.resource?.target?.averageUtilization ?? null,
  }),
  sa: (o) => ({ ...meta(o) }),
  role: (o) => ({ ...meta(o), rules: (o.rules || []).map((r) => ({ verbs: r.verbs || [], resources: r.resources || [], groups: r.apiGroups || [] })) }),
  binding: (o) => ({
    ...meta(o), role: `${o.roleRef.kind}/${o.roleRef.name}`,
    subjects: (o.subjects || []).map((s) => `${s.kind}:${s.namespace ? `${s.namespace}/` : ''}${s.name}`),
  }),
  quota: (o) => ({ ...meta(o), hard: o.status?.hard || o.spec?.hard || {}, used: o.status?.used || {} }),
  event: (o) => ({
    ns: o.metadata.namespace, type: o.type, reason: o.reason, message: (o.message || '').slice(0, 220),
    object: `${o.involvedObject?.kind}/${o.involvedObject?.name}`, count: o.count || 1, time: o.lastTimestamp || o.eventTime || o.metadata.creationTimestamp,
    ...(SYSTEM_NS.has(o.metadata.namespace) ? { system: true } : {}),
  }),
};

// What to read, how to slim it, and how often (fast = things that move while
// the learner watches; slow = everything else).
const RESOURCES = [
  ['pods', '/api/v1/pods', slim.pod, 'fast'],
  ['deployments', '/apis/apps/v1/deployments', slim.workload, 'fast'],
  ['replicasets', '/apis/apps/v1/replicasets', slim.workload, 'fast'],
  ['statefulsets', '/apis/apps/v1/statefulsets', slim.workload, 'fast'],
  ['daemonsets', '/apis/apps/v1/daemonsets', slim.daemonset, 'fast'],
  ['jobs', '/apis/batch/v1/jobs', slim.job, 'fast'],
  ['nodes', '/api/v1/nodes', slim.node, 'fast'],
  ['endpointslices', '/apis/discovery.k8s.io/v1/endpointslices', (o) => o, 'fast'],
  ['services', '/api/v1/services', slim.service, 'slow'],
  ['namespaces', '/api/v1/namespaces', (o) => ({ name: o.metadata.name, phase: o.status.phase, labels: o.metadata.labels || {}, ...(SYSTEM_NS.has(o.metadata.name) ? { system: true } : {}) }), 'slow'],
  ['cronjobs', '/apis/batch/v1/cronjobs', slim.cronjob, 'slow'],
  ['ingresses', '/apis/networking.k8s.io/v1/ingresses', slim.ingress, 'slow'],
  ['networkpolicies', '/apis/networking.k8s.io/v1/networkpolicies', slim.netpol, 'slow'],
  ['configmaps', '/api/v1/configmaps', slim.configmap, 'slow'],
  ['secrets', '/api/v1/secrets', slim.secret, 'slow'],
  ['pvcs', '/api/v1/persistentvolumeclaims', slim.pvc, 'slow'],
  ['pvs', '/api/v1/persistentvolumes', slim.pv, 'slow'],
  ['hpas', '/apis/autoscaling/v2/horizontalpodautoscalers', slim.hpa, 'slow'],
  ['serviceaccounts', '/api/v1/serviceaccounts', slim.sa, 'slow'],
  ['roles', '/apis/rbac.authorization.k8s.io/v1/roles', slim.role, 'slow'],
  ['rolebindings', '/apis/rbac.authorization.k8s.io/v1/rolebindings', slim.binding, 'slow'],
  ['quotas', '/api/v1/resourcequotas', slim.quota, 'slow'],
  ['events', '/api/v1/events', slim.event, 'slow'],
];

// Noise the learner did not create and does not need to see.
const HIDE = {
  configmaps: (x) => x.name === 'kube-root-ca.crt',
  serviceaccounts: (x) => x.name === 'default',
  secrets: (x) => x.type?.startsWith('helm.sh/') || x.type === 'kubernetes.io/service-account-token',
  services: (x) => x.ns === 'default' && x.name === 'kubernetes',
};

class Kube extends EventEmitter {
  status = 'unknown'; // unknown | absent | creating | starting | ready | stopped | error
  message = '';
  snapshot = null;
  #raw = {};
  #print = '';
  #proxy = null;
  #busy = false;
  #watchers = 0;
  #tick = 0;

  env() {
    return labEnv();
  }

  #set(status, message = '') {
    if (this.status === status && this.message === message) return;
    this.status = status;
    this.message = message;
    this.emit('status', this.info());
  }

  info() {
    return { status: this.status, message: this.message, image: K3S_IMAGE, ingress: `http://localhost:${INGRESS_HTTP_PORT}` };
  }

  async #k3d(args, opts = {}) {
    return run('k3d', args, { env: this.env(), timeout: 420_000, ...opts });
  }

  /** What does k3d think the cluster looks like right now? */
  async detect() {
    if (engine.status !== 'ready') return this.status;
    const r = await this.#k3d(['cluster', 'list', '-o', 'json'], { timeout: 20_000 });
    if (!r.ok) return this.status;
    let found;
    try { found = JSON.parse(r.out || '[]').find((c) => c.name === CLUSTER); } catch { found = null; }
    if (!found) { this.#set('absent'); return 'absent'; }
    const running = found.serversRunning > 0;
    if (!running) { this.#set('stopped'); return 'stopped'; }
    return 'running';
  }

  /** Create or start the cluster, then connect to it. Safe to call repeatedly. */
  async ensure() {
    if (this.#busy || this.status === 'ready') return this.info();
    this.#busy = true;
    try {
      if (!(await engine.waitReady(90_000))) throw new Error('The Docker engine is not ready yet. Try again in a moment.');
      const state = await this.detect();
      if (state === 'absent' || state === 'unknown') {
        this.#set('creating', 'Downloading Kubernetes and creating 3 nodes (first time: 1 to 4 minutes)…');
        const mirror = [];
        if (REGISTRY_MIRROR) {
          fs.mkdirSync(RUN_DIR, { recursive: true });
          const file = path.join(RUN_DIR, 'registries.yaml');
          fs.writeFileSync(file, `mirrors:\n  docker.io:\n    endpoint:\n      - ${REGISTRY_MIRROR}\n`);
          mirror.push('--registry-config', file);
        }
        const r = await this.#k3d(
          [
            'cluster', 'create', CLUSTER,
            '--servers', '1', '--agents', '2',
            '--image', K3S_IMAGE,
            '--api-port', '6443',
            '-p', `${INGRESS_HTTP_PORT}:80@loadbalancer`,
            '-p', `${INGRESS_HTTPS_PORT}:443@loadbalancer`,
            // A laptop's disk is often fuller than a server's: stop the nodes
            // from evicting pods just because the disk is over 85% used.
            '--k3s-arg', '--kubelet-arg=eviction-hard=imagefs.available<1%,nodefs.available<1%@all:*',
            '--k3s-arg', '--kubelet-arg=eviction-minimum-reclaim=imagefs.available=1%,nodefs.available=1%@all:*',
            ...mirror,
            '--wait', '--timeout', '360s',
          ],
          { onLine: (l) => this.#progress(l) },
        );
        if (!r.ok) throw new Error(lastLines(r.err || r.out));
      } else if (state === 'stopped') {
        this.#set('starting', 'Starting the cluster nodes…');
        const r = await this.#k3d(['cluster', 'start', CLUSTER, '--wait', '--timeout', '240s'], { onLine: (l) => this.#progress(l) });
        if (!r.ok) throw new Error(lastLines(r.err || r.out));
      } else {
        this.#set('starting', 'Connecting to the cluster…');
      }
      await this.#connect();
      this.#set('ready');
      this.refresh(true);
    } catch (e) {
      log('kube:', e.message);
      this.#set('error', e.message);
    } finally {
      this.#busy = false;
    }
    return this.info();
  }

  #progress(line) {
    const m = /(?:INFO|WARN)\[\d+\]\s*(.*)$/.exec(line.replace(/\x1b\[[0-9;]*m/g, ''));
    if (m && (this.status === 'creating' || this.status === 'starting')) this.#set(this.status, m[1].slice(0, 140));
  }

  async #connect() {
    fs.mkdirSync(RUN_DIR, { recursive: true });
    const cfg = await this.#k3d(['kubeconfig', 'get', CLUSTER], { timeout: 20_000 });
    if (!cfg.ok) throw new Error('Could not read the cluster credentials.');
    fs.writeFileSync(ADMIN_KUBECONFIG, cfg.out, { mode: 0o600 });
    // Make sure the learner's own kubeconfig points at the cluster too.
    await this.#k3d(['kubeconfig', 'merge', CLUSTER, '--kubeconfig-merge-default', '--kubeconfig-switch-context'], { timeout: 20_000 });
    this.#startProxy();
    const until = Date.now() + 120_000;
    for (;;) {
      try {
        const nodes = await list('/api/v1/nodes');
        if (nodes.length >= 3 && nodes.every((n) => (n.status.conditions || []).some((c) => c.type === 'Ready' && c.status === 'True'))) break;
        this.#set(this.status, `Waiting for the nodes to report Ready (${nodes.length}/3)…`);
      } catch { /* proxy or API still starting */ }
      if (Date.now() > until) throw new Error('The cluster did not become ready in time. Use "Rebuild cluster" to start fresh.');
      await sleep(1500);
    }
    await this.#waitForAddons();
  }

  /**
   * A new cluster installs its add-ons (DNS, the ingress controller, storage,
   * metrics) during its first minute. Lessons use them from their first
   * step, so "ready" waits for them, but never forever.
   */
  async #waitForAddons() {
    const wanted = ['coredns', 'local-path-provisioner', 'metrics-server', 'traefik'];
    const until = Date.now() + 240_000;
    for (;;) {
      let up = 0;
      try {
        const deployments = await list('/apis/apps/v1/namespaces/kube-system/deployments');
        up = wanted.filter((name) => deployments.some((d) => d.metadata.name === name && (d.status.availableReplicas || 0) >= 1)).length;
        if (up === wanted.length) {
          // The ingress controller is reachable once its load balancer has an address.
          const svc = await api('/api/v1/namespaces/kube-system/services/traefik');
          if ((svc.status?.loadBalancer?.ingress || []).length > 0) return;
        }
      } catch { /* not there yet */ }
      if (Date.now() > until) { log('kube: add-ons were not all ready after 4 minutes; continuing'); return; }
      this.#set(this.status, `Starting the cluster's add-ons: DNS, ingress, storage, metrics (${up} of ${wanted.length} ready)…`);
      await sleep(2000);
    }
  }

  #startProxy() {
    this.#proxy?.kill();
    const child = spawn('kubectl', ['--kubeconfig', ADMIN_KUBECONFIG, 'proxy', '--port', String(KUBE_PROXY_PORT), '--address', '127.0.0.1'], {
      stdio: 'ignore',
      env: this.env(),
    });
    this.#proxy = child;
    child.on('exit', async () => {
      if (this.#proxy !== child) return;
      this.#proxy = null;
      await sleep(2000);
      if (this.status === 'ready' && !this.#proxy) this.#startProxy();
    });
  }

  async stopCluster() {
    if (this.#busy) return this.info();
    this.#busy = true;
    try {
      this.#set('starting', 'Stopping the cluster…');
      this.#proxy?.kill();
      this.#proxy = null;
      await this.#k3d(['cluster', 'stop', CLUSTER]);
      this.snapshot = null;
      this.#set('stopped');
    } finally {
      this.#busy = false;
    }
    return this.info();
  }

  /** Throw the cluster away and build a new, empty one. */
  async rebuild() {
    if (this.#busy) return this.info();
    this.#busy = true;
    try {
      this.#set('creating', 'Deleting the old cluster…');
      this.#proxy?.kill();
      this.#proxy = null;
      await this.#k3d(['cluster', 'delete', CLUSTER]);
      this.snapshot = null;
      this.#set('absent');
    } finally {
      this.#busy = false;
    }
    return this.ensure();
  }

  // ---------------------------------------------------------------- polling
  watch() { this.#watchers++; }
  unwatch() { this.#watchers = Math.max(0, this.#watchers - 1); }

  start() {
    engine.on('status', async (s) => {
      if (s !== 'ready') {
        if (this.status === 'ready') this.#set('unknown');
        return;
      }
      // After a restart of the lab the nodes come back by themselves.
      if ((await this.detect()) === 'running' && this.status !== 'ready') this.ensure();
    });
    setInterval(() => {
      if (this.status !== 'ready' || this.#watchers === 0) return;
      this.#tick++;
      this.refresh(this.#tick % 4 === 0);
    }, 1000).unref();
  }

  async refresh(all = false) {
    if (this.status !== 'ready') return this.snapshot;
    const wanted = RESOURCES.filter(([key, , , speed]) => all || speed === 'fast' || !(key in this.#raw));
    const results = await Promise.allSettled(wanted.map(([, p]) => list(p)));
    let failures = 0;
    results.forEach((r, i) => {
      const [key, , fn] = wanted[i];
      if (r.status === 'fulfilled') this.#raw[key] = r.value.map(fn).filter((x) => !HIDE[key]?.(x));
      else failures++;
    });
    if (failures === wanted.length) return this.snapshot; // API unreachable: keep the last picture
    const snap = this.#assemble();
    const print = hash(snap);
    this.snapshot = snap;
    if (print !== this.#print) {
      this.#print = print;
      this.emit('change', snap);
    }
    return snap;
  }

  #assemble() {
    const raw = this.#raw;
    // Which pods does each Service currently send traffic to?
    const backends = new Map();
    for (const es of raw.endpointslices || []) {
      const svc = es.metadata.labels?.['kubernetes.io/service-name'];
      if (!svc) continue;
      const key = `${es.metadata.namespace}/${svc}`;
      const listFor = backends.get(key) || [];
      for (const ep of es.endpoints || []) {
        if (ep.targetRef?.kind === 'Pod') listFor.push({ pod: ep.targetRef.name, ready: ep.conditions?.ready !== false });
      }
      backends.set(key, listFor);
    }
    const services = (raw.services || []).map((s) => ({ ...s, backends: backends.get(`${s.ns}/${s.name}`) || [] }));
    const events = (raw.events || [])
      .filter((e) => e.type === 'Warning')
      .sort((a, b) => String(b.time).localeCompare(String(a.time)))
      .slice(0, 12);
    const byName = (a, b) => (a.ns || '').localeCompare(b.ns || '') || a.name.localeCompare(b.name);
    const out = { services: services.sort(byName), events };
    for (const [key] of RESOURCES) {
      if (key === 'services' || key === 'events' || key === 'endpointslices') continue;
      out[key] = [...(raw[key] || [])].sort(key === 'nodes' ? (a, b) => Number(b.controlPlane) - Number(a.controlPlane) || a.name.localeCompare(b.name) : byName);
    }
    return out;
  }

  shutdown() {
    this.#proxy?.kill();
  }
}

function lastLines(text, n = 3) {
  return String(text || 'Unknown error')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .trim()
    .split('\n')
    .slice(-n)
    .join(' ')
    .slice(0, 400);
}

export const kube = new Kube();
export const kubeconfigDir = path.dirname(ADMIN_KUBECONFIG);

// A live picture of the lab's Kubernetes cluster: the nodes with the Pods
// running on them, the workloads that own those Pods, and the Services,
// configuration and storage around them. Driven by the real API server.
import { icon } from '../icons.js';
import { esc, h, paint, setKids, syncList } from '../util.js';
import { relate } from './docker-live.js';

const OWN_COLORS = ['#4da3ff', '#a78bfa', '#2dd4bf', '#f472b6', '#fbbf24', '#34d399', '#fb923c', '#38bdf8'];
const hashOf = (s) => { let x = 0; for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x; };
const colorFor = (key) => OWN_COLORS[hashOf(key) % OWN_COLORS.length];
const short = (s, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const tag = (cls, ic, text, title = '') => `<span class="tag ${cls}" title="${esc(title || text)}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
const nodeName = (n) => n.replace(/^k3d-lab-/, '');
const kv = (o) => Object.entries(o || {}).map(([k, v]) => `${k}=${v}`).join(', ');

const WAITING = /^(Pending|ContainerCreating|PodInitializing|Init:\d+\/\d+|NotReady)$/;
function podMood(p) {
  if (p.status === 'Terminating') return 's-term';
  if (p.status === 'Completed' || p.status === 'Succeeded') return 's-done';
  if (p.status === 'Running') return p.ready === p.total ? 's-ok' : 's-wait';
  if (WAITING.test(p.status)) return 's-wait';
  return 's-bad';
}

export class KubeLive {
  constructor() {
    this.showSystem = false;
    this.ns = null; // null = all namespaces
    this.snap = null;
    this.zones = {};
    this.nsBar = h('div', { class: 'ns-bar' });
    this.nodesEl = h('div', { class: 'nodes' });
    this.tray = h('div', { class: 'tray', hidden: true },
      h('div', { class: 'tray-top', html: `${icon('clock')} Waiting for a node (not scheduled yet)` }),
      h('div', { class: 'podgrid' }));
    this.hint = h('div', { class: 'zone-empty', hidden: true, html: 'Your cluster is empty. Try <code>kubectl create deployment web --image=nginx --replicas=3</code> and watch the Pods appear on the nodes.' });
    this.el = h('div', { class: 'live' },
      this.nsBar,
      h('div', { class: 'zone tone-purple' },
        h('div', { class: 'zone-head' }, h('h4', { html: `${icon('node')} Nodes` }), h('small', {}, 'The machines of your cluster, and the Pods running on each')),
        this.nodesEl),
      this.tray, this.hint);
    for (const [key, ic, title, sub, tone] of [
      ['workloads', 'deployment', 'Workloads', 'Controllers that create Pods and keep them alive', 'blue'],
      ['network', 'service', 'Services & routing', 'Stable addresses in front of Pods', 'green'],
      ['config', 'config', 'Configuration & storage', 'Settings, secrets and disks handed to Pods', 'amber'],
      ['access', 'policy', 'Access control', 'Who (and which Pod) may do what', 'red'],
    ]) {
      const cards = h('div', { class: 'cards' });
      const zone = h('div', { class: `zone tone-${tone}`, hidden: true },
        h('div', { class: 'zone-head' }, h('h4', { html: `${icon(ic)} ${title}` }), h('small', {}, sub)), cards);
      this.zones[key] = { zone, cards };
      this.el.append(zone);
    }
    this.warnList = h('div', { class: 'warn-list' });
    this.warnZone = h('div', { class: 'zone tone-amber', hidden: true },
      h('div', { class: 'zone-head' }, h('h4', { html: `${icon('warning')} Warnings` }), h('small', {}, 'Recent problems the cluster reported (kubectl get events)')),
      this.warnList);
    this.el.append(this.warnZone);
    relate(this.el);
  }

  setShowSystem(on) {
    this.showSystem = on;
    if (this.snap) this.update(this.snap);
  }

  update(snap) {
    this.snap = snap;
    const visibleNs = snap.namespaces.filter((n) => this.showSystem || !n.system).map((n) => n.name);
    if (this.ns && !visibleNs.includes(this.ns)) this.ns = null;
    const keep = (x) => (this.showSystem || !x.system) && (!this.ns || !x.ns || x.ns === this.ns);

    // namespace filter
    this.nsBar.hidden = visibleNs.length <= 1;
    setKids(this.nsBar, h('span', {}, 'Namespace'),
      h('button', { class: `chip-btn ${this.ns ? '' : 'on'}`, onclick: () => { this.ns = null; this.update(this.snap); } }, 'all'),
      ...visibleNs.map((n) => h('button', { class: `chip-btn ${this.ns === n ? 'on' : ''}`, onclick: () => { this.ns = n; this.update(this.snap); } }, n)));

    // Which top-level workload does each pod belong to? (Pod -> ReplicaSet -> Deployment, Pod -> Job -> CronJob)
    const rsOwner = new Map(snap.replicasets.map((r) => [`${r.ns}/${r.name}`, r.owner]));
    const jobOwner = new Map(snap.jobs.map((j) => [`${j.ns}/${j.name}`, j.owner]));
    const topOwner = (p) => {
      if (!p.owner) return null;
      let o = p.owner;
      if (o.kind === 'ReplicaSet' && rsOwner.get(`${p.ns}/${o.name}`)) o = rsOwner.get(`${p.ns}/${o.name}`);
      else if (o.kind === 'Job' && jobOwner.get(`${p.ns}/${o.name}`)) o = jobOwner.get(`${p.ns}/${o.name}`);
      return `${p.ns}/${o.kind}/${o.name}`;
    };
    const pods = snap.pods.filter(keep);
    const svcOf = new Map();
    for (const s of snap.services) for (const b of s.backends) {
      const k = `${s.ns}/${b.pod}`;
      svcOf.set(k, [...(svcOf.get(k) || []), `svc:${s.ns}/${s.name}`]);
    }

    const tile = (el, p) => {
      const own = topOwner(p);
      const mood = podMood(p);
      el.className = `podtile ${mood} ${el.classList.contains('entering') ? 'entering' : ''}`;
      el.style.setProperty('--own', own ? colorFor(own) : 'var(--tone)');
      el.dataset.self = `pod:${p.ns}/${p.name}`;
      el.dataset.rel = [own ? `wl:${own}` : '', ...(svcOf.get(`${p.ns}/${p.name}`) || [])].join(' ').trim();
      const label = p.owner?.kind === 'ReplicaSet' ? `${p.owner.name.replace(/-[a-z0-9]+$/, '')}…${p.name.slice(-5)}` : p.name;
      const extra = mood === 's-ok' ? '' : ` · ${p.status}${p.status === 'Running' ? ` ${p.ready}/${p.total}` : ''}`;
      el.title = `Pod ${p.name}\nnamespace: ${p.ns}\nstatus: ${p.status} (${p.ready}/${p.total} containers ready)\nrestarts: ${p.restarts}\nIP: ${p.ip || '—'}\nimage: ${p.containers.map((c) => c.image).join(', ')}${Object.keys(p.labels).length ? `\nlabels: ${kv(p.labels)}` : ''}`;
      el.innerHTML = `<i class="pdot"></i><span>${esc(short(label, 26))}${esc(extra)}</span>${p.restarts ? `<em title="${p.restarts} restart(s)">↻${p.restarts}</em>` : ''}`;
    };
    const podList = (parent, list) => syncList(parent, list, {
      key: (p) => p.uid,
      create: () => h('span', { class: 'podtile' }),
      update: (el, p) => paint(el, JSON.stringify([p.name, p.status, p.ready, p.total, p.restarts, p.ip, topOwner(p), svcOf.get(`${p.ns}/${p.name}`)]), () => tile(el, p)),
    });

    // nodes with their pods
    syncList(this.nodesEl, snap.nodes, {
      key: (n) => n.name,
      create: () => h('div', { class: 'knode' }, h('div', { class: 'knode-top' }), h('div', { class: 'knode-tags' }), h('div', { class: 'podgrid' })),
      update: (el, n) => {
        el.className = `knode ${n.controlPlane ? 'cp' : ''} ${n.unschedulable ? 'off' : ''} ${n.ready ? '' : 'notready'} ${el.classList.contains('entering') ? 'entering' : ''}`;
        el.title = `Node ${n.name}\n${n.cpu} CPU, ${n.memory} memory\nkubelet ${n.version}\nIP ${n.ip}`;
        paint(el.children[0], JSON.stringify([n.ready, n.controlPlane]), (top) => {
          top.innerHTML = `${icon(n.controlPlane ? 'controlplane' : 'node')}<b>${esc(nodeName(n.name))}</b><span class="state ${n.ready ? 'Ready' : 'NotReady'}">${n.ready ? 'Ready' : 'Not ready'}</span>`;
        }, { flash: false });
        paint(el.children[1], JSON.stringify([n.controlPlane, n.unschedulable, n.taints, n.labels]), (tags) => {
          tags.innerHTML = [
            tag('', '', n.controlPlane ? 'control plane' : 'worker', n.controlPlane ? 'Runs the brain of the cluster: API server, scheduler, controllers and etcd' : 'Runs your application Pods'),
            n.unschedulable ? tag('bad', '', 'cordoned', 'Scheduling disabled: no new Pods will be placed here') : '',
            ...n.taints.map((t) => tag('vol', '', `taint ${t.key}${t.value ? `=${t.value}` : ''}:${t.effect}`, 'Only Pods that tolerate this taint may run here')),
            ...Object.entries(n.labels).map(([k, v]) => tag('net', '', `${k}=${v}`, 'A label you added to this node')),
          ].join('');
        }, { flash: false });
        podList(el.children[2], pods.filter((p) => p.node === n.name));
      },
    });
    const waiting = pods.filter((p) => !p.node);
    this.tray.hidden = waiting.length === 0;
    podList(this.tray.children[1], waiting);

    // workloads
    const owned = (kind, w) => `wl:${w.ns}/${kind}/${w.name}`;
    const squares = (want, ready, existing) => `<div class="repl" title="${ready} of ${want} Pods ready">${Array.from({ length: Math.min(Math.max(want, existing), 40) }, (_, i) =>
      `<i class="${i < ready ? 'ready' : i < existing ? 'up' : ''}"></i>`).join('')}</div>`;
    const workloads = [
      ...snap.deployments.filter(keep).map((d) => {
        const sets = snap.replicasets.filter((r) => r.ns === d.ns && r.owner?.kind === 'Deployment' && r.owner.name === d.name && r.replicas > 0);
        const existing = sets.reduce((n, r) => n + r.replicas, 0);
        const rolling = sets.length > 1 || d.updated < d.replicas;
        return {
          key: owned('Deployment', d), color: colorFor(`${d.ns}/Deployment/${d.name}`), mood: d.ready >= d.replicas && !rolling ? '' : d.ready === 0 && d.replicas > 0 ? 'is-warn' : '',
          html: `<div class="card-top">${icon('deployment')}<b title="Deployment ${esc(d.name)}">${esc(d.name)}</b><span class="state ${d.ready >= d.replicas ? 'Ready' : 'Pending'}">${d.ready}/${d.replicas}</span></div>
            <div class="card-sub" title="${esc(d.images.join(', '))}">${esc(short(d.images.join(', '), 34))}</div>
            ${squares(d.replicas, d.ready, existing)}
            <div class="card-row">${tag('', '', 'Deployment')}${d.revision ? tag('', '', `rev ${d.revision}`, 'Version number of this Deployment. Each change to the Pod template creates a new revision.') : ''}
              ${rolling && d.replicas > 0 ? tag('vol', 'refresh', 'rolling out', `New version: ${d.updated} of ${d.replicas} Pods updated`) : ''}${d.paused ? tag('bad', '', 'paused') : ''}
              ${sets.length > 1 ? tag('', 'replicaset', `${sets.length} ReplicaSets`, 'During a rollout the old and the new ReplicaSet exist side by side') : ''}</div>`,
        };
      }),
      ...snap.statefulsets.filter(keep).map((d) => ({
        key: owned('StatefulSet', d), color: colorFor(`${d.ns}/StatefulSet/${d.name}`), mood: '',
        html: `<div class="card-top">${icon('statefulset')}<b title="StatefulSet ${esc(d.name)}">${esc(d.name)}</b><span class="state ${d.ready >= d.replicas ? 'Ready' : 'Pending'}">${d.ready}/${d.replicas}</span></div>
          <div class="card-sub">${esc(short(d.images.join(', '), 34))}</div>${squares(d.replicas, d.ready, d.replicas)}
          <div class="card-row">${tag('', '', 'StatefulSet', 'Pods get stable names (name-0, name-1…) and their own storage')}</div>`,
      })),
      ...snap.daemonsets.filter(keep).map((d) => ({
        key: owned('DaemonSet', d), color: colorFor(`${d.ns}/DaemonSet/${d.name}`), mood: '',
        html: `<div class="card-top">${icon('daemonset')}<b title="DaemonSet ${esc(d.name)}">${esc(d.name)}</b><span class="state ${d.ready >= d.replicas ? 'Ready' : 'Pending'}">${d.ready}/${d.replicas}</span></div>
          <div class="card-sub">${esc(short(d.images.join(', '), 34))}</div>${squares(d.replicas, d.ready, d.replicas)}
          <div class="card-row">${tag('', '', 'DaemonSet', 'One Pod on every (matching) node')}</div>`,
      })),
      ...snap.cronjobs.filter(keep).map((c) => ({
        key: owned('CronJob', c), color: colorFor(`${c.ns}/CronJob/${c.name}`), mood: c.suspend ? 'is-stopped' : '',
        html: `<div class="card-top">${icon('clock')}<b title="CronJob ${esc(c.name)}">${esc(c.name)}</b>${c.suspend ? '<span class="state">suspended</span>' : ''}</div>
          <div class="card-sub">${esc(c.schedule)}</div>
          <div class="card-row">${tag('', '', 'CronJob', 'Creates a Job at each scheduled time')}${c.active ? tag('ok', '', `${c.active} running`) : ''}</div>`,
      })),
      ...snap.jobs.filter(keep).filter((j) => j.owner?.kind !== 'CronJob' || !j.done).map((j) => ({
        key: owned('Job', j), color: colorFor(`${j.ns}/Job/${j.name}`), mood: j.failedOut ? 'is-bad' : j.done ? 'is-stopped' : '',
        html: `<div class="card-top">${icon('job')}<b title="Job ${esc(j.name)}">${esc(j.name)}</b><span class="state ${j.failedOut ? 'failed' : j.done ? 'Completed' : 'Pending'}">${j.failedOut ? 'failed' : j.done ? 'complete' : 'running'}</span></div>
          <div class="card-row">${tag('', '', 'Job')}${tag(j.succeeded >= j.completions ? 'ok' : '', '', `${j.succeeded}/${j.completions} succeeded`)}${j.failed ? tag('bad', '', `${j.failed} failed`) : ''}</div>`,
      })),
      ...snap.hpas.filter(keep).map((a) => ({
        key: `hpa:${a.ns}/${a.name}`, rel: `wl:${a.ns}/${a.target}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('chart')}<b title="HorizontalPodAutoscaler ${esc(a.name)}">${esc(a.name)}</b><span class="state">${a.current} pods</span></div>
          <div class="card-sub">scales ${esc(a.target)}</div>
          <div class="card-row">${tag('', '', 'Autoscaler')}${tag('', '', `${a.min}–${a.max} pods`)}${a.cpuTarget != null ? tag(a.cpu != null && a.cpu > a.cpuTarget ? 'bad' : 'ok', 'cpu', `${a.cpu ?? '?'}% / ${a.cpuTarget}%`, 'Current average CPU use / target') : ''}</div>`,
      })),
    ];
    this.#cards('workloads', workloads);

    // services, ingress, network policies
    const network = [
      ...snap.services.filter(keep).map((s) => {
        const ready = s.backends.filter((b) => b.ready).length;
        const orphan = s.selector && !s.backends.length;
        return {
          key: `svc:${s.ns}/${s.name}`, rel: s.backends.map((b) => `pod:${s.ns}/${b.pod}`).join(' '), color: 'var(--tone)', mood: orphan ? 'is-warn' : '',
          html: `<div class="card-top">${icon('service')}<b title="Service ${esc(s.name)}">${esc(s.name)}</b><span class="state">${esc(s.type)}</span></div>
            <div class="card-sub">${s.headless ? 'headless (no virtual IP)' : esc(s.clusterIP || '')}</div>
            <div class="card-row">
              ${s.ports.map((p) => tag('port', '', `${p.port} → ${p.target}`, `Service port ${p.port} forwards to container port ${p.target}`)).join('')}
              ${s.ports.filter((p) => p.nodePort).map((p) => tag('port', 'node', `node:${p.nodePort}`, `Also reachable on port ${p.nodePort} of every node`)).join('')}
              ${s.external.map((e) => tag('ok', 'internet', e, 'External address')).join('')}
              ${orphan ? tag('bad', 'warning', 'no Pods match', `No Ready Pod carries the labels ${kv(s.selector)}`) : tag(ready ? 'ok' : '', 'pod', `→ ${ready} pod${ready === 1 ? '' : 's'}`, s.selector ? `Sends traffic to Ready Pods labelled ${kv(s.selector)}` : 'No selector')}
            </div>`,
        };
      }),
      ...snap.ingresses.filter(keep).map((g) => ({
        key: `ing:${g.ns}/${g.name}`, rel: g.rules.flatMap((r) => r.paths.map((p) => `svc:${g.ns}/${p.service}`)).join(' '), color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('ingress')}<b title="Ingress ${esc(g.name)}">${esc(g.name)}</b><span class="state">Ingress</span></div>
          <div class="card-row">${g.rules.flatMap((r) => r.paths.map((p) => tag('port', '', `${r.host}${p.path} → ${p.service}:${p.port}`, `Requests for ${r.host}${p.path} go to Service ${p.service}`))).join('')}${g.tls ? tag('ok', 'lock', 'TLS') : ''}</div>`,
      })),
      ...snap.networkpolicies.filter(keep).map((p) => ({
        key: `np:${p.ns}/${p.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('policy')}<b title="NetworkPolicy ${esc(p.name)}">${esc(p.name)}</b><span class="state">Policy</span></div>
          <div class="card-row">${tag('', 'pod', Object.keys(p.selector).length ? kv(p.selector) : 'all pods', 'The Pods this policy protects')}${p.types.map((t) => tag('bad', '', `${t}: ${t === 'Ingress' ? p.ingress : p.egress} rule(s)`, `${t} traffic is denied except what the rules allow`)).join('')}</div>`,
      })),
    ];
    this.#cards('network', network);

    // configuration and storage
    const config = [
      ...snap.configmaps.filter(keep).map((c) => ({ key: `cm:${c.ns}/${c.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('config')}<b title="ConfigMap ${esc(c.name)}">${esc(c.name)}</b><span class="state">ConfigMap</span></div>
          <div class="card-row">${c.keys.slice(0, 6).map((k) => tag('', '', short(k, 20))).join('') || tag('', '', 'empty')}${c.keys.length > 6 ? tag('', '', `+${c.keys.length - 6}`) : ''}${c.immutable ? tag('', 'lock', 'immutable') : ''}</div>` })),
      ...snap.secrets.filter(keep).map((c) => ({ key: `sec:${c.ns}/${c.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('secret')}<b title="Secret ${esc(c.name)}">${esc(c.name)}</b><span class="state">Secret</span></div>
          <div class="card-row">${c.keys.slice(0, 6).map((k) => tag('bad', 'key', short(k, 20), 'Only the key is shown: the value is secret')).join('')}${tag('', '', (c.type || '').replace('kubernetes.io/', ''))}</div>` })),
      ...snap.pvcs.filter(keep).map((c) => ({ key: `pvc:${c.ns}/${c.name}`, rel: c.volume ? `pv:${c.volume}` : '', color: 'var(--tone)', mood: c.status === 'Bound' ? '' : 'is-warn',
        html: `<div class="card-top">${icon('volume')}<b title="PersistentVolumeClaim ${esc(c.name)}">${esc(c.name)}</b><span class="state ${c.status}">${esc(c.status)}</span></div>
          <div class="card-sub">claim · ${esc(c.size || '?')}</div>
          <div class="card-row">${c.class ? tag('', '', `class ${c.class}`) : ''}${c.modes.map((m) => tag('', '', m)).join('')}</div>` })),
      ...snap.pvs.map((c) => ({ key: `pv:${c.name}`, color: 'var(--tone)', mood: c.status === 'Bound' ? '' : 'is-stopped',
        html: `<div class="card-top">${icon('db')}<b title="PersistentVolume ${esc(c.name)}">${esc(short(c.name, 22))}</b><span class="state ${c.status}">${esc(c.status)}</span></div>
          <div class="card-sub">volume · ${esc(c.size || '?')}</div>
          <div class="card-row">${c.claim ? tag('vol', '', `for ${c.claim}`) : ''}${tag('', '', `reclaim: ${c.reclaim}`, 'What happens to the data when the claim is deleted')}</div>` })),
      ...snap.quotas.filter(keep).map((q) => ({ key: `rq:${q.ns}/${q.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('chart')}<b title="ResourceQuota ${esc(q.name)}">${esc(q.name)}</b><span class="state">Quota</span></div>
          <div class="card-row">${Object.keys(q.hard).map((k) => tag('', '', `${k}: ${q.used[k] ?? 0}/${q.hard[k]}`)).join('')}</div>` })),
    ];
    this.#cards('config', config);

    // access control
    const access = [
      ...snap.serviceaccounts.filter(keep).map((s) => ({ key: `sa:${s.ns}/${s.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('user')}<b title="ServiceAccount ${esc(s.name)}">${esc(s.name)}</b><span class="state">Account</span></div><div class="card-sub">${esc(s.ns)}</div>` })),
      ...snap.roles.filter(keep).map((r) => ({ key: `role:${r.ns}/${r.name}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('key')}<b title="Role ${esc(r.name)}">${esc(r.name)}</b><span class="state">Role</span></div>
          <div class="card-row">${r.rules.slice(0, 4).map((x) => tag('', '', `${x.verbs.join(',')} ${x.resources.join(',')}`, 'Allowed actions on these kinds of object')).join('')}</div>` })),
      ...snap.rolebindings.filter(keep).map((b) => ({ key: `rb:${b.ns}/${b.name}`, rel: `role:${b.ns}/${b.role.split('/')[1]}`, color: 'var(--tone)', mood: '',
        html: `<div class="card-top">${icon('policy')}<b title="RoleBinding ${esc(b.name)}">${esc(b.name)}</b><span class="state">Binding</span></div>
          <div class="card-row">${tag('', 'key', b.role, 'The role being granted')}${b.subjects.map((s) => tag('ok', 'user', short(s, 26), 'Who receives it')).join('')}</div>` })),
    ];
    this.#cards('access', access);

    // warnings
    const events = snap.events.filter((e) => (this.showSystem || !e.system) && (!this.ns || e.ns === this.ns)).slice(0, 5);
    this.warnZone.hidden = events.length === 0;
    setKids(this.warnList, ...events.map((e) => h('div', { class: 'warn-item', html: `<b>${esc(e.object)}</b> ${esc(e.reason)}${e.count > 1 ? ` ×${e.count}` : ''}<br><span>${esc(e.message)}</span>` })));

    const nothing = !pods.length && !workloads.length && !network.length && !config.length && !access.length;
    this.hint.hidden = !nothing;
  }

  #cards(zoneKey, items) {
    const z = this.zones[zoneKey];
    z.zone.hidden = items.length === 0;
    syncList(z.cards, items, {
      key: (x) => x.key,
      create: () => h('div', { class: 'card' }),
      update: (el, x) => paint(el, x.html + x.mood, () => {
        el.className = `card ${x.mood} ${el.classList.contains('entering') ? 'entering' : ''}`;
        if (x.mood || !x.color || x.color.startsWith('var(')) el.style.removeProperty('--tone');
        else el.style.setProperty('--tone', x.color);
        el.dataset.self = x.key;
        el.dataset.rel = x.rel || '';
        el.innerHTML = x.html;
      }),
    });
  }
}

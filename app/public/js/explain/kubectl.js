// What every kubectl (and helm) command does, in plain language.
// Same shape as docker.js: { title, flags, stopAfter?, args?, steps(ctx) }.
// ctx = { flags, pos, rest, lab, manifest }  (manifest = objects found in -f files)
import { code, flagTable, many, parseArgs } from './parse.js';

export const KUBE_ACTORS = [
  { id: 'you', label: 'You', icon: 'terminal' },
  { id: 'files', label: 'Your files', icon: 'folder' },
  { id: 'api', label: 'API server', icon: 'apiserver' },
  { id: 'etcd', label: 'etcd', icon: 'etcd' },
  { id: 'ctrl', label: 'Controllers', icon: 'controller' },
  { id: 'sched', label: 'Scheduler', icon: 'scheduler' },
  { id: 'node', label: 'Nodes', icon: 'node' },
  { id: 'pods', label: 'Pods', icon: 'pod' },
];

const S = (from, to, text) => ({ from, to, text });

// ------------------------------------------------------------------ kinds
const KINDS = [
  ['pod', 'Pod', 'po pod pods', 'the smallest unit Kubernetes runs: one or more containers sharing one network address'],
  ['deployment', 'Deployment', 'deploy deployment deployments', 'keeps N identical Pods running and rolls out new versions gradually'],
  ['replicaset', 'ReplicaSet', 'rs replicaset replicasets', 'keeps a fixed number of identical Pods alive (Deployments manage these for you)'],
  ['statefulset', 'StatefulSet', 'sts statefulset statefulsets', 'runs Pods with stable names and their own storage, for databases and the like'],
  ['daemonset', 'DaemonSet', 'ds daemonset daemonsets', 'runs one copy of a Pod on every node'],
  ['job', 'Job', 'job jobs', 'runs Pods until a task finishes successfully'],
  ['cronjob', 'CronJob', 'cj cronjob cronjobs', 'creates Jobs on a schedule'],
  ['service', 'Service', 'svc service services', 'a stable address and name in front of a changing set of Pods'],
  ['ingress', 'Ingress', 'ing ingress ingresses', 'routes outside HTTP traffic to Services by host name and path'],
  ['configmap', 'ConfigMap', 'cm configmap configmaps', 'non-secret configuration that Pods can read as variables or files'],
  ['secret', 'Secret', 'secret secrets', 'sensitive values such as passwords, handed to Pods as variables or files'],
  ['namespace', 'Namespace', 'ns namespace namespaces', 'a named section of the cluster that keeps teams or apps apart'],
  ['node', 'Node', 'no node nodes', 'a machine (here: a container pretending to be one) that runs Pods'],
  ['pvc', 'PersistentVolumeClaim', 'pvc persistentvolumeclaim persistentvolumeclaims', 'a request for storage made by an application'],
  ['pv', 'PersistentVolume', 'pv persistentvolume persistentvolumes', 'a piece of real storage available to the cluster'],
  ['storageclass', 'StorageClass', 'sc storageclass storageclasses', 'a recipe for creating storage on demand'],
  ['hpa', 'HorizontalPodAutoscaler', 'hpa horizontalpodautoscaler horizontalpodautoscalers', 'adds or removes Pods according to load'],
  ['serviceaccount', 'ServiceAccount', 'sa serviceaccount serviceaccounts', 'an identity that Pods use to talk to the API server'],
  ['role', 'Role', 'role roles', 'a list of allowed actions inside one namespace'],
  ['rolebinding', 'RoleBinding', 'rolebinding rolebindings', 'grants a Role to a user, group or ServiceAccount'],
  ['clusterrole', 'ClusterRole', 'clusterrole clusterroles', 'a list of allowed actions valid across the whole cluster'],
  ['clusterrolebinding', 'ClusterRoleBinding', 'clusterrolebinding clusterrolebindings', 'grants a ClusterRole cluster-wide'],
  ['networkpolicy', 'NetworkPolicy', 'netpol networkpolicy networkpolicies', 'firewall rules deciding which Pods may talk to which'],
  ['endpointslice', 'EndpointSlice', 'endpointslice endpointslices ep endpoints', 'the current list of Pod addresses behind a Service'],
  ['event', 'Event', 'ev event events', 'a short record of something that happened to an object'],
  ['resourcequota', 'ResourceQuota', 'quota resourcequota resourcequotas', 'a cap on what a namespace may consume'],
  ['limitrange', 'LimitRange', 'limits limitrange limitranges', 'default and maximum resources for Pods in a namespace'],
  ['pdb', 'PodDisruptionBudget', 'pdb poddisruptionbudget poddisruptionbudgets', 'how many Pods of an app must stay up during maintenance'],
  ['crd', 'CustomResourceDefinition', 'crd crds customresourcedefinition customresourcedefinitions', 'teaches the cluster a brand-new kind of object'],
  ['all', 'all', 'all', 'the most common workload objects (Pods, Services, Deployments, ReplicaSets…)'],
];
const KIND = new Map();
for (const [id, label, names, what] of KINDS) for (const n of names.split(' ')) KIND.set(n, { id, label, what });
const kindOf = (word) => KIND.get(String(word || '').toLowerCase().split('.')[0]) || null;

/** Turn positionals like [`pods`, `web`] or [`deploy/web`] into targets. */
function targets(pos) {
  const out = [];
  if (!pos.length) return out;
  if (pos[0].includes('/')) {
    for (const p of pos) { const [k, name] = p.split('/'); out.push({ kind: kindOf(k), word: k, name }); }
  } else {
    const names = pos.slice(1);
    for (const k of pos[0].split(',')) {
      if (names.length) names.forEach((name) => out.push({ kind: kindOf(k), word: k, name }));
      else out.push({ kind: kindOf(k), word: k, name: null });
    }
  }
  return out;
}
const say = (t) => (t.name ? `the ${t.kind?.label || t.word} ${code(t.name)}` : `${t.kind?.label || t.word}${t.kind?.id === 'all' ? '' : 's'}`);
const sayAll = (ts) => (ts.length ? ts.map(say).join(', ') : 'objects');
const argNotes = (c) => {
  const first = c.pos[0] || '';
  if (first.includes('/')) return [`${code('type/name')}: which object to act on.`];
  const k = kindOf(first.split(',')[0]);
  return [k ? `The kind of object: <b>${k.label}</b>, ${k.what}.` : 'The kind of object.', 'The name of one particular object.'];
};

// ------------------------------------------------------------------ shared steps
const send = (what) => S('you', 'api', `<code>kubectl</code> looks in your kubeconfig file to find the cluster and your identity, then sends an HTTPS request to the API server: ${what}. Everything in Kubernetes goes through this one front door.`);
const store = (what = 'the object') => S('api', 'etcd', `The API server checks who you are and whether you are allowed (RBAC), validates the request, then saves ${what} in <b>etcd</b>, the cluster's database. The cluster now knows what you <i>want</i>.`);
const readEtcd = S('api', 'etcd', 'The API server checks who you are and whether you may read this, then fetches the data from etcd, the cluster\'s database.');
const reply = (text) => S('api', 'you', text);

const podFlow = (n = 'the Pod') => [
  S('sched', 'api', `The <b>scheduler</b> notices ${n} has no node yet. It rules out nodes that cannot run it (not enough CPU or memory, a taint in the way…), scores the rest and writes its choice into the Pod.`),
  S('api', 'node', 'The <b>kubelet</b> (the agent on that node) sees a Pod assigned to it and asks the container runtime to pull the image and start the containers.'),
  S('node', 'pods', 'The Pod moves from Pending to ContainerCreating to Running, and the kubelet keeps reporting its health back to the API server.'),
];
const AFTER = {
  pod: () => podFlow(),
  deployment: (name, c) => [
    S('ctrl', 'api', `The <b>Deployment controller</b> spots the Deployment${name ? ` ${code(name)}` : ''} and creates a ReplicaSet for this version; the ReplicaSet controller creates ${c?.flags?.replicas ? code(c.flags.replicas) : 'the requested number of'} Pod object(s).`),
    ...podFlow('each new Pod'),
    S('ctrl', 'pods', 'From now on the controllers keep comparing "wanted" with "actual". If a Pod dies or a node disappears, a replacement is created automatically: this is self-healing.'),
  ],
  replicaset: () => [S('ctrl', 'api', 'The ReplicaSet controller creates Pod objects until the count matches <code>replicas</code>.'), ...podFlow('each new Pod')],
  statefulset: () => [S('ctrl', 'api', 'The StatefulSet controller creates the Pods one at a time, in order (name-0, then name-1…), each with its own stable name and its own PersistentVolumeClaim.'), ...podFlow('each Pod')],
  daemonset: () => [S('ctrl', 'api', 'The DaemonSet controller creates one Pod for every node that qualifies, and will add one whenever a node joins.'), S('api', 'node', 'Each kubelet starts its copy.')],
  job: () => [S('ctrl', 'api', 'The Job controller creates a Pod to do the work. If it fails, it is retried (up to <code>backoffLimit</code>); when enough Pods succeed, the Job is marked Complete.'), ...podFlow()],
  cronjob: () => [S('ctrl', 'api', 'Nothing runs yet. At each scheduled time the CronJob controller creates a Job, and the Job creates a Pod.')],
  service: (name, c) => [
    S('api', 'etcd', `The Service${name ? ` ${code(name)}` : ''} receives a stable virtual IP (ClusterIP) and a DNS name (<code>name.namespace.svc.cluster.local</code>) that never change, however often Pods are replaced.`),
    S('ctrl', 'pods', 'The EndpointSlice controller finds every Ready Pod whose labels match the Service\'s selector and keeps that list of Pod addresses up to date.'),
    S('api', 'node', `On every node, kube-proxy programs the network so that traffic sent to the Service is spread over those Pods.${/NodePort|LoadBalancer/i.test(c?.flags?.type || '') ? ' Because of the type, the same port (30000–32767) is also opened on every node, which makes the Service reachable from outside the cluster.' : ''}`),
  ],
  ingress: () => [S('ctrl', 'api', 'The ingress controller (Traefik in this lab) watches Ingress objects. It updates its routing table: requests for this host and path now go to the named Service.')],
  configmap: () => [reply('It is only stored. Pods that reference it receive the values as environment variables or as files when they start.')],
  secret: () => [reply('It is stored (base64-encoded, which is not encryption). Pods that reference it receive the values as environment variables or as files in memory.')],
  namespace: () => [reply('An empty section of the cluster now exists. Objects created "in" it are separate from those in other namespaces.')],
  pvc: () => [S('ctrl', 'etcd', 'The claim waits for storage. With a StorageClass (this lab has <code>local-path</code>), a provisioner creates a matching PersistentVolume and binds the two together, often only once a Pod first uses the claim.')],
  pv: () => [reply('The storage is registered and Available, waiting for a claim that fits.')],
  hpa: () => [S('ctrl', 'api', 'Every 15 seconds the autoscaler compares the Pods\' measured CPU use (from metrics-server) with the target, and changes the Deployment\'s <code>replicas</code> accordingly.')],
  serviceaccount: () => [reply('The identity exists. Pods that set <code>serviceAccountName</code> get a short-lived token for it mounted inside them.')],
  role: () => [reply('The rules are stored but grant nothing by themselves. A RoleBinding must attach them to someone.')],
  clusterrole: () => [reply('The rules are stored but grant nothing by themselves. A (Cluster)RoleBinding must attach them to someone.')],
  rolebinding: () => [reply('From the very next request, the API server lets these subjects do what the Role allows, in this namespace only.')],
  clusterrolebinding: () => [reply('From the very next request, the API server lets these subjects do what the ClusterRole allows, in every namespace.')],
  networkpolicy: () => [S('api', 'node', 'The network plugin on each node reads the policy and starts filtering traffic to and from the selected Pods. Pods no policy selects stay open to everyone.')],
  resourcequota: () => [reply('From now on the API server rejects any new object that would push this namespace over the limits.')],
  limitrange: () => [reply('From now on, new Pods in this namespace get these defaults and must stay within these bounds.')],
  pdb: () => [reply('Voluntary disruptions (such as <code>kubectl drain</code>) will now wait rather than take down too many of these Pods at once.')],
};
const after = (kindId, name, c) => (AFTER[kindId] ? AFTER[kindId](name, c) : [reply('The object is stored. The component responsible for this kind notices it and starts making reality match.')]);

const rollout = [
  S('ctrl', 'api', 'The Pod template changed, so the <b>Deployment controller</b> creates a <i>new</i> ReplicaSet for the new version and starts a rolling update: scale the new one up a little, the old one down a little, and repeat.'),
  ...podFlow('each new Pod'),
  S('ctrl', 'pods', 'A new Pod only counts once it is Ready, so users are never sent to a Pod that is still starting. By default at most 25% extra Pods exist and at most 25% are unavailable at any moment.'),
  S('ctrl', 'etcd', 'The old ReplicaSet is kept at 0 Pods. That is what makes <code>kubectl rollout undo</code> instant.'),
];

// ------------------------------------------------------------------ options
const outputNote = (v) => {
  const k = String(v).split('=')[0];
  return {
    yaml: 'Print the complete object as YAML: exactly what the cluster has stored, including the status it filled in.',
    json: 'Print the complete object as JSON.',
    wide: 'Add extra columns (such as the node and the IP address).',
    name: 'Print only type/name.',
    jsonpath: 'Print only the field(s) selected by the JSONPath expression.',
    'custom-columns': 'Print the columns you define.',
    'go-template': 'Format the output with a Go template.',
  }[k] || `Output format: ${code(v)}.`;
};
const COMMON = {
  '-n --namespace =': (v) => `Work in the namespace ${code(v)} instead of your current one.`,
  '-A --all-namespaces': 'Look in every namespace at once.',
  '-o --output =': outputNote,
  '-l --selector =': (v) => `Only objects whose labels match ${code(v)}.`,
  '--field-selector =': (v) => `Only objects whose fields match ${code(v)}.`,
  '--context =': (v) => `Use the kubeconfig context ${code(v)} for this command.`,
  '--kubeconfig =': (v) => `Use the kubeconfig file ${code(v)}.`,
  '--as =': (v) => `Act as the user ${code(v)} (to test their permissions).`,
  '--as-group =': 'Act as a member of this group.',
  '--dry-run =': (v) => (String(v) === 'server' ? 'Let the API server validate the request, but do not save anything.' : 'Do not send anything that changes the cluster: only show what would be created.'),
  '-v --v =': 'Verbosity of kubectl\'s own log output (6+ shows the HTTP requests).',
  '--request-timeout =': 'Give up after this long.',
  '-h --help': 'Show the help for this command.',
};
const FILES = {
  '-f --filename =': (v) => `Read the object(s) from ${code(v)} (a file, a folder or a URL).`,
  '-k --kustomize =': (v) => `Build the objects from the Kustomize folder ${code(v)}.`,
  '-R --recursive': 'Also read sub-folders.',
};

const fileStep = (c) => {
  const f = many(c.flags.filename);
  if (!f.length && !c.flags.kustomize) return null;
  const found = c.manifest?.length ? ` It describes: ${c.manifest.map((o) => `${o.kind} ${code(o.name || '?')}`).join(', ')}.` : '';
  return S('files', 'you', `kubectl reads ${f.length ? f.map(code).join(', ') : `the Kustomize folder ${code(c.flags.kustomize)}`}: your written description of what should exist.${found}`);
};
const manifestAfter = (c) => {
  const seen = new Set();
  const out = [];
  for (const o of c.manifest || []) {
    const k = kindOf(o.kind);
    if (!k || seen.has(k.id)) continue;
    seen.add(k.id);
    const steps = after(k.id, o.name, { flags: { replicas: o.replicas } });
    out.push(...(out.length ? steps.slice(0, 1) : steps)); // full story for the first kind, headline for the rest
  }
  return out;
};

// ------------------------------------------------------------------ commands
const C = {
  get: {
    title: 'List objects, or show one',
    flags: {
      ...COMMON, ...FILES,
      '-w --watch': 'Stay connected and print every change as it happens (Ctrl+C to stop).',
      '--show-labels': 'Add a column with each object\'s labels.',
      '-L --label-columns =': (v) => `Add a column showing the value of the label ${code(v)}.`,
      '--sort-by =': 'Sort the list by this field.',
      '--no-headers': 'Do not print the header line.',
      '--show-kind': 'Prefix names with their kind.',
      '--ignore-not-found': 'Do not fail if nothing matches.',
      '--watch-only': 'Print only changes, not the current list.',
    },
    args: argNotes,
    steps: (c) => [
      send(`"show me ${sayAll(targets(c.pos))}${c.flags['all-namespaces'] ? ' in all namespaces' : ''}"`),
      readEtcd,
      reply(c.flags.watch ? 'It sends the current list, then keeps the connection open and streams every change live.' : `The answer comes back and kubectl prints it${c.flags.output ? ' in the format you asked for' : ' as a table'}. This is a read: nothing in the cluster changes.`),
    ],
  },
  describe: {
    title: 'Show an object in detail, with its recent events',
    flags: { ...COMMON, ...FILES, '--show-events =': 'Whether to include events.' },
    args: argNotes,
    steps: (c) => [
      send(`"give me everything about ${sayAll(targets(c.pos))}"`),
      readEtcd,
      reply('kubectl gathers the object, the objects related to it and its recent <b>Events</b>, and prints a readable report. When something is broken, the Events at the bottom usually say why.'),
    ],
  },
  apply: {
    title: 'Make the cluster match what is written in a file',
    flags: {
      ...COMMON, ...FILES,
      '--server-side': 'Let the API server compute the changes (server-side apply).',
      '--prune': 'Also delete objects that are no longer in the files.',
      '--force-conflicts': 'Take ownership of fields another tool manages.',
      '--validate =': 'How strictly to validate the file.',
      '--wait': 'Wait until the objects are ready.',
      '--overwrite': 'Overwrite conflicting changes.',
    },
    steps: (c) => [
      fileStep(c) || S('files', 'you', 'kubectl reads your manifest.'),
      send('"here is the state I want"'),
      S('api', 'etcd', 'For each object: if it does not exist it is created; if it exists, only the differences are applied; if nothing changed, nothing happens. That is why <code>apply</code> is safe to run again and again (it is <i>declarative</i>).'),
      ...manifestAfter(c),
    ].filter(Boolean),
  },
  create: {
    title: 'Create an object',
    flags: {
      ...COMMON, ...FILES,
      '--image =': (v) => `The container image to run: ${code(v)}.`,
      '--replicas =': (v) => `How many identical Pods to keep running: ${code(v)}.`,
      '--port =': (v) => `The port the container listens on: ${code(v)}.`,
      '--from-literal =': (v) => `Add the key ${code(String(v).split('=')[0])} with the value given on the command line.`,
      '--from-file =': (v) => `Add the content of the file ${code(v)} as a key.`,
      '--from-env-file =': (v) => `Add every KEY=value line of ${code(v)} as a key.`,
      '--schedule =': (v) => `When to run, in cron syntax: ${code(v)}.`,
      '--verb =': (v) => `Allowed action(s): ${code(v)}.`,
      '--resource =': (v) => `On which kind(s) of object: ${code(v)}.`,
      '--resource-name =': 'Only on objects with this name.',
      '--role =': (v) => `The Role being granted: ${code(v)}.`,
      '--clusterrole =': (v) => `The ClusterRole being granted: ${code(v)}.`,
      '--serviceaccount =': (v) => `Granted to the ServiceAccount ${code(v)} (namespace:name).`,
      '--user =': (v) => `Granted to the user ${code(v)}.`,
      '--group =': (v) => `Granted to the group ${code(v)}.`,
      '--tcp =': (v) => `Port mapping port:targetPort = ${code(v)}.`,
      '--node-port =': 'The port to open on every node.',
      '--rule =': (v) => `Routing rule host/path=service:port: ${code(v)}.`,
      '--class =': (v) => `Handled by the ingress controller of class ${code(v)}.`,
      '--hard =': (v) => `Limits: ${code(v)}.`,
      '--from =': (v) => `Copy the template of ${code(v)}.`,
      '--cert =': 'Certificate file.',
      '--key =': 'Private key file.',
      '--docker-server =': 'Registry address.',
      '--docker-username =': 'Registry user.',
      '--docker-password =': 'Registry password.',
      '--docker-email =': 'Registry e-mail.',
      '--type =': 'The type of the object.',
      '--save-config': 'Remember this configuration for later <code>apply</code>.',
      '--duration =': 'How long the token stays valid.',
    },
    args: (c) => {
      const k = kindOf(c.pos[0]);
      if (!k) return ['What to create.'];
      if (['secret', 'service'].includes(k.id)) return [`Create a <b>${k.label}</b>: ${k.what}.`, 'Its sub-type.', 'Its name.'];
      return [`Create a <b>${k.label}</b>: ${k.what}.`, 'Its name.'];
    },
    steps: (c) => {
      if (c.flags.filename || c.flags.kustomize) {
        return [fileStep(c), send('"create these objects"'), store('them'), ...manifestAfter(c), reply('Unlike <code>apply</code>, <code>create</code> fails if an object already exists.')].filter(Boolean);
      }
      const k = kindOf(c.pos[0]);
      const name = k && ['secret', 'service'].includes(k.id) ? c.pos[2] : c.pos[1];
      if (c.pos[0] === 'token') return [send('"issue a token"'), reply('The API server signs a short-lived token for that ServiceAccount and prints it. Nothing is stored.')];
      if (!k) return [send('"create an object"'), store()];
      return [send(`"create a ${k.label}${name ? ` named ${code(name)}` : ''}"`), store(`the ${k.label}`), ...after(k.id, name, c)];
    },
  },
  run: {
    title: 'Create a single Pod and start it',
    flags: {
      ...COMMON,
      '--image =': (v) => `The container image to run: ${code(v)}.`,
      '--port =': (v) => `Document that the container listens on port ${code(v)}.`,
      '--env =': (v) => `Set the environment variable ${code(String(v).split('=')[0])}.`,
      '-l --labels =': (v) => `Give the Pod the label(s) ${code(v)}.`,
      '--restart =': (v) => `What to do when the container exits: ${code(v)} (Never = run once).`,
      '--rm': 'Delete the Pod as soon as the command ends.',
      '-i --stdin': 'Keep input open.',
      '-t --tty': 'Attach a terminal. <code>-it</code> gives you an interactive session.',
      '--command': 'Treat what follows <code>--</code> as the command itself, not as arguments.',
      '--expose': 'Also create a Service for the Pod.',
      '--attach': 'Attach to the Pod\'s output.',
      '--overrides =': 'JSON to merge into the generated Pod.',
      '--image-pull-policy =': 'When to pull the image.',
      '--requests =': 'Resource requests.',
      '--limits =': 'Resource limits.',
      '--serviceaccount =': 'ServiceAccount to run as.',
      '-q --quiet': 'Less output.',
    },
    stopAfter: 1,
    args: () => ['The name of the new Pod.'],
    restNote: 'The command (or arguments) for the container.',
    steps: (c) => [
      send(`"create a Pod named ${code(c.pos[0] || '')} from the image ${code(c.flags.image || '?')}"`),
      store('the Pod'),
      ...podFlow(),
      c.flags.stdin && c.flags.tty
        ? S('pods', 'you', `Your terminal is connected to the container through the API server and the kubelet.${c.flags.rm ? ' When you exit, the Pod is deleted (<code>--rm</code>).' : ''}`)
        : reply('This is a bare Pod: nothing recreates it if it dies. For anything that must stay up, use a Deployment.'),
    ],
  },
  delete: {
    title: 'Delete objects',
    flags: {
      ...COMMON, ...FILES,
      '--all': 'Delete every object of this kind in the namespace.',
      '--force': 'Remove from the API immediately, without waiting for a clean shutdown.',
      '--grace-period =': (v) => `Seconds given to the containers to shut down cleanly: ${code(v)} (default 30).`,
      '--now': 'Short for <code>--grace-period=1</code>.',
      '--cascade =': 'Whether objects owned by this one are deleted too.',
      '--ignore-not-found': 'Do not fail if it is already gone.',
      '--wait =': 'Whether to wait until deletion is complete.',
      '--timeout =': 'How long to wait.',
    },
    args: argNotes,
    steps: (c) => {
      const ts = targets(c.pos);
      const kinds = new Set(ts.map((t) => t.kind?.id));
      const out = [fileStep(c), send(`"delete ${c.flags.filename ? 'the objects in that file' : sayAll(ts)}"`),
        S('api', 'etcd', 'The API server marks the object as "being deleted" rather than erasing it at once, so everything that depends on it can finish cleanly.')];
      if (kinds.has('pod')) {
        out.push(S('api', 'node', 'The kubelet sends the containers a polite stop signal (SIGTERM), waits up to the grace period, then kills them. The Pod is taken out of every Service straight away.'));
        out.push(S('ctrl', 'api', 'If the Pod belonged to a Deployment or another controller, a replacement is created within seconds: to remove it for good, delete (or scale down) its owner.'));
      } else if (['deployment', 'replicaset', 'statefulset', 'daemonset', 'job'].some((k) => kinds.has(k))) {
        out.push(S('ctrl', 'pods', 'The garbage collector deletes what the object owned: its ReplicaSets and Pods. Each Pod is shut down gracefully.'));
      } else if (kinds.has('namespace')) {
        out.push(S('ctrl', 'pods', 'Everything inside the namespace is deleted first (Pods, Services, Secrets…), then the namespace itself. This can take a little while.'));
      } else if (kinds.has('node')) {
        out.push(S('ctrl', 'pods', 'The node is forgotten by the cluster. Pods that ran there are recreated elsewhere by their controllers.'));
      } else {
        out.push(reply('Once clean-up is done the object disappears from etcd.'));
      }
      return out.filter(Boolean);
    },
  },
  expose: {
    title: 'Create a Service in front of existing Pods',
    flags: {
      ...COMMON, ...FILES,
      '--port =': (v) => `The port the Service listens on: ${code(v)}.`,
      '--target-port =': (v) => `The container port traffic is forwarded to: ${code(v)}.`,
      '--type =': (v) => `Service type ${code(v)}: ClusterIP (inside the cluster only), NodePort (a port on every node) or LoadBalancer (an external address).`,
      '--name =': (v) => `Name the Service ${code(v)}.`,
      '--protocol =': 'TCP or UDP.',
      '--selector =': 'Use this label selector instead of the object\'s own.',
      '--external-ip =': 'Extra external address.',
      '--cluster-ip =': 'Fixed ClusterIP (None = headless).',
    },
    args: argNotes,
    steps: (c) => {
      const t = targets(c.pos)[0];
      return [
        send(`"create a Service for ${t ? say(t) : 'this workload'}"`),
        S('you', 'api', 'kubectl copies the label selector of that workload into the new Service, so the Service will target exactly its Pods.'),
        store('the Service'),
        ...after('service', c.flags.name || t?.name, c),
      ];
    },
  },
  scale: {
    title: 'Change how many Pods a workload should run',
    flags: { ...COMMON, ...FILES, '--replicas =': (v) => `The new wanted number of Pods: ${code(v)}.`, '--current-replicas =': 'Only scale if the current count is this.', '--timeout =': 'How long to wait.' },
    args: argNotes,
    steps: (c) => [
      send(`"set replicas to ${code(c.flags.replicas ?? '?')} for ${sayAll(targets(c.pos))}"`),
      store('the new number (just one field: <code>spec.replicas</code>)'),
      S('ctrl', 'api', 'The ReplicaSet controller sees that "wanted" and "actual" differ. Too few Pods: it creates more. Too many: it deletes the surplus.'),
      S('sched', 'node', 'New Pods are scheduled onto nodes and started by the kubelets; surplus Pods are shut down gracefully.'),
    ],
  },
  autoscale: {
    title: 'Scale a workload automatically according to load',
    flags: { ...COMMON, '--min =': (v) => `Never fewer than ${code(v)} Pods.`, '--max =': (v) => `Never more than ${code(v)} Pods.`, '--cpu =': (v) => (String(v).endsWith('%') ? `Aim for ${code(v)} average CPU use, relative to the Pods' CPU requests.` : `Aim for ${code(v)} of CPU per Pod (write a percent sign, as in <code>50%</code>, for a percentage of the request).`), '--cpu-percent =': (v) => `Older spelling of <code>--cpu=${v}%</code>: aim for ${code(v)}% average CPU use.`, '--memory =': 'Memory target.', '--name =': 'Name of the autoscaler.' },
    args: argNotes,
    steps: () => [send('"create an autoscaler"'), store('a HorizontalPodAutoscaler'), ...after('hpa')],
  },
  set: {
    title: 'Change one setting of a workload',
    flags: {
      ...COMMON, ...FILES,
      '--all': 'Apply to all objects of the kind.',
      '--limits =': (v) => `Resource limits: ${code(v)}.`,
      '--requests =': (v) => `Resource requests: ${code(v)}.`,
      '-c --containers =': 'Which container(s) to change.',
      '--from =': 'Take the values from this ConfigMap or Secret.',
      '--list': 'Only list the current values.',
      '--overwrite': 'Replace existing values.',
    },
    args: (c) => [
      { image: 'Change the container image.', env: 'Change environment variables.', resources: 'Change CPU / memory requests and limits.', serviceaccount: 'Change the ServiceAccount.', selector: 'Change the selector.' }[c.pos[0]] || 'What to change.',
      'The workload to change (<code>type/name</code>).',
      c.pos[0] === 'image' ? '<code>container=image</code>: which container gets which new image.' : 'The new value.',
    ],
    steps: (c) => [
      send(`"${c.pos[0] === 'image' ? `use ${code(c.pos.slice(2).join(' '))}` : `update ${c.pos[0] || 'a setting'}`} in ${code(c.pos[1] || 'the workload')}"`),
      store('the changed Pod template'),
      ...rollout,
    ],
  },
  rollout: {
    title: 'Follow or control the rollout of a new version',
    flags: { ...COMMON, ...FILES, '--to-revision =': (v) => `Go back to revision ${code(v)} (default: the previous one).`, '--revision =': (v) => `Show the details of revision ${code(v)}.`, '-w --watch': 'Keep watching until it finishes.', '--timeout =': 'How long to wait.' },
    args: (c) => [
      { status: 'Wait and report until the rollout is complete.', history: 'List the past versions (revisions).', undo: 'Go back to an earlier version.', restart: 'Replace all Pods, gradually, without changing the version.', pause: 'Freeze the rollout.', resume: 'Continue a paused rollout.' }[c.pos[0]] || 'The rollout action.',
      'The workload (<code>type/name</code>).',
    ],
    steps: (c) => {
      const what = code(c.pos.slice(1).join(' ') || 'the workload');
      switch (c.pos[0]) {
        case 'status':
          return [send(`"how is the rollout of ${what} going?"`), reply('kubectl watches the Deployment until the wanted number of new Pods are updated and Ready, printing progress. A non-zero exit code means it did not finish in time: handy in scripts.')];
        case 'history':
          return [send(`"list the revisions of ${what}"`), S('api', 'etcd', 'Each revision is an old ReplicaSet that the Deployment kept (10 by default). kubectl lists them with their revision number.')];
        case 'undo':
          return [send(`"roll ${what} back"`), store(`the Pod template of ${c.flags['to-revision'] ? `revision ${code(c.flags['to-revision'])}` : 'the previous revision'} as the wanted one again`),
            S('ctrl', 'pods', 'The Deployment controller scales the old ReplicaSet back up and the faulty one down, with the same safe rolling steps as any update.')];
        case 'restart':
          return [send(`"restart ${what}"`), store('a timestamp annotation in the Pod template (a harmless change that still counts as a new version)'), ...rollout.slice(0, 3)];
        case 'pause':
          return [send(`"pause ${what}"`), store('<code>paused: true</code>'), reply('Changes you make now are recorded but not rolled out, until you <code>resume</code>.')];
        case 'resume':
          return [send(`"resume ${what}"`), store('<code>paused: false</code>'), S('ctrl', 'pods', 'All the changes made while paused roll out as one update.')];
        default:
          return [send('a rollout request')];
      }
    },
  },
  logs: {
    title: 'Show what a Pod\'s container has printed',
    flags: {
      ...COMMON,
      '-f --follow': 'Keep following new lines (Ctrl+C to stop).',
      '-p --previous': 'Show the logs of the previous run of the container: what you need after a crash and restart.',
      '-c --container =': (v) => `Which container of the Pod: ${code(v)}.`,
      '--all-containers': 'All containers of the Pod.',
      '--tail =': (v) => `Only the last ${code(v)} lines.`,
      '--since =': (v) => `Only lines newer than ${code(v)}.`,
      '--timestamps': 'Prefix each line with its time.',
      '--prefix': 'Prefix each line with the Pod and container it came from.',
      '--max-log-requests =': 'How many Pods to read at once.',
    },
    args: () => ['The Pod (or <code>type/name</code>) whose output you want.'],
    steps: (c) => [
      send(`"give me the logs of ${code(c.pos[0] || 'the Pods')}"`),
      S('api', 'node', 'Logs are not stored in etcd. The API server forwards your request to the kubelet on the node where the Pod runs.'),
      S('node', 'you', `The kubelet reads the container's output from the node's disk and streams it back.${c.flags.previous ? ' With <code>-p</code> you get the output of the run <i>before</i> the last restart.' : ' If the Pod is deleted, these logs are gone with it.'}`),
    ],
  },
  exec: {
    title: 'Run a command inside a running container',
    flags: { ...COMMON, '-i --stdin': 'Keep input open.', '-t --tty': 'Attach a terminal. <code>-it</code> gives you a shell-like session.', '-c --container =': (v) => `Which container of the Pod: ${code(v)}.`, '-q --quiet': 'Less output.' },
    stopAfter: 1,
    args: () => ['The Pod (or <code>type/name</code>) to run the command in.'],
    restNote: 'The command to run in the container (after <code>--</code>).',
    steps: (c) => [
      send(`"run a command in ${code(c.pos[0] || 'the Pod')}"`),
      S('api', 'node', 'The API server opens a stream to the kubelet on the Pod\'s node.'),
      S('node', 'pods', `The kubelet asks the container runtime to start an extra process${c.rest.length ? ` (${code(c.rest.join(' '))})` : ''} inside the existing container: same files, same network.`),
      S('pods', 'you', 'Input and output travel back and forth through that stream. The Pod itself is not restarted or changed.'),
    ],
  },
  'port-forward': {
    title: 'Open a temporary tunnel from your machine to a Pod or Service',
    flags: { ...COMMON, '--address =': 'Local addresses to listen on.', '--pod-running-timeout =': 'How long to wait for the Pod.' },
    args: () => ['The Pod or Service to reach (<code>type/name</code>).', '<code>local:remote</code>: the port on your side and the port in the Pod.'],
    steps: (c) => [
      send('"open a tunnel"'),
      S('api', 'node', `kubectl starts listening on local port ${code(String(c.pos[1] || '').split(':')[0] || '?')}. Whatever arrives there is carried through the API server and the kubelet into the Pod.`),
      S('pods', 'you', 'The tunnel lasts only while this command runs, and only you can use it. Perfect for debugging; not a way to publish an application (that is what Services and Ingress are for).'),
    ],
  },
  cp: {
    title: 'Copy files to or from a container',
    flags: { ...COMMON, '-c --container =': 'Which container.', '--no-preserve': 'Do not keep ownership.' },
    args: () => ['Source (<code>pod:path</code> or a local path).', 'Destination.'],
    steps: () => [send('"copy files"'), S('api', 'node', 'Under the hood this runs <code>tar</code> inside the container through the same channel as <code>kubectl exec</code>.')],
  },
  top: {
    title: 'Show current CPU and memory use',
    flags: { ...COMMON, '--containers': 'Break down per container.', '--sort-by =': 'Sort by cpu or memory.', '--sum': 'Print the total.' },
    args: () => ['<code>nodes</code> or <code>pods</code>.', 'One particular object.'],
    steps: () => [
      send('"how much CPU and memory is in use?"'),
      S('node', 'api', 'The <b>metrics-server</b> add-on collects usage figures from the kubelet on every node, about every 15 seconds.'),
      reply('kubectl prints those measurements. Units: <code>250m</code> means a quarter of one CPU core; <code>Mi</code> are mebibytes.'),
    ],
  },
  label: {
    title: 'Add, change or remove labels on objects',
    flags: { ...COMMON, ...FILES, '--overwrite': 'Allow changing a label that already exists.', '--all': 'All objects of the kind.', '--list': 'Only list the labels.' },
    args: (c) => [...argNotes(c).slice(0, c.pos[0]?.includes('/') ? 1 : 2), '<code>key=value</code> to set a label, <code>key-</code> to remove it.'],
    steps: () => [
      send('"change these labels"'),
      store('the new labels'),
      S('ctrl', 'pods', 'Labels are how Kubernetes objects find each other. A Service or ReplicaSet whose selector now matches (or no longer matches) this object reacts within seconds.'),
    ],
  },
  annotate: {
    title: 'Add, change or remove annotations on objects',
    flags: { ...COMMON, ...FILES, '--overwrite': 'Allow changing an existing annotation.', '--all': 'All objects of the kind.' },
    args: argNotes,
    steps: () => [send('"change these annotations"'), store('them'), reply('Annotations are free-form notes for people and tools. Unlike labels, they cannot be used to select objects.')],
  },
  edit: {
    title: 'Open an object in an editor and apply your changes',
    flags: { ...COMMON, ...FILES },
    args: argNotes,
    steps: () => [
      send('"give me the object"'),
      S('api', 'you', 'kubectl saves the object as YAML in a temporary file and opens it in your editor.'),
      S('you', 'api', 'When you save and quit, kubectl sends the changed version back. Quit without saving and nothing happens.'),
      S('ctrl', 'pods', 'The controllers then bring reality in line with your edit, exactly as after <code>apply</code>.'),
    ],
  },
  patch: {
    title: 'Change a few fields of an object',
    flags: { ...COMMON, ...FILES, '-p --patch =': 'The change, as JSON or YAML.', '--patch-file =': 'Read the change from a file.', '--type =': 'Patch type: strategic, merge or json.', '--subresource =': 'Patch a sub-resource such as status or scale.' },
    args: argNotes,
    steps: () => [send('"change just these fields"'), store('the merged result'), S('ctrl', 'pods', 'The controllers react to the change like to any other update.')],
  },
  replace: {
    title: 'Replace an object with the version in a file',
    flags: { ...COMMON, ...FILES, '--force': 'Delete and recreate the object.' },
    steps: (c) => [fileStep(c), send('"replace the object with this"'), store('the new version (the whole object, not just the differences)')].filter(Boolean),
  },
  explain: {
    title: 'Show the documentation of a kind of object or one of its fields',
    flags: { ...COMMON, '--recursive': 'Show the whole tree of fields.', '--api-version =': 'For this API version.' },
    args: () => ['The kind, optionally followed by a field path (e.g. <code>pod.spec.containers</code>).'],
    steps: () => [send('"what does this field mean?"'), reply('The API server publishes a description of every kind it understands. kubectl prints the part you asked for: a reference manual that always matches your cluster\'s version.')],
  },
  'api-resources': { title: 'List every kind of object the cluster understands', flags: { ...COMMON, '--namespaced =': 'Only kinds that live in (or outside) namespaces.', '--api-group =': 'Only this API group.', '--verbs =': 'Only kinds supporting these verbs.' }, steps: () => [send('"which kinds do you support?"'), reply('You get each kind with its short name (e.g. <code>po</code>, <code>svc</code>), its API group and whether it lives inside a namespace.')] },
  'api-versions': { title: 'List the API versions the cluster serves', flags: COMMON, steps: () => [send('"which API versions do you serve?"'), reply('The list of group/version pairs you can put in the <code>apiVersion</code> field of a manifest.')] },
  'cluster-info': { title: 'Show where the cluster\'s main services are', flags: COMMON, steps: () => [send('"where are you?"'), reply('kubectl prints the address of the API server and of core add-ons such as DNS.')] },
  version: { title: 'Show the versions of kubectl and of the cluster', flags: { ...COMMON, '--client': 'Only the client version (no request to the cluster).' }, steps: () => [send('"which version are you?"'), reply('Client = the kubectl program; Server = the cluster. They should be within one minor version of each other.')] },
  config: {
    title: 'Read or change your kubeconfig file',
    flags: { ...COMMON, '--current': 'Change the context you are using now.', '--minify': 'Show only what the current context uses.', '--raw': 'Show certificates in full.', '--flatten': 'Make the output self-contained.', '--cluster =': 'Cluster entry to use.', '--user =': 'User entry to use.', '--server =': 'API server address.', '--token =': 'Bearer token.' },
    args: (c) => [{
      view: 'Print the kubeconfig.', 'get-contexts': 'List the contexts (cluster + user + namespace combinations).', 'current-context': 'Print the active context.',
      'use-context': 'Switch to another context.', 'set-context': 'Create or change a context.', 'get-clusters': 'List the clusters.', 'set-credentials': 'Create or change a user entry.',
      'set-cluster': 'Create or change a cluster entry.', 'delete-context': 'Remove a context.', 'rename-context': 'Rename a context.',
    }[c.pos[0]] || 'What to do with the kubeconfig.', 'The entry concerned.'],
    steps: (c) => [
      S('you', 'files', `This command only ${/^(view|get-|current)/.test(c.pos[0] || '') ? 'reads' : 'edits'} a file on your side: <code>~/.kube/config</code>. Nothing is sent to the cluster.`),
      S('files', 'you', `${c.flags.namespace && c.pos[0] === 'set-context' ? `From now on, commands without <code>-n</code> use the namespace ${code(c.flags.namespace)}. ` : ''}That file lists clusters (where), users (who) and contexts (a pairing of the two plus a default namespace). kubectl uses the <i>current context</i> for every command.`),
    ],
  },
  cordon: { title: 'Stop new Pods from being placed on a node', flags: COMMON, args: () => ['The node.'], steps: () => [send('"mark this node unschedulable"'), store('<code>unschedulable: true</code> on the node'), S('sched', 'node', 'The scheduler skips this node from now on. Pods already running there are not touched.')] },
  uncordon: { title: 'Allow Pods to be placed on a node again', flags: COMMON, args: () => ['The node.'], steps: () => [send('"mark this node schedulable"'), store('the change'), S('sched', 'node', 'The scheduler considers the node again for new Pods. Existing Pods do not move back by themselves.')] },
  drain: {
    title: 'Empty a node safely before maintenance',
    flags: { ...COMMON, '--ignore-daemonsets': 'Leave DaemonSet Pods in place (they belong on every node anyway).', '--delete-emptydir-data': 'Accept losing the temporary (emptyDir) data of evicted Pods.', '--force': 'Also remove Pods that no controller will recreate.', '--grace-period =': 'Seconds given to each Pod to stop.', '--timeout =': 'Give up after this long.', '--disable-eviction': 'Delete instead of evict (bypasses disruption budgets).' },
    args: () => ['The node to empty.'],
    steps: () => [
      send('"drain this node"'),
      store('the node as unschedulable (like <code>cordon</code>)'),
      S('api', 'node', 'kubectl then asks for each Pod on the node to be <b>evicted</b>: shut down gracefully, respecting any PodDisruptionBudget.'),
      S('ctrl', 'pods', 'Their controllers (Deployments…) immediately create replacements, which the scheduler places on the other nodes.'),
    ],
  },
  taint: {
    title: 'Mark a node so that only Pods tolerating it may use it',
    flags: { ...COMMON, '--overwrite': 'Replace an existing taint.', '--all': 'All nodes.' },
    args: () => ['<code>nodes</code>', 'The node.', '<code>key=value:Effect</code> to add (NoSchedule, PreferNoSchedule or NoExecute), <code>key-</code> to remove.'],
    steps: (c) => [
      send('"change the taints of this node"'),
      store('the taint on the node'),
      S('sched', 'node', `${/NoExecute/.test(c.pos.join(' ')) ? 'NoExecute also evicts Pods already running there unless they tolerate the taint. ' : ''}The scheduler now keeps away every Pod that does not carry a matching <i>toleration</i>.`),
    ],
  },
  auth: {
    title: 'Check permissions',
    flags: { ...COMMON, '--list': 'List everything the user may do.', '--subresource =': 'For this sub-resource.' },
    args: (c) => [c.pos[0] === 'whoami' ? 'Show who the cluster thinks you are.' : 'Ask "may I…?"', 'The action (verb): get, list, create, delete…', 'The kind of object (optionally /name).'],
    steps: (c) => [
      send(c.pos[0] === 'whoami' ? '"who am I?"' : `"may ${c.flags.as ? code(c.flags.as) : 'I'} ${c.pos[1] || 'do this'} ${c.pos[2] || ''}?"`),
      reply(c.pos[0] === 'whoami' ? 'The API server returns the user name and groups it derived from your credentials.' : 'The API server runs its normal authorization check (RBAC: Roles and RoleBindings) without performing the action, and answers yes or no.'),
    ],
  },
  wait: {
    title: 'Block until objects reach a condition',
    flags: { ...COMMON, ...FILES, '--for =': (v) => `The condition to wait for: ${code(v)}.`, '--timeout =': (v) => `Give up after ${code(v)}.`, '--all': 'All objects of the kind.' },
    args: argNotes,
    steps: () => [send('"tell me when this becomes true"'), reply('kubectl watches the objects and returns as soon as the condition holds, or fails at the timeout. Essential in scripts: "create, then wait until Ready".')],
  },
  diff: { title: 'Show what apply would change', flags: { ...COMMON, ...FILES, '--server-side': 'Compute the diff on the server.' }, steps: (c) => [fileStep(c), send('"what would change?"'), reply('The API server computes the result of applying your files without saving it, and kubectl shows the differences with what is live. Nothing changes.')].filter(Boolean) },
  debug: {
    title: 'Attach a debugging container to a Pod, or get a shell on a node',
    flags: { ...COMMON, '--image =': (v) => `The image full of debugging tools to use: ${code(v)}.`, '-i --stdin': 'Keep input open.', '-t --tty': 'Attach a terminal.', '--target =': 'Share the process namespace of this container.', '--copy-to =': 'Debug a copy of the Pod instead.', '--share-processes': 'Share processes in the copy.', '--profile =': 'Security profile for the debug container.', '-c --container =': 'Name of the debug container.' },
    args: () => ['The Pod (or <code>node/name</code>) to debug.'],
    steps: () => [send('"add a debug container"'), store('an extra "ephemeral container" in the running Pod'), S('api', 'node', 'The kubelet starts it next to the existing containers, sharing their network. This lets you investigate images that contain no shell or tools at all.')],
  },
  events: { title: 'List recent events', flags: { ...COMMON, '--for =': 'Only events about this object.', '--types =': 'Normal, Warning or both.', '-w --watch': 'Keep following.' }, steps: () => [send('"what happened recently?"'), readEtcd, reply('Events are short messages components leave behind (scheduled, pulled, started, failed…). They are kept for about an hour.')] },
  kustomize: { title: 'Print the manifests a Kustomize folder produces', flags: COMMON, args: () => ['The folder containing kustomization.yaml.'], steps: () => [S('files', 'you', 'kubectl combines the base manifests with the overlays and patches described in <code>kustomization.yaml</code> and prints the result. Nothing is sent to the cluster.')] },
  certificate: { title: 'Approve or deny certificate requests', flags: COMMON, steps: () => [send('"update this certificate request"'), store('the decision')] },
};

// ------------------------------------------------------------------ helm
const HELM_FLAGS = {
  '-n --namespace =': (v) => `Namespace of the release: ${code(v)}.`,
  '--create-namespace': 'Create that namespace if it does not exist.',
  '-f --values =': (v) => `Override the chart's default settings with the file ${code(v)}.`,
  '--set =': (v) => `Override one setting: ${code(v)}.`,
  '--version =': (v) => `Use chart version ${code(v)}.`,
  '--wait': 'Wait until everything is ready.',
  '--timeout =': 'How long to wait.',
  '--dry-run': 'Show what would be done without doing it.',
  '-i --install': 'Install the release if it does not exist yet.',
  '--atomic': 'Roll back automatically if the operation fails.',
  '-A --all-namespaces': 'All namespaces.',
  '-o --output =': 'Output format.',
  '--repo =': 'Chart repository URL.',
  '--generate-name': 'Invent a release name.',
  '--reuse-values': 'Keep the values of the previous release.',
};
const render = S('files', 'you', 'Helm takes the chart (a package of manifest <i>templates</i>) and fills in the blanks with your values, producing ordinary Kubernetes manifests.');
const H = {
  install: { title: 'Install an application packaged as a Helm chart', args: () => ['Release name: your name for this installation.', 'The chart to install.'], steps: (c) => [render, S('you', 'api', `It sends those manifests to the API server, as <code>kubectl apply</code> would. The objects are created and the controllers bring up the application.`), S('api', 'etcd', `It also stores a record of the release ${code(c.pos[0] || '')} (revision 1) as a Secret, which is what makes upgrades and rollbacks possible.`)] },
  upgrade: { title: 'Upgrade a release to a new chart version or new settings', args: () => ['The release.', 'The chart.'], steps: () => [render, S('you', 'api', 'Helm compares the new manifests with the previous revision and sends only the differences. Changed Deployments roll out gradually.'), S('api', 'etcd', 'A new revision of the release is recorded.')] },
  uninstall: { title: 'Remove a release and everything it created', args: () => ['The release.'], steps: () => [S('you', 'api', 'Helm looks up which objects the release created and deletes them all.'), S('ctrl', 'pods', 'Pods are shut down gracefully, as with <code>kubectl delete</code>.')] },
  rollback: { title: 'Return a release to an earlier revision', args: () => ['The release.', 'The revision number (default: previous).'], steps: () => [S('api', 'you', 'Helm reads the manifests it stored for that revision…'), S('you', 'api', '…and applies them again as a new revision.')] },
  list: { title: 'List installed releases', steps: () => [S('you', 'api', 'Helm reads its release records (Secrets) from the cluster and lists each release with its chart, revision and status.')] },
  ls: { title: 'List installed releases', steps: () => [S('you', 'api', 'Helm reads its release records (Secrets) from the cluster and lists each release with its chart, revision and status.')] },
  status: { title: 'Show the state of a release', args: () => ['The release.'], steps: () => [S('you', 'api', 'Helm prints the release\'s revision, when it was deployed, and the chart\'s notes.')] },
  history: { title: 'List the revisions of a release', args: () => ['The release.'], steps: () => [S('you', 'api', 'Each install, upgrade and rollback is one revision. Any of them can be rolled back to.')] },
  template: { title: 'Print the manifests a chart would produce', args: () => ['Release name.', 'The chart.'], steps: () => [render, S('you', 'you', 'The result is only printed. Nothing is sent to the cluster: a safe way to see what a chart really does.')] },
  repo: { title: 'Manage chart repositories', args: (c) => [{ add: 'Remember a repository under a short name.', update: 'Refresh the list of available charts.', list: 'List known repositories.', remove: 'Forget a repository.' }[c.pos[0]] || 'Repository action.', 'Short name.', 'URL.'], steps: () => [S('you', 'files', 'This only updates Helm\'s local list of chart repositories on your side. Nothing is sent to the cluster.')] },
  search: { title: 'Search for charts', steps: () => [S('you', 'files', 'Helm searches its local list of repositories (or Artifact Hub) for matching charts.')] },
  show: { title: 'Show information about a chart', args: () => ['What to show (values, chart, readme, all).', 'The chart.'], steps: () => [S('files', 'you', 'Helm prints the requested part of the chart. <code>show values</code> lists every setting you can override.')] },
  get: { title: 'Show details of an installed release', args: () => ['What to get (values, manifest, notes, all).', 'The release.'], steps: () => [S('api', 'you', 'Helm reads the stored record of the release and prints the part you asked for.')] },
  create: { title: 'Create the skeleton of a new chart', args: () => ['Name of the chart folder.'], steps: () => [S('you', 'files', 'Helm writes a starter chart: Chart.yaml, values.yaml and a templates/ folder with example manifests.')] },
  lint: { title: 'Check a chart for problems', args: () => ['The chart folder.'], steps: () => [S('files', 'you', 'Helm renders the chart and reports mistakes and bad practices, without contacting the cluster.')] },
  version: { title: 'Show the Helm version', steps: () => [S('you', 'you', 'Prints the version of the helm program.')] },
};

function build(tool, words, spec, key, ctx, parsed, intro) {
  const parts = [...intro, { text: key, kind: 'cmd', note: spec.title }];
  const notes = spec.args?.(ctx) || [];
  for (const p of parsed.parts) {
    if (p.kind === 'arg') p.note = notes[Math.min(p.index, notes.length - 1)] || 'An argument of this command.';
    parts.push(p);
  }
  if (parsed.rest.length) parts.push({ text: `-- ${parsed.rest.join(' ')}`, kind: 'value', note: spec.restNote || 'Passed through as is.' });
  return { tool: 'kube', actors: KUBE_ACTORS, title: spec.title, parts, steps: spec.steps(ctx), key: `${tool} ${key}` };
}

/** Explain a kubectl command (first word: kubectl or its alias k). */
export function explainKubectl(words, lab, manifest) {
  const w = words.slice(1);
  const intro = [{ text: words[0], kind: 'tool', note: 'The Kubernetes command-line program. It talks to the cluster\'s API server.' }];
  const table = flagTable(COMMON);
  // Options such as -n may come before the command.
  const pre = [];
  while (w.length && w[0].startsWith('-')) {
    const spec = table.get(w[0].split('=')[0]);
    const takes = spec?.takesValue && !w[0].includes('=');
    pre.push(...w.splice(0, takes ? 2 : 1));
  }
  const key = w.shift();
  if (!key) return null;
  const spec = C[key];
  if (!spec) {
    return {
      tool: 'kube', actors: KUBE_ACTORS, title: `kubectl ${key}`,
      parts: [...intro, { text: key, kind: 'cmd', note: 'A kubectl command this panel has no detailed explanation for yet.' }],
      steps: [send('a request'), reply(`Run ${code(`kubectl ${key} --help`)} to see what it does and which options it takes.`)],
    };
  }
  const parsed = parseArgs([...pre, ...w], flagTable(spec.flags), { stopAfter: spec.stopAfter });
  return build('kubectl', words, spec, key, { flags: parsed.flags, pos: parsed.pos, rest: parsed.rest, lab, manifest }, parsed, intro);
}

export function explainHelm(words, lab) {
  const w = words.slice(1);
  const intro = [{ text: 'helm', kind: 'tool', note: 'Helm, the package manager for Kubernetes: it installs whole applications from "charts".' }];
  const key = w.shift();
  const spec = H[key];
  if (!spec) return null;
  const parsed = parseArgs(w, flagTable(HELM_FLAGS));
  return build('helm', words, { ...spec, flags: HELM_FLAGS }, key, { flags: parsed.flags, pos: parsed.pos, rest: parsed.rest, lab }, parsed, intro);
}

/** Local files named by -f/--filename/-k in a kubectl command (for a manifest lookup). */
export function manifestFiles(words) {
  const out = [];
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    let v = null;
    if (w === '-f' || w === '--filename') v = words[i + 1];
    else if (w.startsWith('--filename=')) v = w.slice(11);
    else if (/^-f.+/.test(w) && !w.startsWith('--')) v = w.slice(2).replace(/^=/, '');
    if (v && v !== '-' && !/^https?:/.test(v)) out.push(v);
  }
  return out;
}

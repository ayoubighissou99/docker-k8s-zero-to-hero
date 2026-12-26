// What every docker command does, in plain language.
// Each entry: { title, flags, stopAfter?, args?(ctx) -> notes for positionals,
//               steps(ctx) -> [{ from, to, text }] }
// ctx = { flags, pos, rest, lab }   (lab = live snapshot of the engine)
import { code, flagTable, many, parseArgs } from './parse.js';

export const DOCKER_ACTORS = [
  { id: 'you', label: 'You', icon: 'terminal' },
  { id: 'engine', label: 'Docker engine', icon: 'engine' },
  { id: 'registry', label: 'Registry', icon: 'registry' },
  { id: 'files', label: 'Your files', icon: 'folder' },
  { id: 'images', label: 'Images', icon: 'image' },
  { id: 'containers', label: 'Containers', icon: 'container' },
  { id: 'networks', label: 'Networks', icon: 'network' },
  { id: 'volumes', label: 'Volumes', icon: 'volume' },
];

const S = (from, to, text) => ({ from, to, text });
const ask = (what) => S('you', 'engine', `The <code>docker</code> program is just a remote control: it sends your request (${what}) to the Docker engine, the background service that does the real work.`);
const report = (text) => S('engine', 'you', text);
const list = (names) => names.map(code).join(', ');

// ------------------------------------------------------------------ helpers
const normRef = (ref) => {
  let r = String(ref).replace(/^docker\.io\//, '').replace(/^library\//, '');
  if (!r.includes('@') && !/:[^/]+$/.test(r)) r += ':latest';
  return r;
};
const hasImage = (lab, ref) =>
  !!lab?.images?.some((im) => im.tags.some((t) => normRef(t) === normRef(ref)) || (ref.length >= 4 && im.short.startsWith(ref)));
function registryOf(ref) {
  const first = String(ref).split('/')[0];
  if (ref.includes('/') && (first.includes('.') || first.includes(':') || first === 'localhost')) return `the registry at ${code(first)}`;
  return 'Docker Hub (the default public registry)';
}
const tagOf = (ref) => {
  if (ref.includes('@')) return 'pinned by digest: always exactly these bytes';
  const m = /:([^/]+)$/.exec(ref);
  return m ? `tag ${code(m[1])}` : 'no tag given, so Docker assumes <code>:latest</code>';
};

function publishNote(v) {
  // forms: 80 | 8080:80 | 127.0.0.1:8080:80 | [::1]:8080:80, each optionally followed by /tcp or /udp
  const [spec, proto] = String(v || '').split('/');
  const parts = spec.replace(/^\[([^\]]*)\]/, (_, ip6) => ip6.replace(/:/g, '_')).split(':');
  const cont = parts.pop();
  const host = parts.pop();
  const ip = parts.length ? parts.pop().replace(/_/g, ':') : '';
  if (!/^[\d-]+$/.test(cont || '')) return 'Publish a container port on the lab machine.';
  if (!host) return `Publish container port <b>${cont}</b> on a random free port of the lab machine.`;
  return `Publish a port: traffic arriving on port <b>${host}</b> of the lab machine${ip ? ` (only on address ${code(ip)})` : ''} is forwarded to port <b>${cont}</b> inside the container${proto === 'udp' ? ' (UDP)' : ''}. Without this, the container is unreachable from outside.`;
}
function volumeNote(v) {
  const [src, dest, mode] = String(v || '').split(':');
  const ro = mode?.includes('ro') ? ' Read-only: the container cannot change it.' : '';
  if (!dest) return `Create an anonymous volume and mount it at ${code(src)} inside the container.`;
  if (/^(\/|\.|~|\$)/.test(src)) return `Bind mount: the folder or file ${code(src)} of the lab machine appears inside the container at ${code(dest)}. Both sides see the same files, live.${ro}`;
  return `Mount the volume ${code(src)} at ${code(dest)} inside the container (the volume is created if it does not exist). What is written there outlives the container.${ro}`;
}
function restartNote(v) {
  const kind = String(v).split(':')[0];
  return {
    no: 'Never restart the container automatically (the default).',
    always: 'Always restart the container when it stops, and start it again when the engine starts.',
    'unless-stopped': 'Restart it automatically, except after you stopped it yourself.',
    'on-failure': 'Restart it only when it exits with an error (non-zero exit code).',
  }[kind] || 'Restart policy: what the engine does when the container stops.';
}
function networkNote(v) {
  if (v === 'host') return 'Use the lab machine\'s network directly: no isolation, no port publishing needed.';
  if (v === 'none') return 'No network at all: the container is cut off.';
  if (v === 'bridge') return 'Use the default bridge network (this is also what happens without the option).';
  return `Connect the container to the network ${code(v)}. On a network you created, containers find each other by name.`;
}

const RUN_FLAGS = {
  '-d --detach': 'Detached: run in the background and give the terminal back.',
  '-i --interactive': 'Keep the container\'s input open so you can type into it.',
  '-t --tty': 'Give the container a terminal (colours, prompt, line editing). <code>-it</code> together means "let me work inside it".',
  '--rm': 'Delete the container automatically as soon as it stops.',
  '--name =': (v) => `Name the container ${code(v)} so you can refer to it later (otherwise Docker invents a random name).`,
  '-p --publish =': publishNote,
  '-P --publish-all': 'Publish every port the image declares (EXPOSE) on random free ports.',
  '-e --env =': (v) => `Set the environment variable ${code(String(v).split('=')[0])} inside the container.`,
  '--env-file =': (v) => `Set environment variables from the file ${code(v)}.`,
  '-v --volume =': volumeNote,
  '--mount =': (v) => `Mount storage into the container (long, explicit form of <code>-v</code>): ${code(v)}.`,
  '--tmpfs =': (v) => `Mount an in-memory folder at ${code(v)}: fast, and gone when the container stops.`,
  '--net --network =': networkNote,
  '--network-alias =': (v) => `Extra name (${code(v)}) under which other containers on the network can reach this one.`,
  '--restart =': restartNote,
  '-m --memory =': (v) => `Memory limit: at most ${code(v)}. A container that goes over is killed by the kernel (OOM).`,
  '--memory-swap =': 'Limit for memory plus swap.',
  '--cpus =': (v) => `CPU limit: at most ${code(v)} CPU core(s) worth of time.`,
  '-c --cpu-shares =': 'Relative CPU weight when containers compete for CPU.',
  '--pids-limit =': (v) => `Allow at most ${code(v)} processes inside the container.`,
  '-w --workdir =': (v) => `Start the process in the folder ${code(v)} inside the container.`,
  '-u --user =': (v) => `Run the process as user ${code(v)} instead of the image's default (often root).`,
  '--entrypoint =': (v) => `Replace the image's ENTRYPOINT with ${code(v)}.`,
  '-h --hostname =': (v) => `Set the container's hostname to ${code(v)}.`,
  '-l --label =': (v) => `Attach the label ${code(v)} (metadata you can filter on).`,
  '--read-only': 'Make the container\'s filesystem read-only (only volumes and tmpfs stay writable).',
  '--privileged': 'Give the container almost all the powers of the host. Convenient, and dangerous.',
  '--cap-add =': (v) => `Grant the extra kernel capability ${code(v)}.`,
  '--cap-drop =': (v) => `Remove the kernel capability ${code(v)} (ALL removes every one).`,
  '--security-opt =': (v) => `Security setting: ${code(v)}.`,
  '--pull =': (v) => `When to download the image: ${code(v)} (always, missing or never).`,
  '--platform =': (v) => `Use the image built for ${code(v)}.`,
  '--init': 'Run a tiny init process as PID 1 that forwards signals and cleans up zombie processes.',
  '--health-cmd =': (v) => `Health check: run ${code(v)} regularly to decide whether the container is healthy.`,
  '--health-interval =': 'How often to run the health check.',
  '--health-retries =': 'How many failed checks make the container "unhealthy".',
  '--health-timeout =': 'How long one health check may take.',
  '--health-start-period =': 'Grace period after start during which failed checks do not count.',
  '--no-healthcheck': 'Disable the health check defined in the image.',
  '--add-host =': (v) => `Add ${code(v)} to the container's /etc/hosts.`,
  '--dns =': (v) => `Use ${code(v)} as DNS server inside the container.`,
  '--ip =': (v) => `Give the container the fixed address ${code(v)} on its network.`,
  '--expose =': (v) => `Document that the container listens on port ${code(v)} (does not publish it).`,
  '--pid =': (v) => `Share a process namespace: ${code(v)}.`,
  '--log-driver =': (v) => `Send the container's logs to the ${code(v)} log driver.`,
  '--log-opt =': (v) => `Log driver option: ${code(v)}.`,
  '--stop-signal =': (v) => `Signal used to stop the container: ${code(v)}.`,
  '--stop-timeout =': (v) => `Seconds to wait after the stop signal before killing: ${code(v)}.`,
  '--shm-size =': 'Size of /dev/shm.',
  '--ulimit =': (v) => `Resource limit: ${code(v)}.`,
  '-a --attach =': 'Attach to the given stream (stdin, stdout or stderr).',
  '-q --quiet': 'Do not print the image download progress.',
};

function runSteps(c, verb = 'run') {
  const image = c.pos[0];
  const out = [ask(verb === 'run' ? 'create and start a container' : 'create a container')];
  if (!image) return out;
  const f = c.flags;
  const local = hasImage(c.lab, image);
  out.push(S('engine', 'images', `The engine looks for the image ${code(image)} among the images already stored on this machine.${local ? ' It is there, so nothing needs downloading.' : ''}`));
  if (!local) out.push(S('registry', 'images', `It is not here yet, so the engine downloads it, layer by layer, from ${registryOf(image)}. Next time this image starts instantly.`));
  out.push(S('images', 'containers', `It creates a new container${f.name ? ` named ${code(f.name)}` : ''}: the image's read-only layers plus one thin writable layer on top, inside its own isolated space (own processes, own filesystem, own network address).`));
  const vols = [...many(f.volume), ...many(f.mount)];
  if (vols.length) out.push(S('volumes', 'containers', `Storage is attached: ${vols.map(code).join(', ')}. Data written there lives outside the container's own writable layer.`));
  const ports = many(f.publish);
  const net = f.network;
  if (net || ports.length) {
    out.push(S('networks', 'containers', `${net ? `The container joins the network ${code(net)}` : 'The container joins the default <code>bridge</code> network'} and gets an IP address.${ports.length ? ` Port forwarding is set up: ${ports.map(code).join(', ')} (lab machine → container).` : ''}`));
  }
  if (verb === 'create') {
    out.push(report('The container now exists in the "created" state, but nothing is running yet. <code>docker start</code> will start it.'));
    return out;
  }
  const cmd = c.rest.join(' ');
  out.push(S('engine', 'containers', `It starts the container's main process${cmd ? `: ${code(cmd)}` : ' (the default command stored in the image)'}. A container lives exactly as long as this process.`));
  if (f.detach) out.push(report('Because of <code>-d</code>, the container keeps running in the background. You get its ID and your prompt back.'));
  else if (f.interactive && f.tty) out.push(S('containers', 'you', 'Because of <code>-it</code>, your keyboard and screen are now connected to that process: you are "inside" the container until it exits (type <code>exit</code>).'));
  else out.push(S('containers', 'you', 'Your terminal is attached: whatever the process prints appears here. When the process ends, the container stops.'));
  if (f.rm) out.push(S('engine', 'containers', 'When the container stops, it is deleted automatically (<code>--rm</code>).'));
  return out;
}

const LIST_FLAGS = {
  '-q --quiet': 'Print only the IDs (handy to feed into another command).',
  '-f --filter =': (v) => `Show only what matches the filter ${code(v)}.`,
  '--format =': 'Choose exactly which columns to print, with a Go template.',
  '--no-trunc': 'Do not shorten long values.',
};
const who = (c, what = 'container') => (c.pos.length ? `${what}${c.pos.length > 1 ? 's' : ''} ${list(c.pos)}` : `the ${what}`);

const C = {
  run: {
    title: 'Create a new container from an image and start it',
    flags: RUN_FLAGS,
    stopAfter: 1,
    args: (c) => [`The image to start the container from (${tagOf(c.pos[0])}).`],
    restNote: 'The command to run inside the container, instead of the image\'s default.',
    steps: (c) => runSteps(c, 'run'),
  },
  create: {
    title: 'Create a container without starting it',
    flags: RUN_FLAGS,
    stopAfter: 1,
    args: (c) => [`The image to create the container from (${tagOf(c.pos[0])}).`],
    restNote: 'The command the container will run once started.',
    steps: (c) => runSteps(c, 'create'),
  },
  ps: {
    title: 'List containers',
    flags: {
      ...LIST_FLAGS,
      '-a --all': 'Include stopped containers too (by default only running ones are listed).',
      '-s --size': 'Also show how much disk each container\'s writable layer uses.',
      '-n --last =': (v) => `Show the ${code(v)} most recently created containers.`,
      '-l --latest': 'Show only the most recently created container.',
    },
    steps: (c) => [
      ask('list containers'),
      S('engine', 'containers', `The engine reads its list of containers${c.flags.all ? ', including the stopped ones' : ': only the running ones, because <code>-a</code> was not given'}.`),
      report('It prints one line per container: ID, image, command, age, status, published ports and name. Nothing is changed.'),
    ],
  },
  stop: {
    title: 'Stop running containers gracefully',
    flags: {
      '-t --time --timeout =': (v) => `Wait up to ${code(v)} seconds before forcing the container to stop (default 10).`,
      '-s --signal =': (v) => `Send ${code(v)} instead of the default stop signal.`,
    },
    args: () => ['A container to stop (name or ID).'],
    steps: (c) => [
      ask(`stop ${who(c)}`),
      S('engine', 'containers', 'The engine sends the main process a polite "please shut down" signal (SIGTERM) and waits for it to finish its work.'),
      S('engine', 'containers', `If the process is still alive after ${c.flags.timeout ? code(c.flags.timeout) : '10'} seconds, it is killed (SIGKILL).`),
      report('The container is now stopped, not deleted: its files and name are kept, and <code>docker start</code> brings it back.'),
    ],
  },
  start: {
    title: 'Start stopped containers again',
    flags: { '-a --attach': 'Attach your terminal to the container\'s output.', '-i --interactive': 'Attach your keyboard as well.' },
    args: () => ['A container to start (name or ID).'],
    steps: (c) => [
      ask(`start ${who(c)}`),
      S('engine', 'containers', 'The engine starts the container\'s main process again, with the same settings (ports, volumes, environment) and the same writable layer it had before.'),
      report('The container is running again. Files it wrote before stopping are still there.'),
    ],
  },
  restart: {
    title: 'Stop, then start containers',
    flags: { '-t --time --timeout =': 'Seconds to wait for a graceful stop.', '-s --signal =': 'Signal used to stop.' },
    args: () => ['A container to restart.'],
    steps: (c) => [
      ask(`restart ${who(c)}`),
      S('engine', 'containers', 'The engine stops the main process (politely first, forcefully after the timeout)…'),
      S('engine', 'containers', '…then starts it again in the same container. It is the same container, not a new one: its files are kept.'),
    ],
  },
  kill: {
    title: 'Force containers to stop immediately',
    flags: { '-s --signal =': (v) => `Send the signal ${code(v)} instead of SIGKILL.` },
    args: () => ['A container to kill.'],
    steps: (c) => [
      ask(`kill ${who(c)}`),
      S('engine', 'containers', `The engine sends ${c.flags.signal ? code(c.flags.signal) : 'SIGKILL'} to the main process: no time to clean up, it stops at once. Prefer <code>docker stop</code> unless the container is stuck.`),
    ],
  },
  rm: {
    title: 'Delete containers',
    flags: {
      '-f --force': 'Delete even if the container is running (it is killed first).',
      '-v --volumes': 'Also delete the anonymous volumes that belonged to the container.',
      '-l --link': 'Remove a legacy link, not the container.',
    },
    args: () => ['A container to delete (name or ID).'],
    steps: (c) => [
      ask(`delete ${who(c)}`),
      ...(c.flags.force ? [S('engine', 'containers', 'With <code>-f</code>, a running container is killed first.')] : []),
      S('engine', 'containers', 'The engine deletes the container and its writable layer. Anything it wrote inside itself (outside a volume) is gone for good.'),
      report('The image it came from is untouched, and so are named volumes: you can create a fresh container from the image at any time.'),
    ],
  },
  logs: {
    title: 'Show what a container has printed',
    flags: {
      '-f --follow': 'Keep following: new lines appear as they are written (Ctrl+C to stop watching).',
      '-n --tail =': (v) => `Show only the last ${code(v)} lines.`,
      '-t --timestamps': 'Prefix each line with the time it was written.',
      '--since =': (v) => `Only lines newer than ${code(v)}.`,
      '--until =': (v) => `Only lines older than ${code(v)}.`,
      '--details': 'Show extra attributes attached to the logs.',
    },
    args: () => ['The container whose output you want to see.'],
    steps: (c) => [
      ask('show a container\'s logs'),
      S('engine', 'containers', 'The engine has been saving everything the container\'s main process wrote to its standard output and error. It reads that record.'),
      report(c.flags.follow ? 'It prints the saved output and then streams new lines live until you press Ctrl+C. The container keeps running.' : 'It prints the saved output. This works for stopped containers too, which is how you find out why one crashed.'),
    ],
  },
  exec: {
    title: 'Run an extra command inside a running container',
    flags: {
      '-i --interactive': 'Keep input open so you can type.',
      '-t --tty': 'Give the command a terminal. <code>-it</code> = interactive session.',
      '-d --detach': 'Run the command in the background.',
      '-e --env =': (v) => `Set the variable ${code(String(v).split('=')[0])} for this command only.`,
      '-u --user =': (v) => `Run the command as user ${code(v)}.`,
      '-w --workdir =': (v) => `Run the command from the folder ${code(v)}.`,
      '--privileged': 'Give the command extended privileges.',
    },
    stopAfter: 1,
    args: () => ['The running container to enter.'],
    restNote: 'The command to run inside that container.',
    steps: (c) => [
      ask('run a command in a container'),
      S('engine', 'containers', `The engine starts an additional process${c.rest.length ? ` (${code(c.rest.join(' '))})` : ''} inside the container ${code(c.pos[0] || '')}. It sees the same files, network and processes as the container's main process.`),
      c.flags.interactive && c.flags.tty
        ? S('containers', 'you', 'Your terminal is connected to it. When you <code>exit</code>, only this extra process ends: the container keeps running.')
        : S('containers', 'you', 'Its output comes back to your terminal. No new container is created, and the main process is not disturbed.'),
    ],
  },
  attach: {
    title: 'Connect your terminal to a running container\'s main process',
    flags: { '--no-stdin': 'Do not attach your keyboard.', '--sig-proxy =': 'Whether signals such as Ctrl+C are passed to the process.' },
    args: () => ['The container to attach to.'],
    steps: () => [ask('attach to a container'), S('containers', 'you', 'Your terminal is wired to the main process itself (unlike <code>exec</code>, which starts a new one). Careful: Ctrl+C here usually stops the container.')],
  },
  inspect: {
    title: 'Show every detail of an object as JSON',
    flags: {
      '-f --format =': 'Print only the part you ask for, using a Go template (e.g. <code>{{.State.Status}}</code>).',
      '--type =': (v) => `Look only among objects of type ${code(v)}.`,
      '-s --size': 'Include size information.',
    },
    args: () => ['The container, image, network or volume to inspect.'],
    steps: (c) => [
      ask('describe an object'),
      S('engine', 'you', `The engine returns everything it knows about ${list(c.pos)}: configuration, state, network addresses, mounts and more${c.flags.format ? ', and the template picks out the part you asked for' : ', as one big JSON document'}. Read-only: nothing changes.`),
    ],
  },
  stats: {
    title: 'Show live CPU, memory and network use of containers',
    flags: { '--no-stream': 'Print one snapshot and exit instead of refreshing.', '-a --all': 'Include stopped containers.', '--format =': 'Choose the columns.', '--no-trunc': 'Do not shorten values.' },
    steps: () => [
      ask('show resource usage'),
      S('engine', 'containers', 'The engine reads the counters the Linux kernel keeps for each container (its "cgroup"): CPU time, memory, network and disk traffic.'),
      report('The table refreshes every second until you press Ctrl+C.'),
    ],
  },
  top: {
    title: 'List the processes running inside a container',
    flags: {},
    args: () => ['The container to look into.'],
    steps: () => [ask('list a container\'s processes'), S('engine', 'containers', 'The engine lists the processes that belong to that container. A healthy container usually runs just one main process and maybe a few helpers.')],
  },
  cp: {
    title: 'Copy files between a container and the lab machine',
    flags: { '-a --archive': 'Keep ownership information.', '-L --follow-link': 'Follow symbolic links.', '-q --quiet': 'No progress output.' },
    args: (c) => [
      c.pos[0]?.includes(':') ? 'Source: a path inside a container (<code>container:path</code>).' : 'Source: a path on the lab machine.',
      c.pos[1]?.includes(':') ? 'Destination: a path inside a container (<code>container:path</code>).' : 'Destination: a path on the lab machine.',
    ],
    steps: (c) => [
      ask('copy files'),
      c.pos[0]?.includes(':')
        ? S('containers', 'files', 'The engine reads the files from the container\'s filesystem and writes them to your folder. It works even if the container is stopped.')
        : S('files', 'containers', 'The engine copies your files into the container\'s writable layer. They disappear with the container unless the destination is a volume.'),
    ],
  },
  pause: {
    title: 'Freeze all processes in a container',
    flags: {},
    args: () => ['The container to pause.'],
    steps: () => [ask('pause a container'), S('engine', 'containers', 'The kernel freezes every process of the container in place. They keep their memory but get no CPU until you <code>docker unpause</code>.')],
  },
  unpause: {
    title: 'Resume a paused container',
    flags: {},
    args: () => ['The container to resume.'],
    steps: () => [ask('resume a container'), S('engine', 'containers', 'The frozen processes continue exactly where they stopped.')],
  },
  rename: {
    title: 'Give a container a new name',
    flags: {},
    args: () => ['Current name.', 'New name.'],
    steps: () => [ask('rename a container'), S('engine', 'containers', 'Only the name changes. The container itself, its ID and its data stay the same.')],
  },
  update: {
    title: 'Change the limits of an existing container',
    flags: { '-m --memory =': (v) => `New memory limit: ${code(v)}.`, '--cpus =': (v) => `New CPU limit: ${code(v)}.`, '--restart =': restartNote, '--memory-swap =': 'New memory+swap limit.', '--pids-limit =': 'New process limit.' },
    args: () => ['The container to update.'],
    steps: () => [ask('update a container'), S('engine', 'containers', 'The engine changes the container\'s resource limits or restart policy in place, without recreating it.')],
  },
  wait: {
    title: 'Wait until a container stops, then print its exit code',
    flags: {},
    args: () => ['The container to wait for.'],
    steps: () => [ask('wait for a container'), S('containers', 'you', 'The command blocks until the container\'s main process ends, then prints its exit code (0 means success).')],
  },
  port: {
    title: 'Show which ports of a container are published',
    flags: {},
    args: () => ['The container.'],
    steps: () => [ask('show port mappings'), S('networks', 'you', 'The engine prints the forwarding rules: container port → address and port on the lab machine.')],
  },
  diff: {
    title: 'List files a container changed compared to its image',
    flags: {},
    args: () => ['The container.'],
    steps: () => [ask('compare a container with its image'), S('containers', 'you', 'The engine compares the container\'s writable layer with the image underneath. A = added, C = changed, D = deleted.')],
  },
  commit: {
    title: 'Save a container\'s current files as a new image',
    flags: { '-m --message =': 'A note describing the change.', '-a --author =': 'Who made it.', '-c --change =': 'Apply a Dockerfile instruction to the new image.', '-p --pause =': 'Pause the container while saving.' },
    args: () => ['The container to snapshot.', 'Name (and tag) for the new image.'],
    steps: () => [
      ask('turn a container into an image'),
      S('containers', 'images', 'The engine takes the container\'s writable layer and stores it as a new read-only layer on top of the original image.'),
      report('Handy for experiments, but nobody can see how the image was made. For real work, write a Dockerfile instead.'),
    ],
  },
  pull: {
    title: 'Download an image from a registry',
    flags: { '-a --all-tags': 'Download every tag of the repository.', '--platform =': (v) => `Download the variant built for ${code(v)}.`, '-q --quiet': 'Less output.' },
    args: (c) => [`The image to download (${tagOf(c.pos[0] || '')}).`],
    steps: (c) => {
      const image = c.pos[0] || 'the image';
      return [
        ask('download an image'),
        S('engine', 'registry', `The engine asks ${registryOf(image)} for the "manifest" of ${code(image)}: the list of layers that make up the image.`),
        S('registry', 'images', 'It downloads only the layers it does not have yet (layers are shared between images), checks each one against its fingerprint (digest) and unpacks it.'),
        report('The image is now stored on this machine. No container was created: an image is only a template.'),
      ];
    },
  },
  push: {
    title: 'Upload an image to a registry',
    flags: { '-a --all-tags': 'Upload every tag of the repository.', '-q --quiet': 'Less output.' },
    args: () => ['The image to upload. Its name decides where it goes: <code>registry/account/name:tag</code>.'],
    steps: (c) => [
      ask('upload an image'),
      S('images', 'registry', `The engine uploads to ${registryOf(c.pos[0] || '')} the layers the registry does not already have, then the manifest that ties them together under this tag.`),
      report('Anyone with access to that repository can now <code>docker pull</code> exactly this image.'),
    ],
  },
  images: {
    title: 'List the images stored on this machine',
    flags: { ...LIST_FLAGS, '-a --all': 'Also show intermediate images.', '--digests': 'Show each image\'s digest (content fingerprint).' },
    steps: () => [
      ask('list images'),
      S('engine', 'images', 'The engine reads its local image store.'),
      report('One line per image: repository, tag, ID, age and size. Sizes overlap: images that share layers store them only once.'),
    ],
  },
  rmi: {
    title: 'Delete images from this machine',
    flags: { '-f --force': 'Remove even if several tags or stopped containers refer to it.', '--no-prune': 'Keep untagged parent layers.' },
    args: () => ['An image to delete (name:tag or ID).'],
    steps: (c) => [
      ask(`delete ${who(c, 'image')}`),
      S('engine', 'images', 'The engine removes that name (tag). If no other tag points at the same image and no container uses it, its layers are deleted from disk too.'),
      report('An image that a container still uses cannot be removed: delete the container first.'),
    ],
  },
  tag: {
    title: 'Give an image an additional name',
    flags: {},
    args: () => ['The existing image.', 'The new name (and tag) that should point to it.'],
    steps: (c) => [
      ask('tag an image'),
      S('engine', 'images', `The engine adds the name ${code(c.pos[1] || '')} as another label on the same image. Nothing is copied: both names share one ID and the same layers.`),
    ],
  },
  build: {
    title: 'Build an image from a Dockerfile',
    flags: {
      '-t --tag =': (v) => `Name the resulting image ${code(v)}.`,
      '-f --file =': (v) => `Use ${code(v)} as the Dockerfile (default: <code>Dockerfile</code> in the context folder).`,
      '--build-arg =': (v) => `Set the build-time variable ${code(String(v).split('=')[0])} (ARG).`,
      '--no-cache': 'Ignore the layer cache: run every instruction again.',
      '--target =': (v) => `Stop at the stage named ${code(v)} of a multi-stage Dockerfile.`,
      '--platform =': (v) => `Build for ${code(v)}.`,
      '--pull': 'Always check the registry for a newer base image.',
      '--progress =': 'How to display the build output (plain shows every line).',
      '-q --quiet': 'Print only the final image ID.',
      '--secret =': 'Give the build a secret without storing it in the image.',
      '--ssh =': 'Give the build access to your SSH agent.',
      '--label =': 'Add metadata to the image.',
      '--network =': 'Network used by RUN instructions.',
      '--push': 'Upload the result to its registry when done.',
      '--load': 'Load the result into the local image store.',
      '--cache-from =': 'Use this as an extra cache source.',
      '--cache-to =': 'Export the build cache.',
      '-o --output =': 'Where to send the build result.',
      '--provenance =': 'Attach provenance information.',
      '--sbom =': 'Attach a software bill of materials.',
    },
    args: (c) => [`The build context: the folder (${code(c.pos[0] || '.')}) whose files the build may COPY into the image.`],
    steps: (c) => [
      S('files', 'engine', `The CLI sends the build context (the folder ${code(c.pos[0] || '.')}, minus what <code>.dockerignore</code> excludes) to the engine's builder.`),
      S('registry', 'images', 'The builder reads the Dockerfile from the top. <code>FROM</code> names the base image, which is downloaded if it is not here yet.'),
      S('engine', 'images', `Each following instruction (RUN, COPY…) produces one new layer on top of the previous ones.${c.flags['no-cache'] ? ' With <code>--no-cache</code>, every instruction is executed again.' : ' If an instruction and its inputs have not changed since the last build, its layer is taken from the cache instead (this is why rebuilds are fast).'}`),
      report(`The stack of layers is saved as an image${c.flags.tag ? ` named ${list(many(c.flags.tag))}` : ' (without a name: add <code>-t name</code> to tag it)'}. It appears among your images.`),
    ],
  },
  history: {
    title: 'Show the layers of an image and how each was made',
    flags: { '--no-trunc': 'Show the full instructions.', '-H --human =': 'Human-readable sizes.', '-q --quiet': 'Only IDs.', '--format =': 'Choose the columns.' },
    args: () => ['The image.'],
    steps: () => [ask('show an image\'s history'), S('images', 'you', 'The engine lists the image\'s layers from newest to oldest, with the Dockerfile instruction that created each one and its size. 0 B lines only changed settings (like CMD or ENV).')],
  },
  save: {
    title: 'Write images to a tar archive',
    flags: { '-o --output =': (v) => `Write the archive to ${code(v)}.` },
    args: () => ['An image to export.'],
    steps: () => [ask('export an image'), S('images', 'files', 'The engine packs the image\'s layers and metadata into one tar file you can copy to another machine (no registry needed).')],
  },
  load: {
    title: 'Load images from a tar archive',
    flags: { '-i --input =': (v) => `Read the archive ${code(v)}.`, '-q --quiet': 'Less output.' },
    steps: () => [ask('import an image'), S('files', 'images', 'The engine unpacks the archive and adds the images it contains to the local image store.')],
  },
  login: {
    title: 'Sign in to a registry',
    flags: { '-u --username =': 'Your user name.', '-p --password =': 'Your password (visible in history: prefer --password-stdin).', '--password-stdin': 'Read the password from standard input.' },
    args: () => ['The registry to sign in to (default: Docker Hub).'],
    steps: () => [ask('sign in'), S('engine', 'registry', 'Your credentials are checked with the registry and remembered locally, so later <code>pull</code> and <code>push</code> commands are allowed to reach private repositories.')],
  },
  logout: { title: 'Sign out of a registry', flags: {}, steps: () => [ask('sign out'), report('The saved credentials for that registry are removed from this machine.')] },
  search: {
    title: 'Search Docker Hub for images',
    flags: { '--limit =': 'Maximum number of results.', '-f --filter =': 'Filter the results.', '--no-trunc': 'Full descriptions.' },
    args: () => ['What to search for.'],
    steps: () => [ask('search for images'), S('engine', 'registry', 'The engine queries Docker Hub and prints matching repositories. "OFFICIAL" images are curated and a good default choice.')],
  },
  version: { title: 'Show the versions of the client and the engine', flags: { '-f --format =': 'Choose what to print.' }, steps: () => [ask('report versions'), report('You get two blocks: Client (the <code>docker</code> program you typed) and Server (the engine). Seeing both proves they can talk to each other.')] },
  info: { title: 'Show a summary of the engine', flags: { '-f --format =': 'Choose what to print.' }, steps: () => [ask('describe itself'), report('The engine reports how many containers and images it holds, its storage driver, CPU and memory, and more.')] },
  events: { title: 'Watch what the engine does, live', flags: { '-f --filter =': 'Only matching events.', '--since =': 'Start from this time.', '--until =': 'Stop at this time.' }, steps: () => [ask('stream events'), report('Every action (create, start, die, pull…) is printed as it happens. The picture on this panel is driven by the very same stream.')] },

  'container prune': { title: 'Delete all stopped containers', flags: { '-f --force': 'Do not ask for confirmation.', '--filter =': 'Only matching containers.' }, steps: () => [ask('clean up containers'), S('engine', 'containers', 'Every stopped container is deleted along with its writable layer. Running containers, images and volumes are not touched.')] },
  'image prune': { title: 'Delete unused images', flags: { '-a --all': 'Delete every image not used by a container, not only untagged ones.', '-f --force': 'Do not ask for confirmation.', '--filter =': 'Only matching images.' }, steps: (c) => [ask('clean up images'), S('engine', 'images', c.flags.all ? 'Every image that no container uses is deleted.' : 'Dangling images (layers left without a name, usually after rebuilding) are deleted. Add <code>-a</code> to also remove unused tagged images.')] },
  'builder prune': { title: 'Delete the build cache', flags: { '-a --all': 'Remove all cache, not only dangling.', '-f --force': 'Do not ask.' }, steps: () => [ask('clean the build cache'), S('engine', 'images', 'Cached build layers are deleted. The next build of each image starts from scratch.')] },
  'system prune': {
    title: 'Delete everything that is not in use',
    flags: { '-a --all': 'Also delete all unused images, not just dangling ones.', '--volumes': 'Also delete unused volumes (data loss!).', '-f --force': 'Do not ask for confirmation.', '--filter =': 'Only matching objects.' },
    steps: (c) => [
      ask('clean up'),
      S('engine', 'containers', 'Stopped containers are deleted.'),
      S('engine', 'networks', 'Networks that no container uses are deleted.'),
      S('engine', 'images', `${c.flags.all ? 'All images without a container' : 'Dangling (unnamed) images'} and the build cache are deleted.`),
      ...(c.flags.volumes ? [S('engine', 'volumes', 'With <code>--volumes</code>, unused anonymous volumes are deleted too. Data in them cannot be recovered.')] : []),
    ],
  },
  'system df': { title: 'Show how much disk Docker uses', flags: { '-v --verbose': 'Break it down per image, container and volume.' }, steps: () => [ask('report disk usage'), report('The engine adds up the space used by images, containers, volumes and build cache, and how much of it could be reclaimed.')] },

  'volume create': {
    title: 'Create a volume',
    flags: { '-d --driver =': 'Storage driver (default: local).', '--label =': 'Attach metadata.', '-o --opt =': 'Driver option.' },
    args: () => ['Name of the new volume (random if omitted).'],
    steps: (c) => [ask('create a volume'), S('engine', 'volumes', `The engine creates an empty storage area${c.pos[0] ? ` named ${code(c.pos[0])}` : ''} that it manages itself, outside of any container. Containers can mount it; deleting them does not delete it.`)],
  },
  'volume ls': { title: 'List volumes', flags: LIST_FLAGS, steps: () => [ask('list volumes'), S('engine', 'volumes', 'The engine lists every volume it manages, used or not.')] },
  'volume inspect': { title: 'Show the details of a volume', flags: { '-f --format =': 'Pick a field.' }, args: () => ['The volume.'], steps: () => [ask('describe a volume'), S('volumes', 'you', 'You see where the data really lives on disk (Mountpoint), the driver and the labels.')] },
  'volume rm': { title: 'Delete volumes', flags: { '-f --force': 'Force removal.' }, args: () => ['A volume to delete.'], steps: () => [ask('delete a volume'), S('engine', 'volumes', 'The volume and all the data in it are deleted permanently. The engine refuses while a container (even a stopped one) still uses it.')] },
  'volume prune': { title: 'Delete unused volumes', flags: { '-a --all': 'Include named volumes, not only anonymous ones.', '-f --force': 'Do not ask.', '--filter =': 'Only matching volumes.' }, steps: () => [ask('clean up volumes'), S('engine', 'volumes', 'Volumes that no container references are deleted, with their data.')] },

  'network create': {
    title: 'Create a network',
    flags: {
      '-d --driver =': (v) => `Network type: ${code(v)} (bridge = private network on this machine).`,
      '--subnet =': (v) => `Address range for the network: ${code(v)}.`,
      '--gateway =': 'Address of the network\'s gateway.',
      '--ip-range =': 'Range to hand out container addresses from.',
      '--internal': 'No access to the outside world.',
      '--attachable': 'Allow standalone containers to attach.',
      '--label =': 'Attach metadata.',
      '--ipv6': 'Enable IPv6.',
      '-o --opt =': 'Driver option.',
    },
    args: () => ['Name of the new network.'],
    steps: (c) => [
      ask('create a network'),
      S('engine', 'networks', `The engine creates a private virtual network${c.pos[0] ? ` named ${code(c.pos[0])}` : ''} with its own address range. Containers attached to it can reach each other by name (Docker runs a small DNS server for it), and are isolated from containers on other networks.`),
    ],
  },
  'network ls': { title: 'List networks', flags: LIST_FLAGS, steps: () => [ask('list networks'), S('engine', 'networks', 'Besides the ones you created, three always exist: <code>bridge</code> (the default), <code>host</code> and <code>none</code>.')] },
  'network inspect': { title: 'Show the details of a network', flags: { '-f --format =': 'Pick a field.', '-v --verbose': 'More detail.' }, args: () => ['The network.'], steps: () => [ask('describe a network'), S('networks', 'you', 'You see its address range and, under "Containers", who is connected and with which IP address.')] },
  'network rm': { title: 'Delete networks', flags: { '-f --force': 'Do not fail if it does not exist.' }, args: () => ['A network to delete.'], steps: () => [ask('delete a network'), S('engine', 'networks', 'The network is removed. The engine refuses while containers are still connected to it.')] },
  'network connect': {
    title: 'Attach a running container to a network',
    flags: { '--alias =': (v) => `Extra DNS name (${code(v)}) for the container on this network.`, '--ip =': 'Fixed IP address on this network.' },
    args: () => ['The network.', 'The container to attach.'],
    steps: (c) => [ask('connect a container'), S('networks', 'containers', `The container ${code(c.pos[1] || '')} gets an additional network interface and IP address on ${code(c.pos[0] || '')}. A container can be on several networks at once.`)],
  },
  'network disconnect': { title: 'Detach a container from a network', flags: { '-f --force': 'Force.' }, args: () => ['The network.', 'The container to detach.'], steps: () => [ask('disconnect a container'), S('networks', 'containers', 'The container loses its interface on that network and can no longer reach, or be reached by, the containers on it.')] },
  'network prune': { title: 'Delete unused networks', flags: { '-f --force': 'Do not ask.', '--filter =': 'Only matching networks.' }, steps: () => [ask('clean up networks'), S('engine', 'networks', 'Every network without a connected container is removed (never the three built-in ones).')] },
};

// ------------------------------------------------------------------ compose
const COMPOSE_GLOBAL = {
  '-f --file =': (v) => `Use the Compose file ${code(v)} instead of the default <code>compose.yaml</code>.`,
  '-p --project-name =': (v) => `Project name ${code(v)}: the prefix for the containers, networks and volumes it creates.`,
  '--profile =': (v) => `Also include services of the profile ${code(v)}.`,
  '--env-file =': 'Read variables from this file.',
  '--project-directory =': 'Folder to treat as the project root.',
};
const composeRead = S('files', 'engine', 'Compose reads <code>compose.yaml</code> in this folder: your written description of the whole application (its services, networks and volumes).');
const X = {
  up: {
    title: 'Create and start the whole application described in compose.yaml',
    flags: {
      '-d --detach': 'Run everything in the background.',
      '--build': 'Rebuild images before starting.',
      '--scale =': (v) => `Run several copies of a service: ${code(v)}.`,
      '--force-recreate': 'Recreate containers even if nothing changed.',
      '--no-deps': 'Do not start the services this one depends on.',
      '--remove-orphans': 'Delete containers of services no longer in the file.',
      '--wait': 'Wait until services are running and healthy.',
      '--pull =': 'When to pull images.',
      '--no-build': 'Never build, even if an image is missing.',
      '-V --renew-anon-volumes': 'Recreate anonymous volumes.',
    },
    args: () => ['Only this service (and what it depends on).'],
    steps: (c) => [
      composeRead,
      S('engine', 'networks', 'It creates a private network for the project, so the services can call each other by service name.'),
      S('engine', 'volumes', 'It creates the named volumes the file declares (kept if they already exist, with their data).'),
      S('registry', 'images', 'It pulls the images the services use, or builds them when the service has a <code>build:</code> section.'),
      S('images', 'containers', 'It creates and starts one container per service, in dependency order (<code>depends_on</code>). Containers whose configuration did not change are left alone.'),
      c.flags.detach ? report('Everything runs in the background. <code>docker compose ps</code> and <code>logs</code> show how it is doing.') : S('containers', 'you', 'The logs of all services stream here, each line prefixed with its service. Ctrl+C stops the application.'),
    ],
  },
  down: {
    title: 'Stop and remove the application',
    flags: { '-v --volumes': 'Also delete the project\'s named volumes (data loss!).', '--rmi =': 'Also delete images (all or local).', '--remove-orphans': 'Also remove containers of services no longer in the file.', '-t --timeout =': 'Seconds to wait for a graceful stop.' },
    steps: (c) => [
      composeRead,
      S('engine', 'containers', 'It stops the project\'s containers and deletes them.'),
      S('engine', 'networks', 'It deletes the project\'s network.'),
      c.flags.volumes ? S('engine', 'volumes', 'With <code>-v</code>, the named volumes are deleted too, and the data in them is lost.') : S('engine', 'volumes', 'Named volumes are kept, so your data is still there at the next <code>up</code>.'),
    ],
  },
  ps: { title: 'List the containers of this Compose project', flags: { '-a --all': 'Include stopped ones.', '-q --quiet': 'Only IDs.', '--format =': 'Output format.', '--services': 'Only service names.' }, steps: () => [composeRead, S('engine', 'containers', 'It lists only the containers that belong to this project, with their state and published ports.')] },
  logs: { title: 'Show the logs of the project\'s services', flags: { '-f --follow': 'Keep following.', '--tail =': 'Only the last N lines.', '-t --timestamps': 'Show times.', '--since =': 'Only newer lines.', '--no-log-prefix': 'Hide the service prefix.' }, args: () => ['Only this service.'], steps: () => [composeRead, S('containers', 'you', 'The output of every service is merged into one stream, each line labelled with the service it came from.')] },
  build: { title: 'Build the images of the project', flags: { '--no-cache': 'Ignore the build cache.', '--pull': 'Refresh base images.', '--build-arg =': 'Build-time variable.', '-q --quiet': 'Less output.' }, args: () => ['Only this service.'], steps: () => [composeRead, S('engine', 'images', 'For each service with a <code>build:</code> section, it builds the image from that folder\'s Dockerfile.')] },
  exec: { title: 'Run a command in a running service container', flags: { '-d --detach': 'In the background.', '-e --env =': 'Set a variable.', '-u --user =': 'Run as this user.', '-w --workdir =': 'Working folder.', '-T --no-TTY': 'No terminal.', '--index =': 'Which copy of the service.' }, stopAfter: 1, args: () => ['The service to enter.'], restNote: 'The command to run.', steps: (c) => [composeRead, S('engine', 'containers', `It starts an extra process inside the running container of the service ${code(c.pos[0] || '')} (like <code>docker exec</code>, but you name the service, not the container).`)] },
  run: { title: 'Run a one-off command in a new container of a service', flags: { '--rm': 'Delete the container afterwards.', '-d --detach': 'In the background.', '-e --env =': 'Set a variable.', '--no-deps': 'Do not start dependencies.', '-p --publish =': publishNote, '-u --user =': 'Run as this user.', '-v --volume =': volumeNote, '-w --workdir =': 'Working folder.', '--entrypoint =': 'Override the entrypoint.', '-T --no-TTY': 'No terminal.' }, stopAfter: 1, args: () => ['The service whose configuration to use.'], restNote: 'The one-off command.', steps: () => [composeRead, S('images', 'containers', 'It creates a brand-new container with that service\'s configuration and runs your command in it. Useful for tasks such as database migrations.')] },
  stop: { title: 'Stop the services without removing them', flags: { '-t --timeout =': 'Seconds to wait.' }, args: () => ['Only this service.'], steps: () => [composeRead, S('engine', 'containers', 'The containers are stopped but kept, so <code>docker compose start</code> resumes them quickly.')] },
  start: { title: 'Start existing service containers', flags: {}, args: () => ['Only this service.'], steps: () => [composeRead, S('engine', 'containers', 'The stopped containers of the project are started again.')] },
  restart: { title: 'Restart service containers', flags: { '-t --timeout =': 'Seconds to wait.' }, args: () => ['Only this service.'], steps: () => [composeRead, S('engine', 'containers', 'The containers are stopped and started again. Changes in compose.yaml are NOT applied: use <code>up</code> for that.')] },
  pull: { title: 'Download the images of the project', flags: { '-q --quiet': 'Less output.', '--ignore-pull-failures': 'Continue on errors.' }, args: () => ['Only this service.'], steps: () => [composeRead, S('registry', 'images', 'It downloads the image of every service, without starting anything.')] },
  config: { title: 'Show the final configuration Compose will use', flags: { '--services': 'Only list service names.', '--volumes': 'Only list volumes.', '-q --quiet': 'Only validate.', '--format =': 'yaml or json.' }, steps: () => [composeRead, report('It prints the file after merging overrides and filling in variables. Ideal to check for mistakes: nothing is started.')] },
  top: { title: 'Show the processes of each service', flags: {}, steps: () => [composeRead, S('engine', 'containers', 'It lists the processes running in every container of the project.')] },
  images: { title: 'List images used by the project', flags: { '-q --quiet': 'Only IDs.' }, steps: () => [composeRead, S('engine', 'images', 'It lists the images behind the project\'s containers.')] },
  kill: { title: 'Force-stop service containers', flags: { '-s --signal =': 'Signal to send.' }, steps: () => [composeRead, S('engine', 'containers', 'The containers\' main processes are killed immediately.')] },
  rm: { title: 'Remove stopped service containers', flags: { '-f --force': 'Do not ask.', '-s --stop': 'Stop them first.', '-v --volumes': 'Remove anonymous volumes.' }, steps: () => [composeRead, S('engine', 'containers', 'Stopped containers of the project are deleted.')] },
  scale: { title: 'Change how many copies of a service run', flags: { '--no-deps': 'Do not start dependencies.' }, args: () => ['service=number'], steps: (c) => [composeRead, S('images', 'containers', `Compose adds or removes containers until the service count matches ${list(c.pos)}.`)] },
  watch: { title: 'Rebuild or sync services when files change', flags: { '--no-up': 'Do not start services first.' }, steps: () => [composeRead, S('files', 'containers', 'Compose watches your source folders and updates the running services when you save a file.')] },
};
for (const [k, v] of Object.entries(X)) C[`compose ${k}`] = { ...v, flags: { ...COMPOSE_GLOBAL, ...v.flags } };

const GROUPS = {
  container: { ls: 'ps', list: 'ps', remove: 'rm' },
  image: { ls: 'images', list: 'images', rm: 'rmi', remove: 'rmi' },
};
const DIRECT = new Set(['container', 'image']);
const ALIASES = { 'network list': 'network ls', 'volume list': 'volume ls', 'network remove': 'network rm', 'volume remove': 'volume rm', 'buildx build': 'build', 'builder build': 'build', 'image build': 'build' };

/** Explain a docker command given as words (first word: docker or docker-compose). */
export function explainDocker(words, lab) {
  let w = [...words];
  const parts = [{ text: w[0], kind: 'tool', note: 'The Docker command-line program. It talks to the Docker engine.' }];
  if (w[0] === 'docker-compose') w = ['docker', 'compose', ...w.slice(1)];
  w.shift();
  while (w.length && w[0].startsWith('-')) { // options before the subcommand
    const takes = /^(-H|--host|--context|-c|--config|-l|--log-level)$/.test(w[0]);
    parts.push({ text: takes ? `${w[0]} ${w[1] ?? ''}` : w[0], kind: 'flag', note: 'A general option of the docker program.' });
    w.splice(0, takes ? 2 : 1);
  }
  if (!w.length) return null;

  let key = w[0];
  let consumed = 1;
  let pre = [];
  if (key === 'compose') {
    // docker compose [global options] <command>
    let i = 1;
    const globals = flagTable(COMPOSE_GLOBAL);
    while (i < w.length && w[i].startsWith('-')) {
      const spec = globals.get(w[i].split('=')[0]);
      const takes = spec?.takesValue && !w[i].includes('=');
      pre.push(...w.slice(i, i + (takes ? 2 : 1)));
      i += takes ? 2 : 1;
    }
    key = `compose ${w[i] ?? ''}`.trim();
    consumed = i + 1;
  } else if (DIRECT.has(key) && w[1]) {
    const sub = w[1];
    key = GROUPS[key][sub] || (C[`${key} ${sub}`] ? `${key} ${sub}` : sub);
    consumed = 2;
  } else if (w[1] && (C[`${key} ${w[1]}`] || ALIASES[`${key} ${w[1]}`])) {
    key = `${key} ${w[1]}`;
    consumed = 2;
  }
  key = ALIASES[key] || key;
  const spec = C[key];
  const cmdText = words[0] === 'docker-compose' ? w.slice(1, consumed).join(' ') : w.slice(0, consumed).filter((x) => !pre.includes(x)).join(' ');
  if (!spec) {
    parts.push({ text: w.slice(0, consumed).join(' '), kind: 'cmd', note: 'A docker command this panel has no detailed explanation for yet.' });
    return {
      tool: 'docker', actors: DOCKER_ACTORS, title: `docker ${w.slice(0, consumed).join(' ')}`, parts,
      steps: [ask('do something'), report(`Run ${code(`docker ${w.slice(0, consumed).join(' ')} --help`)} to see what it does and which options it takes.`)],
    };
  }
  parts.push({ text: cmdText, kind: 'cmd', note: spec.title });
  const parsed = parseArgs([...pre, ...w.slice(consumed)], flagTable(spec.flags), { stopAfter: spec.stopAfter });
  const ctx = { flags: parsed.flags, pos: parsed.pos, rest: parsed.rest, lab };
  const notes = spec.args?.(ctx) || [];
  for (const p of parsed.parts) {
    if (p.kind === 'arg') p.note = notes[Math.min(p.index, notes.length - 1)] || 'An argument of this command.';
    parts.push(p);
  }
  if (parsed.rest.length) parts.push({ text: parsed.rest.join(' '), kind: 'value', note: spec.restNote || 'Passed through as is.' });
  return { tool: 'docker', actors: DOCKER_ACTORS, title: spec.title, parts, steps: spec.steps(ctx), key };
}

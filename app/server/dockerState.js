// Turns the Docker engine's real state into a small snapshot the visual panel
// can draw: containers, images, networks, volumes. Re-read whenever the engine
// reports an event, so the picture follows the learner's commands live.
import { EventEmitter } from 'node:events';
import { docker, dockerEvents, engine } from './engine.js';
import { debounce, hash, log, sleep } from './util.js';

const layerCache = new Map(); // image id -> number of layers

async function layerCount(id) {
  if (layerCache.has(id)) return layerCache.get(id);
  try {
    const r = await docker('GET', `/images/${encodeURIComponent(id)}/json`);
    const n = r.body?.RootFS?.Layers?.length ?? 0;
    layerCache.set(id, n);
    return n;
  } catch {
    return 0;
  }
}

// Things that belong to the Kubernetes lab cluster (it runs as containers in
// this same engine). They are marked `system` and hidden by default.
const isK3dName = (n = '') => n.startsWith('k3d-');
const isSystemImage = (tags) => tags.length > 0 && tags.every((t) => /^(rancher\/k3s|ghcr\.io\/k3d-io\/)/.test(t));

function parseStatus(state, status = '') {
  const exit = /Exited \((\d+)\)/.exec(status);
  const health = /\((healthy|unhealthy|health: starting)\)/.exec(status);
  return {
    exitCode: exit ? Number(exit[1]) : null,
    health: health ? health[1].replace('health: ', '') : null,
  };
}

async function readSnapshot() {
  const [c, i, n, v] = await Promise.all([
    docker('GET', '/containers/json?all=1'),
    docker('GET', '/images/json'),
    docker('GET', '/networks'),
    docker('GET', '/volumes'),
  ]);
  if (c.status !== 200) throw new Error('engine not ready');

  const containers = (c.body || []).map((x) => {
    const name = (x.Names?.[0] || '').replace(/^\//, '');
    const ports = [];
    const seen = new Set();
    for (const p of x.Ports || []) {
      if (!p.PublicPort) continue;
      const key = `${p.PublicPort}:${p.PrivatePort}/${p.Type}`;
      if (seen.has(key)) continue; // IPv4 + IPv6 bindings show up twice
      seen.add(key);
      ports.push({ host: p.PublicPort, container: p.PrivatePort, proto: p.Type });
    }
    const exposed = [...new Set((x.Ports || []).filter((p) => !p.PublicPort).map((p) => `${p.PrivatePort}/${p.Type}`))];
    return {
      id: x.Id.slice(0, 12),
      name,
      image: x.Image,
      imageId: x.ImageID,
      command: x.Command,
      state: x.State,
      statusText: x.Status,
      ...parseStatus(x.State, x.Status),
      ports,
      exposed,
      mounts: (x.Mounts || []).map((m) => ({
        type: m.Type,
        name: m.Name || null,
        source: m.Type === 'bind' ? m.Source : null,
        dest: m.Destination,
        rw: m.RW,
      })),
      networks: Object.entries(x.NetworkSettings?.Networks || {}).map(([net, s]) => ({ name: net, ip: s.IPAddress || '' })),
      compose: x.Labels?.['com.docker.compose.project']
        ? { project: x.Labels['com.docker.compose.project'], service: x.Labels['com.docker.compose.service'] }
        : null,
      created: x.Created,
      system: x.Labels?.app === 'k3d' || isK3dName(name),
    };
  });

  const usedImages = new Map();
  for (const ct of containers) usedImages.set(ct.imageId, (usedImages.get(ct.imageId) || 0) + 1);

  const images = await Promise.all(
    (i.body || []).map(async (x) => {
      const tags = (x.RepoTags || []).filter((t) => t !== '<none>:<none>');
      return {
        id: x.Id,
        short: x.Id.replace('sha256:', '').slice(0, 12),
        tags,
        size: x.Size,
        created: x.Created,
        layers: await layerCount(x.Id),
        usedBy: usedImages.get(x.Id) || 0,
        dangling: tags.length === 0,
        system: isSystemImage(tags),
      };
    }),
  );
  for (const id of layerCache.keys()) if (!images.some((im) => im.id === id)) layerCache.delete(id);

  const networks = (n.body || []).map((x) => ({
    id: x.Id.slice(0, 12),
    name: x.Name,
    driver: x.Driver,
    subnet: x.IPAM?.Config?.[0]?.Subnet || null,
    builtin: ['bridge', 'host', 'none'].includes(x.Name),
    members: containers.filter((ct) => ct.networks.some((nw) => nw.name === x.Name)).map((ct) => ct.name),
    system: isK3dName(x.Name),
  }));

  const volumes = (v.body?.Volumes || []).map((x) => ({
    name: x.Name,
    driver: x.Driver,
    anonymous: /^[0-9a-f]{64}$/.test(x.Name),
    usedBy: containers.filter((ct) => ct.mounts.some((m) => m.name === x.Name)).map((ct) => ct.name),
    system: isK3dName(x.Name) || containers.some((ct) => ct.system && ct.mounts.some((m) => m.name === x.Name)),
  }));

  const order = { running: 0, restarting: 1, paused: 2, created: 3, exited: 4, dead: 5 };
  containers.sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9) || a.created - b.created);
  images.sort((a, b) => b.created - a.created);
  networks.sort((a, b) => Number(a.builtin) - Number(b.builtin) || a.name.localeCompare(b.name));
  volumes.sort((a, b) => a.name.localeCompare(b.name));
  return { containers, images, networks, volumes };
}

// `statusText` ("Up 12 seconds") changes every second; ignore it when deciding
// whether anything worth redrawing has changed.
const fingerprint = (s) => hash({ ...s, containers: s.containers.map(({ statusText, ...rest }) => rest) });

class DockerState extends EventEmitter {
  snapshot = { containers: [], images: [], networks: [], volumes: [] };
  #print = '';
  #stopEvents = null;

  start() {
    const refresh = debounce(() => this.refresh(), 120);
    const follow = () => {
      this.#stopEvents?.();
      this.#stopEvents = dockerEvents(
        (ev) => {
          refresh();
          // A short human-readable feed of what the engine just did.
          if (['container', 'image', 'network', 'volume'].includes(ev.Type)) {
            const a = ev.Actor?.Attributes || {};
            if (ev.Action?.startsWith('exec_')) return;
            this.emit('activity', {
              kind: ev.Type,
              action: ev.Action,
              name: a.name || a.image || ev.Actor?.ID?.slice(0, 12) || '',
              time: ev.time,
            });
          }
        },
        async () => {
          await sleep(1500);
          if (engine.status === 'ready') follow();
        },
      );
    };
    engine.on('status', (s) => {
      if (s === 'ready') { follow(); this.refresh(); }
    });
    if (engine.status === 'ready') { follow(); this.refresh(); }
    setInterval(() => engine.status === 'ready' && this.refresh(), 4000).unref();
  }

  async refresh() {
    try {
      const snap = await readSnapshot();
      const print = fingerprint(snap);
      this.snapshot = snap;
      if (print !== this.#print) {
        this.#print = print;
        this.emit('change', snap);
      }
    } catch (e) {
      if (engine.status === 'ready') log('docker state:', e.message);
    }
    return this.snapshot;
  }

  /** Remove what the learner created, leaving the Kubernetes lab intact. */
  async reset({ images = false } = {}) {
    const s = await this.refresh();
    for (const c of s.containers.filter((x) => !x.system)) await docker('DELETE', `/containers/${c.id}?force=1&v=1`).catch(() => {});
    const again = await this.refresh();
    for (const n of again.networks.filter((x) => !x.system && !x.builtin)) await docker('DELETE', `/networks/${n.id}`).catch(() => {});
    for (const v of again.volumes.filter((x) => !x.system)) await docker('DELETE', `/volumes/${encodeURIComponent(v.name)}?force=1`).catch(() => {});
    if (images) {
      for (const im of again.images.filter((x) => !x.system)) await docker('DELETE', `/images/${encodeURIComponent(im.id)}?force=1`).catch(() => {});
      await docker('POST', '/build/prune?all=1').catch(() => {});
    }
    return this.refresh();
  }
}

export const dockerState = new DockerState();

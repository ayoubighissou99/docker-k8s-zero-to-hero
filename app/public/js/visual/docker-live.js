// A live picture of the lab's Docker engine: containers, images, networks and
// volumes exactly as they are right now. Cards animate in, out and on change,
// and hovering one highlights everything it is connected to.
import { icon } from '../icons.js';
import { bytes, esc, h, paint, syncList } from '../util.js';

const ZONES = [
  ['containers', 'container', 'Containers', 'Running (or stopped) instances of an image', 'blue', 'No containers yet. Try <code>docker run hello-world</code>'],
  ['images', 'image', 'Images', 'Read-only templates that containers start from', 'purple', 'No images yet. They arrive with <code>docker pull</code> or <code>docker run</code>'],
  ['networks', 'network', 'Networks', 'How containers reach each other and the outside', 'teal', ''],
  ['volumes', 'volume', 'Volumes', 'Data that outlives containers', 'amber', 'No volumes yet. <code>docker volume create data</code> makes one'],
];
const short = (s, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const tag = (cls, ic, text, title = '') => `<span class="tag ${cls}" title="${esc(title || text)}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
const home = (p) => p.replace(/^\/home\/learner/, '~');

/** Wire "hover one card, light up its relatives" for a live view root. */
export function relate(root) {
  const clear = () => {
    root.classList.remove('hovering');
    for (const el of root.querySelectorAll('.rel')) el.classList.remove('rel');
  };
  root.addEventListener('mouseover', (e) => {
    const src = e.target.closest('[data-self]');
    if (!src || !root.contains(src)) return;
    clear();
    const mine = new Set((src.dataset.rel || '').split(' ').filter(Boolean));
    const self = src.dataset.self;
    let any = false;
    for (const el of root.querySelectorAll('[data-self]')) {
      if (el === src) continue;
      if (mine.has(el.dataset.self) || (el.dataset.rel || '').split(' ').includes(self)) { el.classList.add('rel'); any = true; }
    }
    if (any) root.classList.add('hovering');
  });
  root.addEventListener('mouseleave', clear);
  root.addEventListener('mouseout', (e) => { if (!e.relatedTarget?.closest?.('[data-self]')) clear(); });
}

export class DockerLive {
  constructor() {
    this.showSystem = false;
    this.snap = null;
    this.zones = {};
    this.el = h('div', { class: 'live' });
    for (const [key, ic, title, sub, tone, empty] of ZONES) {
      const count = h('span', { class: 'count' }, '0');
      const cards = h('div', { class: 'cards' });
      const hint = h('div', { class: 'zone-empty', html: empty, hidden: true });
      const zone = h('div', { class: `zone tone-${tone}` },
        h('div', { class: 'zone-head' }, h('h4', { html: `${icon(ic)} ${title}` }), count, h('small', {}, sub)),
        cards, hint);
      this.zones[key] = { zone, count, cards, hint, empty };
      this.el.append(zone);
    }
    relate(this.el);
  }

  setShowSystem(on) {
    this.showSystem = on;
    if (this.snap) this.update(this.snap);
  }

  /** Briefly highlight a zone when the engine reports activity there. */
  flash(kind) {
    const z = this.zones[`${kind}s`];
    if (!z) return;
    z.zone.classList.add('flash');
    setTimeout(() => z.zone.classList.remove('flash'), 1200);
  }

  update(snap) {
    this.snap = snap;
    const keep = (x) => this.showSystem || !x.system;
    const containers = snap.containers.filter(keep);
    const images = snap.images.filter(keep);
    const networks = snap.networks.filter(keep).filter((n) => this.showSystem || n.members.length || !['host', 'none'].includes(n.name));
    const volumes = snap.volumes.filter(keep);

    this.#fill('containers', containers, (c) => c.id, (el, c) => {
      const bad = (c.state === 'exited' && c.exitCode > 0) || c.state === 'dead' || c.health === 'unhealthy';
      const mood = c.state === 'running' ? 'is-running' : bad ? 'is-bad' : ['paused', 'restarting'].includes(c.state) ? 'is-warn' : 'is-stopped';
      el.className = `card ${mood} ${el.classList.contains('entering') ? 'entering' : ''}`;
      el.dataset.self = `ctr:${c.name}`;
      el.dataset.rel = [`img:${c.imageId}`, ...c.mounts.filter((m) => m.name).map((m) => `vol:${m.name}`), ...c.networks.map((n) => `net:${n.name}`)].join(' ');
      const state = c.state === 'exited' ? `exited (${c.exitCode ?? '?'})` : c.state;
      el.title = c.statusText || '';
      el.innerHTML = `
        <div class="card-top">${icon('container')}<b title="${esc(c.name)}">${esc(c.name)}</b><span class="state ${bad ? 'failed' : c.state}">${esc(state)}</span></div>
        <div class="card-sub" title="image: ${esc(c.image)}">${esc(short(c.image.replace(/^sha256:/, '').replace(/@sha256:.*/, ''), 34))}</div>
        <div class="card-row">
          ${c.ports.map((p) => tag('port', '', `${p.host} → ${p.container}${p.proto === 'udp' ? '/udp' : ''}`, `Port ${p.host} of the lab machine is forwarded to port ${p.container} in the container`)).join('')}
          ${c.mounts.map((m) => tag('vol', m.type === 'bind' ? 'folder' : 'volume', `${short(m.type === 'bind' ? home(m.source || '') : m.name || m.type, 14)} → ${short(m.dest, 16)}`, `${m.type === 'bind' ? `Bind mount of ${m.source}` : m.type === 'volume' ? `Volume ${m.name}` : m.type} mounted at ${m.dest}${m.rw ? '' : ' (read-only)'}`)).join('')}
          ${c.networks.map((n) => tag('net', 'network', `${short(n.name, 14)}${n.ip ? ` ${n.ip}` : ''}`, `Connected to network ${n.name}${n.ip ? ` with address ${n.ip}` : ''}`)).join('')}
          ${c.health ? tag(c.health === 'healthy' ? 'ok' : c.health === 'unhealthy' ? 'bad' : '', '', c.health, 'Result of the container health check') : ''}
          ${c.compose ? tag('', '', `compose: ${c.compose.service}`, `Service "${c.compose.service}" of Compose project "${c.compose.project}"`) : ''}
        </div>`;
    }, (c) => [c.name, c.state, c.exitCode, c.health, c.image, c.ports, c.mounts, c.networks]);

    this.#fill('images', images, (im) => im.id, (el, im) => {
      el.className = `card ${el.classList.contains('entering') ? 'entering' : ''}`;
      el.dataset.self = `img:${im.id}`;
      el.dataset.rel = '';
      const name = im.tags[0] || '<none>';
      const bars = Array.from({ length: Math.min(im.layers, 14) }, () => '<i></i>').join('');
      el.innerHTML = `
        <div class="card-top">${icon('image')}<b title="${esc(im.tags.join(', ') || 'untagged image')}">${esc(name)}</b><span class="state">${bytes(im.size)}</span></div>
        <div class="card-sub">${esc(im.short)}</div>
        <div class="layers" title="${im.layers} read-only layers stacked on top of each other">${bars}</div>
        <div class="card-row">
          ${tag('', 'layer', `${im.layers} layer${im.layers === 1 ? '' : 's'}`)}
          ${im.tags.slice(1).map((t) => tag('', '', short(t, 24), `Another name for the same image: ${t}`)).join('')}
          ${im.dangling ? tag('bad', '', 'dangling', 'No name points to this image any more (usually left over from a rebuild)') : ''}
          ${im.usedBy ? tag('ok', 'container', `used by ${im.usedBy}`, `${im.usedBy} container(s) were created from this image`) : ''}
        </div>`;
    }, (im) => [im.tags, im.size, im.layers, im.usedBy]);

    this.#fill('networks', networks, (n) => n.id, (el, n) => {
      el.className = `card ${n.builtin && !n.members.length ? 'is-stopped' : ''} ${el.classList.contains('entering') ? 'entering' : ''}`;
      el.dataset.self = `net:${n.name}`;
      el.dataset.rel = '';
      el.innerHTML = `
        <div class="card-top">${icon('network')}<b title="${esc(n.name)}">${esc(n.name)}</b><span class="state">${esc(n.driver)}</span></div>
        <div class="card-sub">${n.subnet ? esc(n.subnet) : n.builtin ? 'built in' : '&nbsp;'}</div>
        <div class="card-row">
          ${n.builtin ? tag('', '', n.name === 'bridge' ? 'default network' : 'built-in', n.name === 'bridge' ? 'Containers land here unless you say otherwise' : 'Always present') : ''}
          ${n.members.map((m) => tag('net', 'container', short(m, 18), `${m} is connected to this network`)).join('')}
        </div>`;
    }, (n) => [n.name, n.driver, n.subnet, n.members]);

    this.#fill('volumes', volumes, (v) => v.name, (el, v) => {
      el.className = `card ${v.usedBy.length ? '' : 'is-stopped'} ${el.classList.contains('entering') ? 'entering' : ''}`;
      el.dataset.self = `vol:${v.name}`;
      el.dataset.rel = '';
      el.innerHTML = `
        <div class="card-top">${icon('volume')}<b title="${esc(v.name)}">${esc(v.anonymous ? `${v.name.slice(0, 12)}…` : v.name)}</b></div>
        <div class="card-row">
          ${v.anonymous ? tag('', '', 'anonymous', 'Created automatically without a name') : ''}
          ${v.usedBy.length ? v.usedBy.map((m) => tag('vol', 'container', short(m, 18), `Mounted by container ${m}`)).join('') : tag('', '', 'not in use', 'No container mounts this volume. Its data is still safe.')}
        </div>`;
    }, (v) => [v.name, v.usedBy]);
  }

  #fill(key, items, keyOf, render, signature) {
    const z = this.zones[key];
    z.count.textContent = String(items.length);
    z.hint.hidden = items.length > 0 || !z.empty;
    syncList(z.cards, items, {
      key: keyOf,
      create: () => h('div', { class: 'card' }),
      update: (el, item) => paint(el, JSON.stringify(signature(item)), () => render(el, item)),
    });
  }
}

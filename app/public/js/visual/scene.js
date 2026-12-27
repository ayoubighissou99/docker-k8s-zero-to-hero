// Plays the animated concept diagrams that lessons describe in YAML
// (see docs/AUTHORING.md, "Scenes"). A scene is a grid with nodes, frames
// ("boxes") and links, plus a list of narrated steps that show/hide things,
// send packets between nodes, change their state, and so on.
import { hasIcon, icon } from '../icons.js';
import { h, setKids } from '../util.js';

const TONE = {
  terminal: 'slate', user: 'slate', browser: 'slate', internet: 'slate', engine: 'blue', registry: 'purple', image: 'purple',
  layer: 'purple', container: 'blue', app: 'green', process: 'green', vm: 'amber', os: 'slate', kernel: 'slate', hardware: 'slate',
  server: 'slate', volume: 'amber', network: 'teal', file: 'slate', folder: 'slate', db: 'amber', lock: 'red', key: 'red',
  config: 'teal', cpu: 'slate', memory: 'slate', clock: 'slate', pod: 'blue', node: 'slate', controlplane: 'purple',
  apiserver: 'purple', etcd: 'amber', scheduler: 'purple', controller: 'purple', kubelet: 'teal', service: 'green', ingress: 'teal',
  secret: 'red', deployment: 'blue', replicaset: 'blue', statefulset: 'blue', daemonset: 'blue', job: 'blue', namespace: 'slate',
  policy: 'red', chart: 'purple', check: 'green', cross: 'red', warning: 'amber', box: 'slate', note: 'slate',
};
const GAP = 0.004; // breathing room around each item, as a fraction of the stage width
const DEFAULT_SIZE = [6, 3];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export class ScenePlayer {
  constructor(scene) {
    this.scene = scene;
    [this.cols, this.rows] = scene.grid;
    this.index = 0;
    this.playing = false;
    this.token = 0;
    this.timer = null;
    this.items = new Map(); // id -> { type, def, el, ... }
    this.answers = {};      // step index -> what the learner predicted
    this.cancelAsk = null;
    this.#build();
  }

  #build() {
    const s = this.scene;
    this.stage = h('div', { class: 'scene-stage', style: { aspectRatio: `${this.cols} / ${this.rows}` } });
    this.linkLayer = svg('svg', { class: 'scene-links', viewBox: `0 0 ${this.cols * 100} ${this.rows * 100}`, preserveAspectRatio: 'none' });
    this.stage.append(this.linkLayer);

    for (const def of s.boxes) {
      const el = h('div', { class: `scene-box ${def.tone ? `tone-${def.tone}` : ''}` }, h('span', {}, def.label || ''));
      this.stage.append(el);
      this.items.set(def.id, { type: 'box', def, el });
    }
    this.links = s.links.map((def) => {
      const line = svg('line', { class: def.dashed ? 'dashed' : '' });
      const head = svg('polygon', { class: 'head' });
      this.linkLayer.append(line, head);
      const label = def.label ? h('div', { class: 'scene-linklabel' }, def.label) : null;
      if (label) this.stage.append(label);
      const link = { type: 'link', def, line, head, label };
      if (def.id) this.items.set(def.id, link);
      return link;
    });
    for (const def of s.nodes) {
      const el = h('div', { class: 'scene-node' });
      el.innerHTML = '<span class="scene-icon"></span><span class="scene-text"><span class="scene-label"></span><span class="scene-sub"></span></span>';
      this.stage.append(el);
      this.items.set(def.id, { type: 'node', def, el });
    }

    this.caption = h('div', { class: 'scene-caption', 'aria-live': 'polite' });
    this.btnPlay = h('button', { class: 'main', title: 'Play / pause', onclick: () => this.toggle() });
    this.dots = h('div', { class: 'dots' });
    this.el = h('div', { class: 'scene' },
      s.title ? h('div', { class: 'scene-title' }, s.title) : null,
      this.stage,
      this.caption,
      h('div', { class: 'player' },
        h('button', { title: 'Start again', onclick: () => this.goto(0, { play: true }), html: icon('replay') }),
        h('button', { title: 'Previous step', onclick: () => this.goto(Math.max(0, this.index - 1), { play: false }), html: icon('prev') }),
        this.btnPlay,
        h('button', { title: 'Next step', onclick: () => this.goto(Math.min(this.scene.steps.length - 1, this.index + 1), { play: false }), html: icon('next') }),
        this.dots));
    this.#reset();
    this.#render();
  }

  // ---------------------------------------------------------------- state
  #reset() {
    for (const item of this.items.values()) {
      const d = item.def;
      item.st = { hidden: !!d.hidden, label: d.label || '', sub: d.sub || '', state: d.state || '', tone: d.tone || '', kind: d.kind || '', at: d.at ? [...d.at] : null };
    }
    for (const link of this.links) link.st ||= { hidden: !!link.def.hidden };
    for (const link of this.links) link.st.hidden = !!link.def.hidden;
    this.focus = null;
  }

  #rect(item) {
    const [c, r] = item.st.at;
    const [w, hh] = item.def.size || DEFAULT_SIZE;
    const g = GAP * this.cols;
    return { x: c + g, y: r + g, w: w - 2 * g, h: hh - 2 * g };
  }

  #render() {
    const { cols, rows } = this;
    for (const [id, item] of this.items) {
      if (item.type === 'link') continue;
      const { el, st, def } = item;
      const r = this.#rect(item);
      Object.assign(el.style, { left: `${(r.x / cols) * 100}%`, top: `${(r.y / rows) * 100}%`, width: `${(r.w / cols) * 100}%`, height: `${(r.h / rows) * 100}%` });
      const dim = this.focus && !this.focus.has(id);
      if (item.type === 'box') {
        el.className = `scene-box ${st.tone ? `tone-${st.tone}` : ''} ${st.hidden ? 'hid' : ''} ${dim ? 'dim' : ''}`;
        el.firstChild.textContent = st.label;
        continue;
      }
      const [nw, nh] = def.size || DEFAULT_SIZE;
      // Sizes relative to the stage decide the layout: big nodes stack icon over
      // label, wide ones put them side by side, small ones show the label only.
      const tall = def.layout ? def.layout === 'column' : nh / this.cols > 0.13 && nw / this.cols > 0.15;
      const compact = !def.layout && (nw / this.cols < 0.19 || nh / this.cols < 0.075);
      const shortNode = nh / this.cols < 0.1;
      const keepPulse = el.classList.contains('pulse') ? 'pulse' : '';
      el.className = `scene-node kind-${st.kind} tone-${st.tone || TONE[st.kind] || 'slate'} ${tall ? 'tall' : ''} ${compact ? 'compact' : ''} ${shortNode ? 'short' : ''} ${st.state ? `st-${st.state}` : ''} ${st.hidden ? 'hid' : ''} ${dim ? 'dim' : ''} ${keepPulse}`;
      const iconEl = el.querySelector('.scene-icon');
      if (iconEl.dataset.kind !== st.kind) {
        iconEl.dataset.kind = st.kind;
        iconEl.innerHTML = hasIcon(st.kind) ? icon(st.kind) : '';
        iconEl.hidden = !hasIcon(st.kind);
      }
      el.querySelector('.scene-label').textContent = st.label;
      const sub = el.querySelector('.scene-sub');
      sub.textContent = st.sub;
      sub.hidden = !st.sub;
    }
    this.#layoutLinks();
  }

  #center(id) {
    const r = this.#rect(this.items.get(id));
    return { x: r.x + r.w / 2, y: r.y + r.h / 2, r };
  }

  #layoutLinks() {
    const edge = (c, toward) => { // where the line leaves a node's rectangle
      const dx = toward.x - c.x;
      const dy = toward.y - c.y;
      if (!dx && !dy) return c;
      const k = Math.min(dx ? c.r.w / 2 / Math.abs(dx) : Infinity, dy ? c.r.h / 2 / Math.abs(dy) : Infinity);
      return { x: c.x + dx * k, y: c.y + dy * k };
    };
    for (const link of this.links) {
      const a = this.#center(link.def.from);
      const b = this.#center(link.def.to);
      const p = edge(a, b);
      const q = edge(b, a);
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const ux = (q.x - p.x) / len;
      const uy = (q.y - p.y) / len;
      const u = this.cols / 12; // arrow size follows the stage, not the grid density
      const tip = { x: q.x - ux * 0.04 * u, y: q.y - uy * 0.04 * u };
      const back = { x: tip.x - ux * 0.17 * u, y: tip.y - uy * 0.17 * u };
      const hidden = link.st.hidden || this.items.get(link.def.from).st.hidden || this.items.get(link.def.to).st.hidden;
      const P = (v) => v * 100;
      link.line.setAttribute('x1', P(p.x)); link.line.setAttribute('y1', P(p.y));
      link.line.setAttribute('x2', P(back.x)); link.line.setAttribute('y2', P(back.y));
      link.line.classList.toggle('hid', hidden);
      link.head.setAttribute('points', `${P(tip.x)},${P(tip.y)} ${P(back.x - uy * 0.08 * u)},${P(back.y + ux * 0.08 * u)} ${P(back.x + uy * 0.08 * u)},${P(back.y - ux * 0.08 * u)}`);
      link.head.classList.toggle('hid', hidden);
      if (link.label) {
        link.label.style.left = `${(((p.x + q.x) / 2) / this.cols) * 100}%`;
        link.label.style.top = `${(((p.y + q.y) / 2) / this.rows) * 100}%`;
        link.label.classList.toggle('hid', hidden);
      }
    }
  }

  async #send({ from, to, label, tone }) {
    const a = this.#center(from);
    const b = this.#center(to);
    const pos = (c) => ({ left: `${(c.x / this.cols) * 100}%`, top: `${(c.y / this.rows) * 100}%` });
    const el = h('div', { class: `scene-packet tone-${tone || 'blue'} ${label ? '' : 'bare'}` }, label || '');
    this.stage.append(el);
    const anim = el.animate(
      [{ ...pos(a), opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.86 }, { ...pos(b), opacity: 0 }],
      { duration: 1150, easing: 'ease-in-out', fill: 'forwards' },
    );
    await anim.finished.catch(() => {});
    el.remove();
  }

  /** Apply one step. With animate=false it only updates the state (used to fast-forward). */
  async #apply(step, animate, token) {
    const alive = () => !animate || token === this.token;
    let focus = null;
    for (const action of step.do) {
      const [verb, arg] = Object.entries(action)[0];
      const ids = [].concat(arg);
      if (verb === 'show' || verb === 'hide') {
        for (const id of ids) this.items.get(id).st.hidden = verb === 'hide';
        if (animate) { this.#render(); await wait(420); }
      } else if (verb === 'set') {
        const st = this.items.get(arg.id).st;
        for (const key of ['label', 'sub', 'state', 'tone', 'kind']) if (key in arg) st[key] = arg[key];
        if (animate) { this.#render(); await wait(320); }
      } else if (verb === 'move') {
        this.items.get(arg.id).st.at = [...arg.at];
        if (animate) { this.#render(); await wait(650); }
      } else if (verb === 'focus') {
        focus = new Set(ids);
      } else if (animate && verb === 'pulse') {
        for (const id of ids) {
          const { el } = this.items.get(id);
          el.classList.remove('pulse');
          void el.offsetWidth;
          el.classList.add('pulse');
          setTimeout(() => el.classList.remove('pulse'), 1900);
        }
      } else if (animate && verb === 'send') {
        if (focus) { this.focus = focus; this.#render(); }
        await this.#send(arg);
      }
      if (!alive()) return;
    }
    if (animate) { this.focus = focus; this.#render(); }
  }

  #chrome() {
    const steps = this.scene.steps;
    const step = steps[this.index];
    this.caption.innerHTML = `<span class="n">${this.index + 1} / ${steps.length}</span>${step.say}`;
    this.caption.classList.remove('swap');
    void this.caption.offsetWidth;
    this.caption.classList.add('swap');
    this.btnPlay.innerHTML = icon(this.playing ? 'pause' : 'play');
    setKids(this.dots, ...steps.map((_, i) =>
      h('i', { class: i === this.index ? 'on' : i < this.index ? 'seen' : '', title: `Step ${i + 1}`, onclick: () => this.goto(i, { play: false }) })));
  }

  // ---------------------------------------------------------------- controls
  /** Pause before a step and let the learner predict what it will show. */
  #ask(ask, i) {
    return new Promise((resolve) => {
      this.cancelAsk = () => resolve(null);
      const buttons = ask.options.map((o, idx) => {
        const b = h('button', { class: 'predict-opt', html: o.html });
        b.onclick = () => {
          this.cancelAsk = null;
          for (const other of buttons) other.disabled = true;
          b.classList.add(o.correct ? 'right' : 'wrong');
          if (!o.correct) buttons[ask.options.findIndex((x) => x.correct)].classList.add('right');
          setTimeout(() => resolve(idx), o.correct ? 900 : 1800);
        };
        return b;
      });
      setKids(this.caption,
        h('span', { class: 'n' }, `${i + 1} / ${this.scene.steps.length}`),
        h('span', { html: `<b>Your guess first:</b> ${ask.questionHtml}` }),
        h('div', { class: 'scene-ask' }, buttons));
    });
  }

  async goto(i, { play = this.playing } = {}) {
    const token = ++this.token;
    clearTimeout(this.timer);
    this.cancelAsk?.();
    this.cancelAsk = null;
    this.playing = play;
    // Rebuild the picture as it was just before step i, without animating.
    this.stage.classList.add('instant');
    this.#reset();
    for (let k = 0; k < i; k++) this.#apply(this.scene.steps[k], false);
    this.#render();
    void this.stage.offsetWidth;
    this.stage.classList.remove('instant');
    this.index = i;
    this.#chrome();
    const step = this.scene.steps[i];
    if (step.ask && this.answers[i] === undefined) {
      const choice = await this.#ask(step.ask, i);
      if (token !== this.token) return;
      this.answers[i] = choice;
      this.#chrome();
    }
    await this.#apply(step, true, token);
    if (token !== this.token || !this.playing) return;
    if (i >= this.scene.steps.length - 1) {
      this.playing = false;
      this.btnPlay.innerHTML = icon('play');
      return;
    }
    const words = this.caption.textContent.length;
    this.timer = setTimeout(() => this.goto(i + 1), Math.max(2600, Math.min(9000, 1500 + words * 48)));
  }

  toggle() {
    if (this.playing) {
      this.playing = false;
      clearTimeout(this.timer);
      this.btnPlay.innerHTML = icon('play');
    } else {
      const atEnd = this.index >= this.scene.steps.length - 1;
      this.goto(atEnd ? 0 : this.index + 1, { play: true });
    }
  }

  play() { this.goto(0, { play: true }); }

  /** Show step i as it looks when it is finished, without playing it. */
  still(i) {
    this.pause();
    this.token++;
    this.stage.classList.add('instant');
    this.#reset();
    for (const step of this.scene.steps.slice(0, i + 1)) this.#apply(step, false);
    const focus = this.scene.steps[i].do.findLast((a) => a.focus)?.focus;
    this.focus = focus ? new Set([].concat(focus)) : null;
    this.#render();
    void this.stage.offsetWidth;
    this.stage.classList.remove('instant');
    this.index = i;
  }

  pause() {
    this.playing = false;
    clearTimeout(this.timer);
    this.btnPlay.innerHTML = icon('play');
  }

  destroy() {
    this.cancelAsk?.();
    this.token++;
    clearTimeout(this.timer);
    this.el.remove();
  }
}

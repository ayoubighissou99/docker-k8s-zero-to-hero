// Shows what the command the learner just ran actually does: the command with
// every word explained, the parts of the system involved, and a short
// narrated walk-through with a dot travelling between those parts.
import { icon } from '../icons.js';
import { esc, h, setKids } from '../util.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Explainer {
  constructor() {
    this.el = h('div', { class: 'xp', hidden: true });
    this.token = 0;
    this.current = null;
    this.index = 0;
    this.timer = null;
  }

  get tool() { return this.current?.tool || null; }
  get cmdId() { return this.current?.cmdId ?? null; }

  /** Display an explanation and play its steps. */
  show(x, cmd) {
    this.current = { ...x, cmdId: cmd.id };
    this.token++;
    clearTimeout(this.timer);
    this.index = 0;
    this.playing = true;

    // Only the parts of the system this command touches.
    const used = new Set(x.steps.flatMap((s) => [s.from, s.to]));
    this.actors = new Map();
    const flow = h('div', { class: 'xp-flow' });
    for (const a of x.actors) {
      if (!used.has(a.id)) continue;
      const chip = h('span', { class: 'actor', html: `${icon(a.icon)} ${esc(a.label)}` });
      this.actors.set(a.id, chip);
      flow.append(chip);
    }
    this.flow = flow;

    const explained = x.parts.filter((p) => p.note);
    this.noteRows = [];
    const idle = 'Point at a word of the command to see what it means.';
    this.hint = h('div', { class: 'xp-hint', html: idle });
    let pinned = null;
    const words = h('div', { class: 'xp-words' }, x.parts.map((p) => {
      const tok = h('span', { class: `tok t-${p.kind}`, tabindex: '0' }, p.text);
      const row = explained.indexOf(p);
      const on = () => { this.#mark(row, tok, true); this.hint.innerHTML = `<b>${esc(p.text)}</b> ${p.note}`; this.hint.classList.add('on'); };
      const off = () => {
        this.#mark(row, tok, false);
        if (pinned && pinned !== tok) return pinned.dispatchEvent(new Event('mouseenter'));
        if (!pinned) { this.hint.innerHTML = idle; this.hint.classList.remove('on'); }
      };
      tok.addEventListener('mouseenter', on);
      tok.addEventListener('focus', on);
      tok.addEventListener('mouseleave', off);
      tok.addEventListener('blur', off);
      tok.addEventListener('click', () => { pinned = pinned === tok ? null : tok; on(); });
      return tok;
    }));
    this.state = h('span', { class: 'xp-state' }, 'running…');
    this.stepEl = h('div', { class: 'xp-step', 'aria-live': 'polite' });
    this.btnPlay = h('button', { class: 'main', title: 'Play / pause', onclick: () => this.#toggle() });
    this.dots = h('div', { class: 'dots' });

    const list = h('dl');
    for (const p of explained) {
      const dt = h('dt', {}, p.text);
      const dd = h('dd', { html: p.note });
      this.noteRows.push([dt, dd]);
      list.append(dt, dd);
    }

    setKids(this.el, 
      h('div', { class: 'xp-cmd' }, h('span', { class: 'prompt' }, '$'), words, this.state),
      this.hint,
      h('div', { class: 'xp-title' }, x.title),
      flow,
      this.stepEl,
      h('div', { class: 'player' },
        h('button', { title: 'Start again', onclick: () => this.#goto(0, true), html: icon('replay') }),
        h('button', { title: 'Previous step', onclick: () => this.#goto(Math.max(0, this.index - 1), false), html: icon('prev') }),
        this.btnPlay,
        h('button', { title: 'Next step', onclick: () => this.#goto(Math.min(x.steps.length - 1, this.index + 1), false), html: icon('next') }),
        this.dots),
      this.#wordList(explained.length, list),
    );
    this.el.hidden = false;
    this.#goto(0, true);
  }

  // The full word-by-word list stays the way the learner last left it.
  #wordList(count, list) {
    let open = false;
    try { open = localStorage.getItem('zth-words-open') === '1'; } catch { /* default closed */ }
    const d = h('details', { class: 'xp-words-list', open }, h('summary', {}, `The command, word by word (${count})`), list);
    d.addEventListener('toggle', () => { try { localStorage.setItem('zth-words-open', d.open ? '1' : '0'); } catch { /* not essential */ } });
    return d;
  }

  #mark(row, tok, on) {
    tok.classList.toggle('on', on);
    if (row < 0) return;
    for (const el of this.noteRows[row]) el.classList.toggle('on', on);
  }

  /** The command finished: show whether it worked. */
  finish(exit) {
    if (!this.current || !this.state) return;
    const ok = exit === 0;
    // 130 = interrupted with Ctrl+C, which is how one normally leaves `logs -f` and friends.
    this.state.className = `xp-state ${ok ? 'ok' : exit === 130 ? '' : 'bad'}`;
    this.state.textContent = ok ? '✓ done' : exit === 130 ? 'stopped (Ctrl+C)' : `✗ failed (exit ${exit})`;
    if (!ok && exit !== 130) this.state.title = 'The command reported an error. Read its message in the terminal: it usually says exactly what is wrong.';
  }

  #chrome() {
    const { steps } = this.current;
    const s = steps[this.index];
    this.stepEl.innerHTML = `<span class="n">${this.index + 1} / ${steps.length}</span>${s.text}`;
    this.btnPlay.innerHTML = icon(this.playing ? 'pause' : 'play');
    setKids(this.dots, ...steps.map((_, i) =>
      h('i', { class: i === this.index ? 'on' : i < this.index ? 'seen' : '', title: `Step ${i + 1}`, onclick: () => this.#goto(i, false) })));
    for (const [id, chip] of this.actors) {
      chip.classList.toggle('from', id === s.from && s.from !== s.to);
      chip.classList.toggle('to', id === s.to);
    }
  }

  async #fly(from, to) {
    const a = this.actors.get(from);
    const b = this.actors.get(to);
    if (!a || !b || a === b || !this.flow.isConnected) return;
    const box = this.flow.getBoundingClientRect();
    const mid = (el) => { const r = el.getBoundingClientRect(); return { left: `${r.left - box.left + r.width / 2}px`, top: `${r.top - box.top + r.height / 2}px` }; };
    const dot = h('span', { class: 'xp-packet' });
    this.flow.append(dot);
    await dot.animate([{ ...mid(a), opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { ...mid(b), opacity: 0 }],
      { duration: 900, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
    dot.remove();
  }

  async #goto(i, play) {
    const token = ++this.token;
    clearTimeout(this.timer);
    this.index = i;
    this.playing = play;
    this.#chrome();
    const s = this.current.steps[i];
    await this.#fly(s.from, s.to);
    if (token !== this.token || !this.playing) return;
    if (i >= this.current.steps.length - 1) {
      this.playing = false;
      this.btnPlay.innerHTML = icon('play');
      return;
    }
    const words = this.stepEl.textContent.length;
    await wait(0);
    this.timer = setTimeout(() => this.#goto(i + 1, true), Math.max(2400, Math.min(8000, 1200 + words * 42)));
  }

  #toggle() {
    if (this.playing) {
      this.playing = false;
      clearTimeout(this.timer);
      this.btnPlay.innerHTML = icon('play');
    } else {
      const atEnd = this.index >= this.current.steps.length - 1;
      this.#goto(atEnd ? 0 : this.index + 1, true);
    }
  }
}

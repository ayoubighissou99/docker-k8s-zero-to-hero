// The stage: the one thing to look at while reading. It shows the lesson's
// animated diagram at the step the text talks about, a command with its
// output, or a table. It only changes when the text needs a new picture.
import { icon } from '../icons.js';
import { copyText, h, highlight, setKids } from '../util.js';
import { ScenePlayer } from '../visual/scene.js';
import { langOf, wordIn } from './beats.js';

const NAMES = { bash: 'Command', yaml: 'YAML', dockerfile: 'Dockerfile' };
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
let root;
let view;
let again;
let scene = null;
let player = null;
let shown = null;

const textOf = (pre) => pre.textContent.replace(/\n$/, '');

function newScene() {
  player?.destroy();
  player = new ScenePlayer(scene);
  player.stage.style.setProperty('--ar', player.cols / player.rows);
  player.answers = scene.steps.map(() => null); // the words on the left ask the questions, not the diagram
  return player.stage;
}

/** One card for code blocks that belong together, such as a command and its output. */
function codeCard(pres) {
  const all = pres.map(textOf);
  const lines = all.join('\n').split('\n');
  const lang = langOf(pres[0]);
  const name = NAMES[lang] || (all[0].startsWith('$ ') ? 'Terminal' : lang && lang !== 'text' ? lang : 'Example');
  let clock = 80; // ms: commands type themselves, everything else appears line by line
  const block = (pre, k) => {
    const typed = langOf(pre) === 'bash';
    return h('pre', { class: k > 0 ? 'out' : '' }, h('code', {}, highlight(all[k], langOf(pre)).split('\n').map((html, n) => {
      const chars = all[k].split('\n')[n].length;
      const ms = typed ? Math.min(chars * 16, 520) : 0;
      const ln = h('span', { class: typed ? 'ln typed' : 'ln', style: `--at:${Math.min(clock, 1500)}ms;--ms:${ms}ms;--n:${Math.max(chars, 1)}`, html: html || ' ' });
      clock += typed ? ms + 90 : 40;
      return ln;
    })));
  };
  return h('figure', { class: `fx-code ${lang === 'bash' ? 'is-command' : ''}`, style: `--cols:${Math.max(28, ...lines.map((l) => l.length))};--lines:${lines.length}` },
    h('figcaption', {}, name,
      h('button', { class: 'fx-quiet', onclick: () => copyText(all[0]), html: `${icon('copy')} Copy` })),
    h('div', { class: 'fx-code-body', tabindex: '0', role: 'group', 'aria-label': name }, pres.map(block)));
}

/**
 * Draw a marker over the words the text mentions. The font is monospaced, so
 * a column number is a position: no measuring, and it survives resizing.
 */
function mark(words) {
  for (const old of view.querySelectorAll('.fx-mark')) old.remove();
  const lines = [...view.querySelectorAll('.ln')];
  const all = lines.map((l) => l.textContent);
  const code = lines.map((l, n) => all[n].slice(0, all[n].length - (l.querySelector('.hl-c')?.textContent.length || 0))); // without the comments
  const whole = code.join('\n').trim();
  let from = 0;
  let order = 0;
  for (const word of words) {
    if (word === whole) continue;
    const find = (texts) => texts.map((t) => wordIn(word).exec(t)?.index ?? -1);
    let on = find(code);
    if (on.every((col) => col < 0)) on = find(all);
    // Text explains code from top to bottom, so a word that is there twice is looked up from the last marker on.
    let n = on.findIndex((col, k) => col >= 0 && k >= from);
    if (n < 0) n = on.findIndex((col) => col >= 0);
    if (n < 0) continue;
    from = n;
    lines[n].prepend(h('i', { class: 'fx-mark', style: `left:${on[n]}ch;width:${word.length}ch;animation-delay:${500 + order++ * 260}ms` }));
  }
}

function tableCard([table]) {
  const el = table.cloneNode(true);
  [...el.querySelectorAll('tbody tr')].forEach((tr, i) => { tr.style.animationDelay = `${60 + i * 70}ms`; });
  return h('div', { class: 'fx-table', tabindex: '0', role: 'group', 'aria-label': 'Table' }, el);
}

// Cross-fade when the picture is replaced. The diagram animates by itself from
// one step to the next, so that case needs no extra motion.
function enter() {
  view.classList.remove('enter');
  void view.offsetWidth;
  view.classList.add('enter');
}

export const stage = {
  /** Create the stage inside the workspace (once). */
  mount(parent) {
    view = h('div', { class: 'fx-view' });
    again = h('button', { class: 'fx-quiet fx-again', title: 'Play this step again', onclick: () => stage.replay(), html: `${icon('replay')} Replay` });
    root = h('section', { class: 'pane fx-stage', id: 'stage', 'aria-label': 'Picture' }, view, again);
    parent.append(root);
  },

  /** Start a lesson: forget the previous picture. */
  open(newSceneDef) {
    player?.destroy();
    player = null;
    scene = newSceneDef || null;
    shown = null;
    setKids(view);
  },

  show(what) {
    const before = shown;
    shown = what;
    again.hidden = what?.type !== 'scene' || what.step < 0;
    if (!what) return setKids(view);
    if (what.type === 'scene') {
      const was = before?.type === 'scene' ? before.step : null;
      if (was === what.step) return;
      if (was === null || what.step < 0) setKids(view, newScene());
      if (was === null || what.step !== was + 1) enter();
      if (what.step < 0) return;
      if (what.still || calm.matches) player.still(what.step);
      else player.goto(what.step, { play: false });
      return;
    }
    if (before?.els !== what.els) {
      player?.pause();
      setKids(view, what.type === 'code' ? codeCard(what.els) : tableCard(what.els));
      enter();
    }
    if (what.type === 'code') mark(what.words);
  },

  replay() {
    if (shown?.type === 'scene' && shown.step >= 0) player.goto(shown.step, { play: false });
  },
};

// The course map of the focus layout: one track at a time, one level open, and
// one button that says what comes next.
import { icon } from '../icons.js';
import { $, api, h, pct, setKids, toast } from '../util.js';

let track = null; // id of the track on screen
let opened = null; // id of the level whose lessons are listed

/** Always opens where the learner is now, not where the map was left. */
export function renderHome(boot) {
  const last = boot.lastVisited?.level;
  track = (boot.tracks.find((t) => t.levels.some((l) => l.id === last && l.unlocked)) || boot.tracks.find((t) => t.id === track) || boot.tracks[0]).id;
  opened = null;
  draw(boot);
}

/** The level to work on now: the one visited last, or else the first one that is not passed. */
function currentOf(t, last) {
  return t.levels.find((l) => l.id === last?.level && l.unlocked && !l.passed)
    || t.levels.find((l) => l.unlocked && !l.passed) || t.levels.at(-1);
}

function draw(boot) {
  const t = boot.tracks.find((x) => x.id === track);
  const current = currentOf(t, boot.lastVisited);
  if (!t.levels.some((l) => l.id === opened)) opened = current.id;
  document.body.dataset.track = t.id;
  const passed = t.levels.filter((l) => l.passed).length;

  setKids($('#home'), h('div', { class: 'fx-map' },
    h('div', { class: 'fx-switch', role: 'tablist', 'aria-label': 'Track' }, boot.tracks.map((x) =>
      h('button', { role: 'tab', 'aria-selected': String(x.id === track), onclick: () => {
        track = x.id;
        opened = null;
        draw(boot);
        $('.fx-switch [aria-selected="true"]').focus();
      } }, x.title))),
    h('h1', {}, `Learn ${t.title}`),
    h('p', { class: 'fx-lede' }, passed ? `${passed} of ${t.levels.length} levels passed.` : t.tagline),
    h('ol', { class: 'fx-levels' }, t.levels.map((l) => row(boot, l, current)))));
}

function row(boot, l, current) {
  const isOpen = l.id === opened && l.unlocked;
  const state = l.passed ? 'passed' : l.unlocked ? 'open' : 'locked';
  const side = l.passed ? pct(l.best) : l.unlocked ? '' : null;
  const head = h('button', {
    class: 'fx-level-head',
    'aria-label': `Level ${l.index + 1}: ${l.title}${l.passed ? `, passed with ${side}` : l.unlocked ? '' : ', locked'}`,
    'aria-expanded': l.unlocked ? String(isOpen) : null,
    onclick: () => {
      if (!l.unlocked) return toast(`Locked. Score ${pct(boot.passMark)} on the exam of Level ${l.index} to open it.`);
      opened = isOpen ? null : l.id;
      draw(boot);
      document.querySelector(`.fx-level[data-id="${l.id}"] button`)?.focus({ preventScroll: true });
    },
  },
  h('span', { class: 'fx-level-n', html: l.passed ? icon('tick') : String(l.index + 1) }),
  h('span', { class: 'fx-level-title' }, l.title),
  h('span', { class: 'fx-level-side', html: side === null ? icon('lock') : side }));
  const li = h('li', { class: `fx-level ${state} ${l.id === current.id ? 'current' : ''} ${isOpen ? 'expanded' : ''}`, dataset: { id: l.id } }, head);
  if (isOpen) {
    const body = h('div', { class: 'fx-level-body' }, h('p', {}, l.summary));
    li.append(body);
    lessonsOf(boot, l, body, l.id === current.id);
  }
  return li;
}

async function lessonsOf(boot, l, body, isCurrent) {
  let level;
  try { level = await api(`/api/levels/${encodeURIComponent(l.id)}`); } catch (e) { return body.append(h('p', {}, e.message)); }
  const last = boot.lastVisited?.level === l.id ? boot.lastVisited : null;
  const allDone = level.lessons.every((x) => x.done);
  const here = last?.exam || (allDone && !level.exam.passed) ? null
    : level.lessons.find((x) => x.id === last?.lesson) || level.lessons.find((x) => !x.done) || level.lessons[0];
  const hrefOf = (x) => `#/level/${l.id}/lesson/${x.id}`;
  const started = !!last || level.lessons.some((x) => x.done);
  body.append(
    h('ol', { class: 'fx-lessons' },
      level.lessons.map((x) => h('li', {}, h('a', { href: hrefOf(x), class: `${x.done ? 'done' : ''} ${x === here ? 'here' : ''}`, 'aria-label': x.done ? `${x.title}, done` : null, 'aria-current': x === here ? 'step' : null },
        h('span', { class: 'fx-lesson-mark', html: x.done ? icon('tick') : '' }), h('span', {}, x.title)))),
      h('li', {}, h('a', { href: `#/level/${l.id}/exam`, class: `${level.exam.passed ? 'done' : ''} ${here ? '' : 'here'}`, 'aria-label': level.exam.passed ? 'Exam, passed' : null, 'aria-current': here ? null : 'step' },
        h('span', { class: 'fx-lesson-mark', html: icon(level.exam.passed ? 'tick' : 'trophy') }), h('span', {}, 'Exam')))),
    h('a', { class: `fx-btn ${isCurrent ? 'primary' : ''}`, href: here ? hrefOf(here) : `#/level/${l.id}/exam` },
      !here ? 'Take the exam' : started ? 'Continue' : 'Start'));
}

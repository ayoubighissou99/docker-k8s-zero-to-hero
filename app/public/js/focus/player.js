// The level page of the focus layout. Words on the left, one thing to look at
// on the right, one button to press. A lesson first walks through its beats
// (see beats.js), then continues as a hands-on lab, one step at a time.
import { renderExam } from '../exam.js';
import { icon } from '../icons.js';
import { $, api, bus, enhanceProse, esc, h, lab, menu, modal, post, setKids } from '../util.js';
import { visual } from '../visual/pane.js';
import { questionEl } from './ask.js';
import { beatsOf, pageOf } from './beats.js';
import { clusterNotice, openLab, prepare } from './lab.js';
import { stage } from './stage.js';

let level = null;
let index = 0; // which lesson
let beats = [];
let at = 0; // which beat
let mode = 'learn'; // learn | lab | exam
let offs = []; // clean-up for the page that is open
const ui = {};

const lesson = () => level.lessons[index];
export const currentLevel = () => level;
const watch = (off) => offs.push(off);
function leave() {
  for (const off of offs) off();
  offs = [];
}

/** Browsers like to end a line after a hyphen: "--port=80" would read "-- port=80". Keep such words in inline code whole. */
function keepWhole(root) {
  for (const el of root.querySelectorAll(':not(pre) > code')) {
    if (!el.children.length && el.textContent.includes('-')) el.innerHTML = el.innerHTML.replace(/\S*-\S*/g, '<span class="fx-whole">$&</span>');
  }
  return root;
}

// ------------------------------------------------------------------ frame
/** Build the fixed parts once: progress in the top bar, guide on the left, stage on the right. */
export function mount() {
  const ws = $('#workspace');
  ui.ws = ws;
  ui.theory = h('i');
  ui.practice = h('i');
  ui.goal = h('button', { class: 'fx-goal', title: 'Go to the practice part now', onclick: (e) => startLab(e.detail > 0), html: `${icon('flask')} Practice` });
  ui.progress = h('div', { class: 'fx-progress', hidden: true },
    h('span', { class: 'fx-bar', role: 'progressbar', 'aria-label': 'Lesson', 'aria-valuemin': '0', 'aria-valuemax': '100' }, ui.theory),
    ui.goal,
    h('span', { class: 'fx-bar', role: 'progressbar', 'aria-label': 'Practice', 'aria-valuemin': '0', 'aria-valuemax': '100' }, ui.practice));
  $('#crumbs').after(ui.progress);

  ui.head = h('div', { class: 'fx-head' });
  ui.text = h('div', { class: 'fx-body' });
  ui.words = h('div', { class: 'fx-words', 'aria-live': 'polite' }, ui.head, ui.text);
  ui.back = h('button', { class: 'fx-btn fx-back', title: 'Back', 'aria-label': 'Back', html: icon('back'), onclick: () => back() });
  ui.next = h('button', { class: 'fx-btn primary fx-next', onclick: (e) => {
    // The second half of a double click: this button has just got another meaning.
    if (e.detail > 1 && (mode === 'lab' || at === 0 || asking(beats[at]))) return;
    next(e.detail === 0); // 0: pressed with the keyboard
  } });
  ui.hint = h('span', { class: 'fx-hint' });
  ui.skip = h('button', { class: 'fx-quiet fx-skip', onclick: () => finishLesson() }, 'Skip the practice');
  // A click between the buttons (the second half of a double click) leaves the focus where it is.
  ui.nav = h('div', { class: 'fx-nav', onmousedown: (e) => { if (!e.target.closest('button')) e.preventDefault(); } }, ui.back, ui.next, ui.hint, ui.skip);
  ui.guide = h('div', { class: 'fx-guide' }, ui.words, ui.nav);
  stage.mount(ws);
  new MutationObserver(() => keepWhole($('#course-pane'))).observe($('#course-pane'), { childList: true, subtree: true });

  document.addEventListener('keydown', (e) => {
    if (ws.hidden || mode === 'exam' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.scrim, .menu')) return;
    if (e.target.closest('input, textarea, select, .xterm, pre, .fx-code-body, .fx-table')) return;
    const onControl = e.target.closest('button, a, summary');
    const turn = e.key === 'ArrowRight' || ((e.key === 'Enter' || e.key === ' ') && !onControl);
    const options = [...ui.text.querySelectorAll('.fx-options button:not([disabled])')]; // of an open question
    if (options.length && (turn || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      // The key that turned every page so far goes to the options. It does not give the answer away.
      const i = options.indexOf(document.activeElement);
      e.preventDefault();
      if (i < 0) options[0].focus();
      else if (!turn) options.at((i + (e.key === 'ArrowDown' ? 1 : -1)) % options.length).focus();
    } else if (mode === 'lab') return; // the keyboard belongs to the terminal and the buttons
    else if (turn) { e.preventDefault(); next(true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); back(true); }
  });

  // Menus open at the end of the page. Take the keyboard there, and back again.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.fx-here, #menu-btn');
    const el = btn && $('.menu');
    if (!el) return;
    const items = [...el.querySelectorAll('button')];
    items[0].focus({ preventScroll: true });
    el.addEventListener('keydown', (k) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[k.key];
      if (k.key === 'Escape') btn.focus();
      if (!step) return;
      k.preventDefault();
      items.at((items.indexOf(document.activeElement) + step) % items.length).focus();
    });
  });
}

function setMode(m) {
  mode = m;
  ui.ws.dataset.mode = m;
  ui.goal.disabled = m !== 'learn';
  bus.emit('layout'); // the terminal measures itself again
}

function bars(theory, practice) {
  const set = (el, v) => {
    el.style.transform = `scaleX(${v})`;
    el.parentElement.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  };
  const has = !!lesson().lab;
  ui.goal.hidden = !has;
  ui.practice.parentElement.hidden = !has;
  set(ui.theory, theory);
  set(ui.practice, practice);
}

/** Where am I, and everything else in this level behind one click. */
function crumbs(title) {
  bus.emit('crumbs', { track: level.track.title, level: `Level ${level.index + 1}: ${level.title}` });
  const btn = h('button', { class: 'fx-here', title: 'All lessons of this level', 'aria-haspopup': 'true', onclick: () => menu(btn, [
    { heading: `Level ${level.index + 1}: ${level.title}` },
    ...level.lessons.map((l, k) => ({ label: l.title, icon: l.done ? 'tick' : 'next', run: () => go(lessonHash(k)) })),
    { label: 'Exam', sub: level.exam.passed ? 'Passed' : `${level.exam.count} questions`, icon: 'trophy', run: () => go(`#/level/${level.id}/exam`) },
    'sep',
    ...(mode === 'exam' ? [] : [{ label: 'This lesson on one page', sub: 'To look something up', icon: 'book', run: onePage }]),
    { label: 'Course map', icon: 'map', run: () => go('#/') },
  ]) }, h('span', {}, title), h('span', { class: 'fx-chev', html: icon('next') }));
  setKids($('#crumbs'), btn);
}

/** One screen at a time is good for learning, but not for finding something again. */
function onePage() {
  const page = h('div', { class: 'modal-body prose fx-page', tabindex: '0' }, keepWhole(enhanceProse(h('div', {}, pageOf(lesson())))));
  modal({ title: lesson().title, body: page, large: true, onClose: () => $('.fx-here')?.focus() });
  page.focus();
}

// ------------------------------------------------------------------ routes
const lessonHash = (i) => `#/level/${level.id}/lesson/${level.lessons[i].id}`;
function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}

// Coming back tomorrow, or trying the other layout, continues on the same screen.
// The "Start your cluster" screen comes and goes, so it is not counted.
const PLACE = 'zth-focus-place';
const countTo = (i) => beats.slice(0, i).filter((b) => b.kind !== 'cluster').length;
function remember(value) {
  try { localStorage.setItem(PLACE, JSON.stringify({ lesson: `${level.id}/${lesson().id}`, at: value })); } catch { /* not essential */ }
}
function remembered() {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE) || 'null');
    return p?.lesson === `${level.id}/${lesson().id}` ? p.at : null;
  } catch { return null; }
}

/** Open a level at a lesson (by id) or at its exam. Same contract as level.js. */
export async function openLevel(levelId, { lessonId = null, exam = false } = {}) {
  leave();
  level = await api(`/api/levels/${encodeURIComponent(levelId)}`);
  document.body.dataset.track = level.track.id;
  let i = lessonId ? level.lessons.findIndex((l) => l.id === lessonId) : -1;
  if (i < 0) i = Math.max(0, level.lessons.findIndex((l) => !l.done));
  index = i;
  mode = exam ? 'exam' : 'learn';
  render();
}

export async function reloadLevel() {
  if (!level) return;
  level = await api(`/api/levels/${encodeURIComponent(level.id)}`);
  render();
}

function render() {
  leave();
  const exam = mode === 'exam';
  post('/api/visit', { level: level.id, lesson: exam ? null : lesson().id, exam }).catch(() => {});
  if (exam) return openExam();
  openLesson();
}

// ------------------------------------------------------------------ lesson
function openLesson() {
  const l = lesson();
  crumbs(l.title);
  ui.progress.hidden = false;
  if (ui.guide.parentElement !== $('#course-pane')) setKids($('#course-pane'), ui.guide);
  beats = beatsOf(l);
  if (index === 0 && level.objectives.length) {
    beats.unshift({
      kind: 'level',
      heading: esc(level.title),
      nodes: [h('p', {}, 'In this level you will learn to'), h('ul', {}, level.objectives.map((o) => h('li', { html: o })))],
      show: beats[0].show?.type === 'scene' ? beats[0].show : null,
    });
  }
  // A cluster takes a few minutes to start. Ask early, so that it boots while they read.
  if (needsCluster() && ['absent', 'stopped', 'error'].includes(lab.kubeStatus.status)) {
    const first = beats.findIndex((b) => b.kind === 'open');
    beats.splice(first + 1, 0, { kind: 'cluster', heading: 'Start your cluster', show: beats[first]?.show });
  }
  stage.open(l.scene);
  setKids(ui.head);
  ui.head.dataset.of = '';
  const place = remembered();
  if (place === 'lab' && l.lab) { at = beats.length - 1; return startLab(); }
  if (l.lab) prepare(level, l, watch); // some labs download an image first: do that while they read
  show(Math.max(0, beats.findIndex((_, i) => countTo(i) === place)), { quiet: true });
  // Not after a page load: Enter works anyway, and with the mouse the ring around the button would stay.
  const loaded = navigator.userActivation?.hasBeenActive === false;
  if (!loaded && (!document.activeElement || document.activeElement === document.body)) ui.next.focus({ preventScroll: true });
}

const needsCluster = () => level.track.id === 'kubernetes' && !!lesson().lab;
const asking = (b) => !!b?.ask && b.given === undefined;

/**
 * The learner guesses, then the step plays and its caption explains the
 * answer. b.given: the option they picked, or -1 for "Show me".
 */
function questionOf(b) {
  const el = questionEl(b.ask, asking(b) ? null : b.given, (k) => {
    b.given = k;
    show(at, { quiet: true });
    ui.next.focus({ preventScroll: true });
  });
  if (!asking(b)) el.append(h('p', { class: 'fx-answer', html: `${b.given < 0 ? '' : b.ask.options[b.given].correct ? '<strong>Right.</strong> ' : '<strong>Not quite.</strong> '}${b.html}` }));
  return el;
}

function textOf(b) {
  if (b.ask) return questionOf(b);
  if (b.kind === 'scene') return h('p', { class: 'fx-caption', html: b.html });
  if (b.kind === 'cluster') {
    return h('div', { class: 'fx-text' },
      h('p', {}, 'The lab at the end of this lesson runs on a real Kubernetes cluster. Starting it takes a few minutes, so start it now and read on while it boots.'),
      clusterNotice(watch, 'Your cluster is running.'));
  }
  const nodes = b.nodes.map((n) => n.cloneNode(true));
  if (b.kind === 'idea') {
    // "Key idea: a container…" becomes a label and one large statement.
    const lead = nodes[0].querySelector('p > strong:first-child');
    const label = lead?.textContent.replace(/:\s*$/, '') || 'Key idea';
    const p = lead?.parentElement;
    if (lead) {
      lead.remove();
      p.innerHTML = p.innerHTML.replace(/^[\s:]*/, '').replace(/^[a-z]/, (c) => c.toUpperCase());
    }
    return h('div', {},
      h('div', { class: 'fx-idea' }, h('span', { class: 'fx-idea-label', html: `${icon('bulb')} ${label}` }), ...nodes[0].childNodes),
      h('div', { class: 'fx-text' }, nodes.slice(1)));
  }
  return enhanceProse(h('div', { class: 'fx-text' }, nodes));
}

function show(i, { quiet = false } = {}) {
  at = i;
  const b = beats[i];
  const l = lesson();
  if (mode !== 'learn' || ui.ws.dataset.mode !== 'learn') setMode('learn');
  remember(countTo(i));

  // The heading stays put while the text below it moves on. A key idea stands alone, unless it opens the section.
  const title = b.kind === 'open' ? esc(l.title) : b.kind === 'idea' && beats[i - 1]?.heading === b.heading ? null : b.heading;
  if (ui.head.dataset.of !== `${b.kind === 'open'}:${title}`) {
    ui.head.dataset.of = `${b.kind === 'open'}:${title}`;
    setKids(ui.head, title ? h(b.kind === 'open' || b.kind === 'level' ? 'h1' : 'h2', { html: title }) : null);
  }
  ui.words.classList.toggle('quiet', quiet);
  setKids(ui.text, textOf(b));
  ui.ws.scrollTop = ui.words.scrollTop = 0; // in a narrow window the whole page scrolls
  ui.text.querySelector('.fx-answer')?.scrollIntoView({ block: 'nearest' });
  stage.show(asking(b) ? { type: 'scene', step: b.show.step - 1 } : b.show);
  bars((i + 1) / beats.length, l.lab ? l.lab.steps.filter((s) => s.done).length / l.lab.steps.length : 0);

  const last = i === beats.length - 1;
  ui.back.disabled = i === 0;
  ui.next.hidden = false; // the lab hides it
  ui.skip.hidden = true;
  ui.next.textContent = asking(b) ? 'Show me' : !last ? (i === 0 ? 'Start' : 'Continue') : l.lab ? 'Try it yourself' : afterLabel();
  ui.next.classList.toggle('primary', !asking(b));
  ui.hint.textContent = i === 0 ? 'or press →' : '';
  if (asking(b)) ui.text.firstChild.focus({ preventScroll: true }); // not on "Show me": Enter would skip the question unread
}

const isLast = () => index === level.lessons.length - 1;
const afterLabel = () => (isLast() ? 'Take the exam' : `Next: ${level.lessons[index + 1].title}`);

function finishLesson() {
  const l = lesson();
  if (!l.lab && !l.done) {
    l.done = true;
    post('/api/lesson/done', { level: level.id, lesson: l.id }).catch(() => {});
    bus.emit('progress');
  }
  go(isLast() ? `#/level/${level.id}/exam` : lessonHash(index + 1));
}

function next(quiet = false) {
  if (mode === 'lab') return finishLesson();
  if (asking(beats[at])) { beats[at].given = -1; return show(at, { quiet }); }
  if (at < beats.length - 1) return show(at + 1, { quiet });
  if (lesson().lab) return startLab(!quiet);
  finishLesson();
}

function back(quiet = false) {
  if (mode === 'lab') { leave(); return show(at, { quiet }); }
  if (at > 0) show(at - 1, { quiet });
}

// ------------------------------------------------------------------ practice
/** typing: the learner came with the mouse, so the keyboard can go to the terminal (which keeps the Tab key for itself). */
function startLab(typing = false) {
  leave();
  const l = lesson();
  remember('lab');
  setMode('lab');
  stage.show(null);
  visual.setContext({ track: level.track.id, scene: null });
  ui.words.classList.remove('quiet');
  ui.head.dataset.of = '';
  setKids(ui.head, level.track.id === 'kubernetes' ? clusterNotice(watch) : null);
  const page = h('div', { class: 'fx-lab' });
  setKids(ui.text, page);
  ui.back.disabled = false;
  ui.hint.textContent = '';
  openLab(page, level, l, {
    typing,
    watch,
    onStep: (k, n) => {
      bars(1, k / n);
      // The big button comes back when the lab is done, so that Enter cannot skip it by accident.
      ui.next.textContent = afterLabel();
      ui.next.hidden = k < n;
      ui.skip.hidden = k === n;
      if (k === n && document.activeElement === document.body) ui.next.focus({ preventScroll: true });
      ui.ws.scrollTop = ui.words.scrollTop = 0;
    },
  });
}

// ------------------------------------------------------------------ exam
function openExam() {
  crumbs('Exam');
  ui.progress.hidden = true;
  stage.show(null);
  visual.setContext({ track: level.track.id, scene: null });
  const root = h('div', { class: 'fx-exam' });
  // The terminal is allowed in the exam, but only the hands-on tasks need it.
  const peek = h('button', { class: 'fx-quiet', onclick: () => peeking(ui.ws.toggleAttribute('data-terminal')) });
  const peeking = (on) => { peek.innerHTML = `${icon('terminal')} ${on ? 'Hide' : 'Show'} the terminal`; bus.emit('layout'); };
  watch(() => ui.ws.removeAttribute('data-terminal'));
  setKids($('#course-pane'), h('div', { class: 'fx-guide' }, h('div', { class: 'fx-words' }, level.track.id === 'kubernetes' ? clusterNotice(watch) : null, root, h('div', { class: 'fx-peek' }, peek))));
  setMode('exam');
  peeking(false);
  renderExam(root, level, { onChange: reloadLevel });
}

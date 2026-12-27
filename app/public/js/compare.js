// The layout comparison (docs/EXPERIMENT.md). A tester does lessons 1 to 4 of
// Docker Level 1, two in each layout, answers a few short questions and keeps
// the layout they like better. Nothing leaves this browser: the last page shows
// the whole reply, and the tester decides whether to send it.
import { icon } from './icons.js';
import { $, api, bus, confirmDialog, h, modal, setKids, toast } from './util.js';

const ROUND = 1; // the same number as in tools/compare-layouts.mjs
const KEY = `zth-compare-${ROUND}`;
const LEVEL = 'docker-01';
const LESSONS = 4;
const ISSUES = 'https://github.com/ayoubighissou99/docker-k8s-zero-to-hero/issues/new';

// Testers never read "old" and "new": people tend to praise whatever sounds new.
const NAMES = { classic: 'Blue', focus: 'Green' };
const SKETCHES = {
  classic: '<rect x="1" y="1" width="29" height="58" rx="3"/><rect x="33" y="1" width="30" height="58" rx="3"/><rect x="66" y="1" width="29" height="58" rx="3"/><path d="M6 9h19M6 15h19M6 21h19M6 27h19M6 33h19M6 39h19M6 45h19M6 51h12M38 9l4 3-4 3M46 15h8M71 9h7v7h-7zM83 9h7v7h-7zM78 12.5h5M71 24h19M71 30h12"/>',
  focus: '<rect x="42" y="1" width="53" height="58" rx="3"/><path d="M4 16h24M4 24h30M4 30h30M4 36h18M50 22h14v14H50zM74 22h14v14H74zM64 29h10"/><rect x="4" y="46" width="16" height="8" rx="2"/>',
};
// Something that could be wrong with either of them.
const PROBLEMS = {
  text: 'Too much text', small: 'Text too small', busy: 'Too much visual noise',
  clicks: 'Too many clicks', find: 'Hard to find something again',
};

// The lesson that teaches the answer to each exam question. Not here: the
// questions about lesson 5, which is not compared, and the hands-on tasks,
// which can be tried as often as you like.
const TAUGHT_IN = {
  'why-containers': 0, 'vm-vs-container': 1, 'why-linux-vm': 1,
  'run-command': 2, 'ps-default': 2, 'ps-all': 2, 'client-and-engine': 2, 'exited-zero': 2, 'empty-ps': 2,
  'what-is-image': 3, 'twice-hello': 3, 'image-container-facts': 3, 'files-after-rm': 3,
};

/** Returns false if this browser does not let a page save anything. */
function store(key, value) {
  try { localStorage.setItem(key, value); return true; } catch {
    toast('Your browser does not let this page save anything, so the layout stays as it is.', 'bad');
    return false;
  }
}

/** This tester's answers so far, or null for everybody who is not taking part. */
let run = null;
function load() {
  try { run = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { run = null; }
}
load();
window.addEventListener('storage', () => { load(); badge(); }); // answered or stopped in another tab
const save = () => store(KEY, JSON.stringify(run));
const rated = () => Object.keys(run.ease).length;

const layout = () => (document.documentElement.dataset.ui === 'focus' ? 'focus' : 'classic');
/** Returns true when the page has to reload to show the other layout. */
function setLayout(name) {
  if (!store('zth-ui', name) || name === layout()) return false;
  location.reload();
  return true;
}

// ------------------------------------------------------------------ hooks for app.js
export function layoutMenu() {
  const open = () => { location.hash = '#/compare'; };
  if (run && !run.keeps) return [{ label: 'You are comparing two layouts', sub: 'Continue or stop', icon: 'eye', run: open }];
  const items = [{ label: 'Try the other layout', sub: 'The same course, arranged differently', icon: 'refresh', run: () => setLayout(layout() === 'focus' ? 'classic' : 'focus') }];
  if (!run) items.push({ label: 'Help compare the two layouts', sub: 'Four lessons and a few questions', icon: 'eye', run: open });
  if (run) items.push({ label: 'Your reply about the layouts', icon: 'eye', run: open });
  return items;
}

/** Called before every page change. Returns true when the comparison takes over. */
export async function beforePage(parts) {
  badge();
  if (!run || run.keeps || parts[0] === 'compare') return false;
  let to = -1;
  if (parts[0] === 'level' && parts[1] === LEVEL) {
    try { to = await pageNumber(parts); } catch { return false; } // the page runs into the same error and reports it
  }
  if (run.at >= 0 && to > run.at && !(run.at in run.ease)) {
    const { hash } = location;
    await askEase(run.at);
    if (location.hash !== hash) return true; // moved on meanwhile: the newer call takes care of it
    if (!run) return false;
    if (rated() === LESSONS) { location.replace('#/compare'); return true; }
  }
  if (to < 0 || (to >= LESSONS && rated() < LESSONS)) return false;
  if (to >= LESSONS) { location.replace('#/compare'); return true; }
  run.at = to;
  save();
  return setLayout(run.order[to]);
}

/** 0 for the first lesson of the level, and one past the last lesson for the exam. */
async function pageNumber(parts) {
  const { lessons } = await api(`/api/levels/${LEVEL}`);
  if (parts[2] === 'exam') return lessons.length;
  const i = lessons.findIndex((l) => l.id === parts[3]);
  return i >= 0 ? i : Math.max(0, lessons.findIndex((l) => !l.done));
}

// Only the first answer counts. null: they saw the question before they had done the lesson.
bus.on('answer', ({ level, id, correct }) => {
  if (!run || run.before || level !== LEVEL || !(id in TAUGHT_IN) || id in run.exam) return;
  run.exam[id] = TAUGHT_IN[id] in run.ease ? correct : null;
  save();
});

/** The link in the top bar, as long as there is something left to do. */
function badge() {
  $('#compare-badge')?.remove();
  if (!run || run.sent) return;
  $('#pills').before(h('a', { id: 'compare-badge', class: 'cmp-badge', href: '#/compare' },
    h('i', { class: `cmp-dot ${layout()}` }), run.keeps ? 'Send your reply' : `${NAMES[layout()]} layout`));
}

// ------------------------------------------------------------------ questions
let asking = null;
function askEase(i) {
  asking ??= new Promise((resolve) => {
    let answer = null;
    const pick = (n) => { answer = n; dialog.close(); };
    const dialog = modal({
      title: 'One question',
      strict: true, // a double click or a stray Escape must not cost an answer
      body: h('div', { class: 'cmp-ease', tabindex: '-1' },
        h('p', {}, `How easy was lesson ${i + 1} to read and follow on the screen?`),
        h('div', { class: 'cmp-seven' }, [1, 2, 3, 4, 5, 6, 7].map((n) => h('button', { 'aria-label': `${n} of 7`, onclick: () => pick(n) }, String(n)))),
        h('div', { class: 'cmp-ends' }, h('span', {}, 'Very difficult'), h('span', {}, 'Very easy'))),
      actions: [{ label: 'Skip', kind: 'ghost' }],
      onClose: () => { if (run) { run.ease[i] ??= answer; save(); } asking = null; resolve(); },
    });
    dialog.el.querySelector('.cmp-ease').focus(); // not on Skip: Enter would dismiss the question unread
  });
  return asking;
}

// ------------------------------------------------------------------ the page #/compare
export async function renderCompare(root) {
  document.title = 'Compare two layouts · Zero to Hero';
  let level;
  try { level = await api(`/api/levels/${LEVEL}`); } catch (e) { return setKids(root, h('div', { class: 'cmp' }, h('p', {}, e.message))); }
  const page = !run ? joinPage : run.keeps ? replyPage : rated() < LESSONS ? progressPage : choicePage;
  setKids(root, h('div', { class: 'cmp' }, page(level, () => renderCompare(root))));
  root.scrollTop = 0;
}
const lessonLink = (level, i) => `#/level/${LEVEL}/lesson/${level.lessons[i].id}`;

function joinPage(level) {
  const start = () => {
    const [x, y] = Math.random() < 0.5 ? ['classic', 'focus'] : ['focus', 'classic'];
    run = {
      number: 100000 + Math.floor(Math.random() * 900000), // tells two copies of one reply apart
      order: [x, y, y, x], at: -1, ease: {}, exam: {}, keeps: null,
      was: document.documentElement.dataset.ui || null,
      before: level.lessons.some((l) => l.done) || level.exam.attempts > 0,
    };
    if (!save()) { run = null; return; }
    localStorage.removeItem('zth-focus-place'); // every lesson starts at its beginning
    location.hash = lessonLink(level, 0);
  };
  return [
    h('h1', {}, 'Compare two layouts'),
    h('p', {}, 'We are testing two ways to show this course on the screen. Do four lessons, two in each layout, then keep the layout you like better.'),
    h('ul', {},
      h('li', {}, 'You do lessons 1 to 4 of Docker Level 1. That takes about 30 minutes.'),
      h('li', {}, 'You get one quick question after each lesson and a few at the end.'),
      h('li', {}, 'Your answers stay in this browser. At the end you see your whole reply and decide whether to send it.')),
    h('div', { class: 'cmp-row' },
      h('button', { class: 'cmp-btn primary', onclick: start }, 'Start with lesson 1'),
      h('a', { class: 'cmp-btn', href: '#/' }, 'No, thanks')),
  ];
}

function progressPage(level) {
  const next = run.order.findIndex((_, i) => !(i in run.ease));
  return [
    h('h1', {}, 'You are comparing two layouts'),
    h('p', {}, `You have finished ${rated()} of ${LESSONS} lessons. Next is lesson ${next + 1}, in the ${NAMES[run.order[next]]} layout.`),
    h('div', { class: 'cmp-row' },
      h('a', { class: 'cmp-btn primary', href: lessonLink(level, next) }, `Continue with lesson ${next + 1}`),
      h('button', { class: 'cmp-btn', onclick: stop }, 'Stop')),
  ];
}

async function stop() {
  if (!(await confirmDialog({ title: 'Stop the comparison?', text: 'Your answers are deleted and the layout you had before comes back. Your progress in the course is kept.', yes: 'Stop' }))) return;
  localStorage.removeItem(KEY);
  if (run.was) localStorage.setItem('zth-ui', run.was); else localStorage.removeItem('zth-ui');
  history.replaceState(null, '', '#/');
  location.reload();
}

function choicePage(level, redraw) {
  const mine = run.order.slice(0, 2); // the layout they saw first comes first
  const pick = (name, options) => h('span', { class: 'cmp-pick' }, options.map((label) =>
    h('label', {}, h('input', { type: 'radio', name, value: label.toLowerCase() }), h('span', {}, label))));
  const form = h('form', { onsubmit: (e) => {
    e.preventDefault();
    const answers = Object.fromEntries(new FormData(form));
    run.problems = Object.fromEntries(Object.keys(PROBLEMS).map((k) => [k, answers[k] || null]));
    run.keeps = answers.keeps;
    run.why = answers.why.trim();
    save();
    if (!setLayout(run.keeps)) { badge(); redraw(); }
  } },
  h('fieldset', {},
    h('div', { class: 'cmp-cards', role: 'radiogroup', 'aria-label': 'The layout to keep' }, mine.map((k) => h('label', {},
      h('input', { type: 'radio', name: 'keeps', value: k, required: true }),
      h('span', { html: `<svg viewBox="0 0 96 60" aria-hidden="true">${SKETCHES[k]}</svg><span><i class="cmp-dot ${k}"></i>${NAMES[k]} layout</span>` }))))),
  h('fieldset', {},
    h('legend', {}, 'Which layout had these problems?'),
    Object.entries(PROBLEMS).map(([k, label]) => h('div', { class: 'cmp-line', role: 'radiogroup', 'aria-label': label },
      h('span', {}, label), pick(k, [...mine.map((m) => NAMES[m]), 'Both', 'Neither'])))),
  h('label', { class: 'cmp-why' }, 'What is the main reason for your choice? (optional)', h('textarea', { name: 'why', rows: '3', maxlength: '500' })),
  h('div', { class: 'cmp-row' }, h('button', { class: 'cmp-btn primary' }, 'Save my answers'), h('button', { type: 'button', class: 'cmp-btn', onclick: stop }, 'Stop')));
  return [h('h1', {}, 'Which layout do you want to keep?'), h('p', {}, 'The rest of the course will use the one you pick.'), form];
}

function replyPage(level, redraw) {
  const text = replyText();
  const sent = () => { run.sent = true; save(); badge(); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { return toast('Could not copy. Please select the text and copy it yourself.', 'bad'); }
    toast('Copied. Now paste it into a message.', 'ok');
    sent();
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete your reply?', text: 'It is stored only in this browser. The layout stays as it is.', yes: 'Delete' }))) return;
    run = null;
    localStorage.removeItem(KEY);
    badge();
    redraw();
  };
  const link = `${ISSUES}?${new URLSearchParams({ title: 'Layout comparison', body: `\`\`\`\n${text}\n\`\`\`` })}`;
  return [
    h('h1', {}, 'Thank you! This is your reply'),
    h('pre', { class: 'cmp-reply' }, text),
    h('p', {}, run.sent ? 'You have already copied or posted this reply.'
      : 'Nothing has been sent yet. Copy the text into a message to the person who invited you, or post it on GitHub, where it is public and shows your username.'),
    h('div', { class: 'cmp-row' },
      h('button', { class: 'cmp-btn primary', onclick: copy, html: `${icon('copy')} Copy` }),
      h('a', { class: 'cmp-btn', href: link, target: '_blank', rel: 'noopener noreferrer', onclick: sent }, 'Post on GitHub'),
      h('button', { class: 'cmp-btn', onclick: remove }, 'Delete')),
    h('p', {}, `From now on the course uses the ${NAMES[run.keeps]} layout. You can change it in the menu at the top right. `,
      run.before ? null : 'If you take the exam of this level before you send your reply, your first answers are added to it.'),
    h('div', { class: 'cmp-row' }, h('a', { class: 'cmp-btn', href: lessonLink(level, LESSONS) }, `Continue with lesson ${LESSONS + 1}`)),
  ];
}

/** Everything a reply contains. tools/compare-layouts.mjs reads the same lines. */
function replyText() {
  const name = (k) => NAMES[k].toLowerCase();
  const answers = Object.entries(run.exam).filter(([, right]) => right !== null);
  const exam = Object.keys(NAMES).map((k) => {
    const mine = answers.filter(([id]) => run.order[TAUGHT_IN[id]] === k);
    return `${name(k)} ${mine.filter(([, right]) => right).length}/${mine.length}`;
  });
  return [
    `layout comparison ${ROUND}`,
    `reply number: ${run.number}`,
    `order: ${run.order.map(name).join(' ')}`,
    `easy to follow (1-7): ${run.order.map((_, i) => run.ease[i] ?? '-').join(' ')}`,
    ...Object.entries(PROBLEMS).map(([k, label]) => `${label.toLowerCase()}: ${run.problems[k] || '-'}`),
    `keeps: ${name(run.keeps)}`,
    answers.length ? `exam, right first time: ${exam.join(', ')}` : null,
    `did this level before: ${run.before ? 'yes' : 'no'}`,
    `window: ${innerWidth} x ${innerHeight}`,
    run.why ? `why: ${run.why.replace(/\s+/g, ' ')}` : null,
  ].filter(Boolean).join('\n');
}

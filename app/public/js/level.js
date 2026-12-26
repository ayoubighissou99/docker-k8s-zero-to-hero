// The course pane (left): lesson pages with their hands-on labs, and the
// level exam. Lab steps tick themselves off as the learner works in the
// terminal: the server checks the real system after every command.
import { renderExam } from './exam.js';
import { openFiles } from './files.js';
import { icon } from './icons.js';
import { terminal } from './terminal.js';
import { $, api, bus, confirmDialog, enhanceProse, h, lab, pct, post, setKids, toast } from './util.js';
import { visual } from './visual/pane.js';

let level = null;
let view = { mode: 'learn', lesson: 0 };
let pane;
let body;
let checking = false;
let pollTimer = null;
let offBus = [];

const current = () => level.lessons[view.lesson];
const activeStep = (lesson) => (lesson.lab ? lesson.lab.steps.findIndex((s) => !s.done) : -1);
export const currentLevel = () => level;

function stopWatching() {
  clearInterval(pollTimer);
  pollTimer = null;
  for (const off of offBus) off();
  offBus = [];
}

/** Open a level at a lesson (by id) or at its exam. */
export async function openLevel(levelId, { lessonId = null, exam = false } = {}) {
  stopWatching();
  pane = $('#course-pane');
  if (!level || level.id !== levelId) setKids(pane, h('div', { class: 'course-body' }, h('span', { class: 'spin' })));
  level = await api(`/api/levels/${encodeURIComponent(levelId)}`);
  let index = lessonId ? level.lessons.findIndex((l) => l.id === lessonId) : -1;
  if (index < 0) index = Math.max(0, level.lessons.findIndex((l) => !l.done));
  if (!lessonId && level.lessons.every((l) => l.done)) index = 0;
  view = { mode: exam ? 'exam' : 'learn', lesson: index };
  render();
}

export async function reloadLevel() {
  if (!level) return;
  level = await api(`/api/levels/${encodeURIComponent(level.id)}`);
  render();
}

function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}
const lessonHash = (i) => `#/level/${level.id}/lesson/${level.lessons[i].id}`;

function render() {
  stopWatching();
  const doneCount = level.lessons.filter((l) => l.done).length;
  const ex = level.exam;
  const head = h('div', { class: 'course-head' },
    h('div', { class: 'course-top' },
      h('a', { class: 'icon-btn', href: '#/', title: 'Back to the course map', html: icon('map') }),
      h('h2', { title: level.title }, `${level.index + 1}. ${level.title}`),
      h('span', { class: `tier ${level.tier}` }, level.tier),
      h('button', { class: 'icon-btn', title: 'Hide this panel', html: icon('prev'), onclick: () => { $('#workspace').classList.add('no-course'); bus.emit('layout'); } })),
    h('div', { class: 'course-tabs', role: 'tablist' },
      h('button', { class: `course-tab ${view.mode === 'learn' ? 'on' : ''}`, role: 'tab', onclick: () => go(lessonHash(view.lesson)) },
        'Lessons', h('span', { class: `badge ${doneCount === level.lessons.length ? 'ok' : ''}` }, `${doneCount}/${level.lessons.length}`)),
      h('button', { class: `course-tab ${view.mode === 'exam' ? 'on' : ''}`, role: 'tab', onclick: () => go(`#/level/${level.id}/exam`) },
        'Exam', h('span', { class: `badge ${ex.passed ? 'ok' : ''}` }, ex.best == null ? `${ex.count} questions` : `best ${pct(ex.best)}`))));
  body = h('div', { class: 'course-body' });
  setKids(pane, head, body);

  post('/api/visit', { level: level.id, lesson: view.mode === 'learn' ? current().id : null, exam: view.mode === 'exam' }).catch(() => {});
  bus.emit('crumbs', { track: level.track.title, level: `Level ${level.index + 1}: ${level.title}` });

  if (view.mode === 'exam') {
    visual.setContext({ track: level.track.id, scene: null });
    const examRoot = h('div');
    if (level.track.id === 'kubernetes') body.append(clusterNotice());
    body.append(examRoot);
    renderExam(examRoot, level, { onChange: reloadLevel });
    return;
  }
  renderLesson();
}

// ------------------------------------------------------------------ lessons
function clusterNotice() {
  const box = h('div');
  const draw = () => {
    const s = lab.kubeStatus;
    if (s.status === 'ready') return setKids(box, );
    const busy = s.status === 'creating' || s.status === 'starting';
    setKids(box, h('div', { class: `notice ${s.status === 'error' ? 'err' : ''}` },
      h('span', { html: icon(s.status === 'error' ? 'warning' : 'controlplane') }),
      h('div', {},
        h('b', {}, busy ? 'Your cluster is starting…' : s.status === 'error' ? 'The cluster could not start' : 'This level needs your Kubernetes cluster'),
        h('p', {}, busy ? (s.message || 'Three nodes are booting.') : s.status === 'error' ? s.message
          : 'A real 3-node cluster runs inside this lab. Start it now: it takes a minute or two the first time (it has to download Kubernetes).'),
        busy ? h('span', { class: 'spin' }) : h('button', { class: 'btn small primary', onclick: () => post('/api/kube/start').catch((e) => toast(e.message, 'bad')), html: `${icon('power')} ${s.status === 'error' ? 'Try again' : 'Start the cluster'}` }))));
  };
  draw();
  offBus.push(bus.on('kube-status', draw));
  return box;
}

function renderLesson() {
  const lesson = current();
  const i = view.lesson;
  const n = level.lessons.length;
  visual.setContext({ track: level.track.id, scene: lesson.scene });

  body.append(h('div', { class: 'lesson-kicker' }, `Lesson ${i + 1} of ${n}`));
  if (level.track.id === 'kubernetes') body.append(clusterNotice());
  const prose = h('div', { class: 'prose', html: `<h1>${lesson.title}</h1>${lesson.html}` });
  if (i === 0 && level.objectives.length) {
    prose.querySelector('h1').after(h('div', { class: 'objectives' },
      h('b', {}, 'In this level you will learn to'),
      h('ul', {}, level.objectives.map((o) => h('li', { html: o })))));
  }
  body.append(enhanceProse(prose));
  if (lesson.lab) body.append(renderLab(lesson));

  const last = i === n - 1;
  const next = async () => {
    if (!lesson.lab && !lesson.done) {
      lesson.done = true;
      post('/api/lesson/done', { level: level.id, lesson: lesson.id }).catch(() => {});
      bus.emit('progress');
    }
    go(last ? `#/level/${level.id}/exam` : lessonHash(i + 1));
  };
  pane.append(h('div', { class: 'course-foot' },
    h('button', { class: 'btn ghost small', disabled: i === 0, onclick: () => go(lessonHash(i - 1)), html: `${icon('prev')} Back` }),
    h('div', { class: 'steps-dots spacer' }, level.lessons.map((l, k) =>
      h('button', { class: `${k === i ? 'on' : ''} ${l.done ? 'done' : ''}`, title: `${k + 1}. ${l.title}`, 'aria-label': `Lesson ${k + 1}: ${l.title}`, onclick: () => go(lessonHash(k)) }))),
    h('button', { class: 'btn primary small', onclick: next, html: last ? `Take the exam ${icon('trophy')}` : `Next ${icon('next')}` })));
  body.scrollTop = 0;
}

// ------------------------------------------------------------------ labs
function renderLab(lesson) {
  const box = h('div', { class: 'lab' });
  const { steps } = lesson.lab;

  const draw = () => {
    const active = activeStep(lesson);
    const done = steps.filter((s) => s.done).length;
    setKids(box, 
      h('div', { class: 'lab-head' },
        h('b', { html: `${icon('flask')} Try it yourself` }),
        h('small', { class: 'spacer' }, `${done} of ${steps.length} steps done`),
        h('button', { class: 'chip-btn', title: 'Clear this lab and start it again', onclick: restart, html: `${icon('replay')} Start over` })),
      lesson.lab.introHtml ? h('div', { class: 'lab-intro', html: lesson.lab.introHtml }) : null,
      h('ol', { class: 'lab-steps' }, steps.map((s, k) => stepEl(s, k, active))),
      active < 0 ? h('div', { class: 'lab-done', html: `${icon('check')} <span><b>Lab complete.</b> Everything above happened for real in your lab: look at the picture on the right.${predictionScore()}</span>` }) : null,
    );
  };

  const predictionScore = () => {
    const made = steps.filter((s) => s.predict && s.predict.choice != null);
    if (!made.length) return '';
    const right = made.filter((s) => s.predict.options[s.predict.choice].correct).length;
    return ` You predicted ${right} of ${made.length} outcome${made.length === 1 ? '' : 's'} correctly.`;
  };

  const stepEl = (s, k, active) => {
    const cls = s.done ? 'done' : k === active ? 'active' : 'todo';
    const what = h('div', { class: 'what' }, h('div', { html: s.doHtml }));
    if (s.file) {
      what.append(h('div', { class: 'filebox' },
        h('div', { class: 'filebox-head' }, h('span', { class: 'spacer' }, `~/${s.file.path}`),
          h('button', { class: 'chip-btn', title: 'Write this file into your lab home folder', onclick: () => createFile(k, s), html: `${icon('save')} Create this file` }),
          h('button', { class: 'chip-btn', title: 'Open the Files window', onclick: () => openFiles(s.file.path), html: icon('folder') })),
        h('pre', {}, s.file.content)));
    }
    // "Predict first": commit to a guess, then run the command and compare.
    const guessed = s.predict && s.predict.choice != null;
    const mustGuess = !!s.predict && k === active && !guessed;
    if (s.predict && (k === active || guessed)) what.append(predictionEl(s, k, mustGuess));
    if (s.command && !mustGuess) {
      what.append(h('button', { class: 'cmd', title: 'Click to type this into the terminal (then press Enter there)', onclick: () => terminal.type(s.command) },
        h('span', { class: 'prompt' }, '$'), h('span', { class: 'text' }, s.command), h('span', { class: 'hint' }, 'click to type')));
    }
    if (s.done && s.noteHtml) what.append(h('div', { class: 'step-note', html: s.noteHtml }));
    if (k === active && !mustGuess) {
      const actions = h('div', { class: 'step-actions' });
      if (s.manual) actions.append(h('button', { class: 'btn small primary', onclick: () => check(true), html: `${icon('tick')} I have done this` }));
      else actions.append(h('span', { class: 'step-wait' }, h('span', { class: 'spin' }), s.file && !s.command ? 'Press “Create this file” above (or write it yourself with the Files button)…' : 'Waiting for you to do this in the terminal…'),
        h('button', { class: 'chip-btn', onclick: () => check(false, true) }, 'Check now'));
      if (s.solution) {
        const sol = h('pre', { hidden: true, style: { width: '100%', margin: '4px 0 0' } }, s.solution.trim());
        actions.append(h('button', { class: 'chip-btn', onclick: () => { sol.hidden = !sol.hidden; }, html: `${icon('help')} Show a solution` }), sol);
      }
      what.append(actions);
    }
    return h('li', { class: `lab-step ${cls}` }, h('span', { class: 'mark', html: s.done ? icon('tick') : String(k + 1) }), what);
  };

  const predictionEl = (s, k, mustGuess) => {
    const pr = s.predict;
    if (mustGuess) {
      return h('div', { class: 'predict' },
        h('div', { class: 'predict-head', html: `${icon('bulb')} Predict first` }),
        h('div', { class: 'predict-q', html: pr.questionHtml }),
        h('div', { class: 'predict-opts' }, pr.options.map((o, idx) => h('button', { class: 'predict-opt', onclick: () => guess(k, idx), html: o.html }))));
    }
    const chosen = pr.options[pr.choice];
    const right = pr.options.find((o) => o.correct);
    if (!s.done) {
      return h('div', { class: 'predict waiting' },
        h('div', { class: 'predict-q', html: pr.questionHtml }),
        h('div', { class: 'predict-pick', html: `${icon('target')} <span>Your prediction: <b>${chosen.html}</b>. Now do the step and watch the picture on the right.</span>` }));
    }
    return h('div', { class: `predict ${chosen.correct ? 'right' : 'wrong'}` },
      h('div', { class: 'predict-pick', html: chosen.correct
        ? `${icon('check')} <span>You predicted it: <b>${chosen.html}</b></span>`
        : `${icon('bulb')} <span>You expected: <b>${chosen.html}</b><br>What happened: <b>${right.html}</b></span>` }),
      pr.explainHtml ? h('div', { class: 'predict-why', html: pr.explainHtml }) : null);
  };

  function guess(k, idx) {
    steps[k].predict.choice = idx;
    draw();
    post('/api/lab/predict', { level: level.id, lesson: lesson.id, step: k, choice: idx }).catch(() => {});
  }

  const apply = (res) => {
    let changed = false;
    res.steps.forEach((d, k) => {
      if (d && !steps[k].done) { steps[k].done = true; changed = true; }
    });
    return changed;
  };

  async function check(confirm = false, loud = false) {
    const k = activeStep(lesson);
    if (k < 0 || checking) return;
    checking = true;
    try {
      const res = await post('/api/lab/check', { level: level.id, lesson: lesson.id, step: k, confirm });
      if (res.ok) {
        steps[k].done = true;
        steps[k].noteHtml = res.noteHtml;
        apply(res);
        if (steps.every((s) => s.done)) { lesson.done = true; bus.emit('progress'); }
        draw();
        box.querySelector('.lab-step.active, .lab-done')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (loud) {
        toast('Not there yet. Follow the step, then it will tick itself off.');
      }
    } catch (e) {
      if (loud) toast(e.message, 'bad');
    } finally {
      checking = false;
    }
  }

  async function createFile(k, s) {
    try {
      await post('/api/lab/file', { level: level.id, lesson: lesson.id, step: k });
      toast(`Created ~/${s.file.path}`, 'ok');
      check();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function restart() {
    if (!(await confirmDialog({ title: 'Start this lab again?', text: 'The steps are cleared and the lab is prepared again. Things you created elsewhere are not touched.', yes: 'Start over' }))) return;
    await post('/api/lab/open', { level: level.id, lesson: lesson.id, reset: true }).catch((e) => toast(e.message, 'bad'));
    steps.forEach((s) => { s.done = false; s.noteHtml = ''; if (s.predict) s.predict.choice = null; });
    lesson.done = false;
    draw();
  }

  // Follow the learner: check after every command, when a file is saved, and
  // every few seconds for things done outside the hooked shell (for example
  // from inside a container).
  offBus.push(bus.on('cmd', (cmd) => setTimeout(() => check(), cmd.phase === 'start' ? 900 : 60)));
  offBus.push(bus.on('file-saved', () => check()));
  pollTimer = setInterval(() => { const k = activeStep(lesson); if (k >= 0 && steps[k].hasTest && !document.hidden) check(); }, 4000);

  const prepare = () => post('/api/lab/open', { level: level.id, lesson: lesson.id }).then((res) => { if (apply(res)) draw(); }).catch(() => {});
  prepare();
  // A Kubernetes lab can only be prepared once the cluster is running.
  offBus.push(bus.on('kube-status', (s) => { if (s.status === 'ready') prepare(); }));
  draw();
  return box;
}

// The hands-on part of a lesson in the focus layout: one step at a time next
// to the terminal. The lab works exactly like in the classic layout (see
// level.js): the server checks the real system, and steps tick themselves off.
import { openFiles } from '../files.js';
import { icon } from '../icons.js';
import { terminal } from '../terminal.js';
import { $, bus, confirmDialog, h, lab as live, post, setKids, toast } from '../util.js';
import { visual } from '../visual/pane.js';
import { guessEl, missed, outcomeHtml, questionEl, scoreOf } from './ask.js';
import { calm } from './stage.js';

// In a narrow window the live picture is below the text, not "on the right" (see focus.css).
const narrow = matchMedia('(max-width: 1080px)');
const placed = (html) => (narrow.matches
  ? html.replace(/\bthe right-hand panel\b/g, 'the panel below').replace(/\bon the right\b/g, 'below').replace(/\bOn the right\b/g, 'Below')
  : html);

/** "Your cluster is not running yet": shown wherever a Kubernetes lesson needs it. */
export function clusterNotice(watch, whenReady = '') {
  const box = h('div');
  const draw = () => {
    const s = live.kubeStatus;
    if (s.status === 'ready') return setKids(box, whenReady ? h('p', {}, whenReady) : null);
    const busy = s.status === 'creating' || s.status === 'starting';
    setKids(box, h('div', { class: 'fx-notice' },
      busy ? h('p', {}, h('span', { class: 'spin' }), ' ', s.message || 'Your cluster is starting. Three nodes are booting.')
        : h('p', {}, s.status === 'error' ? `The cluster could not start: ${s.message}` : 'Your cluster is not running.'),
      busy ? null : h('button', { class: 'fx-btn', onclick: () => post('/api/kube/start').catch((e) => toast(e.message, 'bad')) }, s.status === 'error' ? 'Try again' : 'Start the cluster')));
  };
  draw();
  watch(bus.on('kube-status', draw));
  return box;
}

/** Have the server prepare a lab. A Kubernetes lab can only be prepared once the cluster is running. */
export function prepare(level, lesson, watch, then) {
  const open = () => post('/api/lab/open', { level: level.id, lesson: lesson.id }).then(then).catch(() => {});
  open();
  watch(bus.on('kube-status', (s) => { if (s.status === 'ready') open(); }));
}

/**
 * Run the lab of a lesson inside `root`.
 *   typing         start in the terminal, so that they can type right away
 *   watch(off)     registers a clean-up function, called when the learner leaves
 *   onStep(k, n)   the learner reached step k of n (k === n: all done)
 */
export function openLab(root, level, lesson, { typing, watch, onStep }) {
  const { steps } = lesson.lab;
  let checking = -1; // the step that the server is looking at; some checks take minutes
  let asked = null; // the line that waits for an answer to "Check now"
  let mouse = typing; // do they use the mouse, or Enter on the buttons? The last click tells
  root.addEventListener('click', (e) => { mouse = e.detail > 0; }, true);
  const active = () => steps.findIndex((s) => !s.done);

  function draw() {
    if (!root.isConnected) return; // a late answer, and the learner is somewhere else by now
    const here = document.activeElement;
    const focused = here === document.body || root.contains(here);
    asked = null;
    closeExplanation();
    const k = active();
    const at = k < 0 ? steps.length : k;
    const s = steps[k];
    const last = steps[at - 1];
    const again = h('button', { class: 'fx-quiet', onclick: () => restart(again) }, 'Start over');
    const note = last && h('div', { html: `${outcomeHtml(last.predict)}${placed(last.noteHtml)}` || '<p>Done.</p>' });
    if (last?.command) {
      (said.get(last.command) || visual.explanationOf({ cmd: last.command })).then((show) => {
        if (show) note.after(explainButton(show));
        questionInSight();
      });
    }
    setKids(root,
      h('h2', {}, k < 0 ? 'Lab complete' : at === 0 ? 'Now try it yourself' : `Step ${at + 1} of ${steps.length}`),
      at === 0 && lesson.lab.introHtml ? h('div', { class: 'fx-text', html: placed(lesson.lab.introHtml) }) : null,
      last ? h('div', { class: `fx-note ${missed(last.predict) ? 'missed' : ''}` }, h('span', { class: 'fx-tick', html: icon(missed(last.predict) ? 'bulb' : 'tick') }), h('div', {}, note)) : null,
      s ? stepEl(s, again) : [h('p', { class: 'fx-text' }, `Everything you just did happened for real, in your own lab. ${scoreOf(steps)}`), again]);
    if (focused) focusStep();
    onStep(at, steps.length);
    questionInSight();
  }

  // What the learner does next gets the focus: Enter types the command, Enter again
  // runs it. With the mouse that is the terminal, so that they can type right away.
  const toDo = () => root.querySelector('.fx-ask, .fx-file .fx-btn, .fx-command, .fx-step > .fx-btn');
  function focusStep() {
    const first = toDo();
    if (first && !(mouse && first.matches('.fx-command'))) first.focus({ preventScroll: true });
    else if (active() >= 0) terminal.focus();
  }

  // Shift+Tab leaves the terminal (terminal.js). It leads here, not to the buttons above the terminal.
  const leave = (e) => {
    if (e.key !== 'Tab' || !e.shiftKey) return;
    e.preventDefault();
    (toDo() || root.querySelector('.fx-help button') || $('.fx-next')).focus();
  };
  $('#term-body').addEventListener('keydown', leave);
  watch(() => $('#term-body').removeEventListener('keydown', leave));

  /** After a guess or a new file comes the command. */
  function goOn() {
    focusStep();
    root.querySelector('.fx-help').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }

  /** In a small window, an answer below the edge would be missed. */
  const questionInSight = () => root.querySelector('.fx-ask')?.scrollIntoView({ block: 'nearest' });

  // The classic layout explains every command by itself. Here the live picture
  // stays, and the explanation is one click away.
  function explainButton(show) {
    const ws = $('#workspace');
    const btn = h('button', { class: 'fx-quiet', onclick: () => {
      if (ws.toggleAttribute('data-explain')) show();
      label();
    } });
    const label = () => { btn.innerHTML = ws.hasAttribute('data-explain') ? `${icon('container')} Back to the live picture` : `${icon('play')} Show what the command did`; };
    label();
    return btn;
  }
  const closeExplanation = () => $('#workspace').removeAttribute('data-explain');
  watch(closeExplanation);

  // The live picture is small in this layout. Scroll it to what has just changed,
  // unless the learner is moving around in it.
  const seen = new WeakMap(); // card -> what it showed at the last look
  function follow() {
    const news = [...document.querySelectorAll('.live .card, .live .podtile')].filter((el) => seen.get(el) !== el._sig);
    for (const el of news) seen.set(el, el._sig);
    const box = $('.vp-body');
    if (!news[0]?.offsetParent || box.matches(':hover')) return;
    const card = news[0].getBoundingClientRect();
    const view = box.getBoundingClientRect();
    if (card.bottom > view.bottom) box.scrollTop += card.bottom - view.bottom + 12;
    else if (card.top < view.top) box.scrollTop += card.top - view.top - 40;
  }
  follow();
  watch(bus.on('docker', follow));
  watch(bus.on('kube', follow));

  function stepEl(s, again) {
    if (s.predict && s.predict.choice === null) { // "predict first": the command appears after the guess
      return h('div', { class: 'fx-step' },
        h('div', { class: 'fx-text', html: placed(s.doHtml) }),
        h('span', { class: 'fx-idea-label', html: `${icon('bulb')} Predict first` }),
        questionEl(s.predict, null, (choice) => guess(s, choice)),
        h('div', { class: 'fx-help' }, again));
    }
    const wait = s.manual ? null : h('p', { class: 'fx-wait' }, h('span', { html: icon('terminal') }),
      h('span', {}, s.command ? 'Then press Enter in the terminal.' : 'The step ticks itself off when it is done.'));
    const solution = s.solution ? h('pre', { class: 'fx-solution', hidden: true }, s.solution.trim()) : null;
    return h('div', { class: 'fx-step' },
      h('div', { class: 'fx-text', html: placed(s.doHtml) }),
      s.file ? h('div', { class: 'fx-file' }, fileHead(s),
        h('pre', { tabindex: '0', role: 'group', 'aria-label': `~/${s.file.path}`, 'aria-live': 'off', style: `--lines: ${s.file.content.trimEnd().split('\n').length}` }, s.file.content)) : null,
      s.predict ? guessEl(s.predict) : null,
      s.command ? h('button', { class: 'fx-command', title: 'Types this command into the terminal. Press Enter there to run it.', onclick: () => terminal.type(s.command) },
        h('code', {}, s.command), h('span', { class: 'fx-command-hint', html: `${icon('terminal')} Type it for me` })) : null,
      s.manual ? h('button', { class: 'fx-btn primary', onclick: () => check(true) }, 'I have done this') : wait,
      h('div', { class: 'fx-help' },
        s.manual ? null : h('button', { class: 'fx-quiet', onclick: () => {
          asked = wait.lastChild;
          asked.textContent = 'Checking. For some steps this takes a minute or two.';
          check();
        } }, 'Check now'),
        solution ? h('button', { class: 'fx-quiet', onclick: () => {
          solution.hidden = !solution.hidden;
          solution.scrollIntoView({ block: 'nearest' });
        } }, 'Show a solution') : null,
        again),
      solution);
  }

  const fileHead = (s) => h('div', { class: 'fx-file-head' }, h('code', {}, `~/${s.file.path}`), s.file.made
    ? [h('span', { class: 'fx-made', html: `${icon('tick')} Created` }),
      h('button', { class: 'fx-quiet', title: 'Open the Files window', onclick: () => openFiles(s.file.path), html: `${icon('folder')} Open` })]
    : h('button', { class: 'fx-btn', onclick: () => createFile(s), html: `${icon('save')} Create this file` }));

  /** The file of the current step was written. Saved by hand it can still be wrong, so the button stays. */
  function fileMade(path, made) {
    const s = steps[active()];
    if (s?.file?.path !== path) return;
    s.file.made = made;
    const head = root.querySelector('.fx-file-head');
    const focused = head?.contains(document.activeElement);
    head?.replaceWith(fileHead(s));
    if (focused) root.querySelector('.fx-file-head button').focus({ preventScroll: true });
  }

  function guess(s, choice) {
    s.predict.choice = choice;
    // Only what is new comes in. The text above has been read, perhaps aloud by a screen reader.
    const step = root.querySelector('.fx-step');
    step.replaceChildren(step.firstChild, ...[...stepEl(s, step.querySelector('.fx-help').lastChild).children].slice(1));
    step.classList.add('guessed');
    goOn();
    post('/api/lab/predict', { level: level.id, lesson: lesson.id, step: steps.indexOf(s), choice }).catch(() => {});
  }

  const apply = (res) => {
    let changed = false;
    res.steps.forEach((done, k) => { if (done && !steps[k].done) { steps[k].done = true; changed = true; } });
    return changed;
  };

  const tell = (text) => {
    if (asked) asked.textContent = text;
    asked = null;
  };

  /** Ask the server about the current step. */
  async function check(confirm = false) {
    const k = active();
    if (k < 0 || checking === k) return;
    // Without the cluster there is nothing to check yet. Asking would also make the server take the lab for prepared.
    if (level.track.id === 'kubernetes' && live.kubeStatus.status !== 'ready') return tell('Your cluster is not running yet.');
    checking = k;
    try {
      const res = await post('/api/lab/check', { level: level.id, lesson: lesson.id, step: k, confirm });
      const news = apply(res); // also true when an earlier check, or a second window, was faster
      if (res.ok) steps[k].noteHtml = res.noteHtml;
      if (res.ok || news) {
        if (steps.every((s) => s.done)) { lesson.done = true; bus.emit('progress'); }
        bus.emit('lab', lesson); // the learner may have left and come back while the check was running
      } else if (checking === k) tell('Not there yet. Follow the step, then it will tick itself off.');
    } catch (e) {
      if (asked) toast(e.message, 'bad');
      tell('The check did not work. Try it again.');
    } finally {
      if (checking === k) checking = -1; // after "Start over" it may be another step by now
    }
  }

  async function createFile(s) {
    try {
      await post('/api/lab/file', { level: level.id, lesson: lesson.id, step: steps.indexOf(s) });
      if (!root.isConnected) return;
      fileMade(s.file.path, true);
      if (s.command) goOn();
      check();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function restart(btn) {
    if (!(await confirmDialog({ title: 'Start this lab again?', text: 'The steps are cleared and the lab is prepared again. Things you created elsewhere are not touched.', yes: 'Start over' }))) return;
    btn.disabled = true; // some labs need half a minute
    btn.textContent = 'Preparing the lab…';
    await post('/api/lab/open', { level: level.id, lesson: lesson.id, reset: true }).catch((e) => toast(e.message, 'bad'));
    steps.forEach((s) => { s.done = false; s.noteHtml = ''; if (s.predict) s.predict.choice = null; if (s.file) s.file.made = false; });
    lesson.done = false;
    bus.emit('lab', lesson); // the learner may have left and come back meanwhile
  }

  // Follow the learner: after every command, when a file is saved, and every few
  // seconds for things done outside the hooked shell (inside a container, say).
  // What a command does depends on the moment: the first `docker run` downloads the
  // image, the second does not. So it is explained as it was when it started.
  const said = new Map(); // command -> its explanation
  watch(bus.on('cmd', (cmd) => {
    if (cmd.phase === 'start') said.set(cmd.cmd, visual.explanationOf(cmd));
    setTimeout(() => check(), cmd.phase === 'start' ? 900 : 60);
  }));
  watch(bus.on('file-saved', (path) => { fileMade(path, false); check(); }));
  watch(bus.on('lab', (l) => { if (l === lesson) draw(); }));
  const poll = setInterval(() => { const k = active(); if (k >= 0 && steps[k].hasTest && !document.hidden) check(); }, 4000);
  watch(() => clearInterval(poll));

  prepare(level, lesson, watch, (res) => { if (apply(res)) draw(); });
  draw();
  if (typing) terminal.focus(); else focusStep();
}

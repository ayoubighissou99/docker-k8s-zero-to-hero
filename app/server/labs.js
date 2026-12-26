// Guided labs inside lessons: each step is ticked off automatically, either
// because the learner ran a matching command or because the real system now
// looks the way the step asked for.
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.js';
import { normalizeCommand } from './course.js';
import { checkEnv, runCheck } from './exam.js';
import { progress } from './progress.js';
import { commands } from './terminal.js';
import { runScript } from './util.js';

// Per lab: only commands run after this moment count for the current step.
const clocks = new Map();
const key = (level, lesson) => `${level.id}/${lesson.id}`;

function stepsDone(level, lesson) {
  const saved = progress.lesson(level.id, lesson.id).steps || [];
  return lesson.lab.steps.map((_, i) => !!saved[i]);
}

/**
 * Called when the learner opens a lesson that has a lab. `ready` is false
 * while the level needs the Kubernetes cluster and it is not running yet: the
 * lab is then prepared later, when the page asks again.
 */
export async function open(level, lesson, { reset = false, ready = true } = {}) {
  const k = key(level, lesson);
  const p = progress.lesson(level.id, lesson.id);
  if (reset) { p.steps = []; p.done = false; p.predictions = {}; clocks.delete(k); progress.save(); }
  if (!ready) return { steps: stepsDone(level, lesson), waiting: true };
  const fresh = !clocks.has(k);
  if (fresh) {
    clocks.set(k, Date.now());
    // Prepare a clean starting point, but never under a half-finished lab.
    if (lesson.lab.setup && !(p.steps || []).some(Boolean)) {
      await runScript(lesson.lab.setup, { env: checkEnv(), timeout: 120_000, strict: false });
    }
  }
  progress.save();
  return { steps: stepsDone(level, lesson) };
}

export async function check(level, lesson, index, { confirm = false } = {}) {
  const step = lesson.lab.steps[index];
  if (!step) return { ok: false };
  const k = key(level, lesson);
  if (!clocks.has(k)) clocks.set(k, Date.now() - 5 * 60_000);
  const { expect } = step;
  let ok = true;
  let matched = null;

  if (expect.manual) ok = confirm;
  if (ok && expect.cmdRe) {
    matched = commands.since(clocks.get(k)).find((e) => {
      // 130 = stopped with Ctrl+C, the normal way to leave `logs -f`, `get -w` and friends.
      const finishedOk = e.end !== null && (e.exit === 0 || e.exit === 130 || expect.anyExit);
      const stillRunning = e.end === null && Date.now() - e.start > 400; // e.g. `docker logs -f`
      return (finishedOk || stillRunning) && expect.cmdRe.test(normalizeCommand(e.cmd));
    });
    ok = !!matched;
  }
  if (ok && expect.test) ok = await runCheck(expect.test, step.wait);

  if (ok) {
    const p = progress.lesson(level.id, lesson.id);
    p.steps = lesson.lab.steps.map((_, i) => !!p.steps?.[i] || i === index);
    if (p.steps.every(Boolean)) p.done = true;
    // Later commands may already belong to the next step: move the clock only
    // just past the command that satisfied this one.
    if (matched) clocks.set(k, matched.start + 1);
    progress.save();
  }
  return { ok, steps: stepsDone(level, lesson), noteHtml: ok ? step.noteHtml : '' };
}

/** Remember what the learner predicted for a step. The first guess is the one that counts. */
export function predict(level, lesson, index, choice) {
  const step = lesson.lab?.steps[index];
  if (!step?.predict || !Number.isInteger(choice) || choice < 0 || choice >= step.predict.options.length) return { ok: false };
  const p = progress.lesson(level.id, lesson.id);
  p.predictions ||= {};
  if (p.predictions[index] == null) p.predictions[index] = choice;
  progress.save();
  return { ok: true, choice: p.predictions[index] };
}

/** "Create this file for me" button on a lab step. */
export function writeStepFile(lesson, index) {
  const file = lesson.lab?.steps[index]?.file;
  if (!file) return { ok: false };
  const target = path.join(HOME, file.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, file.content);
  return { ok: true, path: file.path };
}

// Exams are graded here, on the server: the browser never receives which
// option is correct until the learner has answered.
import { ADMIN_KUBECONFIG, LEARNER_KUBECONFIG, PASS_MARK } from './config.js';
import { normalizeCommand } from './course.js';
import { progress } from './progress.js';
import { runScript, shuffle, sleep } from './util.js';

/** Checks and setups run as cluster admin, whatever context the learner chose. */
export const checkEnv = () => ({ KUBECONFIG: ADMIN_KUBECONFIG, LEARNER_KUBECONFIG });

/** Run a check; keep retrying for `wait` seconds (clusters need time to settle). */
export async function runCheck(script, wait = 0) {
  const until = Date.now() + wait * 1000;
  for (;;) {
    const r = await runScript(script, { env: checkEnv(), timeout: 45_000 });
    if (r.ok || Date.now() >= until) return r.ok;
    await sleep(2000);
  }
}

function attemptFor(level, restart) {
  const total = level.exam.questions.length;
  let a = progress.data.attempts[level.id];
  if (!a || restart || a.rev !== level.exam.rev) {
    a = { rev: level.exam.rev, startedAt: Date.now(), total, order: {}, answers: {}, prepared: {} };
    for (const q of level.exam.questions) if (q.options) a.order[q.id] = shuffle(q.options.map((_, i) => i));
    progress.data.attempts[level.id] = a;
    progress.save();
  }
  return a;
}

const summary = (level, a) => ({
  total: a.total,
  answered: Object.keys(a.answers).length,
  correct: Object.values(a.answers).filter((x) => x.correct).length,
  results: level.exam.questions.map((q) => (a.answers[q.id] ? a.answers[q.id].correct : null)),
  difficulties: level.exam.questions.map((q) => q.difficulty),
  passMark: PASS_MARK,
});

/** What the learner sees once a question is answered. */
function reveal(q, a) {
  const ans = a.answers[q.id];
  const out = { correct: ans.correct, explainHtml: q.explainHtml, given: ans.given ?? null };
  if (q.options) out.correctOptions = a.order[q.id].map((orig, shown) => (q.options[orig].correct ? shown : -1)).filter((i) => i >= 0);
  if (q.type === 'fill') out.answer = q.answer;
  if (q.type === 'task') out.solution = q.solution;
  return out;
}

export function start(level, restart = false) {
  const a = attemptFor(level, restart);
  const next = level.exam.questions.findIndex((q) => !a.answers[q.id]);
  return { ...summary(level, a), next: next < 0 ? a.total : next };
}

export function current(level) {
  const a = progress.data.attempts[level.id];
  if (!a || a.rev !== level.exam.rev) return null;
  return summary(level, a);
}

export async function question(level, i) {
  const a = attemptFor(level, false);
  const q = level.exam.questions[i];
  if (!q) return null;
  if (q.type === 'task' && q.setup && !a.prepared[q.id] && !a.answers[q.id]) {
    a.prepared[q.id] = true;
    progress.save();
    await runScript(q.setup, { env: checkEnv(), timeout: 120_000, strict: false });
  }
  const out = {
    i, total: a.total, id: q.id, type: q.type, difficulty: q.difficulty, promptHtml: q.promptHtml, hintHtml: q.hintHtml,
    ...(q.options ? { options: a.order[q.id].map((orig) => q.options[orig].html) } : {}),
    ...(q.type === 'task' ? { wait: q.wait } : {}),
  };
  if (a.answers[q.id]) out.result = reveal(q, a);
  return out;
}

export async function answer(level, i, payload = {}) {
  const a = attemptFor(level, false);
  const q = level.exam.questions[i];
  if (!q) return { error: 'No such question.' };
  if (a.answers[q.id]) return { result: reveal(q, a), ...summary(level, a) };

  let correct = false;
  let given = null;
  if (q.type === 'choice') {
    const shown = Number(payload.answer);
    const orig = a.order[q.id][shown];
    if (orig === undefined) return { error: 'Pick one of the options.' };
    correct = q.options[orig].correct;
    given = [shown];
  } else if (q.type === 'multi') {
    const shown = [...new Set((Array.isArray(payload.answer) ? payload.answer : []).map(Number))].filter((n) => a.order[q.id][n] !== undefined);
    if (!shown.length) return { error: 'Pick at least one option.' };
    const picked = new Set(shown.map((n) => a.order[q.id][n]));
    correct = q.options.every((o, idx) => o.correct === picked.has(idx));
    given = shown.sort((x, y) => x - y);
  } else if (q.type === 'fill') {
    const text = normalizeCommand(payload.answer ?? '');
    if (!text) return { error: 'Type your answer first.' };
    correct = q.accept.some((re) => re.test(text));
    given = text.slice(0, 300);
  } else if (q.type === 'task') {
    if (payload.giveUp) {
      correct = false;
    } else {
      correct = await runCheck(q.check, q.wait);
      // A failed check is not final: the learner can keep working and retry.
      if (!correct) return { pending: true, passed: false, ...summary(level, a) };
    }
  }
  a.answers[q.id] = { correct, given, at: Date.now() };
  progress.save();
  return { result: reveal(q, a), ...summary(level, a) };
}

export function finish(level) {
  const a = progress.data.attempts[level.id];
  if (!a) return { error: 'No exam in progress.' };
  const total = level.exam.questions.length;
  const correct = level.exam.questions.filter((q) => a.answers[q.id]?.correct).length;
  const score = total ? correct / total : 0;
  const review = level.exam.questions.map((q, i) => ({
    i, type: q.type, difficulty: q.difficulty, promptHtml: q.promptHtml,
    answered: !!a.answers[q.id],
    correct: !!a.answers[q.id]?.correct,
    explainHtml: q.explainHtml,
    ...(q.type === 'fill' ? { answer: q.answer, given: a.answers[q.id]?.given ?? null } : {}),
    ...(q.type === 'task' ? { solution: q.solution } : {}),
    ...(q.options ? { options: q.options.map((o) => ({ html: o.html, correct: o.correct })) } : {}),
  }));
  const exam = progress.recordExam(level.id, score);
  delete progress.data.attempts[level.id];
  progress.save();
  return { score, correct, total, passed: score >= PASS_MARK, passMark: PASS_MARK, best: exam.best, attempts: exam.attempts, review };
}

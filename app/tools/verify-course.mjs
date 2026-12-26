#!/usr/bin/env node
// Proves that the hands-on parts of the course really work, by doing them.
// Run it INSIDE a running lab (see scripts/dev/verify-level.sh):
//
//   node tools/verify-course.mjs                     every level
//   node tools/verify-course.mjs --level docker-03   one level (repeatable)
//   node tools/verify-course.mjs --track kubernetes  one track
//
// For every lab step: run the suggested command (or its `solution`) and
// confirm the step's check passes afterwards.
// For every hands-on exam task: confirm the check FAILS before the task is
// solved, run the model solution, and confirm the check then PASSES.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { COURSE_DIR, HOME, PORT } from '../server/config.js';
import { loadCourse, normalizeCommand } from '../server/course.js';
import { checkEnv, runCheck } from '../server/exam.js';
import { runScript, sleep } from '../server/util.js';

const args = process.argv.slice(2);
const wanted = [];
let trackFilter = null;
let verbose = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--level') wanted.push(args[++i]);
  else if (args[i] === '--track') trackFilter = args[++i];
  else if (args[i] === '--verbose' || args[i] === '-v') verbose = true;
}

const c = { red: (s) => `\x1b[31m${s}\x1b[0m`, green: (s) => `\x1b[32m${s}\x1b[0m`, yellow: (s) => `\x1b[33m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m`, bold: (s) => `\x1b[1m${s}\x1b[0m` };
const tail = (r) => `${r.out}${r.err}`.trim().split('\n').slice(-6).map((l) => `        ${l}`).join('\n');

function call(method, path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { Host: `localhost:${PORT}`, 'Content-Type': 'application/json' } }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({}); } });
    });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  });
}

async function ensureCluster() {
  let info = (await call('GET', '/api/bootstrap')).kube;
  if (info?.status === 'ready') return;
  process.stdout.write(c.dim('  starting the Kubernetes cluster…'));
  await call('POST', '/api/kube/start');
  for (let i = 0; i < 240; i++) {
    await sleep(2000);
    info = (await call('GET', '/api/bootstrap')).kube;
    if (info.status === 'ready') { console.log(c.dim(' ready')); return; }
    if (info.status === 'error') throw new Error(`cluster failed to start: ${info.message}`);
  }
  throw new Error('cluster did not become ready in 8 minutes');
}

/** Run a failing check once more with tracing: the last lines show the assertion that failed and the values it saw. */
async function why(script) {
  const r = await runScript(`set -x\n${script}`, { env: checkEnv(), timeout: 45_000 });
  const lines = r.err.split('\n').filter((l) => l.startsWith('+')).slice(-4).map((l) => `        ${l.slice(0, 200)}`);
  return lines.length ? `\n        last commands of the check:\n${lines.join('\n')}` : '';
}

const course = loadCourse(COURSE_DIR);
const levels = course.tracks
  .filter((t) => !trackFilter || t.id === trackFilter)
  .flatMap((t) => t.levels)
  .filter((l) => !wanted.length || wanted.includes(l.id));
if (!levels.length) {
  console.error('No matching level. Known ids:', [...course.byId.keys()].join(', '));
  process.exit(2);
}
const structural = course.problems.filter((p) => p.level === 'error' && levels.some((l) => p.where.includes(l.dir)));
if (structural.length) {
  console.error(c.red('Fix these first (node tools/validate-course.mjs):'));
  for (const p of structural) console.error(`  x ${p.where}: ${p.msg}`);
  process.exit(1);
}

let failures = 0;
let warnings = 0;
let passed = 0;
const fail = (where, msg, detail = '') => { failures++; console.log(`    ${c.red('FAIL')} ${where}: ${msg}${detail ? `\n${c.dim(detail)}` : ''}`); };
const warn = (where, msg) => { warnings++; console.log(`    ${c.yellow('warn')} ${where}: ${msg}`); };
const ok = (where, msg = '') => { passed++; if (verbose) console.log(`    ${c.green('ok  ')} ${where}${msg ? c.dim(`  ${msg}`) : ''}`); };

for (const level of levels) {
  console.log(c.bold(`\n${level.id}  ${level.title}`));
  const kube = level.track === 'kubernetes';
  if (kube) await ensureCluster();
  const timeout = kube ? 420_000 : 300_000;

  for (const lesson of level.lessons) {
    if (!lesson.lab) continue;
    console.log(`  lab: ${lesson.id}`);
    if (lesson.lab.setup) await runScript(lesson.lab.setup, { env: checkEnv(), timeout, strict: false });
    for (const [i, step] of lesson.lab.steps.entries()) {
      const where = `step ${i + 1}`;
      const { expect } = step;
      if (expect.manual && !expect.test) { ok(where, 'manual'); continue; }
      if (expect.test && (await runCheck(expect.test, 0))) warn(where, 'its check already passes before the step is done (does the check really test this step?)');
      // A learner presses "Create this file"; do the same.
      if (step.file) {
        const target = path.join(HOME, step.file.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, step.file.content);
      }
      const script = step.solution || step.command || (step.file ? 'true' : null);
      if (!script) { fail(where, 'has neither "command" nor "solution", so it cannot be verified'); continue; }
      if (expect.cmdRe && step.solution && !step.command) {
        const lines = step.solution.split('\n').map(normalizeCommand).filter(Boolean);
        if (!lines.some((l) => expect.cmdRe.test(l))) warn(where, `no line of the solution matches expect.cmd (${expect.cmd})`);
      }

      let r = await runScript(script, { timeout });
      // A learner whose curl is refused one second after starting something
      // simply tries again; so does the verifier, for plain network probes.
      if (!r.ok && !expect.anyExit && !step.solution && /^\s*(curl|wget)\b/.test(script)) {
        for (let n = 0; n < 6 && !r.ok; n++) { await sleep(4000); r = await runScript(script, { timeout }); }
      }
      if (!r.ok && !expect.anyExit) { fail(where, `the command failed (exit ${r.code}): ${script.trim().split('\n')[0]}`, tail(r)); continue; }
      if (expect.test && !(await runCheck(expect.test, step.wait || (kube ? 60 : 5)))) { fail(where, 'the check does not pass after running the command', `        check: ${expect.testSrc.trim().split('\n').join('\n               ')}${await why(expect.test)}`); continue; }
      ok(where, script.trim().split('\n')[0].slice(0, 70));
    }
  }

  const tasks = level.exam.questions.filter((q) => q.type === 'task');
  if (tasks.length) console.log(`  exam: ${tasks.length} hands-on tasks`);
  for (const q of tasks) {
    const where = `task ${q.id}`;
    if (q.setup) {
      const s = await runScript(q.setup, { env: checkEnv(), timeout, strict: false });
      if (verbose && !s.ok) console.log(c.dim(`    (setup of ${q.id} ended with exit ${s.code})`));
    }
    if (await runCheck(q.check, 0)) { fail(where, 'the check passes BEFORE the task is solved (the learner would get the point for free)'); continue; }
    const r = await runScript(q.solution, { timeout });
    if (!r.ok) { fail(where, `the model solution failed (exit ${r.code})`, tail(r)); continue; }
    if (!(await runCheck(q.check, q.wait || (kube ? 90 : 5)))) { fail(where, 'the check does not pass after the model solution', `        check: ${q.checkSrc.trim().split('\n').join('\n               ')}${await why(q.check)}`); continue; }
    ok(where);
  }
}

console.log(`\n${failures ? c.red(`${failures} failure(s)`) : c.green('all checks passed')}, ${passed} verified, ${warnings} warning(s)`);
process.exit(failures ? 1 : 0);

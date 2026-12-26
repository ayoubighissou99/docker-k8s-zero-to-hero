import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { HOME, labEnv } from './config.js';

const MAX_OUT = 400_000;
const keep = (s, add) => {
  s += add;
  return s.length > MAX_OUT ? s.slice(-MAX_OUT / 2) : s;
};

/**
 * Run a program and collect its output. Never rejects: failures come back as a
 * non-zero `code`. The child gets its own process group so a timeout also
 * kills anything it started in the background.
 */
export function run(cmd, args = [], { timeout = 30_000, env, cwd, input, onLine } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let settled = false;
    let child;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, out, err, ok: code === 0 });
    };
    try {
      child = spawn(cmd, args, { env: env || process.env, cwd, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return resolve({ code: 127, out: '', err: String(e), ok: false });
    }
    const timer = setTimeout(() => {
      err += '\n[timed out]';
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
      finish(124);
    }, timeout);
    const feed = (which) => (d) => {
      const s = d.toString();
      if (which === 'out') out = keep(out, s); else err = keep(err, s);
      if (onLine) for (const l of s.split('\n')) if (l.trim()) onLine(l);
    };
    child.stdout.on('data', feed('out'));
    child.stderr.on('data', feed('err'));
    child.on('error', (e) => { err += String(e); finish(127); });
    child.on('close', (code, sig) => finish(code ?? (sig ? 137 : 1)));
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/**
 * Run a bash snippet from the course (a lab check, a setup, a solution) the
 * way the learner's shell would. `-e` makes every line an assertion: the
 * snippet passes only if all of its lines succeed.
 */
export function runScript(script, { timeout = 30_000, env = {}, strict = true } = {}) {
  return run('bash', [strict ? '-ec' : '-c', script], { timeout, cwd: HOME, env: labEnv(env) });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const hash = (value) =>
  crypto.createHash('sha1').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex').slice(0, 12);

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Collapse runs of calls into one, `ms` after the last call. */
export function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

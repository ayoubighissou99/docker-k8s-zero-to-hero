// Web server of the lab: serves the course UI, the API behind it, the
// terminal websocket and the live-state websocket.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import YAML from 'yaml';
import {
  ALLOWED_HOSTS, BIND, COURSE_DIR, DEV, HOME, HOOK_PORT, IN_LAB, KUBE_PROXY_PORT, PASS_MARK, PORT, PUBLIC_DIR, STATE_DIR, VERSION,
} from './config.js';
import { loadCourse } from './course.js';
import { dockerState } from './dockerState.js';
import { engine } from './engine.js';
import * as exam from './exam.js';
import * as files from './files.js';
import { kube } from './kube.js';
import * as labs from './labs.js';
import { progress } from './progress.js';
import { attachTerminal, closeTerminal, commands, killAllTerminals } from './terminal.js';
import { log } from './util.js';

const require = createRequire(import.meta.url);

// ------------------------------------------------------------------ course
let course = loadCourse(COURSE_DIR);
function reportCourse() {
  const errors = course.problems.filter((p) => p.level === 'error');
  for (const p of errors) log(`course error: ${p.where}: ${p.msg}`);
  const levels = course.tracks.reduce((n, t) => n + t.levels.length, 0);
  log(`course: ${course.tracks.length} tracks, ${levels} levels${errors.length ? `, ${errors.length} error(s)` : ''}`);
}
reportCourse();
if (DEV) {
  // Authors see their edits on the next page load.
  let timer = null;
  fs.watch(COURSE_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => { course = loadCourse(COURSE_DIR); reportCourse(); hub.broadcast({ type: 'course-changed' }); }, 300);
  });
}

// ------------------------------------------------------------------ helpers
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function findLevel(id, { needUnlocked = true } = {}) {
  const level = course.byId.get(id);
  if (!level) throw new HttpError(404, 'No such level.');
  const track = course.tracks.find((t) => t.id === level.track);
  if (needUnlocked && !progress.unlocked(track, level.index)) {
    throw new HttpError(403, `This level is locked. Score ${Math.round(PASS_MARK * 100)}% on the previous level's exam to open it.`);
  }
  return level;
}
function findLesson(level, id) {
  const lesson = level.lessons.find((l) => l.id === id);
  if (!lesson) throw new HttpError(404, 'No such lesson.');
  return lesson;
}

function outline() {
  return course.tracks.map((track) => ({
    id: track.id,
    title: track.title,
    tagline: track.tagline,
    description: track.description,
    levels: track.levels.map((level) => {
      const p = progress.data.levels[level.id] || { lessons: {}, exam: null };
      return {
        id: level.id,
        index: level.index,
        title: level.title,
        tier: level.tier,
        summary: level.summary,
        minutes: level.minutes,
        lessons: level.lessons.length,
        lessonsDone: level.lessons.filter((l) => p.lessons[l.id]?.done).length,
        questions: level.exam.questions.length,
        tasks: level.exam.tasks,
        unlocked: progress.unlocked(track, level.index),
        passed: progress.passed(level.id),
        best: p.exam?.best ?? null,
        attempts: p.exam?.attempts ?? 0,
        examInProgress: !!progress.data.attempts[level.id],
      };
    }),
  }));
}

function levelDetail(level) {
  const track = course.tracks.find((t) => t.id === level.track);
  const p = progress.level(level.id);
  const sibling = (i) => {
    const l = track.levels[i];
    return l ? { id: l.id, title: l.title, unlocked: progress.unlocked(track, l.index) } : null;
  };
  return {
    id: level.id,
    track: { id: track.id, title: track.title },
    index: level.index,
    title: level.title,
    tier: level.tier,
    summary: level.summary,
    minutes: level.minutes,
    objectives: level.objectives,
    prev: sibling(level.index - 1),
    next: sibling(level.index + 1),
    lessons: level.lessons.map((lesson) => {
      const lp = p.lessons[lesson.id] || { done: false, steps: [] };
      return {
        id: lesson.id,
        title: lesson.title,
        html: lesson.html,
        scene: lesson.scene,
        done: !!lp.done,
        lab: lesson.lab && {
          introHtml: lesson.lab.introHtml,
          steps: lesson.lab.steps.map((s, i) => ({
            doHtml: s.doHtml,
            command: s.command,
            file: s.file,
            manual: s.expect.manual,
            hasTest: !!s.expect.test,
            solution: s.command ? null : s.solution,
            done: !!lp.steps?.[i],
            noteHtml: lp.steps?.[i] ? s.noteHtml : '',
            predict: s.predict && { ...s.predict, choice: lp.predictions?.[i] ?? null },
          })),
        },
      };
    }),
    exam: {
      count: level.exam.questions.length,
      tasks: level.exam.tasks,
      introHtml: level.exam.introHtml,
      passMark: PASS_MARK,
      best: p.exam?.best ?? null,
      last: p.exam?.last ?? null,
      attempts: p.exam?.attempts ?? 0,
      passed: progress.passed(level.id),
      inProgress: exam.current(level),
    },
  };
}

// ------------------------------------------------------------------ API
const routes = [];
const on = (method, pattern, handler) =>
  routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });

on('GET', '/api/health', () => ({ ok: true, engine: engine.status }));

on('GET', '/api/bootstrap', () => ({
  version: VERSION,
  passMark: PASS_MARK,
  tracks: outline(),
  engine: { status: engine.status, version: engine.version },
  kube: kube.info(),
  lastVisited: progress.data.lastVisited,
  problems: DEV ? course.problems : [],
}));

on('GET', '/api/levels/:id', ({ params }) => levelDetail(findLevel(params.id)));

on('POST', '/api/visit', ({ body }) => {
  progress.data.lastVisited = { level: String(body.level || ''), lesson: body.lesson ? String(body.lesson) : null, exam: !!body.exam };
  progress.save();
  return { ok: true };
});

on('POST', '/api/lesson/done', ({ body }) => {
  const level = findLevel(body.level);
  const lesson = findLesson(level, body.lesson);
  progress.lesson(level.id, lesson.id).done = true;
  progress.save();
  return { ok: true };
});

on('POST', '/api/lab/open', ({ body }) => {
  const level = findLevel(body.level);
  const lesson = findLesson(level, body.lesson);
  if (!lesson.lab) return { steps: [] };
  return labs.open(level, lesson, { reset: !!body.reset, ready: level.track !== 'kubernetes' || kube.status === 'ready' });
});

on('POST', '/api/lab/check', ({ body }) => {
  const level = findLevel(body.level);
  const lesson = findLesson(level, body.lesson);
  if (!lesson.lab) throw new HttpError(400, 'This lesson has no lab.');
  return labs.check(level, lesson, Number(body.step), { confirm: !!body.confirm });
});

on('POST', '/api/lab/predict', ({ body }) => {
  const level = findLevel(body.level);
  return labs.predict(level, findLesson(level, body.lesson), Number(body.step), Number(body.choice));
});

on('POST', '/api/lab/file', ({ body }) => {
  const level = findLevel(body.level);
  return labs.writeStepFile(findLesson(level, body.lesson), Number(body.step));
});

// Kubernetes exams prepare and check things in the cluster, so it must be up.
function examLevel(id) {
  const level = findLevel(id);
  if (level.track === 'kubernetes' && kube.status !== 'ready') {
    throw new HttpError(409, 'Start your Kubernetes cluster first (the button at the top of this page), then continue the exam.');
  }
  return level;
}
on('POST', '/api/exam/start', ({ body }) => exam.start(examLevel(body.level), !!body.restart));
on('GET', '/api/exam/question', async ({ query }) => {
  const q = await exam.question(examLevel(query.get('level')), Number(query.get('i')));
  if (!q) throw new HttpError(404, 'No such question.');
  return q;
});
on('POST', '/api/exam/answer', ({ body }) => exam.answer(examLevel(body.level), Number(body.i), body));
on('POST', '/api/exam/finish', ({ body }) => {
  const level = findLevel(body.level);
  const result = exam.finish(level);
  if (result.error) throw new HttpError(400, result.error);
  const track = course.tracks.find((t) => t.id === level.track);
  const next = track.levels[level.index + 1];
  return { ...result, next: next ? { id: next.id, title: next.title, unlocked: progress.unlocked(track, next.index) } : null };
});

on('POST', '/api/kube/start', () => { kube.ensure(); return kube.info(); });
on('POST', '/api/kube/stop', () => { kube.stopCluster(); return kube.info(); });
on('POST', '/api/kube/rebuild', () => { kube.rebuild(); return kube.info(); });
on('POST', '/api/sandbox/reset', async ({ body }) => { await dockerState.reset({ images: !!body.images }); return { ok: true }; });
on('POST', '/api/progress/reset', () => { progress.reset(); return { ok: true }; });
on('POST', '/api/terminal/close', ({ body }) => { closeTerminal(String(body.sid || '')); return { ok: true }; });

on('GET', '/api/files', ({ query }) => files.list(query.get('dir') || ''));
on('GET', '/api/file', ({ query }) => files.read(query.get('path') || ''));
on('PUT', '/api/file', ({ body }) => files.write(String(body.path || ''), String(body.content ?? '')));
on('DELETE', '/api/file', ({ query }) => files.remove(query.get('path') || ''));

// Which objects does a manifest describe? Lets the explainer say "this file
// creates a Deployment and a Service" when the learner runs kubectl apply -f.
on('GET', '/api/manifest', ({ query }) => {
  const cwd = query.get('cwd') || HOME;
  const objects = [];
  for (const name of query.getAll('file').slice(0, 5)) {
    const abs = path.resolve(cwd, name.replace(/^~(?=\/|$)/, HOME));
    if (abs !== HOME && !abs.startsWith(HOME + path.sep)) continue;
    let paths = [];
    try {
      paths = fs.statSync(abs).isDirectory()
        ? fs.readdirSync(abs).filter((n) => /\.(ya?ml|json)$/.test(n)).map((n) => path.join(abs, n))
        : [abs];
    } catch { continue; }
    for (const p of paths.slice(0, 20)) {
      try {
        if (fs.statSync(p).size > 500_000) continue;
        for (const doc of YAML.parseAllDocuments(fs.readFileSync(p, 'utf8'))) {
          const o = doc.toJS();
          if (o?.kind && o.kind !== 'List') objects.push({ kind: o.kind, name: o.metadata?.name || null, replicas: o.spec?.replicas ?? null });
        }
      } catch { /* not valid YAML: kubectl will say so */ }
    }
  }
  return { objects: objects.slice(0, 30) };
});

// ------------------------------------------------------------------ security
// The lab hands out a root shell, so only pages served by this very app may
// talk to it: reject foreign Host headers (DNS rebinding) and cross-site
// requests (a malicious website open in another tab).
function hostAllowed(req) {
  const host = String(req.headers.host || '');
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  return ALLOWED_HOSTS.has(name.toLowerCase());
}
function sameOrigin(req, { required = false } = {}) {
  const origin = req.headers.origin;
  if (!origin) return !required;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false; // includes "null", the origin of sandboxed preview pages
  }
}

// ------------------------------------------------------------------ static
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.map': 'application/json', '.woff2': 'font/woff2',
};
const VENDOR = {
  '/vendor/xterm.mjs': '@xterm/xterm/lib/xterm.mjs',
  '/vendor/xterm.css': '@xterm/xterm/css/xterm.css',
  '/vendor/addon-fit.mjs': '@xterm/addon-fit/lib/addon-fit.mjs',
};
const vendorPath = (spec) => {
  const [scope, name, ...rest] = spec.split('/');
  return path.join(path.dirname(require.resolve(`${scope}/${name}/package.json`)), ...rest);
};

function sendFile(req, res, file) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    const etag = `"${stat.size}-${stat.mtimeMs | 0}"`;
    const headers = {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json');

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1_000_000) { reject(new HttpError(413, 'Request too large.')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString())); } catch { reject(new HttpError(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

// ------------------------------------------------------------------ preview
// Lets the learner look at a web server they started in the lab (for example
// `docker run -p 8080:80 nginx`) without publishing extra ports on their
// laptop. Pages are served sandboxed: they cannot reach the course API.
function preview(req, res, port, rest, search) {
  const p = Number(port);
  if (!Number.isInteger(p) || p < 1 || p > 65535 || [PORT, HOOK_PORT, KUBE_PROXY_PORT].includes(p)) return send(res, 400, 'Invalid port.');
  const headers = { ...req.headers, host: `localhost:${p}` };
  for (const h of ['origin', 'referer', 'cookie', 'connection', 'upgrade']) delete headers[h];
  const upstream = http.request({ host: '127.0.0.1', port: p, method: req.method, path: `/${rest}${search}`, headers, timeout: 15_000 }, (up) => {
    const out = { ...up.headers, 'content-security-policy': 'sandbox allow-scripts allow-forms', 'cache-control': 'no-store' };
    delete out['set-cookie'];
    if (typeof out.location === 'string' && out.location.startsWith('/')) out.location = `/preview/${p}${out.location}`;
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  const offline = () => {
    if (res.headersSent) return res.destroy();
    send(res, 502, `<!doctype html><meta charset="utf-8"><body style="font:15px system-ui;padding:32px;color:#475569">
<h3 style="margin:0 0 8px;color:#0f172a">Nothing is answering on port ${p} yet</h3>
<p>Start something that listens on it, for example:</p>
<pre style="background:#f1f5f9;padding:10px 14px;border-radius:8px">docker run -d -p ${p}:80 nginx</pre></body>`, 'text/html; charset=utf-8');
  };
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', offline);
  req.pipe(upstream);
}

// ------------------------------------------------------------------ server
const server = http.createServer(async (req, res) => {
  try {
    if (!hostAllowed(req)) return send(res, 403, 'This lab only answers on localhost.');
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    const pv = /^\/preview\/(\d+)(?:\/(.*))?$/.exec(url.pathname);
    if (pv) return preview(req, res, pv[1], pv[2] || '', url.search);

    if (pathname.startsWith('/api/')) {
      if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-site request refused.' });
      if (req.method === 'GET' && req.headers.origin && !sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-site request refused.' });
      for (const r of routes) {
        const m = r.method === req.method && r.re.exec(pathname);
        if (!m) continue;
        const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
        const result = await r.handler({ req, params: m.groups || {}, query: url.searchParams, body });
        return sendJson(res, 200, result ?? {});
      }
      return sendJson(res, 404, { error: 'Not found.' });
    }

    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, 'Method not allowed');
    if (VENDOR[pathname]) return sendFile(req, res, vendorPath(VENDOR[pathname]));
    const file = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden');
    return sendFile(req, res, file);
  } catch (e) {
    const status = e.status || (e.code === 'ENOENT' ? 404 : 500);
    if (status === 500) log('request failed:', req.method, req.url, e);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Something went wrong in the lab server.' : e.message });
  }
});

// ------------------------------------------------------------------ websockets
const wss = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });
const hub = {
  clients: new Set(),
  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.clients) if (ws.readyState === 1) ws.send(text);
  },
  add(ws) {
    this.clients.add(ws);
    kube.watch();
    ws.send(JSON.stringify({ type: 'engine', status: engine.status, version: engine.version }));
    ws.send(JSON.stringify({ type: 'docker', snapshot: dockerState.snapshot }));
    ws.send(JSON.stringify({ type: 'kube-status', ...kube.info() }));
    if (kube.snapshot) ws.send(JSON.stringify({ type: 'kube', snapshot: kube.snapshot }));
    ws.on('close', () => { this.clients.delete(ws); kube.unwatch(); });
    ws.on('error', () => {});
  },
};

server.on('upgrade', (req, socket, head) => {
  if (!hostAllowed(req) || !sameOrigin(req, { required: true })) return socket.destroy();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/ws/term') wss.handleUpgrade(req, socket, head, (ws) => attachTerminal(ws, url.searchParams.get('sid') || 'main'));
  else if (url.pathname === '/ws/events') wss.handleUpgrade(req, socket, head, (ws) => hub.add(ws));
  else socket.destroy();
});

engine.on('status', (status) => hub.broadcast({ type: 'engine', status, version: engine.version }));
dockerState.on('change', (snapshot) => hub.broadcast({ type: 'docker', snapshot }));
dockerState.on('activity', (activity) => hub.broadcast({ type: 'docker-activity', activity }));
kube.on('status', (info) => hub.broadcast({ type: 'kube-status', ...info }));
kube.on('change', (snapshot) => hub.broadcast({ type: 'kube', snapshot }));
commands.on('cmd', (cmd) => {
  hub.broadcast({ type: 'cmd', cmd });
  // Re-read the cluster right after a command that probably changed it.
  if (cmd.phase === 'end' && /\b(kubectl|helm|k)\b/.test(cmd.cmd)) kube.refresh(true);
});

// ------------------------------------------------------------------ boot
fs.mkdirSync(STATE_DIR, { recursive: true });
fs.mkdirSync(HOME, { recursive: true });
progress.load();
commands.listen();
engine.start();
dockerState.start();
kube.start();

server.listen(PORT, BIND, () => {
  log(`Docker & Kubernetes: Zero to Hero ${VERSION} is listening on port ${PORT}${IN_LAB ? '' : ' (development mode)'}`);
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  log('shutting down…');
  killAllTerminals();
  kube.shutdown();
  server.close();
  for (const ws of hub.clients) ws.terminate();
  await engine.stop();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('uncaughtException', (e) => log('uncaught exception:', e));
process.on('unhandledRejection', (e) => log('unhandled rejection:', e));

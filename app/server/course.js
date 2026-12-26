// Loads the course from disk (YAML + Markdown), checks it, and renders the
// Markdown to HTML. The same code backs the server and `npm run validate`.
//
// Layout:
//   course/<track>/track.yaml
//   course/<track>/<level>/level.yaml
//   course/<track>/<level>/lessons/<lesson>.md      (YAML front matter + Markdown)
//   course/<track>/<level>/exam.yaml
//
// The authoring guide is docs/AUTHORING.md.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import YAML from 'yaml';
import { hash } from './util.js';

export const TIERS = ['Beginner', 'Intermediate', 'Advanced', 'Pro'];
export const QUESTION_TYPES = ['choice', 'multi', 'fill', 'task'];
export const MIN_QUESTIONS = 20;
export const SCENE_KINDS = [
  'terminal', 'user', 'browser', 'internet', 'engine', 'registry', 'image', 'layer', 'container', 'app', 'process',
  'vm', 'os', 'kernel', 'hardware', 'server', 'volume', 'network', 'file', 'folder', 'db', 'lock', 'key', 'config',
  'cpu', 'memory', 'clock', 'pod', 'node', 'controlplane', 'apiserver', 'etcd', 'scheduler', 'controller', 'kubelet',
  'service', 'ingress', 'secret', 'deployment', 'replicaset', 'statefulset', 'daemonset', 'job', 'namespace', 'policy',
  'chart', 'check', 'cross', 'warning', 'box', 'note',
];
export const SCENE_TONES = ['blue', 'green', 'amber', 'red', 'purple', 'slate', 'teal', 'pink'];
export const SCENE_STATES = ['running', 'stopped', 'pending', 'error', 'ok', 'off'];

marked.setOptions({ gfm: true, breaks: false });
const md = (s) => (s == null ? '' : marked.parse(String(s).trim()));
const mdInline = (s) => (s == null ? '' : marked.parseInline(String(s).trim()));

/** Normalise a typed command before matching it against a pattern. */
export const normalizeCommand = (s) => String(s).replace(/^\s*\$\s+/, '').replace(/\s+/g, ' ').trim();

/**
 * Turn a check into a script in which EVERY line is an assertion.
 *
 * Plain `bash -e` has traps that would let a wrong answer pass: it ignores a
 * failing line that starts with `!`, and the left side of `a && b`. Wrapping
 * each line as `{ line; } || exit 1` removes them: the check passes only if
 * every line succeeds. So each line must be one complete command (a trailing
 * backslash continues it onto the next line).
 */
export function toAssertions(script) {
  const lines = [];
  let pending = '';
  for (const raw of String(script || '').split('\n')) {
    const line = pending + raw.trim();
    if (line.endsWith('\\')) { pending = `${line.slice(0, -1)} `; continue; }
    pending = '';
    if (!line || line.startsWith('#')) continue;
    lines.push(`{ ${line}\n} || exit 1`);
  }
  return lines.join('\n');
}

/** Does bash accept this script? (Used to catch multi-line constructs in checks.) */
function syntaxError(script) {
  const r = spawnSync('bash', ['-n'], { input: script, encoding: 'utf8' });
  return r.status === 0 || r.error ? null : (r.stderr || 'syntax error').trim().split('\n')[0];
}

function compile(src, where, problems, { anchor = false } = {}) {
  try {
    return new RegExp(anchor ? `^(?:${src})$` : src);
  } catch (e) {
    problems.push({ level: 'error', where, msg: `invalid regular expression ${JSON.stringify(src)}: ${e.message}` });
    return null;
  }
}

function readYaml(file, problems) {
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch (e) {
    problems.push({ level: 'error', where: file, msg: `cannot read YAML: ${e.message.split('\n')[0]}` });
    return null;
  }
}

function readLesson(file, problems) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    problems.push({ level: 'error', where: file, msg: 'lesson file not found' });
    return null;
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) {
    problems.push({ level: 'error', where: file, msg: 'lesson must start with a YAML front matter block (--- … ---)' });
    return null;
  }
  try {
    return { meta: YAML.parse(m[1]) || {}, body: m[2] };
  } catch (e) {
    problems.push({ level: 'error', where: file, msg: `front matter is not valid YAML: ${e.message.split('\n')[0]}` });
    return null;
  }
}

// ------------------------------------------------------------------ scenes
function checkScene(scene, where, problems) {
  const err = (msg) => problems.push({ level: 'error', where, msg: `scene: ${msg}` });
  if (typeof scene !== 'object' || !scene) return err('must be a mapping');
  const [cols, rows] = scene.grid || [24, 14];
  if (!(cols >= 8 && cols <= 40 && rows >= 4 && rows <= 28)) err('grid must be [columns, rows] within 8..40 × 4..28');
  const ids = new Set();
  const place = (item, what) => {
    if (!item.id || typeof item.id !== 'string') return err(`${what} is missing an id`);
    if (ids.has(item.id)) err(`duplicate id "${item.id}"`);
    ids.add(item.id);
    const at = item.at;
    const size = item.size || [6, 3];
    if (!Array.isArray(size) || size.length !== 2 || !(size[0] > 0 && size[1] > 0)) return err(`${what} "${item.id}": size must be [width, height]`);
    if (!Array.isArray(at) || at.length !== 2) return err(`${what} "${item.id}" needs at: [column, row]`);
    if (at[0] < 0 || at[1] < 0 || at[0] + size[0] > cols || at[1] + size[1] > rows) {
      err(`${what} "${item.id}" does not fit in the ${cols}×${rows} grid`);
    }
    if (item.tone && !SCENE_TONES.includes(item.tone)) err(`"${item.id}": unknown tone "${item.tone}"`);
  };
  for (const b of scene.boxes || []) place(b, 'box');
  for (const n of scene.nodes || []) {
    place(n, 'node');
    if (!SCENE_KINDS.includes(n.kind)) err(`node "${n.id}": unknown kind "${n.kind}"`);
    if (n.state && !SCENE_STATES.includes(n.state)) err(`node "${n.id}": unknown state "${n.state}"`);
  }
  if (!(scene.nodes || []).length) err('needs at least one node');
  // Layout lint: catch what authors cannot see without rendering the scene.
  const warn = (msg) => problems.push({ level: 'warn', where, msg: `scene: ${msg}` });
  const rect = (n) => ({ x: n.at[0], y: n.at[1], w: (n.size || [6, 3])[0], h: (n.size || [6, 3])[1] });
  const placed = (scene.nodes || []).filter((n) => Array.isArray(n.at));
  const shown = placed.filter((n) => !n.hidden);
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      const a = rect(shown[i]);
      const b = rect(shown[j]);
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) err(`nodes "${shown[i].id}" and "${shown[j].id}" overlap`);
    }
  }
  for (const n of placed) {
    const r = rect(n);
    if (n.kind === 'note') continue;
    // The panel is about 440 px wide on a laptop; a character is about 6 px.
    const px = (r.w / cols) * 440;
    const roomy = r.w / cols >= 0.19 && r.h / cols >= 0.075;
    const perLine = Math.floor((px - (roomy ? 34 : 10)) / 6);
    const longest = Math.max(0, ...String(n.label || '').split(/\s+/).map((wd) => wd.length));
    const lines = Math.max(1, Math.floor(((r.h / cols) * 440 - 8) / 13));
    if (longest > perLine) warn(`node "${n.id}": the word "${String(n.label).split(/\s+/).find((wd) => wd.length === longest)}" is too long for a node ${r.w} columns wide (room for about ${perLine} characters per line)`);
    else if (String(n.label || '').length > perLine * Math.min(lines, 2)) warn(`node "${n.id}": label "${n.label}" will not fit; shorten it or enlarge the node`);
    if (n.sub && lines < 2 && String(n.label || '').length + String(n.sub).length + 1 > perLine) warn(`node "${n.id}": no room for the sub-label; make the node taller or drop "sub"`);
    if (r.w / cols < 0.11 || r.h / cols < 0.055) warn(`node "${n.id}" is very small (${r.w}×${r.h} on a ${cols}-column grid)`);
  }
  const sayMax = Math.max(0, ...(scene.steps || []).map((st) => String(st.say || '').length));
  if (sayMax > 260) warn(`a step caption is ${sayMax} characters long; keep captions under about 240 so they stay readable`);
  if ((scene.steps || []).length > 8) warn(`${scene.steps.length} steps is a lot; 4 to 7 keeps attention`);
  const nodeIds = new Set((scene.nodes || []).map((n) => n.id));
  for (const l of scene.links || []) {
    if (!nodeIds.has(l.from) || !nodeIds.has(l.to)) err(`link ${l.from} → ${l.to} points at an unknown node`);
    if (l.id) { if (ids.has(l.id)) err(`duplicate id "${l.id}"`); ids.add(l.id); }
  }
  if (!Array.isArray(scene.steps) || scene.steps.length < 2) return err('needs at least 2 steps');
  scene.steps.forEach((step, i) => {
    if (!step.say) err(`step ${i + 1} is missing "say"`);
    if (step.ask) buildPrediction(step.ask, `step ${i + 1} ask`, err);
    for (const action of step.do || []) {
      const [verb] = Object.keys(action);
      const arg = action[verb];
      const known = (id) => ids.has(id) || err(`step ${i + 1}: "${verb}" refers to unknown id "${id}"`);
      if (['show', 'hide', 'pulse', 'focus'].includes(verb)) (Array.isArray(arg) ? arg : [arg]).forEach(known);
      else if (verb === 'send') { nodeIds.has(arg.from) || known(arg.from); nodeIds.has(arg.to) || known(arg.to); }
      else if (verb === 'set') {
        known(arg.id);
        if (arg.state && !SCENE_STATES.includes(arg.state)) err(`step ${i + 1}: unknown state "${arg.state}"`);
        if (arg.kind && !SCENE_KINDS.includes(arg.kind)) err(`step ${i + 1}: unknown kind "${arg.kind}"`);
        if (arg.tone && !SCENE_TONES.includes(arg.tone)) err(`step ${i + 1}: unknown tone "${arg.tone}"`);
      } else if (verb === 'move') { known(arg.id); if (!Array.isArray(arg.at)) err(`step ${i + 1}: move needs at: [column, row]`); }
      else err(`step ${i + 1}: unknown action "${verb}"`);
    }
  });
}

/** A "predict first" question: one sentence and 2 to 4 options, exactly one of them correct. */
function buildPrediction(raw, at, err) {
  const opts = Array.isArray(raw?.options) ? raw.options : [];
  if (!raw?.question) err(`${at}: a prediction needs a "question"`);
  if (opts.length < 2 || opts.length > 4) err(`${at}: a prediction needs 2 to 4 options (found ${opts.length})`);
  if (opts.some((o) => !o || typeof o.text !== 'string')) err(`${at}: every prediction option needs "text"`);
  if (opts.filter((o) => o && o.correct === true).length !== 1) err(`${at}: exactly one prediction option must have correct: true`);
  return {
    questionHtml: mdInline(raw?.question),
    options: opts.map((o) => ({ html: mdInline(o?.text), correct: o?.correct === true })),
    explainHtml: md(raw?.explain),
  };
}

function buildScene(scene) {
  return {
    title: scene.title || '',
    grid: scene.grid || [24, 14],
    boxes: scene.boxes || [],
    nodes: scene.nodes || [],
    links: scene.links || [],
    steps: scene.steps.map((s) => ({
      say: mdInline(s.say),
      do: s.do || [],
      ask: s.ask ? buildPrediction(s.ask, 'scene', () => {}) : null,
    })),
  };
}

// ------------------------------------------------------------------ lessons
function buildLab(lab, where, problems) {
  const err = (msg) => problems.push({ level: 'error', where, msg: `lab: ${msg}` });
  if (!Array.isArray(lab.steps) || !lab.steps.length) { err('needs a non-empty "steps" list'); return null; }
  const steps = lab.steps.map((s, i) => {
    const at = `step ${i + 1}`;
    if (!s.do) err(`${at} is missing "do" (the instruction)`);
    const ex = s.expect || {};
    if (!ex.cmd && !ex.test && !ex.manual) err(`${at} needs expect.cmd, expect.test or expect.manual`);
    const cmdRe = ex.cmd ? compile(ex.cmd, `${where} ${at}`, problems) : null;
    if (cmdRe && s.command && !cmdRe.test(normalizeCommand(s.command))) {
      err(`${at}: expect.cmd does not match the suggested command "${s.command}"`);
    }
    if (ex.cmd && !s.command && !s.solution) err(`${at}: has expect.cmd but neither "command" nor "solution" to learn it from`);
    if (ex.test) { const bad = syntaxError(toAssertions(ex.test)); if (bad) err(`${at}: expect.test is not valid: every line must be one complete command (${bad})`); }
    if (!ex.manual && !s.command && !s.solution && !s.file) err(`${at}: needs "command" (shown to the learner), "file" or "solution" (hidden until asked for)`);
    if (s.file) {
      if (!s.file.path || s.file.content == null) err(`${at}: file needs "path" and "content"`);
      else if (path.isAbsolute(s.file.path) || s.file.path.split('/').includes('..')) err(`${at}: file.path must be relative to the home folder`);
    }
    return {
      doHtml: md(s.do),
      command: s.command || null,
      file: s.file ? { path: s.file.path, content: String(s.file.content) } : null,
      expect: { cmd: ex.cmd || null, cmdRe, test: ex.test ? toAssertions(ex.test) : null, testSrc: ex.test || null, anyExit: !!ex.anyExit, manual: !!ex.manual },
      wait: Number(s.wait || 0),
      solution: s.solution || null,
      noteHtml: md(s.note),
      predict: s.predict ? buildPrediction(s.predict, at, err) : null,
    };
  });
  return { introHtml: md(lab.intro), setup: lab.setup || null, steps };
}

// ------------------------------------------------------------------ exams
function buildExam(raw, where, problems) {
  const err = (msg) => problems.push({ level: 'error', where, msg });
  const warn = (msg) => problems.push({ level: 'warn', where, msg });
  const list = Array.isArray(raw?.questions) ? raw.questions : [];
  if (list.length < MIN_QUESTIONS) err(`an exam needs at least ${MIN_QUESTIONS} questions (found ${list.length})`);
  const seen = new Set();
  let last = 0;
  const questions = list.map((q, i) => {
    const at = `question ${i + 1}${q.id ? ` (${q.id})` : ''}`;
    if (!q.id) err(`${at}: missing id`);
    if (seen.has(q.id)) err(`${at}: duplicate id`);
    seen.add(q.id);
    if (!QUESTION_TYPES.includes(q.type)) err(`${at}: type must be one of ${QUESTION_TYPES.join(', ')}`);
    if (!Number.isInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) err(`${at}: difficulty must be an integer 1..5`);
    else if (q.difficulty < last) err(`${at}: questions must get harder: difficulty ${q.difficulty} comes after ${last}`);
    last = Math.max(last, q.difficulty || 0);
    if (!q.prompt) err(`${at}: missing prompt`);
    if (!q.explain) err(`${at}: missing explain (shown after answering)`);

    const out = {
      id: String(q.id), type: q.type, difficulty: q.difficulty, promptHtml: md(q.prompt), explainHtml: md(q.explain), hintHtml: md(q.hint),
    };
    if (q.type === 'choice' || q.type === 'multi') {
      const opts = Array.isArray(q.options) ? q.options : [];
      const right = opts.filter((o) => o && o.correct === true).length;
      if (opts.some((o) => !o || typeof o.text !== 'string')) err(`${at}: every option needs "text"`);
      if (opts.length < 3) err(`${at}: needs at least 3 options`);
      else if (opts.length < 4) warn(`${at}: 4 options make guessing harder`);
      if (q.type === 'choice' && right !== 1) err(`${at}: a "choice" question needs exactly one correct option (found ${right})`);
      if (q.type === 'multi' && (right < 2 || right >= opts.length)) err(`${at}: a "multi" question needs 2 or more correct options, but not all (found ${right} of ${opts.length})`);
      if (new Set(opts.map((o) => o?.text)).size !== opts.length) err(`${at}: duplicate options`);
      out.options = opts.map((o) => ({ html: mdInline(o?.text), correct: o?.correct === true }));
    } else if (q.type === 'fill') {
      const accept = Array.isArray(q.accept) ? q.accept : q.accept ? [q.accept] : [];
      if (!accept.length) err(`${at}: a "fill" question needs "accept" (list of patterns)`);
      if (!q.answer) err(`${at}: a "fill" question needs "answer" (the model answer shown afterwards)`);
      out.accept = accept.map((src) => compile(src, `${where} ${at}`, problems, { anchor: true })).filter(Boolean);
      out.answer = q.answer ? String(q.answer) : '';
      if (q.answer && out.accept.length && !out.accept.some((re) => re.test(normalizeCommand(q.answer)))) {
        err(`${at}: the model answer "${q.answer}" is not accepted by its own patterns`);
      }
    } else if (q.type === 'task') {
      if (!q.check) err(`${at}: a "task" needs "check" (bash, exit 0 = solved)`);
      if (!q.solution) err(`${at}: a "task" needs "solution" (bash that solves it; used by automated tests)`);
      out.setup = q.setup || null;
      out.check = toAssertions(q.check);
      out.checkSrc = q.check || '';
      if (q.check) { const bad = syntaxError(out.check); if (bad) err(`${at}: check is not valid: every line must be one complete command (${bad})`); }
      for (const [name, src] of [['setup', q.setup], ['solution', q.solution]]) {
        const bad = src ? syntaxError(src) : null;
        if (bad) err(`${at}: ${name} has a shell syntax error (${bad})`);
      }
      out.solution = q.solution || '';
      out.wait = Number(q.wait || 0);
    }
    return out;
  });
  const tasks = questions.filter((q) => q.type === 'task').length;
  if (list.length >= MIN_QUESTIONS) {
    if (tasks < 3) err(`an exam needs at least 3 hands-on "task" questions (found ${tasks})`);
    if (questions[0]?.difficulty > 2) err('the first question should be a warm-up (difficulty 1 or 2)');
    if (last < 4) err('the hardest questions should reach difficulty 4 or 5');
  }
  return { introHtml: md(raw?.intro), questions, tasks, rev: hash(raw || {}) };
}

// ------------------------------------------------------------------ course
export function loadCourse(root) {
  const problems = [];
  const tracks = [];
  const byId = new Map();
  const order = readYaml(path.join(root, 'course.yaml'), problems);
  for (const trackDir of order?.tracks || []) {
    const tdir = path.join(root, trackDir);
    const t = readYaml(path.join(tdir, 'track.yaml'), problems);
    if (!t) continue;
    for (const key of ['id', 'title', 'tagline']) if (!t[key]) problems.push({ level: 'error', where: `${trackDir}/track.yaml`, msg: `missing "${key}"` });
    const track = { id: t.id, title: t.title, tagline: t.tagline || '', description: mdInline(t.description), levels: [] };
    (t.levels || []).forEach((levelDir, index) => {
      const ldir = path.join(tdir, levelDir);
      const where = `${trackDir}/${levelDir}`;
      const l = readYaml(path.join(ldir, 'level.yaml'), problems);
      if (!l) return;
      const err = (msg) => problems.push({ level: 'error', where: `${where}/level.yaml`, msg });
      for (const key of ['id', 'title', 'summary']) if (!l[key]) err(`missing "${key}"`);
      if (!TIERS.includes(l.tier)) err(`tier must be one of ${TIERS.join(', ')}`);
      if (byId.has(l.id)) err(`duplicate level id "${l.id}"`);
      if (!Array.isArray(l.lessons) || !l.lessons.length) err('needs a "lessons" list');

      const lessons = [];
      for (const name of l.lessons || []) {
        const file = path.join(ldir, 'lessons', `${name}.md`);
        const rel = `${where}/lessons/${name}.md`;
        const parsed = readLesson(file, problems);
        if (!parsed) continue;
        if (!parsed.meta.title) problems.push({ level: 'error', where: rel, msg: 'missing "title" in front matter' });
        if (parsed.body.trim().length < 80) problems.push({ level: 'error', where: rel, msg: 'lesson text is missing or too short' });
        if (parsed.meta.scene) checkScene(parsed.meta.scene, rel, problems);
        const sceneOk = parsed.meta.scene && !problems.some((p) => p.where === rel && p.level === 'error' && p.msg.startsWith('scene:'));
        lessons.push({
          id: name,
          title: parsed.meta.title || name,
          html: md(parsed.body),
          scene: sceneOk ? buildScene(parsed.meta.scene) : null,
          lab: parsed.meta.lab ? buildLab(parsed.meta.lab, rel, problems) : null,
        });
      }
      const exam = buildExam(readYaml(path.join(ldir, 'exam.yaml'), problems), `${where}/exam.yaml`, problems);
      const level = {
        // Position among the levels that actually loaded (a broken or missing
        // level must not shift the unlock chain of the ones after it).
        id: l.id, track: track.id, dir: where, index: track.levels.length, title: l.title, tier: l.tier, summary: l.summary || '',
        minutes: l.minutes || null, objectives: (l.objectives || []).map(mdInline), lessons, exam,
      };
      track.levels.push(level);
      byId.set(level.id, level);
    });
    tracks.push(track);
  }
  if (!tracks.length) problems.push({ level: 'error', where: 'course.yaml', msg: 'no tracks found' });
  return { tracks, byId, problems };
}

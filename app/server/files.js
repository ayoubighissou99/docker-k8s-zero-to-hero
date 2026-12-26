// A small file browser/editor for the learner's home folder, so nobody has to
// fight a terminal text editor just to write a Dockerfile or a manifest.
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.js';

const MAX_BYTES = 300_000;
const HIDDEN = new Set(['.zero-to-hero', '.bash_history', '.kube', '.docker', '.cache', '.config', '.local', '.lesshst', '.viminfo']);

/** Resolve a path the browser sent, refusing anything outside the home folder. */
function inside(rel = '') {
  const target = path.resolve(HOME, `./${String(rel).replace(/^\/+/, '')}`);
  if (target !== HOME && !target.startsWith(HOME + path.sep)) throw Object.assign(new Error('Outside the home folder.'), { status: 400 });
  return target;
}
const relative = (abs) => path.relative(HOME, abs).split(path.sep).join('/');

export function list(dir = '') {
  const abs = inside(dir);
  let entries = [];
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch {
    return { dir: relative(abs), entries: [] };
  }
  return {
    dir: relative(abs),
    entries: entries
      .filter((e) => !(abs === HOME && HIDDEN.has(e.name)))
      .filter((e) => e.isDirectory() || e.isFile())
      .map((e) => ({ name: e.name, dir: e.isDirectory(), path: relative(path.join(abs, e.name)) }))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
      .slice(0, 500),
  };
}

export function read(file) {
  const abs = inside(file);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw Object.assign(new Error('Not a file.'), { status: 400 });
  if (stat.size > MAX_BYTES) throw Object.assign(new Error('This file is too large to edit here.'), { status: 413 });
  const buf = fs.readFileSync(abs);
  if (buf.includes(0)) throw Object.assign(new Error('This looks like a binary file.'), { status: 415 });
  return { path: relative(abs), content: buf.toString('utf8') };
}

export function write(file, content) {
  const abs = inside(file);
  if (abs === HOME) throw Object.assign(new Error('Give the file a name.'), { status: 400 });
  if (Buffer.byteLength(content) > MAX_BYTES) throw Object.assign(new Error('Too large.'), { status: 413 });
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return { path: relative(abs) };
}

export function remove(file) {
  const abs = inside(file);
  if (abs === HOME) throw Object.assign(new Error('Refusing to delete the home folder.'), { status: 400 });
  fs.rmSync(abs, { recursive: true, force: true });
  return { ok: true };
}

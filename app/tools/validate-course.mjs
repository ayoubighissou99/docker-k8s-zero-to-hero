#!/usr/bin/env node
// Checks the whole course for mistakes without needing Docker: file layout,
// YAML, exam rules (at least 20 questions that get harder, answers present,
// patterns that accept their own model answer…), lab steps and scenes.
//
//   node tools/validate-course.mjs [path/to/course]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCourse, MIN_QUESTIONS } from '../server/course.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] || path.join(here, '..', '..', 'course'));
const course = loadCourse(root);

const errors = course.problems.filter((p) => p.level === 'error');
const warnings = course.problems.filter((p) => p.level === 'warn');
const short = (w) => String(w).replace(`${root}/`, '');

for (const track of course.tracks) {
  console.log(`\n${track.title}`);
  for (const l of track.levels) {
    const labs = l.lessons.filter((x) => x.lab).length;
    const steps = l.lessons.reduce((n, x) => n + (x.lab?.steps.length || 0), 0);
    const scenes = l.lessons.filter((x) => x.scene).length;
    const predictions = l.lessons.reduce((n, x) => n + (x.lab?.steps.filter((st) => st.predict).length || 0) + (x.scene?.steps.filter((st) => st.ask).length || 0), 0);
    const q = l.exam.questions;
    const byType = ['choice', 'multi', 'fill', 'task'].map((t) => `${q.filter((x) => x.type === t).length} ${t}`).join(', ');
    const flag = q.length >= MIN_QUESTIONS ? ' ' : '!';
    console.log(` ${flag} ${String(l.index + 1).padStart(2)}. ${l.title.padEnd(40)} ${l.lessons.length} lessons, ${scenes} scenes, ${labs} labs (${steps} steps${predictions ? `, ${predictions} prediction${predictions === 1 ? '' : 's'}` : ''}), ${q.length} questions (${byType})`);
  }
}
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const p of warnings) console.log(`  - ${short(p.where)}: ${p.msg}`);
}
if (errors.length) {
  console.log(`\n${errors.length} error(s):`);
  for (const p of errors) console.log(`  x ${short(p.where)}: ${p.msg}`);
  process.exit(1);
}
const levels = course.tracks.reduce((n, t) => n + t.levels.length, 0);
const questions = course.tracks.reduce((n, t) => n + t.levels.reduce((m, l) => m + l.exam.questions.length, 0), 0);
console.log(`\nOK: ${course.tracks.length} tracks, ${levels} levels, ${questions} exam questions.`);

#!/usr/bin/env node
// Prints the ids of all levels as a JSON array (used by CI to verify each
// level in its own job).   node tools/list-levels.mjs [track]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCourse } from '../server/course.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const course = loadCourse(path.join(here, '..', '..', 'course'));
const only = process.argv[2];
console.log(JSON.stringify(course.tracks.filter((t) => !only || t.id === only).flatMap((t) => t.levels.map((l) => l.id))));

// The learner's progress, kept as one JSON file in their home volume so it
// survives restarts and updates of the lab.
import fs from 'node:fs';
import path from 'node:path';
import { PASS_MARK, STATE_DIR, UNLOCK_ALL } from './config.js';
import { debounce, log } from './util.js';

const FILE = path.join(STATE_DIR, 'progress.json');
const blank = () => ({ version: 1, levels: {}, attempts: {}, lastVisited: null });

class Progress {
  data = blank();

  load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      this.data = { ...blank(), ...parsed };
    } catch (e) {
      if (e.code !== 'ENOENT') log('progress: starting fresh, could not read', FILE, e.message);
    }
  }

  #write = debounce(() => {
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      const tmp = `${FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
      fs.renameSync(tmp, FILE); // atomic: never leaves a half-written file
    } catch (e) {
      log('progress: could not save:', e.message);
    }
  }, 150);

  save() { this.#write(); }

  level(id) {
    this.data.levels[id] ||= { lessons: {}, exam: null };
    return this.data.levels[id];
  }

  lesson(levelId, lessonId) {
    const l = this.level(levelId);
    l.lessons[lessonId] ||= { done: false, steps: [] };
    return l.lessons[lessonId];
  }

  passed(levelId) {
    return (this.data.levels[levelId]?.exam?.best ?? 0) >= PASS_MARK;
  }

  /** A level opens once the previous level of its track is passed. */
  unlocked(track, index) {
    return UNLOCK_ALL || index === 0 || this.passed(track.levels[index - 1].id);
  }

  recordExam(levelId, score) {
    const l = this.level(levelId);
    const prev = l.exam || { best: 0, attempts: 0 };
    l.exam = {
      best: Math.max(prev.best, score),
      last: score,
      attempts: prev.attempts + 1,
      lastAt: Date.now(),
      passedAt: prev.passedAt || (score >= PASS_MARK ? Date.now() : null),
    };
    this.save();
    return l.exam;
  }

  reset() {
    this.data = blank();
    this.save();
  }
}

export const progress = new Progress();

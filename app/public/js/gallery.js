// Authoring aid: every animated scene of a level side by side, at the width
// learners see them. Open  #/scenes/<level-id>  (add  /first  to show the
// first step instead of the last). Not linked from the course itself.
import { $, api, h, setKids } from './util.js';
import { ScenePlayer } from './visual/scene.js';

export async function renderGallery(levelId, which = 'last') {
  const root = $('#home');
  setKids(root, h('div', { class: 'home' }, h('p', {}, 'Loading scenes…')));
  let level;
  try {
    level = await api(`/api/levels/${encodeURIComponent(levelId)}`);
  } catch (e) {
    return setKids(root, h('div', { class: 'home' }, h('p', {}, e.message)));
  }
  const cells = [];
  for (const [i, lesson] of level.lessons.entries()) {
    if (!lesson.scene) {
      cells.push(h('div', { class: 'gallery-cell' }, h('b', {}, `${i + 1}. ${lesson.title}`), h('p', { class: 'gallery-none' }, 'no scene')));
      continue;
    }
    const player = new ScenePlayer(lesson.scene);
    cells.push(h('div', { class: 'gallery-cell' }, h('b', {}, `${i + 1}. ${lesson.title}`), player.el));
    player.goto(which === 'first' ? 0 : lesson.scene.steps.length - 1, { play: false });
  }
  setKids(root, h('div', { class: 'gallery' },
    h('h2', {}, `${level.track.title} · Level ${level.index + 1}: ${level.title}`),
    h('p', {}, `Scenes at their ${which === 'first' ? 'first' : 'last'} step, 440 px wide (what a learner sees on a laptop). `,
      h('a', { href: `#/scenes/${level.id}${which === 'first' ? '' : '/first'}` }, which === 'first' ? 'Show last steps' : 'Show first steps')),
    h('div', { class: 'gallery-grid' }, cells)));
}

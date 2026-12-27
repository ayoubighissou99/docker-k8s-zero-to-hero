// The focus layout: the second variant of the course UI, compared with the
// classic one in an A/B test (docs/EXPERIMENT.md). It uses the same course
// files, the same API, and the same terminal, live picture and exam. It arranges
// them differently, and it explains a command only when asked.
//
// Its own code is in this folder and in css/focus.css. The few lines in shared
// files are listed under "Ending the test" in docs/EXPERIMENT.md.
export { renderHome } from './map.js';
export { currentLevel, mount, openLevel, reloadLevel } from './player.js';

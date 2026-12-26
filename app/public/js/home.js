// The course map: both tracks, every level, what is open, what is passed.
import { icon } from './icons.js';
import { $, h, pct, setKids, toast } from './util.js';

export function renderHome(boot) {
  const root = $('#home');
  const all = boot.tracks.flatMap((t) => t.levels);
  const passed = all.filter((l) => l.passed).length;
  const questions = all.reduce((n, l) => n + l.questions, 0);
  const passPct = pct(boot.passMark);

  const levelCard = (track, l, firstOpen) => {
    const current = l.unlocked && !l.passed && l.id === firstOpen;
    const cls = `level-card ${l.passed ? 'passed' : ''} ${current ? 'current' : ''} ${l.unlocked ? '' : 'locked'}`;
    const inner = [
      h('span', { class: 'level-num', html: l.passed ? icon('tick') : l.unlocked ? String(l.index + 1) : icon('lock') }),
      h('span', {},
        h('span', { class: 'level-title' }, l.title, h('span', { class: `tier ${l.tier}` }, l.tier)),
        h('span', { class: 'level-sum', style: { display: 'block' } }, l.summary),
        h('span', { class: 'level-meta' },
          h('span', {}, `${l.lessons} lessons${l.lessonsDone ? ` · ${l.lessonsDone} done` : ''}`),
          h('span', {}, `${l.questions} exam questions`),
          l.minutes ? h('span', {}, `about ${l.minutes} min`) : null,
          l.examInProgress ? h('span', { style: { color: 'var(--accent)' } }, 'exam in progress') : null)),
      h('span', { class: 'level-side' },
        l.best != null ? [h('b', {}, pct(l.best)), 'best score'] : l.unlocked ? [h('b', { html: icon('arrow') }), current ? 'continue here' : 'open'] : [h('b', { html: icon('lock') }), 'locked']),
    ];
    if (l.unlocked) return h('a', { class: cls, href: `#/level/${l.id}` }, inner);
    const prev = track.levels[l.index - 1];
    return h('button', { class: cls, onclick: () => toast(`Locked. Score ${passPct} on the exam of Level ${l.index}: “${prev.title}” to open it.`) }, inner);
  };

  const trackEl = (t) => {
    const done = t.levels.filter((l) => l.passed).length;
    const firstOpen = t.levels.find((l) => l.unlocked && !l.passed)?.id;
    return h('section', { class: `track ${t.id}` },
      h('div', { class: 'track-head' },
        h('span', { class: 'track-badge', html: icon(t.id === 'kubernetes' ? 'controlplane' : 'container') }),
        h('div', {}, h('h2', {}, t.title), h('p', { class: 'track-tag' }, t.tagline))),
      h('p', { class: 'track-desc', html: t.description }),
      h('div', { class: 'track-bar', title: `${done} of ${t.levels.length} levels passed` }, h('i', { style: { width: `${t.levels.length ? (done / t.levels.length) * 100 : 0}%` } })),
      h('div', { class: 'levels' }, t.levels.map((l) => levelCard(t, l, firstOpen))));
  };

  const last = boot.lastVisited;
  const lastLevel = last && all.find((l) => l.id === last.level && l.unlocked);

  setKids(root, h('div', { class: 'home' },
    h('div', { class: 'hero' },
      h('div', {},
        h('h1', { html: 'Docker &amp; Kubernetes, <em>from zero to hero</em>' }),
        h('p', {}, 'Learn by doing, on your own laptop. Every lesson explains an idea in plain words, lets you try it in a real terminal, and shows you a live picture of what your command just did.')),
      h('div', { class: 'hero-stats' },
        h('div', { class: 'stat' }, h('b', {}, `${passed}/${all.length}`), h('span', {}, 'levels passed')),
        h('div', { class: 'stat' }, h('b', {}, String(questions)), h('span', {}, 'exam questions')))),
    lastLevel ? h('div', { class: 'resume' },
      h('span', { html: `${icon('bolt')} Pick up where you left off: <b>${lastLevel.title}</b>` }),
      h('a', { class: 'btn primary small', href: last.exam ? `#/level/${last.level}/exam` : last.lesson ? `#/level/${last.level}/lesson/${last.lesson}` : `#/level/${last.level}` }, 'Continue')) : null,
    h('div', { class: 'how' },
      h('div', {}, h('b', { html: `${icon('book')} Read` }), 'Short lessons in plain language, each with an animated diagram.'),
      h('div', {}, h('b', { html: `${icon('terminal')} Do` }), 'A real terminal with a private Docker engine and a real 3-node Kubernetes cluster.'),
      h('div', {}, h('b', { html: `${icon('eye')} See` }), 'Every command is explained word by word while the live picture changes.'),
      h('div', {}, h('b', { html: `${icon('trophy')} Prove it` }), `Score ${passPct} on a level's exam to unlock the next one. Questions get harder as you go.`)),
    h('div', { class: 'tracks' }, boot.tracks.map(trackEl)),
    h('p', { class: 'home-foot' }, `Everything runs inside this lab. Your computer's own Docker, files and network are never touched. · version ${boot.version}`)));
}

// Application shell: start-up, routing between the course map and a level,
// the top bar (status, theme, lab menu) and the resizable panes.
import { beforePage, layoutMenu, renderCompare } from './compare.js';
import { openFiles } from './files.js';
import { renderGallery } from './gallery.js';
import { renderHome } from './home.js';
import { icon } from './icons.js';
import { currentLevel, openLevel, reloadLevel } from './level.js';
import { terminal } from './terminal.js';
import { $, api, bus, confirmDialog, connectEvents, esc, h, lab, menu, modal, post, setKids, toast } from './util.js';
import { visual } from './visual/pane.js';

let boot = null;
let workspaceReady = false;
let ui = { renderHome, openLevel, reloadLevel, currentLevel }; // the classic layout; start() may swap it
const isFocus = () => document.documentElement.dataset.ui === 'focus';

// ------------------------------------------------------------------ top bar
function pills() {
  const e = lab.engine;
  const k = lab.kubeStatus;
  const engineDot = !lab.connected ? 'bad' : e.status === 'ready' ? 'ok' : 'busy';
  const kubeBusy = k.status === 'creating' || k.status === 'starting';
  const kubeDot = k.status === 'ready' ? 'ok' : kubeBusy ? 'busy' : k.status === 'error' ? 'bad' : '';
  const kubeText = { ready: 'Cluster running', creating: 'Cluster starting…', starting: 'Cluster starting…', error: 'Cluster error', stopped: 'Cluster off', absent: 'Cluster off' }[k.status] || 'Cluster off';
  const kubeBtn = h('button', { class: 'pill', title: 'Your Kubernetes cluster', onclick: () => clusterMenu(kubeBtn) }, h('span', { class: `dot ${kubeDot}` }), kubeText);
  setKids($('#pills'), 
    h('span', { class: 'pill', title: lab.connected ? `Docker engine ${e.version || ''}` : 'Reconnecting to the lab…' },
      h('span', { class: `dot ${engineDot}` }), !lab.connected ? 'Lab offline' : e.status === 'ready' ? 'Docker ready' : 'Docker starting…'),
    kubeBtn);
}

function clusterMenu(anchor) {
  const k = lab.kubeStatus.status;
  const call = (path, msg) => post(path).then(() => msg && toast(msg)).catch((e) => toast(e.message, 'bad'));
  menu(anchor, [
    { heading: 'Kubernetes cluster' },
    k === 'ready'
      ? { label: 'Stop the cluster', sub: 'Frees about 1 GB of memory. Your objects are kept.', icon: 'power', run: () => call('/api/kube/stop') }
      : { label: 'Start the cluster', sub: '1 control plane + 2 workers', icon: 'power', run: () => call('/api/kube/start') },
    { label: 'Rebuild the cluster', sub: 'Deletes everything in it and starts fresh', icon: 'refresh', run: async () => {
      if (await confirmDialog({ title: 'Rebuild the cluster?', text: 'Every object you created in Kubernetes will be deleted and a new, empty cluster is created.', yes: 'Rebuild', kind: 'danger' })) call('/api/kube/rebuild');
    } },
  ]);
}

function labMenu(anchor) {
  menu(anchor, [
    { heading: 'Lab' },
    { label: 'Files', sub: 'Create and edit files in your home folder', icon: 'folder', run: () => openFiles() },
    { label: 'Clean up Docker', sub: 'Remove your containers, networks and volumes', icon: 'trash', run: async () => {
      if (!(await confirmDialog({ title: 'Clean up Docker?', text: 'All containers, networks and volumes you created in the lab are removed. Downloaded images are kept, so this is quick to recover from.', yes: 'Clean up', kind: 'danger' }))) return;
      post('/api/sandbox/reset', {}).then(() => toast('Docker is clean again', 'ok')).catch((e) => toast(e.message, 'bad'));
    } },
    { label: 'Clean up Docker, images too', sub: 'Also deletes downloaded images', icon: 'trash', run: async () => {
      if (!(await confirmDialog({ title: 'Remove everything, including images?', text: 'Containers, networks, volumes and all downloaded images are removed. Images will be downloaded again when needed.', yes: 'Remove all', kind: 'danger' }))) return;
      post('/api/sandbox/reset', { images: true }).then(() => toast('Docker is empty again', 'ok')).catch((e) => toast(e.message, 'bad'));
    } },
    'sep',
    { heading: 'Layout' },
    ...(isFocus() ? [{ label: 'Light or dark', icon: 'sun', run: () => $('#theme-btn').click() }]
      : [{ label: 'Show all three panels', sub: 'Course, terminal and visuals', icon: 'expand', run: () => { $('#workspace').classList.remove('no-course', 'wide-visual'); bus.emit('layout'); } }]),
    ...layoutMenu(),
    'sep',
    { heading: 'Course' },
    { label: 'Reset my progress', sub: 'Lock the levels again and forget scores', icon: 'replay', run: async () => {
      if (!(await confirmDialog({ title: 'Reset all progress?', text: 'Scores, completed lessons and unlocked levels are forgotten. This cannot be undone.', yes: 'Reset progress', kind: 'danger' }))) return;
      await post('/api/progress/reset');
      try { localStorage.removeItem('zth-focus-place'); } catch { /* nothing was stored */ } // the screen the focus layout would come back to
      await refreshBoot();
      location.hash = '#/';
      route();
    } },
    { label: 'About', icon: 'help', run: about },
  ]);
}

function about() {
  modal({
    title: 'Docker & Kubernetes: Zero to Hero',
    body: h('div', { html: `
      <p>An open-source, hands-on course that runs entirely on your own computer.</p>
      <p><b>What is this lab?</b> One container holding a private Docker engine, a 3-node Kubernetes cluster (started on demand), this course and the terminal. Nothing you do here can touch your computer's own Docker, files or network.</p>
      <p><b>Tools inside:</b> docker, docker compose, kubectl (alias <code>k</code>), helm, curl, jq, git, nano, vim.</p>
      <p><b>Your files and progress</b> are kept between restarts. To stop the lab, run the <code>stop</code> script from the folder you downloaded.</p>
      <p style="color:var(--faint)">Version ${esc(boot?.version || '')} · MIT licence · Docker and Kubernetes are trademarks of their respective owners; this project is not affiliated with them.</p>` }),
    actions: [{ label: 'Close', kind: 'primary' }],
  });
}

function themeButton() {
  const btn = $('#theme-btn');
  const draw = () => { btn.innerHTML = icon(document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun'); };
  btn.onclick = () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('zth-theme', next); } catch { /* private mode: the choice lasts for this visit */ }
    draw();
  };
  draw();
}

// ------------------------------------------------------------------ panes
function splitters() {
  const ws = $('#workspace');
  try {
    const saved = JSON.parse(localStorage.getItem('zth-panes') || 'null');
    if (saved?.course) ws.style.setProperty('--w-course', saved.course);
    if (saved?.term) ws.style.setProperty('--w-term', saved.term);
  } catch { /* use defaults */ }
  const save = () => {
    try {
      localStorage.setItem('zth-panes', JSON.stringify({ course: ws.style.getPropertyValue('--w-course'), term: ws.style.getPropertyValue('--w-term') }));
    } catch { /* not essential */ }
  };
  for (const bar of document.querySelectorAll('.splitter')) {
    const which = bar.dataset.split;
    const set = (clientX) => {
      const box = ws.getBoundingClientRect();
      const left = which === 'course' ? box.left : $('#term-pane').getBoundingClientRect().left;
      const value = Math.max(16, Math.min(60, ((clientX - left) / box.width) * 100));
      ws.style.setProperty(which === 'course' ? '--w-course' : '--w-term', `${value.toFixed(1)}%`);
      bus.emit('layout');
    };
    bar.addEventListener('pointerdown', (e) => {
      if (getComputedStyle(bar).cursor !== 'col-resize') return;
      e.preventDefault();
      bar.classList.add('dragging');
      bar.setPointerCapture(e.pointerId);
      const move = (ev) => set(ev.clientX);
      const up = () => { bar.classList.remove('dragging'); bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); save(); };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
    });
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const r = (which === 'course' ? $('#course-pane') : $('#term-pane')).getBoundingClientRect();
      set(r.right + (e.key === 'ArrowLeft' ? -24 : 24));
      save();
    });
  }
}

// ------------------------------------------------------------------ routing
async function refreshBoot() {
  boot = await api('/api/bootstrap');
  return boot;
}

function crumbs(parts) {
  const el = $('#crumbs');
  if (!parts) return setKids(el, );
  setKids(el, h('span', { class: 'sep' }, '/'), h('a', { href: '#/' }, parts.track), h('span', { class: 'sep' }, '/'), h('span', { class: 'here' }, parts.level));
}

async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (await beforePage(parts)) return;
  const home = $('#home');
  const ws = $('#workspace');
  if (parts[0] === 'level' && parts[1]) {
    const id = decodeURIComponent(parts[1]);
    const meta = boot.tracks.flatMap((t) => t.levels).find((l) => l.id === id);
    if (!meta) { location.hash = '#/'; return; }
    if (!meta.unlocked) {
      toast('That level is still locked.');
      location.hash = '#/';
      return;
    }
    home.hidden = true;
    ws.hidden = false;
    if (!workspaceReady) {
      workspaceReady = true;
      visual.init();
      terminal.init();
      splitters();
    }
    terminal.refit();
    try {
      await ui.openLevel(id, { lessonId: parts[2] === 'lesson' ? decodeURIComponent(parts[3] || '') : null, exam: parts[2] === 'exam' });
    } catch (e) {
      toast(e.message, 'bad');
      location.hash = '#/';
    }
    return;
  }
  ws.hidden = true;
  home.hidden = false;
  crumbs(null);
  if (parts[0] === 'scenes' && parts[1]) return renderGallery(decodeURIComponent(parts[1]), parts[2]);
  if (parts[0] === 'compare') return renderCompare(home);
  await refreshBoot();
  ui.renderHome(boot);
  document.title = 'Docker & Kubernetes: Zero to Hero';
}

// ------------------------------------------------------------------ start
async function start() {
  $('#menu-btn').innerHTML = icon('dots');
  $('#menu-btn').onclick = () => labMenu($('#menu-btn'));
  $('#files-btn').innerHTML = `${icon('folder')} Files`;
  $('#files-btn').onclick = () => openFiles();
  themeButton();
  pills();
  for (const ev of ['engine', 'kube-status', 'connection']) bus.on(ev, pills);
  bus.on('crumbs', (c) => { crumbs(c); document.title = `${c.level} · Zero to Hero`; });
  bus.on('layout', () => terminal.refit());
  bus.on('progress', () => refreshBoot().catch(() => {}));
  bus.on('course-changed', async () => { await refreshBoot(); if (ui.currentLevel() && !$('#workspace').hidden) ui.reloadLevel(); else route(); });

  for (let attempt = 0; ; attempt++) {
    try { await refreshBoot(); break; } catch (e) {
      if (attempt === 0) setKids($('#home'), h('div', { class: 'home' }, h('p', {}, 'Connecting to the lab…')));
      $('#home').hidden = false;
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  if (isFocus()) {
    ui = await import('./focus/index.js');
    ui.mount();
  }
  connectEvents();
  window.addEventListener('hashchange', route);
  await route();
}

start();

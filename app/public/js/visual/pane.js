// The right-hand pane. It has four faces:
//   Concept  – the animated diagram of the current lesson page
//   Docker   – command explainer + live picture of the Docker engine
//   Cluster  – command explainer + live picture of the Kubernetes cluster
//   Preview  – a small browser for web servers started in the lab
// It switches by itself: opening a lesson shows its concept, running a
// command shows what that command does.
import { explain } from '../explain/index.js';
import { icon } from '../icons.js';
import { $, bus, h, lab, post, setKids, toast } from '../util.js';
import { DockerLive } from './docker-live.js';
import { Explainer } from './explainer.js';
import { KubeLive } from './kube-live.js';
import { ScenePlayer } from './scene.js';

const state = { mode: 'docker', track: 'docker', scene: null, showSystem: false, previewPort: null };
let root;
let tabsEl;
let body;
let player = null;
let dockerLive;
let kubeLive;
let explainer;
let sysBtn;
const ended = new Map(); // command id -> exit code (for commands that finish before they are explained)

function setMode(mode) {
  if (state.mode === mode && body.dataset.mode === mode) return;
  if (state.mode === 'concept' && mode !== 'concept') player?.pause();
  state.mode = mode;
  render();
}

function tabs() {
  const tab = (mode, label, ic) => h('button', { class: `tab ${state.mode === mode ? 'on' : ''}`, role: 'tab', onclick: () => setMode(mode), html: `${icon(ic)} ${label}` });
  setKids(tabsEl, 
    state.scene ? tab('concept', 'Concept', 'bulb') : null,
    tab('docker', 'Docker', 'container'),
    tab('kube', 'Cluster', 'controlplane'),
    tab('preview', 'Preview', 'browser'),
  );
  sysBtn.hidden = !['docker', 'kube'].includes(state.mode);
  sysBtn.classList.toggle('on', state.showSystem);
}

function clusterCard() {
  const s = lab.kubeStatus;
  const busy = s.status === 'creating' || s.status === 'starting';
  const start = () => post('/api/kube/start').catch((e) => toast(e.message, 'bad'));
  const el = h('div', { class: 'cluster-card' });
  el.innerHTML = icon('controlplane', 'big');
  if (busy) {
    el.append(h('h3', {}, 'Your cluster is starting'),
      h('p', {}, 'Three nodes are booting: one control plane and two workers. The first start downloads Kubernetes, so it can take a few minutes.'),
      h('div', { class: 'progress' }, h('span', { class: 'spin' }), s.message || 'Working…'));
  } else if (s.status === 'error') {
    el.append(h('h3', {}, 'The cluster could not start'), h('p', {}, s.message || 'Something went wrong.'),
      h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center' } },
        h('button', { class: 'btn primary', onclick: start }, 'Try again'),
        h('button', { class: 'btn', onclick: () => post('/api/kube/rebuild').catch((e) => toast(e.message, 'bad')) }, 'Rebuild it')));
  } else {
    el.append(h('h3', {}, 'Your Kubernetes cluster is switched off'),
      h('p', {}, 'The Kubernetes lessons use a real 3-node cluster running inside this lab. It needs about 1 GB of memory, so it only runs when you ask for it.'),
      h('button', { class: 'btn primary', onclick: start, html: `${icon('power')} Start the cluster` }));
  }
  return el;
}

function previewView() {
  const ports = [...new Set(lab.docker.containers.filter((c) => c.state === 'running' && !c.system).flatMap((c) => c.ports.map((p) => p.host)))].sort((a, b) => a - b);
  if (lab.kubeStatus.status === 'ready') ports.push(8880);
  if (state.previewPort == null && ports.length) [state.previewPort] = ports;
  const input = h('input', { type: 'number', min: '1', max: '65535', placeholder: 'port', value: state.previewPort ?? '', 'aria-label': 'Port to preview' });
  const go = (p) => { state.previewPort = Number(p) || null; render(); };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(input.value); });
  const view = h('div', { class: 'preview' },
    h('div', { class: 'preview-bar' },
      ...ports.map((p) => h('button', { class: `chip-btn ${p === state.previewPort ? 'on' : ''}`, onclick: () => go(p), title: p === 8880 ? 'The cluster\'s ingress (Traefik)' : `Published container port ${p}` }, p === 8880 ? 'ingress :8880' : `:${p}`)),
      input,
      h('button', { class: 'chip-btn', onclick: () => go(input.value), html: `${icon('refresh')} Open` }),
      state.previewPort ? h('span', { class: 'url' }, `localhost:${state.previewPort} inside the lab`) : null));
  if (state.previewPort) {
    // Sandboxed: a page served by a container cannot reach the course itself.
    view.append(h('iframe', { src: `/preview/${state.previewPort}/`, sandbox: 'allow-scripts allow-forms', title: `Preview of port ${state.previewPort}` }));
  } else {
    view.append(h('div', { class: 'vp-empty', html: `${icon('browser')}<p>This is a small browser for web servers running in your lab.</p><p>Publish a container port, for example <code>docker run -d -p 8080:80 nginx</code>, then open it here.</p>` }));
  }
  return view;
}

function render() {
  tabs();
  body.dataset.mode = state.mode;
  const view = h('div', { class: 'vp-view' });
  if (state.mode === 'concept' && player) {
    view.append(player.el);
  } else if (state.mode === 'docker') {
    if (explainer.tool === 'docker') view.append(explainer.el);
    if (lab.engine.status !== 'ready') {
      view.append(h('div', { class: 'vp-empty', html: `<span class="spin"></span><p style="margin-top:10px">The lab's Docker engine is starting…</p>` }));
    } else {
      dockerLive.setShowSystem(state.showSystem);
      dockerLive.update(lab.docker);
      view.append(dockerLive.el);
    }
  } else if (state.mode === 'kube') {
    if (explainer.tool === 'kube') view.append(explainer.el);
    if (lab.kubeStatus.status !== 'ready' || !lab.kube) view.append(lab.kubeStatus.status === 'ready' ? h('div', { class: 'vp-empty', html: '<span class="spin"></span><p style="margin-top:10px">Reading the cluster…</p>' }) : clusterCard());
    else {
      kubeLive.setShowSystem(state.showSystem);
      kubeLive.update(lab.kube);
      view.append(kubeLive.el);
    }
  } else if (state.mode === 'preview') {
    view.append(previewView());
  }
  setKids(body, view);
}

async function onCommand(cmd) {
  if (cmd.phase === 'end') {
    if (explainer.cmdId === cmd.id) explainer.finish(cmd.exit);
    else { ended.set(cmd.id, cmd.exit); if (ended.size > 50) ended.delete(ended.keys().next().value); }
    return;
  }
  const x = await explain(cmd);
  if (x) showExplanation(x, cmd);
}

function showExplanation(x, cmd) {
  explainer.show(x, cmd);
  if (ended.has(cmd.id)) explainer.finish(ended.get(cmd.id));
  state.mode = x.tool;
  render();
  body.scrollTo({ top: 0, behavior: 'smooth' });
}

export const visual = {
  init() {
    root = $('#visual-pane');
    tabsEl = h('div', { class: 'tabs', role: 'tablist' });
    sysBtn = h('button', { class: 'chip-btn', title: 'Also show what the lab itself runs (the cluster\'s own containers and system Pods)', onclick: () => { state.showSystem = !state.showSystem; render(); }, html: `${icon('eye')} System` });
    const wide = h('button', { class: 'icon-btn', title: 'Make this panel wider (hides the terminal)', html: icon('expand'), onclick: () => {
      $('#workspace').classList.toggle('wide-visual');
      bus.emit('layout');
    } });
    body = h('div', { class: 'vp-body' });
    root.append(h('div', { class: 'pane-head' }, tabsEl, h('div', { class: 'spacer' }), sysBtn, wide), body);
    dockerLive = new DockerLive();
    kubeLive = new KubeLive();
    explainer = new Explainer();

    bus.on('cmd', onCommand);
    bus.on('docker', (snap) => { if (state.mode === 'docker') { if (dockerLive.el.isConnected) dockerLive.update(snap); else render(); } });
    bus.on('kube', (snap) => { if (state.mode === 'kube') { if (kubeLive.el.isConnected) kubeLive.update(snap); else render(); } });
    bus.on('kube-status', () => { if (state.mode === 'kube' || state.mode === 'preview') render(); });
    bus.on('engine', () => { if (state.mode === 'docker') render(); });
    bus.on('docker-activity', (a) => dockerLive.flash(a.kind));
    render();
  },

  /** Called when the learner opens a lesson page (or the exam). */
  setContext({ track, scene }) {
    state.track = track;
    player?.destroy();
    player = null;
    state.scene = scene || null;
    if (scene) {
      player = new ScenePlayer(scene);
      state.mode = 'concept';
      render();
      player.play();
    } else {
      state.mode = track === 'kubernetes' ? 'kube' : 'docker';
      render();
    }
  },

  showLive(track) { setMode(track === 'kubernetes' ? 'kube' : 'docker'); },

  /** Returns a function that shows what a command does, or null if there is no explanation for it. */
  async explanationOf(cmd) {
    const x = await explain(cmd);
    return x && (() => showExplanation(x, {}));
  },
};

// The in-browser terminal: xterm.js on screen, a real bash session in the lab
// behind a websocket. Sessions survive page reloads (the server replays the
// recent output), and up to three can be open as tabs.
import { FitAddon } from '/vendor/addon-fit.mjs';
import { Terminal } from '/vendor/xterm.mjs';
import { icon } from './icons.js';
import { $, h, post, setKids, toast } from './util.js';

const THEME = {
  background: '#0a0f1c', foreground: '#dbe4f5', cursor: '#7cc4ff', cursorAccent: '#0a0f1c',
  selectionBackground: 'rgba(124,196,255,0.3)',
  black: '#1b2439', red: '#ff7b8a', green: '#4ade9a', yellow: '#fcd34d', blue: '#6cb6ff', magenta: '#c4a5ff', cyan: '#5eead4', white: '#dbe4f5',
  brightBlack: '#6b7a99', brightRed: '#ff9aa6', brightGreen: '#7af0b8', brightYellow: '#fde68a', brightBlue: '#93c9ff', brightMagenta: '#d8c2ff', brightCyan: '#99f6e4', brightWhite: '#ffffff',
};
const MAX_TABS = 3;
const tabs = []; // { sid, n, term, fit, host, ws, alive }
let active = null;
let counter = 0;

function connect(tab) {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/term?sid=${tab.sid}`);
  tab.ws = ws;
  ws.onopen = () => {
    tab.alive = true;
    tab.note?.remove();
    tab.term.reset(); // the server replays recent output right after connecting
    sendSize(tab);
  };
  ws.onmessage = (ev) => {
    const data = String(ev.data);
    if (data[0] === 'o') tab.term.write(data.slice(1));
    else if (data[0] === 'x') ended(tab, 'This shell has ended.');
  };
  ws.onclose = () => { if (tab.alive) ended(tab, 'Disconnected from the lab.'); };
}

function ended(tab, why) {
  if (!tabs.includes(tab)) return;
  tab.alive = false;
  tab.note?.remove();
  tab.note = h('div', { class: 'term-note' }, h('span', { class: 'spacer' }, why),
    h('button', { class: 'btn small primary', onclick: () => connect(tab) }, 'Start a new shell'));
  tab.host.append(tab.note);
}

function sendSize(tab) {
  if (tab.ws?.readyState === 1) tab.ws.send(JSON.stringify({ t: 'r', c: tab.term.cols, r: tab.term.rows }));
}

function fit(tab) {
  if (!tab || tab.host.classList.contains('off') || !tab.host.offsetWidth) return;
  try { tab.fit.fit(); } catch { /* not laid out yet */ }
  sendSize(tab);
}

/** xterm notices one frame late that it has become visible. Fitted before that, it stops short of the prompt. */
const refit = () => requestAnimationFrame(() => requestAnimationFrame(() => fit(active)));

function addTab() {
  if (tabs.length >= MAX_TABS) return toast(`You can open up to ${MAX_TABS} terminals.`);
  counter += 1;
  const sid = counter === 1 ? 'main' : `t${counter}`;
  const term = new Terminal({
    fontFamily: 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace',
    fontSize: Number(getComputedStyle(document.documentElement).getPropertyValue('--term-font')) || 13,
    lineHeight: 1.25,
    cursorBlink: true,
    scrollback: 4000,
    theme: THEME,
    allowProposedApi: false,
  });
  // Tab belongs to the shell. Shift+Tab leaves the terminal, or nobody gets out of it without a mouse.
  term.attachCustomKeyEventHandler((e) => !(e.key === 'Tab' && e.shiftKey));
  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  const host = h('div', { class: 'term-host' });
  $('#term-body').append(host);
  term.open(host);
  const tab = { sid, n: counter, term, fit: fitAddon, host, ws: null, alive: false, note: null };
  term.onData((d) => { if (tab.ws?.readyState === 1) tab.ws.send(JSON.stringify({ t: 'i', d })); });
  tabs.push(tab);
  connect(tab);
  select(tab);
}

function closeTab(tab) {
  const i = tabs.indexOf(tab);
  if (i < 0 || tabs.length === 1) return;
  tabs.splice(i, 1);
  tab.alive = false;
  tab.ws?.close();
  tab.term.dispose();
  tab.host.remove();
  post('/api/terminal/close', { sid: tab.sid }).catch(() => {});
  select(tabs[Math.max(0, i - 1)]);
}

function select(tab) {
  active = tab;
  for (const t of tabs) t.host.classList.toggle('off', t !== tab);
  renderTabs();
  requestAnimationFrame(() => { fit(tab); tab.term.focus(); });
}

function renderTabs() {
  const bar = $('#term-tabs');
  setKids(bar, 
    ...tabs.map((t, i) => h('button', { class: `tab ${t === active ? 'on' : ''}`, role: 'tab', onclick: () => select(t) },
      h('span', { html: icon('terminal') }), `Terminal ${i + 1}`,
      tabs.length > 1 ? h('span', { class: 'x', title: 'Close this terminal', onclick: (e) => { e.stopPropagation(); closeTab(t); } }, '✕') : null)),
    tabs.length < MAX_TABS ? h('button', { class: 'tab', title: 'Open another terminal', onclick: addTab, html: icon('plus') }) : null,
  );
}

export const terminal = {
  init() {
    addTab();
    new ResizeObserver(refit).observe($('#term-body'));
    window.addEventListener('resize', () => fit(active));
  },
  /** Type a command at the prompt (the learner still presses Enter). */
  type(text) {
    if (!active?.alive) return toast('The terminal is not connected yet.', 'bad');
    active.ws.send(JSON.stringify({ t: 'i', d: text }));
    active.term.focus();
  },
  focus() { active?.term.focus(); },
  refit,
};

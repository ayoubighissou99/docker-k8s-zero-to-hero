// Shared helpers: DOM building, the event bus, API calls and small UI pieces.
import { icon } from './icons.js';

/** Create an element: h('div', { class: 'x', onclick: fn }, child, 'text'). */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}
function add(el, kids) {
  for (const kid of kids) {
    if (kid == null || kid === false) continue;
    if (Array.isArray(kid)) add(el, kid);
    else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
}
/** Replace an element's children. Unlike the DOM method, empty values (null, false) are skipped instead of becoming the text "null". */
export function setKids(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const pct = (n) => `${Math.round(n * 100)}%`;

// ------------------------------------------------------------------ bus
const listeners = new Map();
export const bus = {
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn);
  },
  emit(type, data) {
    for (const fn of listeners.get(type) || []) {
      try { fn(data); } catch (e) { console.error(`listener for "${type}" failed`, e); }
    }
  },
};

/** Latest known state of the lab, kept current by the events websocket. */
export const lab = {
  engine: { status: 'starting', version: null },
  docker: { containers: [], images: [], networks: [], volumes: [] },
  kube: null,
  kubeStatus: { status: 'unknown', message: '' },
  connected: false,
};

// ------------------------------------------------------------------ API
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}
export const post = (path, body = {}) => api(path, { method: 'POST', body });

export function connectEvents() {
  let delay = 500;
  const open = () => {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/events`);
    ws.onopen = () => { delay = 500; lab.connected = true; bus.emit('connection', true); };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'engine') { lab.engine = { status: m.status, version: m.version }; bus.emit('engine', lab.engine); }
      else if (m.type === 'docker') { lab.docker = m.snapshot; bus.emit('docker', m.snapshot); }
      else if (m.type === 'kube') { lab.kube = m.snapshot; bus.emit('kube', m.snapshot); }
      else if (m.type === 'kube-status') {
        lab.kubeStatus = m;
        if (m.status !== 'ready') lab.kube = null;
        bus.emit('kube-status', m);
      } else if (m.type === 'cmd') bus.emit('cmd', m.cmd);
      else if (m.type === 'docker-activity') bus.emit('docker-activity', m.activity);
      else if (m.type === 'course-changed') bus.emit('course-changed');
    };
    ws.onclose = () => {
      if (lab.connected) { lab.connected = false; bus.emit('connection', false); }
      setTimeout(open, delay);
      delay = Math.min(delay * 1.6, 5000);
    };
    ws.onerror = () => ws.close();
  };
  open();
}

// ------------------------------------------------------------------ lists
/**
 * Keep the children of `parent` in sync with `items`, animating elements that
 * appear (class "entering") and disappear (class "leaving").
 *   key(item)            unique string
 *   create(item)         -> element
 *   update(el, item)     called for new and existing elements
 */
export function syncList(parent, items, { key, create, update, exitMs = 320 }) {
  const live = new Map();
  for (const el of parent.children) if (el.dataset.key !== undefined && !el.classList.contains('leaving')) live.set(el.dataset.key, el);
  let cursor = parent.firstElementChild;
  const skipLeaving = () => { while (cursor && cursor.classList.contains('leaving')) cursor = cursor.nextElementSibling; };
  for (const item of items) {
    const k = String(key(item));
    let el = live.get(k);
    if (el) live.delete(k);
    else {
      el = create(item);
      el.dataset.key = k;
      el.classList.add('entering');
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('entering')));
    }
    update?.(el, item);
    skipLeaving();
    if (cursor === el) cursor = cursor.nextElementSibling;
    else parent.insertBefore(el, cursor);
  }
  for (const el of live.values()) {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), exitMs);
  }
}

/** Re-render an element only when its data changed; flash it when it did. */
export function paint(el, signature, render, { flash = true } = {}) {
  if (el._sig === signature) return false;
  const first = el._sig === undefined;
  el._sig = signature;
  render(el);
  if (!first && flash) {
    el.classList.remove('changed');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('changed');
  }
  return true;
}

// ------------------------------------------------------------------ UI bits
export function toast(text, kind = '') {
  const el = h('div', { class: `toast ${kind}` }, text);
  $('#toast-root').append(el);
  setTimeout(() => el.remove(), 3600);
}

/** Modal dialog. Returns { close, body, el }. strict: only its own buttons close it. */
export function modal({ title, body, actions = [], large = false, strict = false, onClose }) {
  const close = () => { scrim.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = (e) => { if (e.key === 'Escape' && !strict) close(); };
  const bodyEl = h('div', { class: 'modal-body' }, body);
  const box = h('div', { class: `modal ${large ? 'large' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h3', {}, title), h('button', { class: 'icon-btn', onclick: close, 'aria-label': 'Close', html: icon('x') })),
    large ? body : bodyEl,
    actions.length ? h('div', { class: 'modal-foot' }, actions.map((a) =>
      h('button', { class: `btn ${a.kind || ''}`, onclick: async () => { if ((await a.run?.()) !== false) close(); } }, a.label))) : null,
  );
  const scrim = h('div', { class: 'scrim', onmousedown: (e) => { if (e.target === scrim && !strict) close(); } }, box);
  $('#overlay-root').append(scrim);
  document.addEventListener('keydown', onKey);
  box.querySelector('.modal-foot .btn.primary, .modal-foot .btn')?.focus();
  return { close, body: bodyEl, el: box };
}

export function confirmDialog({ title, text, yes = 'Yes', kind = 'primary' }) {
  return new Promise((resolve) => {
    let answered = false;
    modal({
      title,
      body: h('p', {}, text),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: yes, kind, run: () => { answered = true; resolve(true); } },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}

/** Pop-up menu anchored under a button. items: [{ label, sub, icon, run } | 'sep' | { heading }] */
export function menu(anchor, items) {
  document.querySelector('.menu')?.remove();
  const el = h('div', { class: 'menu', role: 'menu' });
  const close = () => { el.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', onKey); };
  const away = (e) => { if (!el.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  for (const it of items) {
    if (it === 'sep') el.append(h('hr'));
    else if (it.heading) el.append(h('div', { class: 'menu-label' }, it.heading));
    else {
      el.append(h('button', { role: 'menuitem', onclick: () => { close(); it.run(); } },
        h('span', { html: icon(it.icon || 'next') }),
        h('span', {}, it.label, it.sub ? h('small', {}, it.sub) : null)));
    }
  }
  $('#overlay-root').append(el);
  const r = anchor.getBoundingClientRect();
  el.style.top = `${r.bottom + 6}px`;
  el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', onKey); });
}

export function confetti() {
  const colors = ['#4da3ff', '#34d399', '#fbbf24', '#fb7185', '#8b83ff'];
  const root = h('div', { class: 'confetti' });
  for (let i = 0; i < 90; i++) {
    root.append(h('i', { style: {
      left: `${Math.random() * 100}%`,
      background: colors[i % colors.length],
      animationDuration: `${1.8 + Math.random() * 1.8}s`,
      animationDelay: `${Math.random() * 0.5}s`,
      transform: `rotate(${Math.random() * 360}deg)`,
    } }));
  }
  document.body.append(root);
  setTimeout(() => root.remove(), 4500);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy', 'bad'); }
}

// A light touch of colour for code blocks: comments, keywords, strings.
const KEYWORDS = {
  dockerfile: /^(FROM|RUN|CMD|ENTRYPOINT|COPY|ADD|WORKDIR|ENV|ARG|EXPOSE|USER|VOLUME|LABEL|HEALTHCHECK|SHELL|STOPSIGNAL|ONBUILD)\b/,
  yaml: /^(\s*-?\s*)([A-Za-z0-9_.\/-]+)(:)(?=\s|$)/,
};
export function highlight(code, lang = '') {
  const kind = /docker/i.test(lang) ? 'dockerfile' : /ya?ml/i.test(lang) ? 'yaml' : /^(bash|sh|shell|console)$/i.test(lang) ? 'bash' : '';
  if (!kind) return esc(code);
  return code.split('\n').map((line) => {
    const hashAt = line.search(/(^|\s)#/);
    let body = line;
    let comment = '';
    if (hashAt >= 0 && !/["'][^"']*#[^"']*["']/.test(line)) {
      const cut = line[hashAt] === '#' ? hashAt : hashAt + 1;
      body = line.slice(0, cut);
      comment = line.slice(cut);
    }
    let out = esc(body);
    if (kind === 'dockerfile') out = out.replace(KEYWORDS.dockerfile, '<span class="hl-k">$1</span>');
    else if (kind === 'yaml') out = out.replace(KEYWORDS.yaml, '$1<span class="hl-k">$2</span>$3');
    else out = out.replace(/^(\s*)(docker|kubectl|helm|k3d|curl|cat|echo|cd|ls|mkdir)\b/, '$1<span class="hl-k">$2</span>');
    out = out.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, '<span class="hl-s">$1</span>');
    return out + (comment ? `<span class="hl-c">${esc(comment)}</span>` : '');
  }).join('\n');
}

/** Polish server-rendered lesson HTML: code colours, copy buttons, callouts, links. */
export function enhanceProse(root) {
  for (const pre of root.querySelectorAll('pre')) {
    const code = pre.querySelector('code');
    if (!code) continue;
    const lang = (/language-(\S+)/.exec(code.className) || [])[1] || '';
    const text = code.textContent.replace(/\n$/, '');
    code.innerHTML = highlight(text, lang);
    pre.append(h('button', { class: 'chip-btn copy', onclick: () => copyText(text), html: `${icon('copy')} Copy` }));
  }
  for (const bq of root.querySelectorAll('blockquote')) {
    const lead = bq.textContent.trim().slice(0, 24).toLowerCase();
    if (/^(warning|careful|watch out|common mistake|danger)/.test(lead)) bq.classList.add('warn');
    else if (/^(remember|key idea|in short|good to know)/.test(lead)) bq.classList.add('ok');
  }
  for (const a of root.querySelectorAll('a[href^="http"]')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  return root;
}

export function bytes(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} kB`;
  return `${n} B`;
}

// "Files" window: browse the lab home folder and edit text files, so writing a
// Dockerfile or a Kubernetes manifest does not require knowing vim or nano.
import { icon } from './icons.js';
import { api, bus, confirmDialog, h, modal, setKids, toast } from './util.js';

export function openFiles(startPath = '') {
  let dir = '';
  let current = null; // path of the open file
  let dirty = false;

  const pathLabel = h('div', { class: 'files-path' });
  const listEl = h('div');
  const nameInput = h('input', { placeholder: 'file name, e.g. app/Dockerfile', spellcheck: 'false', 'aria-label': 'File name' });
  const area = h('textarea', { spellcheck: 'false', 'aria-label': 'File content', oninput: () => { dirty = true; } });
  const saveBtn = h('button', { class: 'btn small primary', onclick: save, html: `${icon('save')} Save` });
  const delBtn = h('button', { class: 'btn small ghost danger', onclick: remove, title: 'Delete this file', html: icon('trash') });
  const empty = h('div', { class: 'files-empty' }, h('div', {},
    h('p', {}, 'Pick a file on the left, or create a new one.'),
    h('button', { class: 'btn small', onclick: () => newFile() }, 'New file')));
  const bar = h('div', { class: 'files-bar' }, nameInput, saveBtn, delBtn);
  const right = h('div', { class: 'files-edit' }, bar, area, empty);
  const showEditor = (on) => { bar.hidden = !on; area.hidden = !on; empty.hidden = on; };
  showEditor(false);

  const body = h('div', { class: 'files' },
    h('div', { class: 'files-list' }, pathLabel, listEl,
      h('button', { onclick: () => newFile(), html: `${icon('plus')} New file` })),
    right);

  // Tab inserts two spaces (YAML wants spaces), Ctrl/Cmd+S saves.
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: en } = area;
      area.setRangeText('  ', s, en, 'end');
      dirty = true;
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  });

  async function load(d) {
    try {
      const res = await api(`/api/files?dir=${encodeURIComponent(d)}`);
      dir = res.dir;
      pathLabel.textContent = `~/${dir}`;
      setKids(listEl, 
        dir ? h('button', { onclick: () => load(dir.split('/').slice(0, -1).join('/')), html: `${icon('back')} ..` }) : null,
        ...res.entries.map((e) => h('button', {
          class: e.path === current ? 'on' : '',
          title: e.name,
          onclick: () => (e.dir ? load(e.path) : openFile(e.path)),
          html: `${icon(e.dir ? 'folder' : 'file')} `,
        }, e.name)),
      );
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function leaveOk() {
    return !dirty || confirmDialog({ title: 'Discard changes?', text: 'This file has changes that are not saved.', yes: 'Discard', kind: 'danger' });
  }

  async function openFile(p) {
    if (!(await leaveOk())) return;
    try {
      const f = await api(`/api/file?path=${encodeURIComponent(p)}`);
      current = f.path;
      nameInput.value = f.path;
      area.value = f.content;
      dirty = false;
      showEditor(true);
      delBtn.hidden = false;
      load(dir);
      area.focus();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function newFile() {
    if (!(await leaveOk())) return;
    current = null;
    nameInput.value = dir ? `${dir}/` : '';
    area.value = '';
    dirty = false;
    showEditor(true);
    delBtn.hidden = true;
    nameInput.focus();
  }

  async function save() {
    const p = nameInput.value.trim().replace(/^~?\/+/, '');
    if (!p || p.endsWith('/')) return toast('Give the file a name first.', 'bad');
    try {
      const res = await api('/api/file', { method: 'PUT', body: { path: p, content: area.value } });
      current = res.path;
      dirty = false;
      delBtn.hidden = false;
      toast(`Saved ~/${res.path}`, 'ok');
      bus.emit('file-saved', res.path);
      load(res.path.includes('/') ? res.path.split('/').slice(0, -1).join('/') : '');
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function remove() {
    if (!current) return;
    if (!(await confirmDialog({ title: 'Delete file?', text: `~/${current} will be deleted.`, yes: 'Delete', kind: 'danger' }))) return;
    try {
      await api(`/api/file?path=${encodeURIComponent(current)}`, { method: 'DELETE' });
      current = null;
      dirty = false;
      showEditor(false);
      load(dir);
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  modal({ title: 'Files in your lab home folder (~)', body, large: true });
  const startDir = startPath.includes('/') ? startPath.split('/').slice(0, -1).join('/') : '';
  load(startDir).then(() => { if (startPath) openFile(startPath); });
}

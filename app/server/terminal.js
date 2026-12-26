// Real shell sessions for the in-browser terminal, plus the log of commands
// those shells report (see docker/bashrc for the reporting side).
import { EventEmitter } from 'node:events';
import net from 'node:net';
import pty from 'node-pty';
import { BASHRC, HOME, HOOK_PORT, labEnv } from './config.js';
import { log } from './util.js';

const REPLAY_BYTES = 120_000; // scrollback kept so a page reload shows the same screen
const MAX_SESSIONS = 4;
const sessions = new Map();

function createSession(sid) {
  const proc = pty.spawn('bash', ['--rcfile', BASHRC, '-i'], {
    name: 'xterm-256color',
    cols: 100,
    rows: 30,
    cwd: HOME,
    env: labEnv({ ZTH_SID: sid }),
  });
  const s = { sid, proc, buffer: '', clients: new Set() };
  proc.onData((data) => {
    s.buffer += data;
    if (s.buffer.length > REPLAY_BYTES) s.buffer = s.buffer.slice(-REPLAY_BYTES / 2);
    for (const ws of s.clients) if (ws.readyState === 1) ws.send(`o${data}`);
  });
  proc.onExit(({ exitCode }) => {
    sessions.delete(sid);
    for (const ws of s.clients) if (ws.readyState === 1) ws.send(`x${exitCode}`);
  });
  sessions.set(sid, s);
  return s;
}

/** Connect one browser websocket to a shell session (created on first use). */
export function attachTerminal(ws, sid) {
  if (!/^[a-z0-9]{1,12}$/.test(sid)) return ws.close();
  let s = sessions.get(sid);
  if (!s) {
    if (sessions.size >= MAX_SESSIONS) {
      ws.send('o\r\n\x1b[33mToo many terminals are open. Close one first.\x1b[0m\r\n');
      return ws.close();
    }
    try {
      s = createSession(sid);
    } catch (e) {
      log('terminal: could not start a shell:', e.message);
      ws.send(`o\r\n\x1b[31mCould not start a shell: ${e.message}\x1b[0m\r\n`);
      return ws.close();
    }
  }
  s.clients.add(ws);
  if (s.buffer) ws.send(`o${s.buffer}`);
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!sessions.has(sid)) return;
    if (m.t === 'i' && typeof m.d === 'string') s.proc.write(m.d);
    else if (m.t === 'r' && m.c > 1 && m.r > 1) {
      try { s.proc.resize(Math.min(m.c | 0, 400), Math.min(m.r | 0, 200)); } catch { /* shell just exited */ }
    }
  });
  ws.on('close', () => s.clients.delete(ws));
}

export function closeTerminal(sid) {
  const s = sessions.get(sid);
  if (s) { try { s.proc.kill(); } catch { /* gone */ } }
}

export function killAllTerminals() {
  for (const s of sessions.values()) { try { s.proc.kill(); } catch { /* gone */ } }
}

// ------------------------------------------------------------ command log
// Each shell reports "S <sid> <cwd> <command>" when a command starts and
// "E <sid> <exit> <cwd> <command>" when the prompt returns.
class Commands extends EventEmitter {
  log = []; // { id, sid, cmd, cwd, start, end, exit }
  #seq = 0;

  record(line) {
    const unescape = (s) => s.replace(/\\(\\|n)/g, (_, c) => (c === 'n' ? '\n' : '\\'));
    const parts = line.split('\t');
    const now = Date.now();
    if (parts[0] === 'S' && parts.length >= 4) {
      const entry = { id: ++this.#seq, sid: parts[1], cwd: parts[2], cmd: unescape(parts.slice(3).join('\t')), start: now, end: null, exit: null };
      this.log.push(entry);
      if (this.log.length > 300) this.log.splice(0, 100);
      this.emit('cmd', { phase: 'start', ...entry });
    } else if (parts[0] === 'E' && parts.length >= 5) {
      const sid = parts[1];
      const cmd = unescape(parts.slice(4).join('\t'));
      let entry = [...this.log].reverse().find((e) => e.sid === sid && e.end === null);
      if (!entry) {
        entry = { id: ++this.#seq, sid, cwd: parts[3], cmd, start: now, end: null, exit: null };
        this.log.push(entry);
      }
      entry.end = now;
      entry.exit = Number(parts[2]);
      entry.cwd = parts[3];
      this.emit('cmd', { phase: 'end', ...entry });
    }
  }

  /** Commands that started at or after `since` (ms). */
  since(ts) {
    return this.log.filter((e) => e.start >= ts);
  }

  listen() {
    const server = net.createServer((sock) => {
      let buf = '';
      sock.setEncoding('utf8');
      sock.on('data', (d) => {
        buf += d;
        if (buf.length > 100_000) { buf = ''; sock.destroy(); }
      });
      sock.on('end', () => { for (const l of buf.split('\n')) if (l) this.record(l); });
      sock.on('error', () => {});
    });
    server.on('error', (e) => log('command hook listener:', e.message));
    server.listen(HOOK_PORT, '127.0.0.1');
  }
}

export const commands = new Commands();

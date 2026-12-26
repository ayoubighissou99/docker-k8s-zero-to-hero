// The lab's private Docker engine: start it, watch it, restart it if it dies,
// and expose a tiny client for its HTTP API (spoken over a unix socket).
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { DOCKER_SOCK, MANAGE_ENGINE, REGISTRY_MIRROR } from './config.js';
import { log, sleep } from './util.js';

const LOG_FILE = '/var/log/dockerd.log';

/**
 * Address range for the engine's default "bridge" network.
 *
 * It must not overlap the network this lab container itself is attached to:
 * otherwise answers to your browser would be sent into the wrong network and
 * the course page would stop loading. Docker avoids such a clash on a first
 * start, but not when an existing data volume is reused on another network,
 * so the choice is made explicitly on every start.
 */
function bridgeAddress() {
  const used = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (name === 'docker0' || name.startsWith('br-') || name.startsWith('veth')) continue;
    for (const a of addrs || []) if (a.family === 'IPv4' && !a.internal && a.cidr) used.push(a.cidr);
  }
  const toInt = (ip) => ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
  const overlaps = (x, y) => {
    const [ipX, lenX] = x.split('/');
    const [ipY, lenY] = y.split('/');
    const len = Math.min(Number(lenX), Number(lenY));
    const mask = len === 0 ? 0 : (~0 << (32 - len)) >>> 0;
    return ((toInt(ipX) & mask) >>> 0) === ((toInt(ipY) & mask) >>> 0);
  };
  for (const second of [18, 17, 19, 20, 21, 22]) {
    const cidr = `172.${second}.0.1/16`;
    if (!used.some((u) => overlaps(u, cidr))) return cidr;
  }
  return null;
}

/** One request to the Docker Engine API. Resolves with { status, body }. */
export function docker(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request(
      {
        socketPath: DOCKER_SOCK,
        method,
        path,
        headers: { Host: 'docker', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString();
          let parsed = text;
          try { parsed = text ? JSON.parse(text) : null; } catch { /* plain text */ }
          resolve({ status: res.statusCode, body: parsed });
        });
      },
    );
    req.setTimeout(15_000, () => req.destroy(new Error('docker api timeout')));
    req.on('error', reject);
    req.end(data ?? undefined);
  });
}

/** Follow the engine's event stream; calls onEvent(obj). Returns a stop(). */
export function dockerEvents(onEvent, onClose) {
  let buf = '';
  const req = http.request({ socketPath: DOCKER_SOCK, method: 'GET', path: '/events', headers: { Host: 'docker' } }, (res) => {
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try { onEvent(JSON.parse(line)); } catch { /* ignore partial */ }
      }
    });
    res.on('close', () => onClose?.());
  });
  req.on('error', () => onClose?.());
  req.end();
  return () => req.destroy();
}

class Engine extends EventEmitter {
  status = 'starting'; // starting | ready | stopped
  version = null;
  #child = null;
  #stopping = false;

  async start() {
    if (MANAGE_ENGINE) this.#spawn();
    this.#watch();
  }

  #spawn() {
    const out = fs.openSync(LOG_FILE, 'a');
    // dockerd-entrypoint.sh ships with the docker:dind base image; it prepares
    // iptables/cgroups and then runs dockerd. Unix socket only: nothing in
    // the lab needs the engine on a TCP port.
    const args = ['dockerd', '--host=unix:///var/run/docker.sock'];
    const bip = bridgeAddress();
    if (bip) args.push(`--bip=${bip}`);
    // Do not hand the laptop's DNS search domain (office and cloud networks
    // set one) down to the learner's containers. With it, `nslookup api` looks
    // up "api.<that domain>" first and reports a failure the lesson does not
    // expect; without it every lab behaves the same on every network.
    args.push('--dns-search=.');
    if (REGISTRY_MIRROR) {
      args.push(`--registry-mirror=${REGISTRY_MIRROR}`);
      if (REGISTRY_MIRROR.startsWith('http://')) args.push(`--insecure-registry=${new URL(REGISTRY_MIRROR).host}`);
    }
    const child = spawn('dockerd-entrypoint.sh', args, {
      stdio: ['ignore', out, out],
      env: { ...process.env, DOCKER_TLS_CERTDIR: '' },
    });
    this.#child = child;
    child.on('error', (e) => log('engine: failed to start dockerd:', e.message));
    child.on('exit', async (code) => {
      fs.closeSync(out);
      this.#child = null;
      if (this.#stopping) return;
      log(`engine: dockerd exited (code ${code}); restarting in 3s. See ${LOG_FILE}`);
      this.#set('starting');
      await sleep(3000);
      if (!this.#stopping) this.#spawn();
    });
  }

  #set(status) {
    if (this.status === status) return;
    this.status = status;
    this.emit('status', status);
  }

  async #watch() {
    for (;;) {
      if (this.#stopping) return;
      let ok = false;
      try {
        const r = await docker('GET', '/version');
        ok = r.status === 200;
        if (ok) this.version = r.body?.Version || null;
      } catch { /* not up yet */ }
      this.#set(ok ? 'ready' : 'starting');
      await sleep(ok ? 5000 : 700);
    }
  }

  /** Resolves once the engine answers (or after `ms`). */
  async waitReady(ms = 120_000) {
    const until = Date.now() + ms;
    while (this.status !== 'ready' && Date.now() < until) await sleep(300);
    return this.status === 'ready';
  }

  async stop() {
    this.#stopping = true;
    const child = this.#child;
    if (!child) return;
    await new Promise((resolve) => {
      const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } resolve(); }, 20_000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
      child.kill('SIGTERM');
    });
  }
}

export const engine = new Engine();

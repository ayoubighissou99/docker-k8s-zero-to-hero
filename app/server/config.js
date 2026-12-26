// Central configuration. Everything is overridable with ZTH_* environment
// variables so the app can also run outside the lab container for development.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

export const APP_DIR = path.resolve(here, '..');
export const IN_LAB = env.ZTH_LAB === '1';
export const DEV = env.ZTH_DEV === '1';
export const VERSION = env.ZTH_VERSION || 'dev';

export const PORT = Number(env.ZTH_PORT || 4600);            // web app
export const HOOK_PORT = Number(env.ZTH_HOOK_PORT || 4601);  // shell -> server command reports
export const KUBE_PROXY_PORT = Number(env.ZTH_KUBE_PROXY_PORT || 4602);
export const BIND = env.ZTH_BIND || (IN_LAB ? '0.0.0.0' : '127.0.0.1');

export const HOME = env.ZTH_HOME || (IN_LAB ? '/home/learner' : path.join(os.homedir(), '.zero-to-hero-dev'));
export const STATE_DIR = path.join(HOME, '.zero-to-hero');
export const RUN_DIR = env.ZTH_RUN_DIR || (IN_LAB ? '/run/zth' : path.join(os.tmpdir(), 'zth-run'));
export const COURSE_DIR = env.ZTH_COURSE || path.resolve(APP_DIR, '..', 'course');
export const PUBLIC_DIR = path.join(APP_DIR, 'public');
export const BASHRC = env.ZTH_BASHRC || (IN_LAB ? '/etc/zth/bashrc' : path.resolve(APP_DIR, '..', 'docker', 'bashrc'));

export const DOCKER_SOCK = env.ZTH_DOCKER_SOCK || '/var/run/docker.sock';
export const MANAGE_ENGINE = IN_LAB && env.ZTH_MANAGE_ENGINE !== '0';

export const CLUSTER = 'lab';
export const K3S_IMAGE = env.ZTH_K3S_IMAGE || 'rancher/k3s:v1.37.4-k3s1';
export const ADMIN_KUBECONFIG = path.join(RUN_DIR, 'admin.kubeconfig');
export const LEARNER_KUBECONFIG = path.join(HOME, '.kube', 'config');
export const INGRESS_HTTP_PORT = 8880;
export const INGRESS_HTTPS_PORT = 8843;

// Optional pull-through cache for Docker Hub images, e.g. http://10.0.0.5:5000.
// Development and CI use it to avoid download limits; learners do not need it.
export const REGISTRY_MIRROR = env.ZTH_REGISTRY_MIRROR || '';

export const PASS_MARK = 0.8;
export const UNLOCK_ALL = env.ZTH_UNLOCK_ALL === '1';

// Hostnames the web app answers to. Anything else is refused, which stops
// other websites from reaching the lab through DNS tricks.
export const ALLOWED_HOSTS = new Set(
  ['localhost', '127.0.0.1', '[::1]', ...(env.ZTH_ALLOWED_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean)],
);

/** Environment for anything we run on the learner's behalf (shells, checks). */
export function labEnv(extra = {}) {
  return {
    PATH: env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME,
    USER: 'learner',
    LANG: 'C.UTF-8',
    TERM: 'xterm-256color',
    DOCKER_CLI_HINTS: 'false',
    ZTH_HOOK_PORT: String(HOOK_PORT),
    INGRESS_URL: `http://localhost:${INGRESS_HTTP_PORT}`,
    ...(env.DOCKER_HOST ? { DOCKER_HOST: env.DOCKER_HOST } : {}),
    ...(env.DOCKER_CONFIG && !IN_LAB ? { DOCKER_CONFIG: env.DOCKER_CONFIG } : {}),
    ...extra,
  };
}

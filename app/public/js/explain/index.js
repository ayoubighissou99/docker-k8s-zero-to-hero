// Entry point of the command explainer: given a line the learner just ran,
// return a plain-language explanation, or null if it is not a command we teach.
import { api, lab } from '../util.js';
import { explainDocker } from './docker.js';
import { explainHelm, explainKubectl, manifestFiles } from './kubectl.js';
import { clean, splitCommands } from './parse.js';

export async function explain(cmd) {
  const commands = splitCommands(cmd.cmd).map(clean).filter((w) => w.length);
  for (const words of commands) {
    const tool = words[0];
    let result = null;
    try {
      if (tool === 'docker' || tool === 'docker-compose') result = explainDocker(words, lab.docker);
      else if (tool === 'kubectl' || tool === 'k') {
        let manifest = [];
        const files = manifestFiles(words);
        if (files.length) {
          const qs = new URLSearchParams({ cwd: cmd.cwd || '' });
          files.forEach((f) => qs.append('file', f));
          manifest = (await api(`/api/manifest?${qs}`).catch(() => ({ objects: [] }))).objects;
        }
        result = explainKubectl(words, lab.kube, manifest);
      } else if (tool === 'helm') result = explainHelm(words, lab.kube);
    } catch (e) {
      console.error('could not explain', words, e);
    }
    if (result) return { ...result, raw: cmd.cmd, piped: commands.length > 1 };
  }
  return null;
}

// Turns a line typed in the shell into something the explainer can reason
// about: words (quotes respected), split into simple commands, with options
// matched against a per-command table.

/** Split a shell line into simple commands (arrays of words). */
export function splitCommands(line) {
  const commands = [];
  let words = [];
  let word = '';
  let has = false;
  let quote = null;
  const pushWord = () => { if (has) words.push(word); word = ''; has = false; };
  const pushCommand = () => { pushWord(); if (words.length) commands.push(words); words = []; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < line.length) word += line[++i];
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; has = true; }
    else if (c === '\\' && i + 1 < line.length) { word += line[++i]; has = true; }
    else if (/\s/.test(c)) pushWord();
    else if (c === '|' || c === ';' || c === '\n') { pushCommand(); if (line[i + 1] === '|') i++; }
    else if (c === '&' && line[i + 1] === '&') { pushCommand(); i++; }
    else if (c === '#' && !has) break;
    else { word += c; has = true; }
  }
  pushCommand();
  return commands;
}

/** Drop `sudo`, `VAR=value` prefixes and shell redirections around a command. */
export function clean(words) {
  const out = [...words];
  while (out.length && (out[0] === 'sudo' || out[0] === 'time' || out[0] === 'watch' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(out[0]))) out.shift();
  const cut = out.findIndex((w) => /^(\d?>>?|<|2>&1|&>|&)$/.test(w) || /^\d?>/.test(w));
  return cut >= 0 ? out.slice(0, cut) : out;
}

/**
 * Compile a flag table. Keys list the spellings; a trailing "=" means the
 * option takes a value:  { '-p --publish =': (v) => 'text', '-d --detach': 'text' }
 */
export function flagTable(...tables) {
  const map = new Map();
  for (const table of tables) {
    for (const [key, note] of Object.entries(table)) {
      const names = key.split(/\s+/).filter(Boolean);
      const takesValue = names.at(-1) === '=';
      if (takesValue) names.pop();
      const canonical = names.at(-1).replace(/^--?/, '');
      for (const n of names) map.set(n, { canonical, takesValue, note });
    }
  }
  return map;
}

/**
 * Walk the words after the subcommand.
 * Returns { flags: {name: value|true}, pos: [..], rest: [..], parts: [{text, kind, note}] }
 *   stopAfter: number of positionals after which everything is passed through
 *              untouched (e.g. the command to run inside a container).
 */
export function parseArgs(words, table, { stopAfter = Infinity } = {}) {
  const flags = {};
  const pos = [];
  const rest = [];
  const parts = [];
  const describe = (spec, value) => (typeof spec.note === 'function' ? spec.note(value) : spec.note);
  const setFlag = (spec, value) => {
    if (spec.canonical in flags && spec.takesValue) flags[spec.canonical] = [].concat(flags[spec.canonical], value);
    else flags[spec.canonical] = value;
  };
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === '--') { i++; break; }
    if (pos.length >= stopAfter) break;
    if (w.startsWith('--') && w.length > 2) {
      const eq = w.indexOf('=');
      const name = eq > 0 ? w.slice(0, eq) : w;
      const spec = table.get(name);
      if (!spec) { parts.push({ text: w, kind: 'flag', note: 'An option of this command.' }); continue; }
      if (!spec.takesValue) { setFlag(spec, true); parts.push({ text: w, kind: 'flag', note: describe(spec, true) }); continue; }
      let value;
      let text = w;
      if (eq > 0) value = w.slice(eq + 1);
      else if (i + 1 < words.length) { value = words[++i]; text = `${w} ${value}`; }
      setFlag(spec, value ?? '');
      parts.push({ text, kind: 'flag', note: describe(spec, value ?? '') });
    } else if (w.startsWith('-') && w.length > 1 && !/^-\d/.test(w)) {
      // a cluster of short options, e.g. -it or -p8080:80
      for (let j = 1; j < w.length; j++) {
        const spec = table.get(`-${w[j]}`);
        if (!spec) { parts.push({ text: `-${w[j]}`, kind: 'flag', note: 'An option of this command.' }); continue; }
        if (!spec.takesValue) { setFlag(spec, true); parts.push({ text: `-${w[j]}`, kind: 'flag', note: describe(spec, true) }); continue; }
        let value = w.slice(j + 1).replace(/^=/, '');
        let text = `-${w[j]}${w.slice(j + 1)}`;
        if (!value && i + 1 < words.length) { value = words[++i]; text = `-${w[j]} ${value}`; }
        setFlag(spec, value);
        parts.push({ text, kind: 'flag', note: describe(spec, value) });
        break;
      }
    } else {
      pos.push(w);
      parts.push({ text: w, kind: 'arg', note: '', index: pos.length - 1 });
    }
  }
  for (; i < words.length; i++) rest.push(words[i]);
  return { flags, pos, rest, parts };
}

export const quote = (s) => (/[\s"'$`\\]/.test(s) ? `'${s}'` : s);
export const many = (v) => (v == null ? [] : [].concat(v));
export const code = (s) => `<code>${String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</code>`;

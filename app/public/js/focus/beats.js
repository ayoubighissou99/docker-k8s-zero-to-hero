// Cuts a lesson into "beats": small screens that hold one idea each.
//
// The lesson files stay exactly as authors write them (docs/AUTHORING.md).
// This module only decides where to cut, and what the stage next to the text
// shows meanwhile. Order of a lesson:
//   1. the opening paragraph
//   2. the animated scene, one narrated step per beat
//   3. the rest of the text, section by section
// Both layouts teach the same content. Only directions for the classic layout are
// left out, and a list that retells the animation.
//
// A beat is { kind, heading, nodes, html, show, ask }:
//   kind     'open' | 'scene' | 'read' | 'idea'
//   heading  title of the section it belongs to, or null
//   nodes    the text, as elements (html is used instead for scene captions)
//   show     what the stage displays:
//              { type: 'scene', step, still }  the diagram at that step (-1: before the
//                                       first); still: show it finished, do not play it
//              { type: 'code', els, words }  a code block, or a command followed by its
//                                       output; words: the parts the text talks about
//              { type: 'table', els }   a table
//   ask      the question to answer before a scene step plays, if it has one
import { esc, h } from '../util.js';

/** The most words one screen may hold: about fifteen seconds of reading. */
const MAX_WORDS = 60;
/** How far a screen may go over that, to avoid a next screen with one short sentence. */
const SLACK = 14;

const IDEA = /^(key idea|remember|in short)\b/i;
const isVisual = (el) => el.tagName === 'PRE' || el.tagName === 'TABLE';
const isList = (el) => el.tagName === 'UL' || el.tagName === 'OL';
const isIdea = (el) => el.tagName === 'BLOCKQUOTE' && IDEA.test(el.textContent.trim());
const isLead = (el) => !!el && /:\s*$/.test(el.textContent); // "…, like this:" announces what comes next
const linesOf = (el) => el.textContent.trim().split('\n').length;
export const langOf = (el) => (/language-(\S+)/.exec(el.querySelector('code')?.className || '') || [])[1] || '';
const countWords = (el) => (el.textContent.match(/\S+/g) || []).length;

/**
 * Some sentences give directions for the classic layout: "Press play on the
 * right. Then do the lab." Here the button says what comes next, so they go.
 * Returns false when nothing else was in the paragraph.
 */
function dropDirections(p) {
  const html = p.innerHTML.replace(/\bthe lab below\b/g, 'the lab');
  const rest = html
    .replace(/Press <strong>play<\/strong>[^.:]*[.:]\s*(Then [^.:]*(\.|: )\s*)?/, (_, then, end) => (end === ': ' ? 'In the lab, ' : ''))
    .trim();
  p.innerHTML = rest === html ? html : rest.charAt(0).toUpperCase() + rest.slice(1);
  return !/^((now |then )?(finish|do|take) (the lab|the exam|it yourself|it for real)\b[^.:]*\.)?$/i.test(p.textContent.trim());
}

function sectionsOf(html) {
  const root = new DOMParser().parseFromString(`<main>${html}</main>`, 'text/html').querySelector('main');
  const sections = [{ heading: null, blocks: [] }];
  // "Press play to follow it step by step:" and then a list: here the animation has just told it.
  for (const p of root.querySelectorAll('p')) if (/Press <strong>play<\/strong>[^.:]* step by step:$/.test(p.innerHTML.trim())) p.nextElementSibling.remove();
  for (const el of [...root.children]) {
    if (el.tagName === 'H2') sections.push({ heading: el.innerHTML, blocks: [] });
    else if (el.tagName !== 'P' || dropDirections(el)) sections.at(-1).blocks.push(el);
  }
  return sections.filter((s) => s.blocks.length);
}

/** Split a long list between two items, never inside one. */
function splitList(list, room) {
  if (countWords(list) <= room || list.children.length < 2) return [list];
  const parts = [];
  let part = null;
  let used = 0;
  let index = Number(list.getAttribute('start') || 1);
  for (const item of [...list.children]) {
    const n = countWords(item);
    if (!part || (used && used + n > room)) {
      part = list.cloneNode(false);
      if (list.tagName === 'OL') part.setAttribute('start', index);
      parts.push(part);
      used = 0;
    }
    part.append(item);
    used += n;
    index += 1;
  }
  return parts;
}

/**
 * Take the announcing sentence off the end of a screen, so that it can move to
 * the next one together with the thing it announces. A paragraph with a title
 * of its own ("**2. Store the pair in a Secret.** ...") moves as a whole.
 */
function takeLead(screen) {
  const el = screen.nodes.at(-1);
  if (!isLead(el)) return null;
  const from = isList(el) ? el.lastElementChild : el;
  const titled = from === el && /^<strong>/.test(el.innerHTML);
  const [, before, sentence] = (!titled && /^(.*[.!?](?:<\/\w+>)?)\s+(.+)$/s.exec(from.innerHTML)) || [null, '', from.innerHTML];
  if (before) from.innerHTML = before;
  else if (from === el) screen.nodes.pop();
  else from.remove();
  return h('p', { html: sentence });
}

/** Group the blocks of one section into screens. */
function pack(blocks) {
  const screens = [];
  let cur;
  const open = (kind = 'read') => { cur = { kind, nodes: [], visual: null }; screens.push(cur); };
  const words = () => cur.nodes.reduce((n, el) => n + countWords(el), 0);
  /** A new screen for block i, together with the words that belong to it. */
  const turn = (i) => {
    let own = null;
    if (i > 0 && !isVisual(blocks[i - 1]) && !isIdea(blocks[i - 1])) {
      own = takeLead(cur);
      // A picture that no text follows takes the paragraph before it along.
      const last = isVisual(blocks[i]) && (!blocks[i + 1] || isVisual(blocks[i + 1]));
      if (!own && last && (cur.nodes.length > 1 || !cur.visual)) own = cur.nodes.pop();
    }
    open();
    if (own) cur.nodes.push(own);
  };
  /** The words from block i to the next block that starts a new screen anyway. */
  const rest = (i) => {
    let n = 0;
    for (; i < blocks.length && !isVisual(blocks[i]) && !isIdea(blocks[i]); i++) n += countWords(blocks[i]);
    return n;
  };
  open();
  blocks.forEach((el, i) => {
    if (isVisual(el)) {
      // A command and its output, or two short examples, are one picture.
      const last = cur.visual?.at(-1);
      const together = last && last === blocks[i - 1] && el.tagName === 'PRE' && last.tagName === 'PRE'
        && ((langOf(last) === 'bash' && langOf(el) === 'text') || linesOf(last) + linesOf(el) <= 8);
      if (together) { cur.visual.push(el); return; }
      // Text after a picture belongs to that picture, so the next one gets a screen of its own.
      if (cur.kind === 'idea' || screens.some((s) => s.visual)) turn(i);
      cur.visual = [el];
      cur.before = cur.nodes.length;
      if (isLead(cur.nodes.at(-1))) cur.nodes.at(-1).classList.add('fx-points');
    } else if (isIdea(el)) {
      if (cur.nodes.length) open('idea'); else cur.kind = 'idea'; // a picture without words gets the key idea as its text
      cur.nodes.push(el);
    } else if (words() + rest(i) <= MAX_WORDS + SLACK && (cur.kind !== 'idea' || rest(i) <= SLACK)) {
      cur.nodes.push(el);
    } else {
      if (cur.kind === 'idea') open();
      (isList(el) ? splitList(el, MAX_WORDS) : [el]).forEach((part, k) => {
        const onlyLead = cur.nodes.length === 1 && isLead(cur.nodes[0]) && countWords(cur.nodes[0]) < SLACK * 2 && !cur.visual;
        if (cur.nodes.length && !onlyLead && words() + countWords(part) > MAX_WORDS) { if (k) open(); else turn(i); }
        cur.nodes.push(part);
      });
    }
  });
  return screens.filter((s) => s.nodes.length || s.visual);
}

// ------------------------------------------------------------ text to picture
const STOP = new Set(('a an and are as at be but by can do does for from has have how if in into is it its no not of on one or so that the their them then there '
  + 'these they this to two up was what when which who why will with you your yours also any because each every more most only other out over same some such than').split(' '));
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(sses)$/, 'ss').replace(/([^s])s$/, '$1').replace(/(ing|ed)$/, '');
const wordsOf = (text) => new Set((text.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || []).filter((w) => !STOP.has(w)).map(stem));
const GOOD_MATCH = 1.45; // below this, the picture stays as it is
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');

/**
 * Which step of the scene shows what this text talks about? Compares the words
 * of the text with the words of every step; rare words count more. Returns -1
 * when nothing fits well.
 */
function matcher(scene) {
  const label = new Map([...scene.nodes, ...scene.boxes].map((n) => [n.id, `${n.label || ''} ${n.kind || ''}`]));
  const bags = scene.steps.map((s) => {
    const ids = s.do.flatMap((a) => { const v = Object.values(a)[0]; return Array.isArray(v) || typeof v === 'string' ? v : [v.id, v.from, v.to].filter(Boolean); });
    return { say: wordsOf(plain(s.say)), items: wordsOf([].concat(ids).map((id) => label.get(id) || '').join(' ')) };
  });
  const seen = new Map();
  for (const b of bags) for (const w of new Set([...b.say, ...b.items])) seen.set(w, (seen.get(w) || 0) + 1);
  const weight = (w) => Math.log(1 + bags.length / seen.get(w));
  return (text) => {
    const words = wordsOf(text);
    let best = { step: -1, score: 0 };
    bags.forEach((b, step) => {
      let score = 0;
      for (const w of words) score += b.say.has(w) ? weight(w) : b.items.has(w) ? weight(w) / 2 : 0;
      score /= Math.sqrt(b.say.size + 4);
      if (score > best.score) best = { step, score };
    });
    return best.score >= GOOD_MATCH ? best.step : -1;
  };
}

const visualOf = (els) => ({ type: els[0].tagName === 'PRE' ? 'code' : 'table', els });
/** The `inline code` of a text, in reading order: the stage points at these words. */
const codeWords = (nodes) => [...new Set(nodes.flatMap((n) => [...n.querySelectorAll('code')]).map((c) => c.textContent.trim()).filter((w) => w.length > 1))];
/** Finds a whole word in code: `port` is not in "targetPort". */
export function wordIn(word) {
  const edge = (c) => (/\w/.test(c) ? '[\\w-]' : '$^');
  return new RegExp(`(?<!${edge(word[0])})${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${edge(word.at(-1))})`);
}

/**
 * The whole lesson as one text, for looking something up: the sections in
 * their original order, with the steps of the animation and of the lab as lists.
 */
export function pageOf({ html, scene, lab }) {
  const parts = sectionsOf(html);
  if (scene) {
    const steps = h('ol', {}, scene.steps.map((s) => h('li', { html: s.say })));
    parts.splice(parts[0]?.heading === null ? 1 : 0, 0, { heading: esc(scene.title) || 'Step by step', blocks: [steps] });
  }
  if (lab) {
    const steps = lab.steps.map((s) => h('li', {}, h('div', { html: s.doHtml }),
      s.file ? [h('p', {}, h('code', {}, `~/${s.file.path}`)), h('pre', {}, h('code', {}, s.file.content))] : null,
      s.command ? h('pre', {}, h('code', { class: 'language-bash' }, s.command)) : null,
      s.done && (s.noteHtml || s.predict?.explainHtml) ? h('blockquote', { class: 'ok', html: `${s.predict?.explainHtml || ''}${s.noteHtml}` }) : null));
    parts.push({ heading: 'Practice', blocks: [h('ol', {}, steps)] });
  }
  return parts.flatMap(({ heading, blocks }) => [heading ? h('h2', { html: heading }) : null, ...blocks]);
}

/** Everything the player needs to teach one lesson. */
export function beatsOf(lesson) {
  const { scene } = lesson;
  const sections = sectionsOf(lesson.html);
  const beats = [];
  const seen = []; // all code blocks and tables so far
  const add = (kind, heading, nodes, show) => beats.push({ kind, heading, nodes, show: show?.type === 'code' ? { ...show, words: codeWords(nodes) } : show });
  const opening = sections[0]?.heading === null ? sections.shift() : null;
  if (opening) {
    pack(opening.blocks).forEach((s, i) => {
      if (s.visual) seen.push(visualOf(s.visual));
      add(i ? s.kind : 'open', null, s.nodes, s.visual ? seen.at(-1) : scene ? { type: 'scene', step: -1 } : null);
    });
  }
  if (scene) scene.steps.forEach((s, step) => beats.push({ kind: 'scene', heading: esc(scene.title) || null, html: s.say, ask: s.ask, show: { type: 'scene', step } }));

  const find = scene && matcher(scene);
  let at = scene ? scene.steps.length - 1 : 0; // where the diagram stands
  for (const section of sections) {
    let show = null; // a code block or table stays up until the section ends
    for (const s of pack(section.blocks)) {
      if (s.visual) seen.push(show = visualOf(s.visual));
      const text = s.nodes.map((n) => n.textContent).join(' ');
      let picture = show;
      if (scene && (!show || /\b(the|this) (picture|diagram) (is|shows)\b/i.test(text))) {
        const step = find(text);
        if (step >= 0) at = step;
        picture = { type: 'scene', step: at, still: step < 0 };
      }
      // Text about an earlier code block or table brings it back: it says so, or it uses
      // clearly more words from there. A new picture is only given up for a good reason.
      const words = codeWords(s.nodes.slice(s.visual ? s.before : 0));
      const talksAbout = (p) => {
        const all = !p ? '' : p.els ? p.els.map((el) => el.textContent).join('\n') : plain(scene.steps[p.step].say);
        return words.filter((w) => wordIn(w).test(all)).length;
      };
      const enough = talksAbout(picture) + (s.visual ? 3 : 2);
      const earlier = seen.findLast((p) => p !== picture && (talksAbout(p) >= enough || (!s.visual && p.type === 'table' && /\bthe table\b/i.test(text))));
      if (earlier && s.visual) add(s.kind, section.heading, s.nodes.splice(0, s.before), picture);
      add(s.kind, section.heading, s.nodes, earlier || picture);
    }
  }
  if (!beats.length) add('open', null, [], null); // nothing but a lab
  return beats;
}

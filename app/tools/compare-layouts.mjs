// Turns the replies of the layout comparison into a table and a decision
// (docs/EXPERIMENT.md). Reads a text file, or whatever is piped in:
//
//   node app/tools/compare-layouts.mjs replies.txt
//   gh issue list --state all --limit 200 --search "Layout comparison in:title" \
//     --json body --jq '.[].body' | node app/tools/compare-layouts.mjs
import fs from 'node:fs';

const ROUND = 1; // the same number as in public/js/compare.js
const PLANNED = 20; // decide once, when this many replies are in
const MIN = 10; // fewer than this decides nothing
const EASE_ALARM = 0.5; // Green this much harder to follow (points of 7),
const EXAM_ALARM = 0.1; // or this much worse in the exam: look closer before switching

const LAYOUTS = ['blue', 'green'];
const PROBLEMS = ['too much text', 'text too small', 'too much visual noise', 'too many clicks', 'hard to find something again'];
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : NaN);
const variance = (xs) => sum(xs.map((x) => (x - mean(xs)) ** 2)) / (xs.length - 1);
const show = (x, digits = 1) => (Number.isFinite(x) ? x.toFixed(digits) : '-');
const signed = (x) => (x > 0 ? `+${show(x)}` : show(x));

/** Finds the replies in any text: issues, mails, chats ("Ann: layout comparison 1"), quotes ("> "), code fences. */
function parse(text) {
  const blocks = [];
  const voted = () => blocks.at(-1)?.lines.some((l) => l.startsWith('keeps: ')) ?? true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\W+/, '').trim();
    const start = /(?:^|\W)layout comparison (\d+)$/i.exec(line);
    if (start) blocks.push({ round: Number(start[1]), lines: [] });
    else if (line.startsWith('keeps: ') && voted()) blocks.push({ round: ROUND, lines: [] }); // a reply without its first line: not readable
    else blocks.at(-1)?.lines.push(line);
  }
  const mine = blocks.filter((b) => b.round === ROUND);
  const replies = mine.map(({ lines }) => {
    const line = (name) => lines.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2).trim() ?? '';
    const ease = line('easy to follow (1-7)').split(' ').map((x) => (/^[1-7]$/.test(x) ? Number(x) : null));
    const exam = Object.fromEntries([...line('exam, right first time').matchAll(/(blue|green) (\d+)\/(\d+)/g)].map(([, k, right, of]) => [k, [Number(right), Number(of)]]));
    const problems = Object.fromEntries(PROBLEMS.map((p) => [p, line(p)]));
    let why = line('why');
    let at = lines.findIndex((l) => l.startsWith('why: '));
    while (lines[at]?.length > 55 && lines[at].length < 80 && lines[at + 1]) why += ` ${lines[at += 1]}`; // a mail program broke it into lines
    return { number: line('reply number'), order: line('order').split(' '), ease, exam, problems, keeps: line('keeps'), before: line('did this level before') === 'yes', window: line('window'), why };
  });
  const readable = replies.filter((r) => r.order.length === 4 && r.order.every((k) => LAYOUTS.includes(k)) && LAYOUTS.includes(r.keeps));
  // Somebody may send a second copy after the exam: the one with more answers counts.
  const once = new Map();
  const answers = (r) => sum(Object.values(r.exam).map(([, of]) => of));
  for (const r of readable) {
    const key = r.number || JSON.stringify(r);
    if (!once.has(key) || answers(r) > answers(once.get(key))) once.set(key, r);
  }
  return { replies: [...once.values()], unreadable: replies.length - readable.length, twice: readable.length - once.size, other: blocks.length - mine.length };
}

/** How many of n must choose the same layout before chance is an unlikely explanation (two-sided sign test, 5%). */
function needed(n) {
  let p = 0.5 ** n; // P(exactly n of n)
  let tail = p;
  let k = n;
  while (k > 0) {
    const next = (p * k) / (n - k + 1); // P(exactly k - 1)
    if (2 * (tail + next) > 0.05) break;
    p = next; tail += next; k -= 1;
  }
  return 2 * tail > 0.05 ? n + 1 : k;
}

/**
 * Compares the layouts by one number per person and layout, of(reply, layout).
 * Only people who have a number for both count. They are averaged inside each
 * order group first, so that an uneven split of the orders does not matter.
 */
function compare(replies, of) {
  const groups = LAYOUTS.map((first) => replies.filter((r) => r.order[0] === first && LAYOUTS.every((k) => Number.isFinite(of(r, k)))));
  const average = (value) => mean(groups.filter((g) => g.length).map((g) => mean(g.map(value))));
  const gap = (r) => of(r, 'green') - of(r, 'blue');
  const n = groups[0].length + groups[1].length;
  const margin = groups.some((g) => g.length < 2) ? NaN
    : (1.96 + 2.5 / (n - 2)) * 0.5 * Math.sqrt(sum(groups.map((g) => variance(g.map(gap)) / g.length)));
  return { n, each: LAYOUTS.map((k) => average((r) => of(r, k))), diff: average(gap), margin };
}

function report({ replies, unreadable, twice, other }) {
  const n = replies.length;
  const out = [];
  const row = (label, cells) => out.push(`  ${label.padEnd(30)}${cells.map((c) => String(c).padStart(8)).join('')}`);
  const count = (list, k) => list.filter((r) => r.keeps === k).length;
  const firstBlue = replies.filter((r) => r.order[0] === 'blue').length;
  out.push(`${n} ${n === 1 ? 'reply' : 'replies'}: ${firstBlue} started with Blue, ${n - firstBlue} with Green.`);
  if (twice) out.push(`Left out: ${twice} second ${twice === 1 ? 'copy' : 'copies'} of the same reply.`);
  if (other) out.push(`Left out: ${other} from another round.`);
  if (unreadable) out.push(`Please check by hand: ${unreadable} could not be read.`);
  out.push('');

  const ease = compare(replies, (r, k) => mean(r.ease.filter((x, i) => x !== null && r.order[i] === k)));
  const exam = compare(replies, (r, k) => (r.exam[k] ? r.exam[k][0] / r.exam[k][1] : NaN));
  row('', ['Blue', 'Green']);
  row('would keep this layout', LAYOUTS.map((k) => count(replies, k)));
  const fresh = replies.filter((r) => !r.before);
  if (fresh.length < n) row('  new to this level', LAYOUTS.map((k) => count(fresh, k)));
  row('easy to follow (1-7)', ease.each.map((x) => show(x)));
  row('  first lesson only', LAYOUTS.map((k) => show(mean(replies.filter((r) => r.order[0] === k && r.ease[0] !== null).map((r) => r.ease[0])))));
  if (exam.n) row(`exam, right first time (${exam.n})`, exam.each.map((x) => `${show(x * 100, 0)}%`));
  for (const p of PROBLEMS) row(p, LAYOUTS.map((k) => replies.filter((r) => [k, 'both'].includes(r.problems[p])).length));

  out.push('');
  if (Number.isFinite(ease.margin)) out.push(`Easy to follow, Green compared with Blue: ${signed(ease.diff)} (likely between ${signed(ease.diff - ease.margin)} and ${signed(ease.diff + ease.margin)}).`);
  if (n >= MIN) out.push(`With ${n} replies, a layout wins when at least ${needed(n)} people would keep it.`, '');

  const green = count(replies, 'green');
  const worse = (diff, limit) => diff < -limit - 1e-9; // exactly at the limit is still fine
  const decision = n < MIN ? `Too early. Fewer than ${MIN} replies decide nothing.`
    : n - green >= needed(n) ? 'Blue wins. Keep it, and use the reasons below to improve it.'
      : green < needed(n) ? 'No clear winner. Keep both layouts, fix what people complain about, then ask again.'
        : worse(ease.diff, EASE_ALARM) ? 'People prefer Green but found it harder to follow. Find out why before switching.'
          : exam.n >= MIN && worse(exam.diff, EXAM_ALARM) ? 'People prefer Green but did worse in the exam after it. Find out why before switching.'
            : 'Green wins. Make it the default.';
  out.push(`Decision: ${decision}`);
  if (n >= MIN && green >= needed(n) && exam.n < MIN) out.push(`(The exam was not checked: ${exam.n} of ${n} people sent answers for both layouts, and it takes ${MIN}.)`);
  if (n >= MIN && n < PLANNED) out.push(`(You planned to decide at ${PLANNED} replies. Looking early and stopping at a good moment makes a false winner more likely.)`);
  const reasons = replies.filter((r) => r.why);
  if (reasons.length) out.push('', 'Reasons', ...reasons.map((r) => `  [${r.keeps}] ${r.why}`));
  return out.join('\n');
}

const found = parse(fs.readFileSync(process.argv[2] || 0, 'utf8'));
console.log(found.replies.length ? report(found) : `No replies found.${found.unreadable ? ` ${found.unreadable} could not be read.` : ''}`);

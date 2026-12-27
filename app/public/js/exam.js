// The level exam: questions get harder as you go, hands-on tasks are checked
// against the real lab, and 80% opens the next level.
import { icon } from './icons.js';
import { api, bus, confetti, confirmDialog, enhanceProse, esc, h, pct, post, setKids, toast } from './util.js';

const TIER = ['', 'Warm-up', 'Core', 'Applied', 'Advanced', 'Expert'];
const KIND = { choice: 'One answer', multi: 'Select all that apply', fill: 'Type the command', task: 'Hands-on' };

export function renderExam(root, level, { onChange }) {
  const ex = level.exam;
  const passPct = pct(ex.passMark);

  // ---------------------------------------------------------------- intro
  function intro() {
    const going = ex.inProgress;
    setKids(root, h('div', { class: 'exam-intro prose' },
      h('h1', {}, `Level ${level.index + 1} exam`),
      ex.passed
        ? h('blockquote', { class: 'ok', html: `<p><b>Passed</b> with a best score of ${pct(ex.best)}. ${level.next ? 'The next level is open.' : 'You have finished this track!'} You can retake the exam any time to improve your score.</p>` })
        : h('p', {}, `Score at least ${passPct} to unlock ${level.next ? `Level ${level.index + 2}: ${level.next.title}` : 'the end of this track'}.`),
      h('div', { class: 'exam-facts' },
        h('div', {}, h('b', {}, String(ex.count)), 'questions, easy to hard'),
        h('div', {}, h('b', {}, String(ex.tasks)), 'hands-on tasks in the terminal'),
        h('div', {}, h('b', {}, ex.best == null ? '—' : pct(ex.best)), ex.attempts ? `best of ${ex.attempts} attempt${ex.attempts === 1 ? '' : 's'}` : 'no attempt yet')),
      ex.introHtml ? h('div', { html: ex.introHtml }) : null,
      h('ul', { class: 'rules' },
        h('li', {}, 'Questions start easy and get harder. Each one is worth one point.'),
        h('li', {}, 'You get the explanation right after each answer, right or wrong.'),
        h('li', {}, 'Hands-on tasks are checked against your real lab: do the work in the terminal, then press Check. You can check as often as you like.'),
        h('li', {}, 'You may use the terminal, --help and the lessons. Professionals look things up too.'),
        h('li', {}, 'Leave and come back any time: your answers are saved.')),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'btn primary', onclick: () => begin(false), html: going ? `Continue (${going.answered}/${going.total} answered) ${icon('next')}` : `Start the exam ${icon('next')}` }),
        going ? h('button', { class: 'btn ghost', onclick: async () => {
          if (await confirmDialog({ title: 'Start over?', text: 'Your answers so far in this attempt will be discarded.', yes: 'Start over', kind: 'danger' })) begin(true);
        } }, 'Start over') : null,
        ex.passed && level.next ? h('a', { class: 'btn', href: `#/level/${level.next.id}` }, `Go to Level ${level.index + 2}`) : null)));
  }

  async function begin(restart) {
    try {
      const st = await post('/api/exam/start', { level: level.id, restart });
      if (st.next >= st.total) return finish();
      question(st.next, st);
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  // ---------------------------------------------------------------- question
  function bar(i, st) {
    return h('div', { class: 'exam-bar' },
      h('div', { class: 'exam-track' }, st.results.map((r, k) => h('i', { class: k === i ? 'now' : r === true ? 'right' : r === false ? 'wrong' : '' }))),
      h('span', { style: { fontSize: '12.5px', color: 'var(--muted)', whiteSpace: 'nowrap' } }, `${i + 1} / ${st.total}`));
  }

  async function question(i, st) {
    setKids(root, bar(i, st), h('span', { class: 'spin' }));
    let q;
    try {
      q = await api(`/api/exam/question?level=${encodeURIComponent(level.id)}&i=${i}`);
    } catch (e) {
      return setKids(root, h('p', {}, e.message));
    }
    const picked = new Set();
    const prompt = enhanceProse(h('div', { class: 'q-prompt prose', html: q.promptHtml }));
    const area = h('div');
    const verdictEl = h('div');
    const foot = h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } });
    setKids(root, bar(i, st),
      h('div', { class: 'q-meta' },
        h('span', { class: 'diff', title: `Difficulty ${q.difficulty} of 5` }, [1, 2, 3, 4, 5].map((d) => h('i', { class: d <= q.difficulty ? 'on' : '' }))),
        h('span', {}, TIER[q.difficulty]),
        h('span', { class: `q-kind ${q.type}` }, KIND[q.type])),
      prompt, area, verdictEl, foot);
    root.scrollTop = 0;

    const nextBtn = (state) => {
      const last = i >= state.total - 1;
      return h('button', { class: 'btn primary', onclick: () => (last ? finish() : question(i + 1, state)), html: last ? `See my result ${icon('trophy')}` : `Next question ${icon('next')}` });
    };

    const showResult = (res, state) => {
      const r = res;
      setKids(verdictEl, h('div', { class: `verdict ${r.correct ? 'right' : 'wrong'}` },
        h('b', { html: r.correct ? `${icon('check')} Correct` : `${icon('cross')} Not quite` }),
        h('div', { html: r.explainHtml }),
        r.answer ? h('pre', {}, r.answer) : null,
        r.solution && !r.correct ? h('div', {}, h('p', { style: { marginTop: '8px' } }, 'One way to solve it:'), h('pre', {}, r.solution.trim())) : null));
      if (q.options) {
        [...area.querySelectorAll('.option')].forEach((el, k) => {
          el.disabled = true;
          const right = r.correctOptions.includes(k);
          const chosen = (r.given || []).includes(k);
          el.classList.toggle('picked', false);
          if (right) el.classList.add('right');
          else if (chosen) el.classList.add('wrong');
          el.querySelector('.box').innerHTML = right ? icon('tick') : chosen ? icon('x') : '';
        });
      }
      if (q.type === 'fill') { const inp = area.querySelector('input'); inp.disabled = true; if (r.given) inp.value = r.given; }
      if (q.type === 'task') area.querySelector('.task-box')?.remove();
      setKids(foot, nextBtn(state));
      root.querySelector('.exam-bar').replaceWith(bar(i, state));
      verdictEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      foot.querySelector('button')?.focus();
    };

    const submit = async (payload, btn) => {
      if (btn) btn.disabled = true;
      try {
        const res = await post('/api/exam/answer', { level: level.id, i, ...payload });
        if (res.error) { toast(res.error, 'bad'); return null; }
        if (res.result) bus.emit('answer', { level: level.id, id: q.id, correct: res.result.correct });
        return res;
      } catch (e) {
        toast(e.message, 'bad');
        return null;
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    if (q.options) {
      const multi = q.type === 'multi';
      area.append(h('div', { class: 'options' }, q.options.map((html, k) => {
        const el = h('button', { class: `option ${multi ? 'multi' : ''}`, onclick: () => {
          if (multi) { if (picked.has(k)) picked.delete(k); else picked.add(k); } else { picked.clear(); picked.add(k); }
          [...area.querySelectorAll('.option')].forEach((o, j) => {
            o.classList.toggle('picked', picked.has(j));
            o.querySelector('.box').innerHTML = picked.has(j) ? icon('tick') : '';
          });
        } }, h('span', { class: 'box' }), h('span', { html }));
        return el;
      })));
      const go = h('button', { class: 'btn primary', onclick: async () => {
        if (!picked.size) return toast(multi ? 'Pick at least one option.' : 'Pick an option first.');
        const res = await submit({ answer: multi ? [...picked] : [...picked][0] }, go);
        if (res?.result) showResult(res.result, res);
      } }, 'Submit answer');
      foot.append(go);
    } else if (q.type === 'fill') {
      const input = h('input', { placeholder: 'type the command here', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Your answer' });
      const go = h('button', { class: 'btn primary', onclick: async () => {
        const res = await submit({ answer: input.value }, go);
        if (res?.result) showResult(res.result, res);
      } }, 'Submit answer');
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !input.disabled) go.click(); });
      area.append(h('div', { class: 'fill' }, input));
      foot.append(go, h('span', { style: { fontSize: '12.5px', color: 'var(--faint)' } }, 'Spacing does not matter; spelling does.'));
      setTimeout(() => input.focus(), 50);
    } else if (q.type === 'task') {
      const status = h('span', { style: { fontSize: '13px', color: 'var(--muted)' } });
      const hint = q.hintHtml ? h('div', { hidden: true, class: 'step-note', style: { background: 'var(--warn-soft)' }, html: q.hintHtml }) : null;
      const checkBtn = h('button', { class: 'btn primary', onclick: async () => {
        setKids(status, h('span', { class: 'spin' }), q.wait ? ' Checking your lab (waiting for things to settle)…' : ' Checking your lab…');
        const res = await submit({}, checkBtn);
        setKids(status, );
        if (!res) return;
        if (res.result) return showResult(res.result, res);
        status.textContent = 'Not solved yet. Look at the task again, fix it in the terminal, then check once more.';
        if (hint) hint.hidden = false;
      }, html: `${icon('tick')} Check my work` });
      const skip = h('button', { class: 'btn ghost', onclick: async () => {
        if (!(await confirmDialog({ title: 'Skip this task?', text: 'It will count as a wrong answer, and you will see one way to solve it.', yes: 'Skip it', kind: 'danger' }))) return;
        const res = await submit({ giveUp: true }, skip);
        if (res?.result) showResult(res.result, res);
      } }, 'Skip (counts as wrong)');
      area.append(h('div', { class: 'task-box' },
        h('div', { html: `${icon('terminal')} <b>Do this in the terminal</b>, then press Check. The lab itself is inspected, so <i>how</i> you get there is up to you.` }),
        hint, h('div', { class: 'row' }, status)));
      foot.append(checkBtn, skip);
    }
    if (q.result) showResult(q.result, st);
  }

  // ---------------------------------------------------------------- result
  async function finish() {
    let r;
    try {
      r = await post('/api/exam/finish', { level: level.id });
    } catch (e) {
      toast(e.message, 'bad');
      return intro();
    }
    const C = 2 * Math.PI * 62;
    const ring = h('div', { class: `ring ${r.passed ? 'pass' : ''}` });
    ring.innerHTML = `<svg viewBox="0 0 150 150" width="150" height="150"><circle cx="75" cy="75" r="62"/><circle class="val" cx="75" cy="75" r="62" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><span>${pct(r.score)}</span>`;
    requestAnimationFrame(() => requestAnimationFrame(() => { ring.querySelector('.val').style.strokeDashoffset = String(C * (1 - r.score)); }));
    const wrong = r.review.filter((q) => !q.correct);
    setKids(root, h('div', { class: 'result' },
      ring,
      h('h1', {}, r.passed ? 'Level passed!' : 'Not yet'),
      h('p', {}, r.passed
        ? `${r.correct} of ${r.total} correct. ${r.next ? `Level ${level.index + 2}, “${r.next.title}”, is now open.` : 'That was the last level of this track. Well done!'}`
        : `${r.correct} of ${r.total} correct. You need ${pct(r.passMark)} to open the next level. Review the explanations below, revisit the lessons, and try again.`),
      h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } },
        r.passed && r.next ? h('a', { class: 'btn primary', href: `#/level/${r.next.id}`, html: `Start Level ${level.index + 2} ${icon('next')}` }) : null,
        h('button', { class: `btn ${r.passed ? '' : 'primary'}`, onclick: async () => { await onChange(); } }, r.passed ? 'Retake to improve' : 'Try again'),
        h('a', { class: 'btn ghost', href: `#/level/${level.id}/lesson/${level.lessons[0].id}` }, 'Back to the lessons'),
        h('a', { class: 'btn ghost', href: '#/' }, 'Course map')),
      h('div', { class: 'review' },
        h('h3', {}, wrong.length ? `Review: ${wrong.length} to look at again` : 'Review: a perfect score'),
        r.review.map((q) => h('details', { open: false },
          h('summary', {}, h('span', { class: `mk ${q.correct ? 'r' : 'w'}` }, q.correct ? '✓' : '✗'), h('div', { html: q.promptHtml })),
          h('div', { class: 'inner' },
            q.options ? h('ul', {}, q.options.map((o) => h('li', { class: o.correct ? 'c' : '', html: o.html + (o.correct ? ' ✓' : '') }))) : null,
            q.answer ? h('pre', {}, q.answer) : null,
            q.type === 'fill' && q.given && !q.correct ? h('p', { html: `You answered: <code>${esc(q.given)}</code>` }) : null,
            q.solution ? h('pre', {}, q.solution.trim()) : null,
            h('div', { html: q.explainHtml })))))));
    for (const el of root.querySelectorAll('.review .inner, .review summary')) enhanceProse(el);
    if (r.passed) confetti();
    bus.emit('progress');
    ex.inProgress = null;
    ex.best = r.best;
    ex.attempts = r.attempts;
    ex.passed = ex.passed || r.passed;
  }

  intro();
}

// "Predict first" in the focus layout. The learner guesses, then sees what
// happens: in the animation of a lesson and before a command in its lab. The
// questions are the ones of the classic layout (see scene.js and level.js).
import { icon } from '../icons.js';
import { h } from '../util.js';

/**
 * A question with its options. The arrow keys move between them (see the key
 * handler in player.js).
 *   given               the option they picked, -1 for none, null while it is open
 *   answer(k)           called when they pick option k
 */
export function questionEl({ questionHtml, options }, given, answer) {
  const open = given === null;
  return h('div', { class: 'fx-ask', tabindex: '-1' },
    h('p', { class: 'fx-caption', html: questionHtml }),
    h('div', { class: 'fx-options' }, options.map((o, k) => {
      const mark = open ? '' : o.correct ? 'right' : k === given ? 'wrong' : null;
      if (mark === null) return null; // answered: only the right option and theirs are still interesting
      const name = { right: 'Right answer', wrong: 'Your answer' }[mark]; // for screen readers
      return h('button', { class: mark, disabled: !open, onclick: () => answer(k) },
        h('span', { class: 'fx-option-mark', role: name && 'img', 'aria-label': name, html: mark === 'right' ? icon('tick') : mark === 'wrong' ? icon('x') : '' }), h('span', { html: o.html }));
    })));
}

/** Guessed, but not tried yet. */
export const guessEl = ({ questionHtml, options, choice }) => h('div', { class: 'fx-guess' },
  h('p', { html: questionHtml }),
  h('p', { html: `Your guess: <strong>${options[choice].html}</strong>` }));

/** They guessed, and it turned out differently. */
export const missed = (predict) => predict?.choice != null && !predict.options[predict.choice].correct;

/**
 * The step is done: what became of their guess. The question is not on the
 * screen any more, so a wrong guess shows it again, with the right answer.
 */
export function outcomeHtml(predict) {
  if (predict?.choice == null) return '';
  const { questionHtml, options, choice, explainHtml } = predict;
  const result = missed(predict)
    ? `<div class="fx-was"><p>${questionHtml} <strong>${options.find((o) => o.correct).html}</strong></p><p>You expected: ${options[choice].html}</p></div>`
    : '<p><strong>You predicted it.</strong></p>';
  return `${result}${explainHtml}`;
}

/** "You predicted 1 of 2 outcomes correctly.", or nothing if they never guessed. */
export function scoreOf(steps) {
  const made = steps.filter((s) => s.predict?.choice != null);
  const right = made.filter((s) => s.predict.options[s.predict.choice].correct).length;
  return made.length ? `You predicted ${right} of ${made.length} outcome${made.length === 1 ? '' : 's'} correctly.` : '';
}

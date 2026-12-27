# Comparing two layouts

The course can be shown in two layouts. Both have the same lessons, animations,
questions, labs, exam, terminal and live picture. Green arranges them
differently, and it explains a command only when asked.

| Name testers see | In the code | What it looks like |
| --- | --- | --- |
| Blue | `classic` | Course, terminal and visuals side by side, all the time. This is the default. |
| Green | `focus` | One thing at a time: a short text on the left and one picture or terminal on the right. |

![A lesson in Green: the animation step by step, then the practice](images/layout-green.gif)

The question: **is the course easier to read and follow in Green, without
teaching less?**

To look at both yourself, open the menu at the top right and choose **Try the
other layout**. Your place in the course is kept.

While there are two layouts, lesson texts should be true in both. In Green the
terminal and the live picture appear only in the lab, so write "in the lab, the
live picture shows" and not "the panel on the right shows". Two things are fine.
"Press **play** on the right": Green leaves such sentences out, and also the list
after "to follow it step by step:", because the animation has just told it. And
"on the right" in a lab: where the picture is below the text, Green says "below".

## Taking part

A tester opens the menu and chooses **Help compare the two layouts**, or goes to
`#/compare`. Then:

1. They do lessons 1 to 4 of Docker Level 1, two in each layout. Chance decides
   the order: Blue Green Green Blue, or Green Blue Blue Green.
2. After each lesson they say how easy it was to read and follow, from 1 to 7.
3. After lesson 4 they pick the layout they want to keep. The course then really
   uses it. They also say which layout had too much text, small text, visual
   noise or too many clicks, and where it was hard to find something again.
4. They see their whole reply and decide whether to send it. **The app sends
   nothing.** They can paste the reply into a message or open a GitHub issue.

If they take the Level 1 exam before they send the reply, it also says how many
questions they got right first time, for the lessons they did in each layout.
This is left out for people who had already done a lesson of this level. Their
reply says `did this level before: yes`.

An invitation you can use:

> Would you try a free Docker course for about half an hour and tell me which of
> two screen layouts you would keep? It runs on your own computer and needs
> Docker. This page says how to start it:
> https://github.com/ayoubighissou99/docker-k8s-zero-to-hero#start-in-two-minutes
>
> Before the first lesson, open the menu at the top right and choose **Help
> compare the two layouts**. I am testing the screens, not you, and complaints
> help as much as praise. If you have a little more time, do lesson 5 and the
> exam before you send your answers.

## Before you invite people

- **Watch about five people** do one lesson in Green, next to them or over a
  shared screen, and fix what trips them up. Five people show most of the big
  problems. They cannot show which layout is better. That is what the replies
  are for. Note how long they take, too. Nobody has measured the "about 30
  minutes" yet: the course gives 40 for all five lessons and the exam.
- **Then stop changing** both layouts and lessons 1 to 5 until you have decided.
  Learners can take part from the day this is merged. So raise `ROUND` (see
  below) with your last change, and earlier replies no longer count.
- **Invite about twice as many people as you need.** Many will not finish.
- **Ask people who are new to Docker.** Do not count yourself, whoever built
  Green, or the person whose complaint started this.
- **Do not say which layout is new** or which one you made. People tend to be
  kind to the person who asks. Some will guess: the course opens in Blue, and
  the README shows it.

## Deciding

Put all replies in one text file: paste the messages into `replies.txt`, add the
ones from GitHub, and count.

```bash
gh issue list --state all --limit 200 --search "Layout comparison in:title" --json body --jq '.[].body' >> replies.txt
node app/tools/compare-layouts.mjs replies.txt
```

The rule is fixed now, before the first reply, so that nobody can bend it later:

- **Decide once, when 20 replies are in.** Looking after every reply and
  stopping at a good moment makes a false winner much more likely.
- **Green becomes the default** if at least 15 of 20 people would keep it, it was
  not rated more than half a point harder to follow, and the exam answers after
  it were not more than 10 points worse. The exam only counts when at least 10
  people took it. If fewer did, the tool says that it was not checked.
- **Blue stays** if at least 15 of 20 people would keep it.
- **Anything else is not a winner.** Keep both layouts, fix what people complain
  about, and ask again. This is a likely result: if 7 in 10 people really prefer
  Green, 20 replies prove it less than half of the time.

The tool works out the number needed when you have more or fewer replies. Fewer
than 10 decide nothing.

Before you ask again, raise `ROUND` in `app/public/js/compare.js` and
`app/tools/compare-layouts.mjs` by one, so that old and new replies do not mix.

## What the result can and cannot tell

- Everyone uses both layouts, because comparing two separate groups of people
  would need hundreds of them. The price is that people learn on the way, so the
  second layout always meets a more experienced learner. The two orders balance
  this out on average. The tool also shows the ratings of the very first lesson,
  which nothing came before.
- Easier to read is not the same as learned better. People often feel they learn
  more from a smooth presentation when they do not. The exam answers are there to
  catch a big loss. They are too few to prove a small one.
- Green changes several things at once: less text at a time, larger type, steps
  that play when the learner is ready, and explanations on request. A win says
  that the whole works better, not which part did it.
- Speed is not measured. Green shows less at a time, so it needs more clicks, and
  slower can be better in a course.

## Ending the test

**If Blue stays,** revert the commit that added this file. If too much has
changed since then, do it by hand:

1. Delete `app/public/js/focus/`, `app/public/css/focus.css`,
   `docs/images/layout-green.gif`, and the four files of the comparison:
   `app/public/js/compare.js`, `app/public/css/compare.css`,
   `app/tools/compare-layouts.mjs` and this one.
2. In `index.html`, remove their two stylesheets and everything about `ui`.
3. In `app.js`, remove the import of `compare.js`, `ui`, `isFocus`, what uses
   them, and the line with `zth-focus-place`. `openLevel`, `reloadLevel`,
   `currentLevel` and `renderHome` are called directly again. The menu keeps
   **Show all three panels**.
4. In `exam.js`, remove the line with `bus.emit('answer'`.
5. In `CONTRIBUTING.md`, remove the line about `focus/` and the word about the
   comparison.

What is left does no harm: `strict` in `util.js`, `still` in `scene.js`,
`explanationOf` in `pane.js`, and `--term-font`, `refit` and the key handler in
`terminal.js`. The last two still do something in Blue: the terminal measures
itself a moment later, and Shift+Tab leaves it.

**If Green wins,** first make it the default:

- In `index.html`, change `if (ui) document.documentElement.dataset.ui = ui;` to
  `document.documentElement.dataset.ui = ui || 'focus';`.
- In `compare.js`, delete the line with **Help compare the two layouts**, so that
  nobody is asked any more.
- In `README.md`, replace the pictures, because they show Blue.
  `docs/images/layout-green.gif` is a start.

People can still go back to Blue in the menu. When nobody does:

1. In `docs/AUTHORING.md`, replace the paragraph "The panel on the right shows the
   lesson's scene" with the rule for lesson texts from the top of this file.
2. Delete the four files of the comparison, `app/public/js/level.js` and
   `app/public/js/home.js`.
3. In `index.html`, remove `compare.css` and the script's `ui` lines, and write
   `<html lang="en" data-ui="focus">`.
4. In `app.js`, import `mount`, `openLevel`, `reloadLevel`, `currentLevel` and
   `renderHome` from `./focus/index.js`, call `mount()` where `start()` loads it
   now, and remove `ui`, `isFocus` and the lines that used `compare.js`. The menu
   keeps **Light or dark**.
5. In `exam.js`, remove the line with `bus.emit('answer'`.
6. In `CONTRIBUTING.md`, say that `focus/` is the layout of the app, and remove
   the word about the comparison.

## Where this comes from

- Few testers, both layouts for everyone:
  [sample sizes](https://www.nngroup.com/articles/summary-quant-sample-sizes/),
  [between or within subjects](https://www.nngroup.com/articles/between-within-subjects/)
- Neutral names: [Yours is better!](https://www.microsoft.com/en-us/research/publication/yours-is-better-participant-response-bias-in-hci/)
- One question after each task: [Sauro and Dumas, 2009](https://measuringu.com/wp-content/uploads/2017/07/Sauro_Dumas_CHI2009.pdf)
- Decide once: [How not to run an A/B test](https://www.evanmiller.org/how-not-to-run-an-ab-test.html)
- Feeling of learning and learning: [Deslauriers and others, 2019](https://doi.org/10.1073/pnas.1821936116)

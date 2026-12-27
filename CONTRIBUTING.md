# Contributing

Thank you for helping people learn. Fixes to a single sentence are as welcome
as a whole new level.

## Ways to help

- **Report** a mistake, a confusing explanation, or a check that rejected a
  correct answer: open an issue and say which level and lesson.
- **Improve the course**: lessons, labs, exam questions, animated diagrams.
  Read [`docs/AUTHORING.md`](docs/AUTHORING.md) first; it explains the file
  formats and the teaching style. [`docs/SYLLABUS.md`](docs/SYLLABUS.md) says
  what each level covers.
- **Improve the lab**: the web app, the terminal, the visuals, the launchers.
- **Translate**: not supported yet; if you want to work on it, open an issue
  so we can design it together.

## How the project is laid out

```
start.sh  start.bat  start.command     launchers (what learners run)
scripts/start.ps1                      Windows launcher (called by start.bat)
Dockerfile, docker/                    the lab image: engine, tools, shell setup
app/server/                            Node.js server: API, terminal, live state, exam grading
app/public/                            the web app (plain JavaScript modules, no build step)
app/public/js/explain/                 what each docker/kubectl command and option means
app/public/js/visual/                  the right-hand panel: scenes, explainer, live views
app/public/js/focus/                   the second layout, being compared (docs/EXPERIMENT.md)
app/tools/                             validate-course, verify-course
course/                                the course itself (YAML + Markdown)
docs/                                  authoring guide, syllabus, layout comparison
scripts/dev/verify-level.sh            runs a level's labs and exam tasks in a real lab
```

There is deliberately no front-end framework and no build step: open a file,
edit it, reload the page.

## Work on the course or the app

You need Docker and Node.js 20 or newer.

```bash
git clone https://github.com/ayoubighissou99/docker-k8s-zero-to-hero.git
cd docker-k8s-zero-to-hero

# Build the lab image once (and again after changing the Dockerfile or app/package.json)
docker build -t zth:dev .

# Run it with your working copy mounted and every level unlocked
docker run -d --name zth --privileged -p 127.0.0.1:4600:4600 \
  -e ZTH_DEV=1 -e ZTH_UNLOCK_ALL=1 \
  -v "$PWD/app/server:/opt/zth/app/server:ro" \
  -v "$PWD/app/public:/opt/zth/app/public:ro" \
  -v "$PWD/app/tools:/opt/zth/app/tools:ro" \
  -v "$PWD/course:/opt/zth/course:ro" \
  -v "$PWD/docker/bashrc:/etc/zth/bashrc:ro" \
  zth:dev
```

Open <http://localhost:4600>.

- Changes in `app/public/` show up when you reload the page.
- After changing `course/` or `app/server/`, run `docker restart zth`.
- `docker rm -f -v zth` removes the development lab.

## Check your change

```bash
cd app && npm install --ignore-scripts && cd ..

node app/tools/validate-course.mjs          # course structure, exam rules, scenes
scripts/dev/verify-level.sh docker-03       # do a level's labs and exam tasks for real
scripts/dev/verify-level.sh --track docker  # …or a whole track
```

`verify` starts a throw-away lab, performs every lab step and every hands-on
exam task, and confirms that each check fails before the work is done and
passes after. CI runs the same checks for every level on every pull request.

If you changed the app, also try it by hand in a browser: run a lab, take an
exam, look at the right-hand panel in the light and the dark theme.

## Pull requests

- One topic per pull request, with a description of what a learner will notice.
- Course text follows the style in `docs/AUTHORING.md`: plain words, exact
  facts, one idea per lesson.
- New exam questions come with an `explain` text; new hands-on tasks come with
  a `setup`, a `check` and a `solution` that `verify` accepts.
- No new runtime dependencies without a good reason: learners should never
  have to think about packages.

## Conduct

Be kind and patient, especially with beginners: they are who this is for.
Harassment and personal attacks are not accepted. Report problems to the
maintainer through the contact options on their GitHub profile.

## Licence

By contributing you agree that your contribution is released under the
[MIT licence](LICENSE) of this project.

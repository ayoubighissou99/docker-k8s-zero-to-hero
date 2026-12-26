# Writing course content

This guide is for anyone adding or improving a level. It describes the file
formats, the teaching style, and the rules that keep labs and exams reliable.

**Read one finished level before you write anything.** The reference is
[`course/docker/01-hello-containers`](../course/docker/01-hello-containers):
open its `level.yaml`, every file in `lessons/`, and `exam.yaml`. Match its
tone, length and structure.

- [Who you are writing for](#who-you-are-writing-for)
- [File layout](#file-layout)
- [`level.yaml`](#levelyaml)
- [Lessons](#lessons)
- [Scenes: the animated diagrams](#scenes-the-animated-diagrams)
- [Labs: guided practice](#labs-guided-practice)
- [The exam](#the-exam)
- [Writing checks that cannot be fooled](#writing-checks-that-cannot-be-fooled)
- [The lab environment](#the-lab-environment)
- [Validate and verify](#validate-and-verify)
- [Checklist before you finish](#checklist-before-you-finish)

## Who you are writing for

Someone smart who has **never** used Docker or Kubernetes, and may be new to
the command line. English may be their second language. By the last level they
should be able to do what a professional does, so the course goes deep, but it
always starts from plain words.

- **Plain language.** Short sentences. Everyday words. No idioms, no jokes that
  depend on culture.
- **Define every term the first time it appears**, in the same sentence, in bold:
  "…a **registry** (a server that stores images)…".
- **One idea per lesson.** 250 to 450 words of prose. If it grows, split it.
- **Start from why.** State the problem before the tool that solves it.
- **Use one analogy per new idea**, then say where it stops being accurate if
  that matters.
- **Show, then tell.** Prefer a command and its real output to a paragraph.
- **"You"**, active voice, present tense. "You run…", not "the user will run…".
- **Be exact.** Simplify by leaving details out, never by saying something false.
  If a simplification will be corrected later, say "more on this in Level N".
- **Never assume earlier levels are fresh in mind**: a five-word reminder is cheap.
- Do not teach anything a later level owns (see [`SYLLABUS.md`](SYLLABUS.md)).

## File layout

```
course/
  course.yaml                       the tracks, in order
  docker/
    track.yaml                      the levels of the track, in order
    01-hello-containers/
      level.yaml                    title, tier, objectives, lesson order
      lessons/
        01-why-containers.md        one file per lesson page
        …
      exam.yaml                     at least 20 questions
```

A level is unlocked when the previous level of its track is passed with 80%.

## `level.yaml`

```yaml
id: docker-01                # unique and permanent: progress is stored under it
title: Hello, Containers
tier: Beginner               # Beginner | Intermediate | Advanced | Pro
summary: One sentence shown on the course map.
minutes: 40                  # honest estimate, lessons + labs + exam
objectives:                  # 3 to 5, each starts with a verb
  - Explain in one sentence what problem containers solve
lessons:                     # file names in lessons/, without .md, in order
  - 01-why-containers
```

Aim for **5 to 7 lessons** per level. Theory-only lessons are fine; most
lessons from the second one onward should have a lab.

## Lessons

A lesson is a Markdown file with a YAML front matter block:

```markdown
---
title: Run your first container
scene: { … }      # optional animated diagram, see below
lab: { … }        # optional guided practice, see below
---
Markdown text of the lesson…
```

Markdown conventions:

- Do **not** repeat the title as a heading: it is added automatically. Use
  `##` for sections inside the lesson.
- Fenced code blocks **with a language** (`bash`, `yaml`, `dockerfile`,
  `text` for output). They get a copy button and light colouring.
- Inline `code` for anything the learner types or sees on screen.
- Tables for comparisons (they render well in the narrow course panel; keep
  them to 2 or 3 columns).
- Call-outs are block quotes that start with a bold label. These labels get a
  coloured box: **Key idea**, **Remember**, **Good to know**, **In short**
  (green); **Warning**, **Careful**, **Common mistake** (amber); anything else,
  such as **Analogy** or **Tip** (blue).

  ```markdown
  > **Key idea:** a container lives exactly as long as its main program.
  ```
- End the last lesson of a level by pointing to the exam.

The panel on the right shows the lesson's **scene** when the page opens, and
switches to the live view as soon as the learner runs a command. Refer to it:
"Press **play** on the right…", "Watch the picture while you run this."

## Scenes: the animated diagrams

A scene is a small diagram on a grid, plus narrated steps that animate it.
Give every theory-heavy lesson one. A good scene shows **one mechanism
happening**, step by step; it is not a decorated list.

```yaml
scene:
  title: What happens when you type docker run hello-world
  grid: [24, 14]            # columns × rows. This is the default; keep it unless you need more room.
  boxes:                    # dashed frames drawn behind nodes, to group them
    - {id: host, label: Your lab machine, at: [7, 4], size: [17, 10]}
  nodes:
    - {id: you, kind: terminal, label: docker, sub: the command you type, at: [0, 6], size: [5, 5]}
    - {id: eng, kind: engine, label: Docker engine, at: [9, 6], size: [6, 5]}
    - {id: img, kind: image, label: hello-world, at: [17, 5], size: [6, 3], hidden: true}
  links:                    # arrows from one node to another
    - {from: you, to: eng}
    - {from: eng, to: img, dashed: true, label: optional text}
  steps:
    - say: "You type `docker run hello-world`. The command passes your request to the **engine**."
      do:
        - send: {from: you, to: eng, label: run hello-world}
        - pulse: [eng]
    - say: "The engine downloads the image."
      do:
        - show: [img]
```

**Items**

| Field | Meaning |
| --- | --- |
| `id` | Unique within the scene. Required for boxes and nodes; optional for links. |
| `at: [column, row]` | Top-left corner. `[0, 0]` is the top-left of the grid. Decimals are allowed. |
| `size: [width, height]` | In grid cells. Default `[6, 3]`. |
| `label`, `sub` | Main text and smaller second line. Plain text only. |
| `kind` | Picks the icon and default colour (list below). |
| `tone` | Overrides the colour: `blue green amber red purple slate teal pink`. |
| `state` | A status dot/style: `running` `stopped` `pending` `error` `ok` `off`. |
| `hidden: true` | Starts invisible; reveal it with `show`. |
| `layout: column` or `row` | Force icon-above-label or icon-beside-label. Normally automatic. |

**Kinds:** `terminal user browser internet engine registry image layer container
app process vm os kernel hardware server volume network file folder db lock key
config cpu memory clock pod node controlplane apiserver etcd scheduler
controller kubelet service ingress secret deployment replicaset statefulset
daemonset job namespace policy chart check cross warning box note`.
`box` is a plain rectangle; `note` is text without a frame (for annotations).

**Step actions** (`do` is an ordered list; each entry is one action):

| Action | Effect |
| --- | --- |
| `show: [ids]` / `hide: [ids]` | Fade items in or out. A link disappears by itself when one of its ends is hidden. |
| `send: {from, to, label, tone}` | A packet travels from one node to another. `label` and `tone` are optional. |
| `pulse: [ids]` | Make nodes throb, to draw the eye. |
| `set: {id, label, sub, state, tone, kind}` | Change a node. Only the fields you give change. |
| `move: {id, at: [c, r]}` | Slide a node to a new position. |
| `focus: [ids]` | Dim everything else, for this step only. |

`say` is the caption (inline Markdown: `` `code` ``, `**bold**`, `*italic*`).
Quote it. Keep it under about 240 characters.

**Layout rules** (the panel is only about 440 px wide on a laptop, so space is
tight; the validator warns about most of these):

- On the default 24 × 14 grid, a node with an icon and a 1 to 2 word label needs
  at least **5 columns × 2 rows**. Labels: at most ~14 characters for a 6-wide
  node. A `sub` needs a node at least 3 rows tall.
- Nodes narrower than about 4.5 columns show their label only (no icon).
- Leave at least one free cell between a box's border and the nodes inside it,
  and between neighbouring nodes that are linked (so the arrow is visible).
- Nodes that are visible at the same time must not overlap. A hidden node may
  sit on the spot of another node that it replaces.
- Lay things out the way the story flows: left → right or top → bottom. The
  person or the command starts on the left.
- 4 to 7 steps. Each step should change something visible.
- The same thing keeps the same `kind`, colour and position across the scenes
  of a level, so learners recognise it.

## Labs: guided practice

A lab is a list of steps the learner performs in the terminal. Each step is
**ticked off automatically** when the lab detects it has been done.

```yaml
lab:
  intro: "One sentence saying what the learner is about to do."   # optional
  setup: |                       # optional bash, runs when the lab is first opened
    docker rm -f web1 web2 2>/dev/null || true
  steps:
    - do: "Start a container. `-d` runs it in the background."     # Markdown
      command: docker run -d --name web1 nginx                     # shown; click types it
      expect:
        cmd: '^docker (container )?run\b.*\bweb1\b'               # they ran a matching command…
        test: |                                                   # …and/or the system now looks right
          [ "$(docker inspect -f '{{.State.Running}}' web1 2>/dev/null)" = true ]
      note: "Shown once the step is done: what to notice in the output."   # optional, Markdown
```

| Field | Meaning |
| --- | --- |
| `do` | The instruction. Say what to do **and why**. Explain every new option. |
| `command` | The exact command, shown as a button that types it into the terminal. Leave it out for "your turn" steps. |
| `solution` | Bash that completes the step. **Required when there is no `command`** (it is then offered behind a "Show a solution" button). Also give one when `command` cannot run unattended (see below). |
| `file: {path, content}` | Shows a file with a "Create this file" button (automated verification creates it too, so a file step needs no `solution` of its own). `path` is relative to the home folder (`~`). Use it for every Dockerfile, manifest or config file: beginners should not fight a terminal editor. |
| `expect.cmd` | A JavaScript regular expression matched against commands the learner ran since the step became active (extra spaces removed). The command must have succeeded, unless `expect.anyExit: true`. |
| `expect.test` | Bash. Every line is an assertion (see [checks](#writing-checks-that-cannot-be-fooled)). |
| `expect.manual: true` | No automatic detection: the learner clicks "I have done this". Only for things the lab cannot observe (for example, looking at the Preview tab). |
| `wait` | Seconds to keep retrying `expect.test` (clusters need time to settle). |
| `note` | Shown after completion. Point at the interesting part of the output, or at the live picture. |
| `predict` | Optional "predict first" question, see below. |

**Predict first.** People remember a result much better when they committed
to a guess before seeing it, especially a wrong guess. A step can ask for one:

```yaml
    - do: "Stop `web1`."
      predict:
        question: "What will happen to the `web1` card in the picture?"
        options:
          - text: "It disappears"
          - text: "It turns grey, but stays"
            correct: true
          - text: "Nothing changes"
        explain: "Optional. One or two sentences on why, shown with the result."
      command: docker stop web1
```

The command stays hidden until the learner has picked an option. When the step
is done, the lab shows what they expected next to what happened; the lab's
closing line says how many outcomes they predicted correctly. Predictions are
never graded and never leave the learner's computer.

- Use them where beginners **reliably guess wrong** (a stopped container is
  not deleted; a Pod of a Deployment comes back; an environment variable does
  not follow its ConfigMap). One to three per level is plenty: a prediction on
  every step becomes a chore.
- 2 to 4 options, exactly one `correct: true`. Every wrong option is something
  a beginner really believes. Do not always put the right answer in the same place.
- Ask about something the learner will **see** in the output or in the picture.
- Word it so that it is true whatever else is running in the learner's lab:
  ask "will `docker ps` list this container?", not "will the list be empty?".

The same works inside a scene: give a step an `ask` (same fields as `predict`,
without `explain`) and the animation pauses before that step until the learner
has answered.

```yaml
    - say: "`docker stop` asks the program to shut down. The container still exists."
      ask:
        question: "The next command is `docker stop`. What will it do to the container?"
        options:
          - text: "Delete it, files included"
          - text: "End its program; the container itself stays"
            correct: true
      do:
        - set: {id: ctr, state: stopped}
```

Rules:

- A step needs `expect.cmd`, `expect.test`, or both. Use **`test`** for anything
  that changes the system (it is the truth). Use **`cmd`** for commands that
  only look (`docker ps`, `kubectl get`, `logs`). Use **both** when the state
  alone cannot prove the learner did the step.
- Write `expect.cmd` generously: accept the long and short forms of options,
  the management-command spelling (`docker container ls` for `docker ps`,
  `docker image ls` for `docker images`), and extra options. Anchor at the
  start with `^`. Put the pattern in **single quotes** in YAML so backslashes
  stay literal. The validator checks that the pattern matches `command`.
- `setup` must be **safe to run twice** and must not destroy things from other
  lessons unless it recreates them. It only runs when no step is done yet.
  Use it to give a learner who jumps straight to this lesson what earlier
  lessons would have left behind.
- 4 to 7 steps per lab. Finish most labs with one **"your turn"** step: no
  `command`, only a `solution`, asking for something the lesson just taught.
- Commands that never return (`docker logs -f`, `kubectl get pods -w`,
  `kubectl port-forward`, a foreground `docker run nginx`) or that need a
  keyboard (`docker run -it … bash`, `kubectl exec -it`, `kubectl edit`): the
  learner may run them, but automated verification cannot. Add a `solution`
  that does the equivalent unattended (`timeout 3 docker logs -f web || true`,
  `docker exec web cat /etc/os-release`, `kubectl patch …`). When the learner
  works *inside* a container shell, their commands there are invisible to the
  lab: check the effect with `test`, or use `expect.manual`.
- Name everything the learner creates. Never let a check depend on "the only
  container" or on a count of all containers: the learner's lab is not empty.

## The exam

`exam.yaml` holds the questions, **in order of difficulty**. The exam is
graded by the lab server; the learner needs 80% to unlock the next level.

```yaml
intro: Optional sentence shown before the exam starts.
questions:
  - id: what-is-image          # unique in this file, permanent
    difficulty: 1              # 1 to 5; must never decrease from one question to the next
    type: choice
    prompt: What is a Docker **image**?
    options:
      - text: A read-only template that containers are started from
        correct: true
      - text: A running program with its own network address
      - text: A screenshot of a container
      - text: A backup of your whole computer
    explain: >-
      An image is a read-only package… (why the right answer is right, and
      what is wrong with the tempting wrong ones)
```

**Structure of every exam**

- **22 to 24 questions** (the minimum the validator accepts is 20).
- Difficulty ladder: about five questions each at 1, 2 and 3, four at 4, and
  three or four at 5.

  | Level | Name | What it asks |
  | --- | --- | --- |
  | 1 | Warm-up | Recall one fact or one command from the lessons |
  | 2 | Core | Understand: why, what happens if, which statement is true |
  | 3 | Applied | Use it: choose the command, predict the output, do a simple task |
  | 4 | Advanced | Combine ideas, edge cases, compare similar tools, fix something |
  | 5 | Expert | Diagnose an unfamiliar failure, reason about internals, multi-step tasks |
- At least **4 hands-on tasks** (5 or 6 from the Advanced tier up), spread over
  difficulties 2 to 5. From Level 2 on, at least one must be **troubleshooting**:
  the setup creates something broken and the learner must find out why and fix it.
- Mix the other types: mostly `choice`, two or three `multi`, two or three `fill`.
- Only test what this level or an earlier one taught. Every question must be
  answerable from the lessons (plus, for tasks, `--help`).

**Question types**

`choice`: exactly one correct option; give **four** options.

`multi`: "Select **all** that apply". Four or five options, two or more correct
but not all. All-or-nothing scoring, so do not make them long.

`fill`: the learner types a command.

```yaml
  - id: ps-all
    difficulty: 1
    type: fill
    prompt: Type the command that lists **all** containers, including the stopped ones.
    accept:                              # regular expressions; the whole answer must match one
      - 'docker (ps|container (ls|list)) (-a|--all)'
    answer: docker ps -a                 # model answer, shown afterwards; must match `accept`
    explain: "`-a` adds the stopped containers to the list."
```

Use `fill` only when there is essentially **one** right command. Give every
name in the prompt ("a container named `api`"). Accept all reasonable
spellings: option order, long and short options, `=` or space before a value,
management-command forms, `kubectl` resource short names (`po`, `deploy`,
`svc`…) and `type/name`. Extra spaces are already ignored. If you cannot list
the variants in two or three patterns, make it a `choice` or a `task` instead.

`task`: hands-on, checked against the real lab.

```yaml
  - id: task-start-existing
    difficulty: 3
    type: task
    prompt: |
      A container named `exam-old` exists but is **stopped**.

      Bring that same container back to life. Do not create a new one.
    setup: |                    # bash; runs once, when the question is first shown
      mkdir -p ~/.zero-to-hero/tmp
      docker rm -f exam-old >/dev/null 2>&1 || true
      docker run -d --name exam-old nginx >/dev/null
      docker stop exam-old >/dev/null
      docker inspect -f '{{.Id}}' exam-old > ~/.zero-to-hero/tmp/exam-old.id
    check: |                    # bash; every line is an assertion
      [ "$(docker inspect -f '{{.State.Running}}' exam-old 2>/dev/null)" = true ]
      [ "$(docker inspect -f '{{.Id}}' exam-old)" = "$(cat ~/.zero-to-hero/tmp/exam-old.id)" ]
    wait: 0                     # seconds to keep retrying the check (use 30 to 90 for Kubernetes)
    solution: |                 # bash that solves it; shown after the exam, and run by the tests
      docker start exam-old
    hint: "Shown after a failed check. Nudge; do not give the command."
    explain: >-
      `docker start` restarts an existing container…
```

Rules for tasks:

- The prompt states the **required end state** precisely: every name, port,
  image and file path. The learner chooses how to get there.
- Prefix everything a task creates or expects with **`exam-`** (containers,
  images, networks, volumes, Kubernetes objects, namespaces, files:
  `~/exam-…`). This keeps tasks apart from lab leftovers and from each other.
  From Kubernetes Level 2 on, give each task its own namespace
  (`exam-<something>`) created by `setup`, and say so in the prompt.
- `setup` starts by deleting what a previous attempt left (the learner may
  retake the exam), then builds the starting situation. It must be safe to run
  twice. Do not start long downloads in `setup` if you can avoid it.
- Before the learner acts, `check` **must fail**. After `solution`, it **must
  pass**. Automated tests enforce both.
- Keep temporary facts the check needs (a generated word, an original ID) in
  `~/.zero-to-hero/tmp/`.
- A learner can skip a task (it counts as wrong), so a task should take 1 to 5
  minutes, not 20.

**Writing good questions**

- One clearly correct answer. If an expert could argue for two options, rewrite.
- Wrong options are **plausible**: each one is a real misconception or a
  confusion with a neighbouring command. No joke options. No "all of the
  above" / "none of the above". Similar length to the right answer (the longest
  option should not always be the correct one).
- Ask about **meaning and behaviour**, not trivia (no "in which year…", no
  "what is the default value of an obscure flag").
- Put commands and output in code blocks inside the prompt and ask "what
  happens?" or "why?": these are the best questions.
- `explain` teaches. Say why the right answer is right **and** why the most
  tempting wrong answer is wrong. Two to four sentences.
- Options are shuffled for every attempt: never write "the first option" or
  "both of the above".

## Writing checks that cannot be fooled

`expect.test` and `check` are bash. The runner turns **every line into an
assertion**: the check passes only if every line exits with 0.

```bash
[ "$(docker inspect -f '{{.State.Running}}' web 2>/dev/null)" = true ]   # must be running
! docker inspect old >/dev/null 2>&1                                     # must NOT exist
docker exec web cat /usr/share/nginx/html/index.html | grep -q 'Hello'   # content is right
curl -fsS --max-time 5 http://localhost:8080 | grep -q 'Welcome'         # it answers
```

- **One complete command per line.** No multi-line `if`/`for` blocks (put them
  on one line with `;`, or better, write several simple lines). A line may be
  continued with a trailing `\`.
- A variable set on one line is available on the following lines.
- Checks run in the home folder as the lab user. Refer to learner files with
  `~/…` paths.
- **Kubernetes checks run as cluster admin in the `default` namespace**,
  whatever context or namespace the learner selected. Always pass `-n` for
  anything outside `default`. To test the learner's own kubeconfig (for
  example "make `dev` your default namespace"), use
  `kubectl --kubeconfig "$LEARNER_KUBECONFIG" config view --minify -o jsonpath='{..namespace}'`.
- Test the **outcome**, in the most direct way:
  `kubectl get deploy web -o jsonpath='{.status.readyReplicas}'`,
  `docker inspect -f '{{…}}'`, an HTTP request, the content of a file.
  Do not grep human-readable tables when a field is available.
- Be strict about what the task requires and tolerant about everything else
  (extra labels, a different but valid image tag unless the tag is the point).
- Things take time. Kubernetes checks should set `wait: 60` (or more) rather
  than fail because a Pod was still starting. For Docker, give a web server a
  moment: `curl -fsS --retry 8 --retry-all-errors --retry-delay 1 …`. (Right
  after `docker run -p`, the first request is often accepted and then reset,
  which `--retry-connrefused` alone does not retry.)
- Useful building blocks:

  ```bash
  # Docker
  docker inspect -f '{{.State.Status}}' NAME                 # running | exited | created | paused
  docker inspect -f '{{.State.ExitCode}}' NAME
  docker inspect -f '{{.Config.Image}}' NAME
  docker inspect -f '{{json .Config.Env}}' NAME | grep -q '"KEY=value"'
  docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' NAME
  docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' NAME
  docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' NAME
  docker inspect -f '{{json .NetworkSettings.Networks}}' NAME | grep -q '"mynet"'
  docker image inspect NAME:TAG >/dev/null 2>&1
  docker volume inspect NAME >/dev/null 2>&1
  docker network inspect NAME >/dev/null 2>&1

  # Kubernetes
  kubectl get deploy NAME -n NS -o jsonpath='{.status.readyReplicas}'
  kubectl get pod NAME -n NS -o jsonpath='{.status.phase}'
  kubectl get pods -n NS -l app=web --field-selector=status.phase=Running --no-headers | wc -l
  kubectl get svc NAME -n NS -o jsonpath='{.spec.type}'
  kubectl get endpointslices -n NS -l kubernetes.io/service-name=NAME -o jsonpath='{.items[*].endpoints[*].addresses[*]}'
  kubectl rollout status deploy/NAME -n NS --timeout=5s
  kubectl auth can-i list pods -n NS --as=system:serviceaccount:NS:NAME
  kubectl run probe-$RANDOM -n NS --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://SERVICE
  ```

## The lab environment

Everything runs in one container, "the lab". The learner's shell is `bash`, as
user `learner` (root inside the lab), home folder `/home/learner` (`~`).

- **Docker:** a private engine (Docker 29) with `docker compose` and `buildx`.
  It is empty at the start, except for what the learner did earlier. Images
  come from Docker Hub, so the learner needs an internet connection.
- **Tools:** `kubectl` (alias `k`, with completion), `helm`, `curl`, `wget`,
  `jq`, `yq`, `git`, `nano`, `vim`, `openssl`, `dig`/`nslookup`, `ip`, `ps`,
  `tree`, `nsenter`/`lsns` (util-linux). There is **no** `sudo` (not needed).
- **Ports:** `localhost` in the terminal is the lab itself. A container
  published with `-p 8080:80` answers on `http://localhost:8080` there. Ports
  **4600 to 4602, 6443, 8880 and 8843 are taken**; use 8080 to 8099 and 3000 to
  3999 in lessons. The learner can *look* at a web page with the **Preview**
  tab of the right-hand panel (it shows `localhost:<port>` of the lab); their
  own browser cannot reach lab ports directly.
- **Files:** the **Files** button opens an editor for the home folder. Lab
  steps should create files with `file:`; exam tasks can say "use the Files
  button or any editor".
- **Kubernetes:** a real 3-node [k3s](https://k3s.io) v1.37 cluster that the
  learner starts with one click (Kubernetes lessons show the button).
  - Nodes: `k3d-lab-server-0` (control plane, also runs Pods),
    `k3d-lab-agent-0`, `k3d-lab-agent-1`. They are containers in the lab's
    Docker engine: `docker ps` shows them.
  - Ingress controller: **Traefik** (`ingressClassName: traefik`), reachable at
    `http://localhost:8880` and `https://localhost:8843`
    (`curl -H 'Host: shop.example' http://localhost:8880/`).
  - `LoadBalancer` Services work (k3s ServiceLB): their external address is the
    node IPs, so test with `curl http://<node-ip>:<port>` (not `localhost`).
  - NodePorts are reachable on the node IPs (`kubectl get nodes -o wide`).
  - Storage: StorageClass `local-path` (default; binds when a Pod first uses
    the claim).
  - `metrics-server` is installed (`kubectl top`, HorizontalPodAutoscaler).
  - NetworkPolicies are enforced. Pod Security admission is active (namespace
    labels such as `pod-security.kubernetes.io/enforce=restricted` work).
  - Gateway API CRDs are installed.
- **Things that changed in recent versions** (they trip up anyone writing from memory):
  - Docker 29: `docker inspect -f '{{.NetworkSettings.IPAddress}}'` no longer
    exists; use `{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}`.
    `docker images` has new columns. A `docker run` that fails on a port
    conflict leaves the container in state `created`.
  - kubectl 1.37: `kubectl autoscale` takes `--cpu=50%` (the old
    `--cpu-percent` is gone); `Endpoints` is deprecated in favour of
    `EndpointSlice`.
  - A new ResourceQuota only takes effect once its `status.hard` is filled in:
    wait for it in a `setup` before creating Pods that it should reject.
  - Right after the cluster starts, `kubectl top` may answer "metrics not
    available yet" for a minute.
- **Images to prefer** (small, multi-architecture, long-lived tags): `nginx`
  and `nginx:1.27-alpine` / `nginx:1.28-alpine` (two versions for update
  exercises), `httpd:2.4-alpine`, `alpine:3.20`, `busybox:1.36`,
  `redis:7-alpine`, `postgres:16-alpine`, `python:3.12-alpine`,
  `node:22-alpine`, `traefik/whoami` (answers with its own hostname: ideal for
  load-balancing demos), `registry:2`. Everything must work on **both amd64
  and arm64**. Do not use images that need a login.
- The lab has roughly 2 CPUs and 2 to 4 GB of memory to share. Keep replica
  counts small (2 to 4) and avoid heavy images (no JVM app servers, no
  Elasticsearch).

## Validate and verify

Two tools check your work. Run both; fix everything they report.

```bash
# 1. Structure, exam rules, patterns, scene layout. Needs only Node.js. Fast.
cd app && npm install --ignore-scripts && cd ..      # once
node app/tools/validate-course.mjs

# 2. The real thing: runs every lab step and every hands-on exam task in a
#    fresh lab and confirms each check fails before and passes after.
docker build -t zth:dev .                             # once, and after changing the app
scripts/dev/verify-level.sh docker-03                 # your level's id
scripts/dev/verify-level.sh -v docker-03              # …listing every step
KEEP=1 scripts/dev/verify-level.sh docker-03          # keep the lab to investigate:
docker exec -it zth-verify-docker-03 bash             #   look around, then
docker rm -f -v zth-verify-docker-03                  #   remove it
```

`verify` messages and what they mean:

| Message | Fix |
| --- | --- |
| *the command failed* | The step's `command`/`solution` does not work unattended in a fresh lab: wrong syntax, a missing earlier step (`setup` must provide it), or it needs a keyboard (add a `solution`). |
| *the check does not pass after running the command* | The `test`/`check` is wrong, or needs `wait`. |
| *the check passes BEFORE the task is solved* | The check does not test what the task asks, or `setup` already satisfies it. |
| *warn: its check already passes before the step is done* | Often fine for a lab step whose state an earlier step created; make sure `expect.cmd` is there too. |

To see your level in the running course, start a lab with your working copy
mounted and every level unlocked:

```bash
docker run -d --name zth --privileged -p 127.0.0.1:4600:4600 -e ZTH_DEV=1 -e ZTH_UNLOCK_ALL=1 \
  -v "$PWD/app/server:/opt/zth/app/server:ro" -v "$PWD/app/public:/opt/zth/app/public:ro" \
  -v "$PWD/course:/opt/zth/course:ro" zth:dev
# open http://localhost:4600 ; `docker restart zth` after editing course files
```

To review the animated scenes of a level side by side, at the size learners
see them, open `http://localhost:4600/#/scenes/<level-id>` (for example
`#/scenes/docker-03`; add `/first` to see each scene's first step).

## Checklist before you finish

- [ ] `validate` reports no errors for the level (and you looked at the warnings).
- [ ] `verify` passes for the level.
- [ ] Every lesson: one idea, plain words, every new term defined, 250 to 450 words.
- [ ] Every command and option that appears in a lab or an exam was explained in a lesson.
- [ ] Every theory lesson has a scene that shows a mechanism in 4 to 7 steps.
- [ ] Labs end with a "your turn" step; files are created with `file:`.
- [ ] One to three "predict first" questions sit where beginners usually guess wrong.
- [ ] Exam: 22 to 24 questions, difficulty never decreases, at least 4 tasks
      (one of them troubleshooting from Level 2 on), every question has `explain`.
- [ ] Nothing depends on the learner's lab being empty; everything is named.
- [ ] It works on amd64 and arm64, with only Docker Hub images that need no login.

---
title: Layers and the build cache
scene:
  title: Why the order of instructions matters
  grid: [24, 14]
  boxes:
    - {id: boxa, label: Code first, at: [0, 0], size: [11, 14]}
    - {id: boxb, label: Dependency list first, at: [12, 0], size: [12, 14], hidden: true}
  nodes:
    - {id: a1, kind: layer, label: WORKDIR /app, at: [1, 1.6], size: [9, 2.4]}
    - {id: a2, kind: layer, label: COPY . ., at: [1, 4.5], size: [9, 2.4]}
    - {id: a3, kind: layer, label: RUN pip install, at: [1, 7.4], size: [9, 2.4]}
    - {id: anote, kind: note, label: every code change installs everything again, at: [1, 10.3], size: [9, 3], hidden: true}
    - {id: b1, kind: layer, label: WORKDIR /app, at: [13, 1.6], size: [10, 2.2], hidden: true}
    - {id: b2, kind: layer, label: COPY requirements.txt ., at: [13, 4.2], size: [10, 2.2], hidden: true}
    - {id: b3, kind: layer, label: RUN pip install, at: [13, 6.8], size: [10, 2.2], hidden: true}
    - {id: b4, kind: layer, label: COPY . ., at: [13, 9.4], size: [10, 2.2], hidden: true}
    - {id: bnote, kind: note, label: a code change redoes one quick step, at: [13, 11.8], size: [10, 2], hidden: true}
  steps:
    - say: "Each instruction produces a layer, and the builder **remembers** the result. Build again without changing anything: every step is reused. The output marks it `CACHED`."
      do:
        - set: {id: a1, sub: CACHED, tone: green}
        - set: {id: a2, sub: CACHED, tone: green}
        - set: {id: a3, sub: CACHED, tone: green}
    - say: "Now you edit `app.py`. `COPY . .` would copy different content than last time, so its remembered result is no longer valid."
      do:
        - set: {id: a2, sub: files changed, tone: amber}
        - pulse: [a2]
    - say: "Once one step is carried out again, **every step after it** is too. `pip install` downloads everything again, although the list of dependencies did not change."
      do:
        - set: {id: a3, sub: runs again (slow), tone: red}
        - pulse: [a3]
        - show: [anote]
    - say: "The fix is the order. Copy **only the dependency list** first, install, and copy the code last."
      do:
        - show: [boxb, b1, b2, b3, b4]
    - say: "Edit `app.py` again. The dependency list is unchanged, so the install step stays `CACHED`. Only the last, quick step is carried out."
      do:
        - set: {id: b1, sub: CACHED, tone: green}
        - set: {id: b2, sub: CACHED, tone: green}
        - set: {id: b3, sub: CACHED, tone: green}
        - set: {id: b4, sub: runs again (fast), tone: amber}
        - pulse: [b4]
        - show: [bnote]
    - say: "The rule: put what changes **rarely** at the top of the Dockerfile and what changes **often** at the bottom."
      do:
        - focus: [boxb, b1, b2, b3, b4, bnote]
lab:
  intro: "You will change the code of `hello-app` twice: once with the Dockerfile from the last lesson, once with a better order. If the app is missing, the lab creates it for you."
  setup: |
    mkdir -p ~/hello-app
    echo 'bottle==0.13.4' > ~/hello-app/requirements.txt
    cat > ~/hello-app/app.py <<'EOF'
    import os

    from bottle import route, run

    GREETING = os.environ.get("GREETING", "Hello")


    @route("/")
    def home():
        return f"{GREETING} from my Python app!\n"


    run(host="0.0.0.0", port=8000)
    EOF
    cat > ~/hello-app/Dockerfile <<'EOF'
    FROM python:3.12-alpine
    WORKDIR /app
    COPY . .
    RUN pip install -r requirements.txt
    ENV GREETING=Hello
    EXPOSE 8000
    CMD ["python", "app.py"]
    EOF
    docker image inspect hello-app:1.0 >/dev/null 2>&1 || docker build -q -t hello-app:1.0 ~/hello-app >/dev/null 2>&1 || true
  steps:
    - do: "First build again **without changing anything**: the same command as in the last lesson."
      command: docker build -t hello-app:1.0 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:1\.0\b'
      note: "Steps `[2/4]`, `[3/4]` and `[4/4]` now start with `CACHED`, and the build is over in a moment. Nothing changed, so the builder reused its earlier results."
    - do: "Now change the code: the app gets a new text. Click **Create this file** to replace `app.py`."
      file:
        path: hello-app/app.py
        content: |
          import os

          from bottle import route, run

          GREETING = os.environ.get("GREETING", "Hello")


          @route("/")
          def home():
              return f"{GREETING} from version 2 of my Python app!\n"


          run(host="0.0.0.0", port=8000)
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/app.py <<'EOF'
        import os

        from bottle import route, run

        GREETING = os.environ.get("GREETING", "Hello")


        @route("/")
        def home():
            return f"{GREETING} from version 2 of my Python app!\n"


        run(host="0.0.0.0", port=8000)
        EOF
      expect:
        test: |
          grep -q 'from version 2 of' ~/hello-app/app.py
    - do: "Build the changed app as `hello-app:1.1`. Watch which steps are `CACHED` and which are not."
      predict:
        question: "You changed one line of the app's source code. Which build steps have to run again?"
        options:
          - text: "Only the step that copies the code"
          - text: "The copy step and every step after it"
            correct: true
          - text: "Every step, starting with `FROM`"
        explain: "A changed layer invalidates everything built on top of it. That is why the order of instructions in a Dockerfile matters so much."
      command: docker build -t hello-app:1.1 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:1\.1\b'
        test: |
          docker image inspect hello-app:1.1 >/dev/null 2>&1
      note: "`[2/4] WORKDIR` is `CACHED`. `[3/4] COPY . .` is not: a file it copies has changed. And therefore `[4/4] RUN pip install` ran again and downloaded the library a second time, although `requirements.txt` is exactly the same."
    - do: "Fix the order: copy **only** `requirements.txt`, install, and copy the rest afterwards. Create the new Dockerfile, then build again."
      file:
        path: hello-app/Dockerfile
        content: |
          FROM python:3.12-alpine
          WORKDIR /app
          COPY requirements.txt .
          RUN pip install -r requirements.txt
          COPY . .
          ENV GREETING=Hello
          EXPOSE 8000
          CMD ["python", "app.py"]
      command: docker build -t hello-app:1.1 ~/hello-app
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/Dockerfile <<'EOF'
        FROM python:3.12-alpine
        WORKDIR /app
        COPY requirements.txt .
        RUN pip install -r requirements.txt
        COPY . .
        ENV GREETING=Hello
        EXPOSE 8000
        CMD ["python", "app.py"]
        EOF
        docker build -t hello-app:1.1 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:1\.1\b'
        test: |
          awk '/^COPY requirements.txt/{a=NR} /^RUN pip install/{b=NR} /^COPY \. \./{c=NR} END{exit !(a && a<b && b<c)}' ~/hello-app/Dockerfile
          docker history --no-trunc --format '{{.CreatedBy}}' hello-app:1.1 2>/dev/null | grep -q '^COPY requirements.txt'
      note: "`pip install` ran one more time, because the lines before it are new. That was the last time. Notice there are five numbered steps now."
    - do: "Change the code once more, then build `hello-app:1.2`."
      file:
        path: hello-app/app.py
        content: |
          import os

          from bottle import route, run

          GREETING = os.environ.get("GREETING", "Hello")


          @route("/")
          def home():
              return f"{GREETING} from version 3 of my Python app!\n"


          run(host="0.0.0.0", port=8000)
      command: docker build -t hello-app:1.2 ~/hello-app
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/app.py <<'EOF'
        import os

        from bottle import route, run

        GREETING = os.environ.get("GREETING", "Hello")


        @route("/")
        def home():
            return f"{GREETING} from version 3 of my Python app!\n"


        run(host="0.0.0.0", port=8000)
        EOF
        docker build -t hello-app:1.2 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:1\.2\b'
        test: |
          grep -q 'from version 3 of' ~/hello-app/app.py
          docker image inspect hello-app:1.2 >/dev/null 2>&1
      note: "`CACHED [3/5] COPY requirements.txt .` and `CACHED [4/5] RUN pip install …`: the slow step was skipped. Only `[5/5] COPY . .` was carried out. With a real project, this is the difference between seconds and minutes."
    - do: "Your turn. Put the newest version to work: a container named `hello`, from the image `hello-app:1.2`, published on port 8095. If an older container named `hello` exists, remove it first."
      solution: |
        docker rm -f hello >/dev/null 2>&1 || true
        docker run -d --name hello -p 8095:8000 hello-app:1.2
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' hello 2>/dev/null)" = "true hello-app:1.2" ]
          curl -fsS --max-time 5 http://localhost:8095 | grep -q 'version 3'
      wait: 10
      note: "`curl http://localhost:8095` now answers with version 3. Change, build, replace: with a good Dockerfile this loop takes seconds."
---
In Level 3 you saw that an image is a stack of **layers**. Now you know where they come from: **every instruction in the Dockerfile produces one**. `docker history` showed it in the last lab: one line per instruction, yours on top of those of the base image. `COPY`, `RUN` and `WORKDIR` add files. `ENV`, `EXPOSE` and `CMD` only change the image's settings, which is why they are listed with a size of `0B`.

Layers are what makes rebuilding fast, if you order your instructions well.

## The build cache

The builder keeps the result of every step it has carried out. This store is the **build cache**. At the next build it goes through the Dockerfile from top to bottom and asks, for each instruction: *have I done exactly this before, on top of exactly the same layers?*

- **Yes:** it reuses the stored layer. The output shows `CACHED`, and the step takes no time.
- **No:** it carries out the step. **Every step after it is carried out again too**, because they are built on top of a layer that is now different.

How does it decide whether a step is "the same"?

| Instruction | The step is reused when… |
| --- | --- |
| `COPY` | …the instruction **and the content of the copied files** are unchanged |
| `RUN` | …the **text of the command** is unchanged |

> **Careful:** for `RUN` the builder compares only the text. It cannot know that `pip install` would download something newer today than last week. To make it ignore the cache for one build, add the option `--no-cache`: `docker build --no-cache -t hello-app:1.0 ~/hello-app`.

## Order: rarely changed first

Your code changes many times a day. The list of dependencies changes perhaps once a month. Installing dependencies is the slow part. So copy the dependency list **alone**, install, and copy the code afterwards:

```dockerfile
FROM python:3.12-alpine
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
ENV GREETING=Hello
EXPOSE 8000
CMD ["python", "app.py"]
```

Editing `app.py` now changes only what the last `COPY` copies:

```text
 => CACHED [2/5] WORKDIR /app
 => CACHED [3/5] COPY requirements.txt .
 => CACHED [4/5] RUN pip install -r requirements.txt
 => [5/5] COPY . .
```

The same pattern exists in every language: `package.json` before the code for Node.js, `go.mod` for Go, `pom.xml` for Java.

> **Key idea:** put what changes rarely at the top of the Dockerfile and what changes often at the bottom. A change costs only the steps below it.

> **Good to know:** the cache also saves disk space. Images built from the same first instructions share those layers, exactly as you saw with pulled images in Level 3.

Press **play** on the right to see both orders side by side, then measure the difference yourself.

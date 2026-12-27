---
title: Build arguments and versions
scene:
  title: ARG lives during the build, ENV lives in the image
  grid: [24, 14]
  boxes:
    - {id: bt, label: Build time, at: [0, 0], size: [11, 14]}
    - {id: rt, label: Run time, at: [13, 0], size: [11, 14]}
  nodes:
    - {id: you, kind: terminal, label: docker build, sub: "--build-arg VERSION=2.0", at: [1, 1.5], size: [9, 3]}
    - {id: arg, kind: config, label: ARG VERSION, sub: dev, at: [1, 5.5], size: [9, 3], tone: amber}
    - {id: env, kind: config, label: ENV APP_VERSION, sub: "= $VERSION", at: [1, 9.5], size: [9, 3], hidden: true}
    - {id: img, kind: image, label: "hello-app:2.0", sub: "APP_VERSION=2.0", at: [14, 1.5], size: [9, 3.5], hidden: true}
    - {id: ctr, kind: container, label: container, sub: "APP_VERSION=2.0", at: [14, 6.5], size: [9, 3.5], hidden: true}
    - {id: gone, kind: note, label: "VERSION does not exist here", at: [14, 11], size: [9, 2], hidden: true}
  steps:
    - say: "`ARG VERSION=dev` declares a **build argument**: a variable that exists only while the image is being built. `dev` is its default value."
      do:
        - pulse: [arg]
    - say: "`docker build --build-arg VERSION=2.0` gives it another value, for this one build."
      do:
        - send: {from: you, to: arg, label: "VERSION=2.0", tone: amber}
        - set: {id: arg, sub: "2.0"}
    - say: "The lines after it can use `$VERSION`. Here `ENV APP_VERSION=$VERSION` copies the value into an **environment variable**."
      do:
        - show: [env]
        - send: {from: arg, to: env, label: "2.0", tone: amber}
        - set: {id: env, sub: "= 2.0"}
    - say: "`ENV` values are stored in the image. The `ARG` is not: when the build ends, it is gone."
      do:
        - show: [img]
        - send: {from: env, to: img, label: "APP_VERSION=2.0", tone: purple}
        - set: {id: arg, sub: gone after the build, state: "off", tone: slate}
    - say: "A container started from the image has `APP_VERSION=2.0`, but no `VERSION`. You could still replace the `ENV` with `docker run -e`. Nothing at run time can change what the `ARG` did."
      do:
        - show: [ctr, gone]
        - send: {from: img, to: ctr, label: run, tone: purple}
        - set: {id: ctr, state: running}
    - say: "Give each release its own tag (`-t hello-app:2.0`). Older versions stay where they are, so going back is one `docker run` away."
      do:
        - focus: [rt, img, ctr]
        - pulse: [img]
lab:
  intro: "You will give `hello-app` a version number that is chosen when the image is built, and release two versions."
  setup: |
    docker rm -f hello >/dev/null 2>&1 || true
    mkdir -p ~/hello-app
    [ -f ~/hello-app/requirements.txt ] || echo 'bottle==0.13.4' > ~/hello-app/requirements.txt
  steps:
    - do: "First teach the app to show its version. This `app.py` reads a second environment variable, `APP_VERSION`, and puts it in its answer."
      file:
        path: hello-app/app.py
        content: |
          import os

          from bottle import route, run

          GREETING = os.environ.get("GREETING", "Hello")
          VERSION = os.environ.get("APP_VERSION", "unknown")


          @route("/")
          def home():
              return f"{GREETING} from my Python app, version {VERSION}!\n"


          run(host="0.0.0.0", port=8000)
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/app.py <<'EOF'
        import os

        from bottle import route, run

        GREETING = os.environ.get("GREETING", "Hello")
        VERSION = os.environ.get("APP_VERSION", "unknown")


        @route("/")
        def home():
            return f"{GREETING} from my Python app, version {VERSION}!\n"


        run(host="0.0.0.0", port=8000)
        EOF
      expect:
        test: |
          grep -q 'APP_VERSION' ~/hello-app/app.py
    - do: "Now the Dockerfile. The two new lines are `ARG VERSION=dev`, which declares the build argument, and `ENV APP_VERSION=$VERSION`, which copies its value into the image. Create the file and build it **without** giving a version."
      file:
        path: hello-app/Dockerfile
        content: |
          FROM python:3.12-alpine
          WORKDIR /app
          COPY requirements.txt .
          RUN pip install -r requirements.txt
          COPY . .
          ARG VERSION=dev
          ENV APP_VERSION=$VERSION
          ENV GREETING=Hello
          EXPOSE 8000
          CMD ["python", "app.py"]
      command: docker build -t hello-app:dev ~/hello-app
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/Dockerfile <<'EOF'
        FROM python:3.12-alpine
        WORKDIR /app
        COPY requirements.txt .
        RUN pip install -r requirements.txt
        COPY . .
        ARG VERSION=dev
        ENV APP_VERSION=$VERSION
        ENV GREETING=Hello
        EXPOSE 8000
        CMD ["python", "app.py"]
        EOF
        docker build -t hello-app:dev ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:dev\b'
        test: |
          grep -q '^ARG VERSION' ~/hello-app/Dockerfile
          docker image inspect -f '{{json .Config.Env}}' hello-app:dev 2>/dev/null | grep -q '"APP_VERSION=dev"'
    - do: "Print the environment variables of a container made from this image. `env` replaces the image's `CMD` for this one run."
      command: docker run --rm hello-app:dev env
      expect:
        cmd: '^docker (container )?run\b.*\bhello-app:dev +env\b'
      note: "`APP_VERSION=dev` is there: the default of the build argument, kept by `ENV`. Look for a variable named `VERSION`: there is none. The `ARG` ended with the build."
    - do: "Release version 2.0: pass the number with `--build-arg`, and use the same number as the tag."
      command: docker build --build-arg VERSION=2.0 -t hello-app:2.0 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*--build-arg[ =]VERSION=2\.0\b'
        test: |
          docker image inspect -f '{{json .Config.Env}}' hello-app:2.0 2>/dev/null | grep -q '"APP_VERSION=2.0"'
      note: "Steps `[2/5]` to `[5/5]` are all `CACHED`: the build argument comes after them, so a new version number does not install the library again."
    - do: "Run the release."
      command: docker run -d --name hello -p 8095:8000 hello-app:2.0
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' hello 2>/dev/null)" = "true hello-app:2.0" ]
    - do: "Ask the app which version it is."
      command: curl http://localhost:8095
      solution: |
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 http://localhost:8095
      expect:
        cmd: '^curl\b.*\blocalhost:8095\b'
      note: "`Hello from my Python app, version 2.0!` The number travelled from your `docker build` command, through `ARG` and `ENV`, into the running app."
    - do: "Your turn. Release version **2.1**: build the image `hello-app:2.1` with the build argument set to `2.1`. Then replace the container `hello` with one from the new image, on port 8095 as before."
      solution: |
        docker build --build-arg VERSION=2.1 -t hello-app:2.1 ~/hello-app
        docker rm -f hello
        docker run -d --name hello -p 8095:8000 hello-app:2.1
      expect:
        test: |
          docker image inspect -f '{{json .Config.Env}}' hello-app:2.1 2>/dev/null | grep -q '"APP_VERSION=2.1"'
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' hello 2>/dev/null)" = "true hello-app:2.1" ]
          curl -fsS --max-time 5 http://localhost:8095 | grep -q 'version 2.1'
      wait: 10
      note: "Run `docker images hello-app`: every version you built is still there, side by side. If 2.1 turned out to be broken, `hello-app:2.0` is one `docker run` away."
---
You will build the same Dockerfile again and again: once for every release of your app. Two small tools keep that orderly: **build arguments** and **version tags**.

## `ARG`: a variable for the build

`ARG` declares a variable that exists **only while the image is being built**:

```dockerfile
ARG VERSION=dev
ENV APP_VERSION=$VERSION
```

- `ARG VERSION=dev` declares the build argument `VERSION`, with the default value `dev`.
- The lines **after** it can use `$VERSION`.
- You choose another value on the command line, with `--build-arg`:

```bash
docker build --build-arg VERSION=2.0 -t hello-app:2.0 ~/hello-app
```

## `ARG` is not `ENV`

| | `ARG` | `ENV` |
| --- | --- | --- |
| Exists during the build | Yes | Yes |
| Exists in containers | **No** | Yes |
| Set on the command line with | `docker build --build-arg` | `docker run -e` |
| Use it for | A version number, a choice made at build time | A setting the running app reads |

A running app cannot read an `ARG`. To hand a value from the build to the app, copy it into an `ENV`, as `ENV APP_VERSION=$VERSION` does: the `ARG` receives the value, the `ENV` keeps it.

> **Warning:** never pass passwords as build arguments. Their values stay visible to everyone who has the image, in `docker history`. Level 8 shows the safe way.

> **Good to know:** a new value for a build argument makes the builder carry out every step again from the first line that uses it. So declare an `ARG` as late as you can: after the slow steps, not before them.

## One tag per version

The tag is how people tell your releases apart, so give every release its own:

```bash
docker build --build-arg VERSION=1.0 -t app:1.0 .
docker build --build-arg VERSION=1.1 -t app:1.1 .
```

Both images now exist side by side. If `app:1.1` has a bug, going back is easy: run `app:1.0` again.

- **Do not build different content under a tag you already released.** You know from Level 3 that a tag is a movable label. Building `app:1.0` a second time moves the label to the new image, and then nobody can tell which "1.0" they have.
- One build can set several tags: `-t app:1.1 -t app:latest` names the same image twice.

> **Key idea:** an `ARG` is a choice you make when you **build**. An `ENV` is a setting the container has when it **runs**. A tag says which build you are holding.

Press **play** on the right to follow a version number from the command line into a running container. Then do the lab, and take the **exam** to unlock Level 5.

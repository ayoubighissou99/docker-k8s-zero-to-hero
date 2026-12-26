---
title: "A real app: RUN, WORKDIR, ENV, EXPOSE, CMD"
scene:
  title: What each line of the Dockerfile turns into
  grid: [28, 16]
  boxes:
    - {id: dfile, label: Dockerfile, at: [0, 0], size: [12, 16]}
    - {id: img, label: "Image hello-app:1.0", at: [14, 0], size: [14, 16]}
  nodes:
    - {id: l1, kind: box, label: "FROM python:3.12-alpine", at: [1, 1.5], size: [10, 2]}
    - {id: l2, kind: box, label: WORKDIR /app, at: [1, 3.5], size: [10, 2]}
    - {id: l3, kind: box, label: COPY . ., at: [1, 5.5], size: [10, 2]}
    - {id: l4, kind: box, label: RUN pip install …, at: [1, 7.5], size: [10, 2]}
    - {id: l5, kind: box, label: ENV GREETING=Hello, at: [1, 9.5], size: [10, 2]}
    - {id: l6, kind: box, label: EXPOSE 8000, at: [1, 11.5], size: [10, 2]}
    - {id: l7, kind: box, label: 'CMD ["python","app.py"]', at: [1, 13.5], size: [10, 2]}
    - {id: cfg, kind: config, label: Settings, sub: no files, at: [15, 1.7], size: [12, 3.6], layout: row, hidden: true}
    - {id: deps, kind: layer, label: bottle library, sub: installed by RUN, at: [15, 6.7], size: [12, 2.2], tone: green, hidden: true}
    - {id: code, kind: layer, label: your files, sub: copied by COPY, at: [15, 8.9], size: [12, 2.2], tone: green, hidden: true}
    - {id: wd, kind: layer, label: /app folder, sub: made by WORKDIR, at: [15, 11.1], size: [12, 2.2], tone: green, hidden: true}
    - {id: base, kind: layer, label: "python:3.12-alpine", sub: from the base image, at: [15, 13.3], size: [12, 2.2], hidden: true}
  steps:
    - say: "`FROM python:3.12-alpine`: start from an image that already contains Python. Its layers are the bottom of your image."
      do:
        - pulse: [l1]
        - show: [base]
    - say: "`WORKDIR /app`: create the folder `/app` and work there from now on. Relative paths in later lines, like the second dot in `COPY . .`, now mean `/app`."
      do:
        - pulse: [l2]
        - show: [wd]
    - say: "`COPY . .`: copy the build context (the code and `requirements.txt`) into `/app`."
      do:
        - pulse: [l3]
        - show: [code]
    - say: "`RUN pip install …`: run a command **now, during the build**, and keep the files it produced as a new layer. Here it downloads the library the app needs."
      do:
        - pulse: [l4]
        - show: [deps]
    - say: "`ENV` and `EXPOSE` add no files. They write **settings** into the image: a default value for a variable, and a note about the port the app listens on."
      do:
        - pulse: [l5, l6]
        - show: [cfg]
        - set: {id: cfg, sub: "GREETING=Hello, port 8000"}
    - say: "`CMD` adds one more setting: the program to start. It does **not** run during the build. It runs every time a container starts from the image."
      do:
        - pulse: [l7]
        - set: {id: cfg, sub: "GREETING=Hello, port 8000, start: python app.py"}
        - pulse: [cfg]
lab:
  intro: "You will package a small Python web service. You do not need to know Python: three facts about the app are enough, and the steps tell you which."
  setup: |
    docker rm -f hello hello-fr >/dev/null 2>&1 || true
  steps:
    - do: "Create the app. What matters for packaging: it uses a library called `bottle`, it reads its greeting from the environment variable `GREETING`, and it listens on port **8000** (on `0.0.0.0`, which means it accepts connections from outside the container)."
      file:
        path: hello-app/app.py
        content: |
          import os

          from bottle import route, run

          GREETING = os.environ.get("GREETING", "Hello")


          @route("/")
          def home():
              return f"{GREETING} from my Python app!\n"


          run(host="0.0.0.0", port=8000)
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/app.py <<'EOF'
        import os

        from bottle import route, run

        GREETING = os.environ.get("GREETING", "Hello")


        @route("/")
        def home():
            return f"{GREETING} from my Python app!\n"


        run(host="0.0.0.0", port=8000)
        EOF
      expect:
        test: |
          grep -q 'from my Python app!' ~/hello-app/app.py
          grep -q 'port=8000' ~/hello-app/app.py
    - do: "Create the **dependency file**: the list of libraries the app needs, each with an exact version. For Python it is called `requirements.txt` by convention."
      file:
        path: hello-app/requirements.txt
        content: |
          bottle==0.13.4
      solution: |
        mkdir -p ~/hello-app
        echo 'bottle==0.13.4' > ~/hello-app/requirements.txt
      expect:
        test: |
          grep -q '^bottle==' ~/hello-app/requirements.txt
    - do: "Create the Dockerfile, then build it. This build takes a little longer: it downloads the Python base image and then the library."
      file:
        path: hello-app/Dockerfile
        content: |
          FROM python:3.12-alpine
          WORKDIR /app
          COPY . .
          RUN pip install -r requirements.txt
          ENV GREETING=Hello
          EXPOSE 8000
          CMD ["python", "app.py"]
      command: docker build -t hello-app:1.0 ~/hello-app
      solution: |
        mkdir -p ~/hello-app
        cat > ~/hello-app/Dockerfile <<'EOF'
        FROM python:3.12-alpine
        WORKDIR /app
        COPY . .
        RUN pip install -r requirements.txt
        ENV GREETING=Hello
        EXPOSE 8000
        CMD ["python", "app.py"]
        EOF
        docker build -t hello-app:1.0 ~/hello-app
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello-app:1\.0\b'
        test: |
          docker image inspect -f '{{json .Config.Cmd}}' hello-app:1.0 | grep -q 'app.py'
      note: "Four numbered steps this time: `[1/4] FROM`, `[2/4] WORKDIR`, `[3/4] COPY`, `[4/4] RUN`. `ENV`, `EXPOSE` and `CMD` have no step of their own, because they only write settings."
    - do: "Run it. The app listens on port 8000 inside the container; publish it on port 8095 of the lab. `EXPOSE` did not do that for you."
      command: docker run -d --name hello -p 8095:8000 hello-app:1.0
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' hello 2>/dev/null)" = "true hello-app:1.0" ]
    - do: "Talk to your app."
      command: curl http://localhost:8095
      solution: |
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 http://localhost:8095
      expect:
        cmd: '^curl\b.*\blocalhost:8095\b'
      note: "`Hello from my Python app!` The word `Hello` is the default you set with `ENV`. If curl was faster than the app and failed, simply run it again."
    - do: "Look at what each line of your Dockerfile turned into."
      command: docker history hello-app:1.0
      expect:
        cmd: '^docker (image )?history\b.*\bhello-app:1\.0\b'
      note: "Read the top six lines from the bottom up: they are your Dockerfile. `WORKDIR`, `COPY` and `RUN` have a size: they added files. `ENV`, `EXPOSE` and `CMD` are `0B`: settings only. Below them are the layers of the Python base image."
    - do: "Your turn. Start a **second** container from the same image, named `hello-fr`, published on port 8096, that greets with `Bonjour` instead of `Hello`. Do not rebuild anything: Level 2 taught you the option that sets an environment variable at `docker run`."
      solution: |
        docker run -d --name hello-fr -p 8096:8000 -e GREETING=Bonjour hello-app:1.0
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' hello-fr 2>/dev/null)" = "true hello-app:1.0" ]
          curl -fsS --max-time 5 http://localhost:8096 | grep -q '^Bonjour'
      wait: 10
      note: "One image, two behaviours. `ENV` in a Dockerfile sets a **default**; `-e` at `docker run` replaces it for one container."
---
A static web page needed only `FROM` and `COPY`. A real application needs more: its libraries must be installed, it has settings, and Docker must know how to start it. Five more instructions cover all of that.

The app in this lesson is a tiny web service written in Python. It comes with a **dependency file** (a list of the libraries the app needs), named `requirements.txt`.

## The Dockerfile

```dockerfile
FROM python:3.12-alpine
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
ENV GREETING=Hello
EXPOSE 8000
CMD ["python", "app.py"]
```

| Instruction | What it does |
| --- | --- |
| `WORKDIR /app` | Makes `/app` the **working folder**: for the lines that follow, and for the container later. Creates the folder if it is missing. |
| `COPY . .` | Copies the build context (first dot) into the working folder (second dot). |
| `RUN <command>` | Runs a command **during the build** and saves the files it produces. Here `pip`, Python's installer, downloads the libraries listed in `requirements.txt`. |
| `ENV NAME=value` | Sets an **environment variable**. Containers get it as a default. |
| `EXPOSE 8000` | Says which port the app listens on. This is **documentation only**. |
| `CMD ["python", "app.py"]` | The program to start when a container starts. |

The square brackets and quotes after `CMD` are the recommended way to write a command: one quoted word per list item. Lesson 6 explains why.

## Build time and run time

Two moments must stay apart in your head:

- **Build time**: `docker build` carries out the instructions, once. `RUN` belongs here.
- **Run time**: `docker run` starts a container, as often as you like. `CMD` belongs here.

> **Key idea:** `RUN` happens once, while the image is built, and its result is stored in the image. `CMD` happens every time a container starts.

> **Common mistake:** writing `RUN python app.py`. That would start the web server *during the build*. The server never ends, so the build never finishes.

## What `EXPOSE` does not do

`EXPOSE 8000` publishes nothing. It is a note for the people who use your image, and `docker ps` shows it in the `PORTS` column as `8000/tcp`. To reach the app from outside you still need `-p`, as with every container:

```bash
docker run -d --name hello -p 8095:8000 hello-app:1.0
```

## `ENV` gives defaults

`ENV GREETING=Hello` is stored in the image, so every container starts with it. You can still replace it for one container with `docker run -e GREETING=Bonjour …`, which you know from Level 2.

Press **play** on the right to see what each line turns into, then build the app.

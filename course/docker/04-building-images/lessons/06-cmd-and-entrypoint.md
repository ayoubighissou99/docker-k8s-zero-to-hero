---
title: CMD and ENTRYPOINT
scene:
  title: How a container's command is put together
  grid: [24, 14]
  boxes:
    - {id: img, label: Image greet, at: [0, 0], size: [10, 9.5]}
  nodes:
    - {id: ep, kind: box, label: ENTRYPOINT, sub: '["echo", "Hello,"]', at: [1, 1.5], size: [8, 3], tone: blue}
    - {id: cmd, kind: box, label: CMD, sub: '["world"]', at: [1, 5.5], size: [8, 3], tone: purple}
    - {id: you, kind: terminal, label: docker run greet, at: [0, 10.5], size: [10, 3.5]}
    - {id: run, kind: process, label: "…", sub: what the container runs, at: [14, 4], size: [10, 5]}
  links:
    - {from: ep, to: run}
    - {from: cmd, to: run}
  steps:
    - say: "An image can hold two settings for its start command: `ENTRYPOINT` and `CMD`. When a container starts, Docker puts them one after the other."
      do:
        - pulse: [ep, cmd]
    - say: "`docker run greet`, with nothing after the image name: both are used as they are. The container runs `echo Hello, world`."
      do:
        - send: {from: ep, to: run, label: "echo Hello,"}
        - send: {from: cmd, to: run, label: world, tone: purple}
        - set: {id: run, label: "echo Hello, world", state: running}
    - say: "`docker run greet Docker`: the word after the image name **replaces CMD**. The ENTRYPOINT stays. The container runs `echo Hello, Docker`."
      do:
        - set: {id: you, label: docker run greet Docker}
        - set: {id: cmd, sub: replaced, tone: slate}
        - send: {from: ep, to: run, label: "echo Hello,"}
        - send: {from: you, to: run, label: Docker, tone: green}
        - set: {id: run, label: "echo Hello, Docker"}
    - say: "`--entrypoint` replaces the ENTRYPOINT itself, for one container. That is how you get a shell inside an image like this one."
      do:
        - set: {id: you, label: docker run --entrypoint sh greet}
        - set: {id: ep, sub: replaced, tone: slate}
        - send: {from: you, to: run, label: sh, tone: green}
        - set: {id: run, label: sh}
    - say: "Most images have **only CMD** and no ENTRYPOINT. Then CMD is the whole command, and words after the image name replace all of it."
      do:
        - set: {id: ep, label: no ENTRYPOINT, sub: "", tone: slate, state: "off"}
        - set: {id: cmd, sub: '["echo", "Hello, world"]', tone: purple}
        - set: {id: you, label: docker run greet date}
        - send: {from: you, to: run, label: date, tone: green}
        - set: {id: run, label: date}
lab:
  intro: "Three tiny images that only print a greeting. They are enough to see every rule of this lesson at work."
  steps:
    - do: "Start with the **shell form**, to see what Docker makes of it: `CMD` followed by a plain command line. Create this Dockerfile and build it."
      file:
        path: greet/Dockerfile
        content: |
          FROM alpine:3.20
          ENV NAME=world
          CMD echo "Hello, $NAME"
      command: docker build -t greet:1 ~/greet
      solution: |
        mkdir -p ~/greet
        cat > ~/greet/Dockerfile <<'EOF'
        FROM alpine:3.20
        ENV NAME=world
        CMD echo "Hello, $NAME"
        EOF
        docker build -t greet:1 ~/greet
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bgreet:1\b'
        test: |
          docker image inspect -f '{{json .Config.Cmd}}' greet:1 2>/dev/null | grep -q '/bin/sh'
      note: "The build ends with `1 warning found` and the word `JSONArgsRecommended`: the builder itself recommends the exec form, which it calls *JSON arguments*."
    - do: "Run it."
      command: docker run --rm greet:1
      expect:
        cmd: '^docker (container )?run\b.*\bgreet:1\b'
      note: "`Hello, world`: something replaced `$NAME` with the value of the variable."
    - do: "Look at the start command as it is stored in the image."
      command: "docker image inspect --format '{{json .Config.Cmd}}' greet:1"
      expect:
        cmd: '^docker (image )?inspect\b.*\bgreet:1\b'
      note: "`[\"/bin/sh\",\"-c\",\"echo \\\"Hello, $NAME\\\"\"]`: Docker wrapped your line in `/bin/sh -c`. So the container starts a **shell** first, and the shell is what replaced `$NAME`."
    - do: "Now the **exec form**, with an `ENTRYPOINT` for the fixed part and a `CMD` for the default argument. Replace the Dockerfile and build it as `greet:2`."
      file:
        path: greet/Dockerfile
        content: |
          FROM alpine:3.20
          ENTRYPOINT ["echo", "Hello,"]
          CMD ["world"]
      command: docker build -t greet:2 ~/greet
      solution: |
        mkdir -p ~/greet
        cat > ~/greet/Dockerfile <<'EOF'
        FROM alpine:3.20
        ENTRYPOINT ["echo", "Hello,"]
        CMD ["world"]
        EOF
        docker build -t greet:2 ~/greet
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bgreet:2\b'
        test: |
          docker image inspect -f '{{json .Config.Entrypoint}}' greet:2 2>/dev/null | grep -q '"echo"'
      note: "No warning this time."
    - do: "Run it with a word after the image name. Because the image has an `ENTRYPOINT`, the word does not replace the program: it becomes its argument."
      command: docker run --rm greet:2 Docker
      expect:
        cmd: '^docker (container )?run\b.*\bgreet:2 +\S+'
      note: "`Hello, Docker`: your word replaced the `CMD` (`world`), and the `ENTRYPOINT` (`echo Hello,`) stayed. Run `docker run --rm greet:2` without a word and you get the default, `Hello, world`."
    - do: "Sometimes you do want another program, for example to look inside an image. `--entrypoint` replaces the `ENTRYPOINT` for one container. It goes **before** the image name; what follows the image name are the arguments of the new program."
      command: docker run --rm --entrypoint cat greet:2 /etc/os-release
      expect:
        cmd: '^docker (container )?run\b.*--entrypoint[ =]\S+.*\bgreet:2\b'
      note: "`cat` ran instead of `echo` and printed a file from inside the image: it is Alpine Linux 3.20, as the `FROM` line promised."
    - do: "Your turn. Change `~/greet/Dockerfile` so that the default name is `learner` instead of `world`, and build it as `greet:3`. Afterwards `docker run --rm greet:3` prints `Hello, learner`, and `docker run --rm greet:3 Docker` still prints `Hello, Docker`."
      solution: |
        sed -i 's/world/learner/' ~/greet/Dockerfile
        docker build -t greet:3 ~/greet
      expect:
        test: |
          docker image inspect greet:3 >/dev/null 2>&1
          [ "$(docker image inspect -f '{{json .Config.Cmd}}' greet:3)" = '["learner"]' ]
          docker image inspect -f '{{json .Config.Entrypoint}}' greet:3 | grep -q '^\["echo"'
      note: "Only the `CMD` line had to change: the default argument is `CMD`'s job, the program is `ENTRYPOINT`'s."
---
Every image carries a note that says which program to start. So far you wrote that note with `CMD`. A second instruction, `ENTRYPOINT`, works together with it, and each of them can be written in two ways. This lesson sorts that out.

## How the command is put together

When a container starts, Docker takes two settings of the image and puts them one after the other:

**`ENTRYPOINT` + `CMD` = the command the container runs**

- **Only `CMD`** (most images): `CMD` is the whole command. Words you type after the image name **replace it completely**. You did this in Level 2: `docker run --rm alpine cat /etc/os-release`.
- **`ENTRYPOINT` and `CMD`**: `ENTRYPOINT` is the fixed part, the program. `CMD` holds its default arguments. Words after the image name replace **only `CMD`**.

```dockerfile
FROM alpine:3.20
ENTRYPOINT ["echo", "Hello,"]
CMD ["world"]
```

| You type | The container runs |
| --- | --- |
| `docker run --rm greet` | `echo Hello, world` |
| `docker run --rm greet Docker` | `echo Hello, Docker` |
| `docker run --rm --entrypoint date greet` | `date` |

An image with an `ENTRYPOINT` behaves like a command: what you type after its name are its arguments. The option `--entrypoint` replaces the `ENTRYPOINT` for one container, which is useful for looking inside such an image.

If a Dockerfile has several `CMD` lines, only the last one counts. A `CMD` or `ENTRYPOINT` in your Dockerfile replaces the one that came with the base image.

## Exec form and shell form

| | Exec form | Shell form |
| --- | --- | --- |
| You write | `CMD ["python", "app.py"]` | `CMD python app.py` |
| Docker starts | `python app.py` | `/bin/sh -c "python app.py"` |
| `$NAME` is replaced | No | Yes, by the shell |

The **exec form** is a list in square brackets, every word in **double** quotes. Docker starts exactly that program with exactly those words. In the **shell form** you write a plain line, and Docker hands it to a shell.

The shell form looks simpler, but it has two costs:

- A shell stands between Docker and your app. In many cases a stop request from `docker stop` then reaches only the shell, and never your app. (Level 8 looks at this closely.)
- An `ENTRYPOINT` in shell form ignores `CMD` and every word typed after the image name.

The builder warns you about it:

```text
 1 warning found (use docker --debug to expand):
 - JSONArgsRecommended: JSON arguments recommended for CMD to prevent unintended behavior related to OS signals (line 3)
```

> **Remember:** write `CMD` and `ENTRYPOINT` in exec form. For `RUN`, the shell form is normal and fine: `RUN pip install …` is a build step that simply ends when the command ends.

Press **play** on the right to see how the command is assembled, then try it.

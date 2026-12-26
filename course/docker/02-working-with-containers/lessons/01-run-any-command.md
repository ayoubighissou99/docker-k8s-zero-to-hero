---
title: Choose what a container runs
scene:
  title: The image suggests a command. You can replace it.
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: img, kind: image, label: alpine image, sub: "default command: sh", at: [9, 0], size: [9, 3]}
    - {id: c1, kind: container, label: quiet, sub: runs sh, at: [7, 8], size: [5, 5], hidden: true}
    - {id: c2, kind: container, label: release, sub: runs cat, at: [13, 8], size: [5, 5], hidden: true}
    - {id: c3, kind: container, label: one-off, sub: with --rm, at: [19, 8], size: [5, 5], hidden: true}
  links:
    - {from: img, to: c1}
    - {from: img, to: c2}
    - {from: img, to: c3}
  steps:
    - say: "Every image carries a note: its **default command**. For `alpine` it is `sh`, a shell. For `nginx` it is the web server."
      do:
        - pulse: [img]
    - say: "`docker run alpine` starts a container with that default command. A shell with nobody typing has nothing to do, so it ends at once and the container stops."
      do:
        - send: {from: img, to: c1, tone: purple}
        - show: [c1]
        - set: {id: c1, state: running}
        - set: {id: c1, state: stopped, sub: exited}
    - say: "Write a command after the image name and it **replaces** the default: `docker run alpine cat /etc/os-release`."
      do:
        - send: {from: you, to: c2, label: cat /etc/os-release}
        - show: [c2]
        - set: {id: c2, state: running}
    - say: "The container runs `cat`. The output travels back to your terminal, `cat` ends, and the container stops. This is a **one-off command**."
      do:
        - send: {from: c2, to: you, label: Alpine Linux…, tone: green}
        - set: {id: c2, state: stopped, sub: exited}
    - say: "Both stopped containers are still on disk: `docker ps -a` lists them. Run many one-off commands and the leftovers pile up."
      do:
        - pulse: [c1, c2]
    - say: "Add `--rm` and Docker removes the container the moment it stops. The output still reaches you, and there is nothing to clean up."
      do:
        - send: {from: you, to: c3, label: run --rm … cat}
        - show: [c3]
        - set: {id: c3, state: running}
        - send: {from: c3, to: you, label: Alpine Linux…, tone: green}
        - hide: [c3]
lab:
  intro: "You will run the same image with and without a command of your own, then let Docker clean up for you."
  setup: |
    docker rm -f quiet release clock >/dev/null 2>&1 || true
  steps:
    - do: "Start a container from `alpine` **without** saying what to run. The name `quiet` lets you find it again."
      command: docker run --name quiet alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' quiet 2>/dev/null)" = exited ]
      note: "No output, and your prompt came straight back. The default command of `alpine` is a shell, `sh`. Nobody was typing into it, so it ended at once."
    - do: "Now add a command after the image name. `cat` prints a file; `/etc/os-release` is the file in which a Linux system describes itself."
      command: docker run --name release alpine cat /etc/os-release
      expect:
        test: |
          docker inspect -f '{{json .Config.Cmd}}' release 2>/dev/null | grep -q 'os-release'
      note: "The file you just read is **inside the container**: it says `Alpine Linux`. Your command replaced the default `sh`."
    - do: "List all containers and compare the two."
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "Look at the `COMMAND` column: `\"/bin/sh\"` for `quiet`, `\"cat /etc/os-release\"` for `release`. Both are `Exited (0)`: their program finished without an error."
    - do: "Run the same command in another image, `nginx`, and add `--rm` so that Docker removes the container when it stops."
      command: docker run --rm nginx cat /etc/os-release
      expect:
        cmd: '^docker (container )?run\b.*\s--rm\b.*\bnginx\b.*\bos-release\b'
      note: "A different answer: `Debian GNU/Linux`. Each image brings its own files. And no web server started this time, because `cat` replaced the default command of `nginx`."
    - do: "List all containers again."
      predict:
        question: "You ran several containers in this lab, one of them with `--rm`. Which will `docker ps -a` still list?"
        options:
          - text: "All of them"
          - text: "All except the one started with `--rm`"
            correct: true
          - text: "None: they have all finished"
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "No `nginx` container in the list: `--rm` removed it as soon as `cat` ended. `quiet` and `release` are still there, because you started them without `--rm`."
    - do: "Remove the two leftovers by hand."
      command: docker rm quiet release
      expect:
        test: |
          ! docker inspect quiet >/dev/null 2>&1
          ! docker inspect release >/dev/null 2>&1
    - do: "Your turn: start a container named `clock` from the `alpine` image that runs the command `date` instead of the default shell. Do **not** use `--rm` this time: the lab needs to find the stopped container to check your work."
      solution: |
        docker run --name clock alpine date
      expect:
        test: |
          [ "$(docker inspect -f '{{index .Config.Cmd 0}}' clock 2>/dev/null)" = date ]
          docker inspect -f '{{.Config.Image}}' clock | grep -q '^alpine'
      note: "`date` printed the current date and time (containers usually use UTC, the world's reference time), then the container stopped."
---
In Level 1, every container did what its image decided: `hello-world` printed a greeting, `nginx` started a web server. You may remember that an image holds a small note saying which program to start. That note is only a suggestion. This lesson shows how to run something else.

## The default command

The program an image starts when you ask for nothing special is its **default command** (Level 4 shows how an image defines it). For `nginx`, it is the web server. For `alpine`, a very small Linux system that is popular as a toolbox, it is `sh`: a **shell** (a program that reads commands and runs them, like the one behind your terminal).

```bash
docker run alpine
```

This prints nothing and the container stops immediately. A shell that nobody types into has nothing to do, so it ends. The next lesson shows how to type into it.

## Your own command

Everything you write **after the image name** replaces the default command:

```bash
docker run alpine cat /etc/os-release
```

```text
NAME="Alpine Linux"
ID=alpine
VERSION_ID=3.25.1
…
```

Docker creates a container from `alpine`, runs `cat /etc/os-release` in it, shows you the output, and the container stops when `cat` ends. Running a container for one single command like this is called a **one-off command**.

> **Analogy:** the default command is the *dish of the day*: what you get when you order nothing in particular. You may order something else, but only from what the kitchen has. The program you ask for must exist inside the image.

The order of the words matters:

```text
docker run  [options]  IMAGE  [command and its arguments]
```

> **Common mistake:** options for Docker, such as `--name` or `-d`, go **before** the image name. Anything after the image is taken as the command to run inside the container. `docker run alpine --name web` fails, because Docker tries to start a program called `--name`.

## Throw-away containers: `--rm`

Every `docker run` creates a container that stays on disk after it has stopped, and one-off commands produce a lot of them. The option `--rm` tells Docker to remove the container automatically as soon as it stops:

```bash
docker run --rm alpine cat /etc/os-release
```

You still see the output. Afterwards, `docker ps -a` shows no trace of the container.

One-off commands are handy for looking inside an image without starting its main program, for example `docker run --rm nginx ls /usr/share/nginx/html`, and for using a tool without installing it on your machine.

> **Key idea:** `docker run IMAGE COMMAND` runs `COMMAND` instead of the image's default command. Add `--rm` when you do not need the container afterwards.

Press **play** on the right, then try it in the lab below.

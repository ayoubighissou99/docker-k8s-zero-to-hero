---
title: A shell inside a container
scene:
  title: What -i and -t do
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container, at: [9, 1], size: [14, 12]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: sh, kind: process, label: sh, sub: the main program, at: [11, 3], size: [10, 4]}
    - {id: fs, kind: folder, label: Its own files, at: [11, 8.5], size: [10, 3]}
  links:
    - {from: you, to: sh}
  steps:
    - say: "`docker run alpine sh` starts a shell, but Docker does not connect your keyboard to it. The shell finds its input closed and ends at once."
      do:
        - set: {id: sh, state: running}
        - set: {id: sh, state: stopped, sub: "input closed: it ends"}
    - say: "`-i` (*interactive*) keeps the container's input open. What you type now reaches the shell."
      do:
        - set: {id: sh, state: running, sub: input open (-i)}
        - send: {from: you, to: sh, label: ls /}
    - say: "`-t` (*tty*) gives the shell a **terminal**: it shows a prompt and lets you edit the line. You nearly always use both together: `-it`."
      do:
        - set: {id: sh, sub: input + terminal (-it)}
        - send: {from: sh, to: you, label: "/ #", tone: green}
    - say: "Now you work *inside* the container. Commands such as `ls /` or `ps` see only the container's own files and processes."
      do:
        - send: {from: you, to: sh, label: ls /}
        - pulse: [fs]
        - send: {from: sh, to: you, label: bin etc home …, tone: green}
    - say: "Type `exit` and the shell ends. It was the container's **main program**, so the container stops."
      do:
        - send: {from: you, to: sh, label: exit}
        - set: {id: sh, state: stopped, sub: ended}
        - set: {id: ctr, label: Container (exited)}
    - say: "With `--rm`, the stopped container is removed as well. `docker run -it --rm alpine sh` is a sandbox that leaves nothing behind."
      do:
        - hide: [sh, fs, ctr]
lab:
  intro: "You will step into a container, look around, leave a file there, and come back out."
  setup: |
    docker rm -f explorer notebook >/dev/null 2>&1 || true
  steps:
    - do: "Start a container from `alpine` with a shell you can type into: `-i` keeps its input open and `-t` gives it a terminal."
      command: docker run -it --name explorer alpine sh
      solution: |
        # Type the command above yourself: it needs your keyboard.
        # The automatic test of this course cannot type, so it starts the same
        # container in the background instead:
        docker run -dit --name explorer alpine sh
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' explorer 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.Config.Tty}}' explorer 2>/dev/null)" = true ]
      note: "The prompt changed to `/ #`. From now on, what you type runs **inside** the container, until you leave it."
    - do: "Look around. Type these three commands one at a time, pressing Enter after each: `ls /` lists the container's files, `ps` its processes, `hostname` its name."
      expect:
        manual: true
      note: "`ps` showed only two processes: `sh` with number 1 (the main program) and `ps` itself. A container cannot see the other processes of the machine. `hostname` printed the container's ID."
    - do: "Still inside the container, create a file. The lab cannot see what you type in there, but it can see the file appear."
      command: echo hello > /note.txt
      solution: |
        # Inside the container, type:   echo hello > /note.txt
        # The same from outside (docker exec is the subject of the next lesson):
        docker exec explorer sh -c 'echo hello > /note.txt'
      expect:
        test: |
          docker diff explorer 2>/dev/null | grep -q '/note.txt'
      note: "`echo hello` prints the word, and `> /note.txt` sends it into a file instead of the screen. The file exists only in this container."
    - do: "Leave the container: type `exit` and press Enter."
      solution: |
        # Inside the container, type:   exit
        # From outside, this ends the container too:
        docker kill explorer
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' explorer 2>/dev/null)" = exited ]
      note: "Your usual prompt, `learner@lab`, is back. The shell was the main program of `explorer`, so the container stopped when the shell ended."
    - do: "Check the state of `explorer`."
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "`explorer` is `Exited`. It still exists, with `/note.txt` inside it: a stopped container keeps its files until you remove it."
    - do: "Now open a throw-away sandbox by adding `--rm`. Inside, type `ls /` to look for `note.txt`, then type `exit`."
      command: docker run -it --rm alpine sh
      solution: |
        # Type the command above yourself, then  ls /  and  exit.
        # Without a keyboard, a one-off command shows the same thing:
        docker run --rm alpine ls /
      expect:
        cmd: '^docker (container )?run\b(?=.*\s--rm\b)(?=.*\s(-it|-ti|-i -t|-t -i)\b).*\balpine\b'
        anyExit: true
      note: "There is no `note.txt` here: this is a **new** container, started clean from the image. After `exit` it is removed at once, so `docker ps -a` will not list it."
    - do: "Your turn: start an interactive container named `notebook` from `alpine`. Inside it, create the file `/tmp/done.txt` (the command `touch /tmp/done.txt` creates an empty file), then leave the shell. Do **not** use `--rm`: the lab looks inside the stopped container."
      solution: |
        # Interactive:  docker run -it --name notebook alpine sh
        #   then, inside:  touch /tmp/done.txt   and   exit
        # The same result as a one-off command, without a shell:
        docker run --name notebook alpine touch /tmp/done.txt
      expect:
        test: |
          docker diff notebook 2>/dev/null | grep -q '/tmp/done.txt'
          [ "$(docker inspect -f '{{.State.Status}}' notebook 2>/dev/null)" = exited ]
      note: "You now know two ways to run something in a new container: a one-off command, or a shell in which you type as many commands as you like."
---
A one-off command answers one question. Often you want more: to look around, try a few things, see what happens. For that you need a shell inside the container, **and** a way to type into it.

## Two options: `-i` and `-t`

In the last lesson, `docker run alpine` ended at once. By default, Docker does not connect your keyboard to a container, so the shell finds its input closed and gives up. Two options change that:

| Option | Long form | What it does |
| --- | --- | --- |
| `-i` | `--interactive` | Keeps the container's input open, so what you type reaches the program |
| `-t` | `--tty` | Gives the program a **terminal** (historically a "teletype", or *tty*): a prompt, line editing, colours |

You nearly always use both, written together as `-it`:

```bash
docker run -it alpine sh
```

```text
/ #
```

The prompt changes. `/ #` is the shell **inside the container**, waiting for a command. Until you leave, everything you type runs in the container, not in your lab.

> **Analogy:** `-i` plugs in a keyboard, `-t` plugs in a screen. With only a keyboard the program hears you but shows no prompt. With only a screen you see a prompt, but your typing goes nowhere.

## What you see inside

```text
/ # ps
PID   USER     TIME  COMMAND
    1 root      0:00 sh
    7 root      0:00 ps
```

Only two processes: the shell and `ps` itself. This is the fence from Level 1, seen from the inside: the container has its own files (`ls /`), its own processes (`ps`) and its own name (`hostname`).

## Leaving

Type `exit`, or press **Ctrl+D**. The shell ends. Here the shell was the container's main program, and a container lives exactly as long as its main program, so the container **stops**.

> **Key idea:** `docker run -it IMAGE sh` gives you a new container with a shell to type into. When you leave that shell, the container stops.

## A sandbox that cleans up after itself

Combine `-it` with `--rm` from the last lesson:

```bash
docker run -it --rm alpine sh
```

Try anything in there, even deleting system files. When you type `exit`, the container is removed, and the next one starts clean from the image.

> **Good to know:** almost every image contains `sh`. The more comfortable `bash` exists only in some images: `nginx` has it, `alpine` does not.

Press **play** on the right to see what `-i` and `-t` connect, then step inside in the lab below.

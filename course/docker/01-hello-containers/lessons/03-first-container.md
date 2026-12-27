---
title: Run your first container
scene:
  title: What happens when you type docker run hello-world
  grid: [24, 14]
  boxes:
    - {id: host, label: Your lab machine, at: [7, 4], size: [17, 10]}
  nodes:
    - {id: you, kind: terminal, label: docker, sub: the command you type, at: [0, 6], size: [5, 5]}
    - {id: eng, kind: engine, label: Docker engine, sub: background service, at: [9, 6], size: [6, 5]}
    - {id: hub, kind: registry, label: Docker Hub, sub: public image library, at: [17, 0], size: [7, 3]}
    - {id: img, kind: image, label: hello-world, sub: image, at: [17, 5], size: [6, 3], hidden: true}
    - {id: ctr, kind: container, label: container, at: [17, 10], size: [6, 3], hidden: true}
  links:
    - {from: you, to: eng}
    - {from: eng, to: hub, dashed: true}
  steps:
    - say: "You type `docker run hello-world`. The `docker` command is only a remote control: it passes your request to the **Docker engine**, a service running in the background."
      do:
        - send: {from: you, to: eng, label: run hello-world}
        - pulse: [eng]
    - say: "The engine looks on this machine for an image called `hello-world`. The first time, it is not there."
      do:
        - pulse: [eng]
    - say: "So it downloads (*pulls*) the image from **Docker Hub**, a public library of ready-made images."
      do:
        - send: {from: eng, to: hub, label: "hello-world?"}
        - send: {from: hub, to: img, label: image, tone: purple}
        - show: [img]
    - say: "From the image, the engine creates a **container**: a fenced-off space whose files come from the image."
      do:
        - send: {from: img, to: ctr, tone: purple}
        - show: [ctr]
        - set: {id: ctr, state: pending}
    - say: "It starts the program inside. The `hello-world` program just prints a message, which travels back to your terminal."
      do:
        - set: {id: ctr, state: running}
        - send: {from: ctr, to: you, label: Hello from Docker!, tone: green}
    - say: "The program has finished, so the container **stops**. A container lives exactly as long as its main program. The image stays on your machine, ready for next time."
      do:
        - set: {id: ctr, state: stopped, sub: exited}
lab:
  intro: "Type each command in the terminal (or click it to have it typed for you), then press **Enter**. The steps tick themselves off."
  setup: |
    docker rm -f $(docker ps -aq --filter ancestor=hello-world) 2>/dev/null || true
  steps:
    - do: "First, check that Docker answers. This asks for the version of both the `docker` command and the engine."
      command: docker version
      expect:
        cmd: '^docker (version|info)\b'
      note: "Two blocks: **Client** is the `docker` command you just typed; **Server** is the engine. Seeing both means they can talk to each other."
    - do: "Run your very first container."
      command: docker run hello-world
      expect:
        cmd: '^docker (container )?run\b.*\bhello-world\b'
        test: |
          docker ps -a --format '{{.Image}}' | grep -q '^hello-world'
      note: "Read the message it printed: it lists the very steps Docker took. Now look at the live picture: an image and a (stopped) container appeared."
    - do: "List the containers that are running right now."
      predict:
        question: "A moment ago the `hello-world` container printed its message. Will `docker ps` list it?"
        options:
          - text: "Yes: it was created only a moment ago"
          - text: "No: its program has ended, and `docker ps` only lists running containers"
            correct: true
          - text: "No: Docker deleted the container when it finished"
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))$'
      note: "No `hello-world` in the list (in a brand-new lab the list is completely empty). It printed its message and ended, so its container stopped, and `docker ps` only shows **running** containers."
    - do: "Now list **all** containers, including stopped ones."
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "There it is, with the status `Exited (0)`. The `0` is the program's exit code: zero means it ended without an error. Docker also gave the container a random two-word name."
---
In this lesson you run your first container yourself. This course gives you a real terminal connected to a private Docker engine. Nothing you do here can affect your own computer.

## The one command to remember

```bash
docker run hello-world
```

Read it as a sentence: *"Docker, run a container from the image named hello-world."*

That single line does a surprising amount of work. Press **play** on the right to follow it step by step:

1. The `docker` command passes your request to the **Docker engine**.
2. The engine checks whether it already has the `hello-world` image. It does not.
3. It **downloads** the image from **Docker Hub**, a public library of images.
4. It **creates a container** from the image.
5. It **starts** the program inside the container, which prints a greeting.
6. The program ends, so the container **stops**.

## Two words to keep apart

- **`docker`** (the *client*) is the command you type. It does almost nothing itself.
- The **Docker engine** (also called the *daemon*) is a service that runs in the background and does the real work: downloading images, creating containers, starting and stopping them.

You will see this split again and again: when this course explains a `docker` command, the picture usually starts with *You → Docker engine*.

## Seeing what exists

```bash
docker ps        # containers that are running now
docker ps -a     # all containers, also the stopped ones
```

`ps` is short for "process status", a name borrowed from Linux. The `-a` means "all".

> **Common mistake:** you run something, then `docker ps` shows an empty list, and you conclude that "it did not work". Usually the container did its job and stopped. `docker ps -a` tells the full story.

Now do the lab below. When you run a command, the **live picture** next to the terminal shows what changed, and it can explain the command word by word.

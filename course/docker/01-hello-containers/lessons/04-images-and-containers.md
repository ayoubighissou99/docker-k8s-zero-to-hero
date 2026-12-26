---
title: Images and containers
scene:
  title: One image, many containers
  grid: [24, 14]
  nodes:
    - {id: img, kind: image, label: nginx image, sub: read-only template, at: [8, 0], size: [8, 4]}
    - {id: c1, kind: container, label: web1, at: [1, 8], size: [6, 5], hidden: true}
    - {id: c2, kind: container, label: web2, at: [9, 8], size: [6, 5], hidden: true}
    - {id: c3, kind: container, label: web3, at: [17, 8], size: [6, 5], hidden: true}
  links:
    - {from: img, to: c1}
    - {from: img, to: c2}
    - {from: img, to: c3}
  steps:
    - say: "An **image** is a read-only template: an app's files, plus a note saying how to start it. Think of a recipe, or a cookie cutter."
      do:
        - pulse: [img]
    - say: "`docker run` makes a **container** from it: a live, running copy. The recipe becomes a cake."
      do:
        - send: {from: img, to: c1, tone: purple}
        - show: [c1]
        - set: {id: c1, state: running}
    - say: "Run it again and you get a second, completely separate container from the *same* image. And a third."
      do:
        - send: {from: img, to: c2, tone: purple}
        - show: [c2]
        - set: {id: c2, state: running}
        - send: {from: img, to: c3, tone: purple}
        - show: [c3]
        - set: {id: c3, state: running}
    - say: "Each container gets its own thin, writable layer on top of the image. Change a file in one and the others do not notice. The image itself never changes."
      do:
        - set: {id: c1, sub: changed a file, tone: amber}
        - pulse: [c1]
    - say: "Delete a container and its changes vanish with it. The image is still there, so you can always start a fresh, clean copy."
      do:
        - hide: [c1]
        - pulse: [img]
lab:
  intro: "You will download one image and start two containers from it."
  setup: |
    docker rm -f web1 web2 2>/dev/null || true
  steps:
    - do: "Download the `nginx` image (a very popular web server) **without** starting anything."
      command: docker pull nginx
      expect:
        cmd: '^docker (image )?pull\b.*\bnginx\b'
        test: |
          docker image inspect nginx:latest >/dev/null 2>&1
      note: "Each `Pull complete` line is one **layer** of the image. Images are built from stacked layers. You will explore them in Level 3."
    - do: "List the images stored on this machine."
      command: docker images
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "You see `nginx` and `hello-world`, with their size. Nothing is running yet: images are just files on disk."
    - do: "Start a container from the image. `-d` runs it in the background; `--name web1` gives it a name you choose."
      command: docker run -d --name web1 nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' web1 2>/dev/null)" = true ]
      note: "The long line it printed is the new container's unique ID. This time nothing was downloaded: the image was already here."
    - do: "Start a **second** container from the very same image."
      predict:
        question: "You already have one container made from `nginx`. To start a second one, will Docker download the image again?"
        options:
          - text: "Yes: every container needs its own copy of the image"
          - text: "No: both containers start from the same image"
            correct: true
        explain: "An image is a read-only template, so any number of containers can share it. Each container only adds its own thin writable layer."
      command: docker run -d --name web2 nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' web2 2>/dev/null)" = true ]
    - do: "Check that both are running."
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))\b'
      note: "Two containers, one image. In the picture on the right, hover over a container: the image it came from lights up."
---
Two words appear in every sentence about Docker: **image** and **container**. Mixing them up is the number one source of confusion, so let us pin them down.

## Image: the template

An image is a **read-only package**. It holds:

- the files your app needs (the program, its libraries, a minimal set of system files),
- a small note saying which program to start.

An image does not *do* anything. It just sits on disk, like a recipe in a cookbook or an installer you downloaded.

## Container: the running copy

A container is what you get when you **start** an image. It is alive: it has a running program, uses memory, has a network address.

| | Image | Container |
| --- | --- | --- |
| What it is | A template (files on disk) | A running (or stopped) copy |
| Can it change? | No, it is read-only | Yes, it can write files |
| How many? | One per version of your app | As many as you like per image |
| Made with | `docker pull`, `docker build` | `docker run` |
| Listed with | `docker images` | `docker ps` |

> **Analogy:** an image is a **recipe**; a container is a **cake** baked from it. One recipe, as many cakes as you want. Eating a cake does not damage the recipe.

## Useful options for `docker run`

So far you ran `docker run hello-world`, which printed a message and ended. A web server is different: it keeps running. Two options make that pleasant:

```bash
docker run -d --name web1 nginx
```

- `-d` (*detached*): run in the background and give me my prompt back.
- `--name web1`: call the container `web1`. Without it Docker invents a name such as `jolly_einstein`, which is fun but hard to remember.

The last word, `nginx`, is always the **image** to start from.

## Where do images come from?

`docker pull nginx` downloads an image from **Docker Hub** without starting it. You rarely need to type it: `docker run` pulls automatically when the image is missing. But pulling first is a nice way to see the two steps separately.

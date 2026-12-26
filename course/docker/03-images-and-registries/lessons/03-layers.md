---
title: "Layers: what an image is made of"
scene:
  title: Two images, one set of shared layers
  grid: [24, 14]
  boxes:
    - {id: store, label: Image storage on your machine, at: [0, 4], size: [24, 10]}
  nodes:
    - {id: hub, kind: registry, label: Docker Hub, at: [17, 0], size: [7, 3]}
    - {id: full, kind: image, label: 1.27-alpine, sub: nginx image, at: [1, 6.5], size: [7.5, 3], hidden: true}
    - {id: slim, kind: image, label: 1.27-alpine-slim, sub: nginx image, at: [15.5, 9], size: [7.5, 3], hidden: true}
    - {id: l3, kind: layer, label: extra modules, at: [9.5, 5.5], size: [5, 2], hidden: true}
    - {id: l2, kind: layer, label: nginx, at: [9.5, 8], size: [5, 2], hidden: true}
    - {id: l1, kind: layer, label: Alpine files, at: [9.5, 10.5], size: [5, 2], hidden: true}
  links:
    - {from: full, to: l3}
    - {from: full, to: l2}
    - {from: full, to: l1}
    - {from: slim, to: l2}
    - {from: slim, to: l1}
  steps:
    - say: "You pull `nginx:1.27-alpine`. It arrives in pieces called **layers**: first the files of Alpine Linux, then nginx itself, then some extra modules."
      do:
        - show: [full]
        - send: {from: hub, to: l1, tone: purple}
        - show: [l1]
        - send: {from: hub, to: l2, tone: purple}
        - show: [l2]
        - send: {from: hub, to: l3, tone: purple}
        - show: [l3]
    - say: "Each layer holds the files that one step of the build added or changed. Stacked on top of each other, the layers form the file system of the image. Layers are read-only."
      do:
        - pulse: [l1, l2, l3]
    - say: "Now you pull `nginx:1.27-alpine-slim`: the same nginx without the extra modules. It is made of the two lower layers."
      do:
        - show: [slim]
        - pulse: [l1, l2]
    - say: "The engine sees that it already has both layers. It prints `Already exists` and downloads nothing."
      do:
        - focus: [slim, l1, l2, store]
        - pulse: [l1, l2]
    - say: "Two images, but the shared layers are stored only **once**. That is why the sizes of your images add up to more than the disk space they really use."
      do:
        - focus: [full, slim, l1, l2, store]
    - say: "Remove one image and the shared layers stay, because the other image still needs them. Only layers that no image uses any more are deleted."
      do:
        - hide: [full, l3]
        - pulse: [l1, l2]
lab:
  intro: "You will look inside an image, then pull a second image that shares its layers."
  setup: |
    docker pull -q nginx:1.27-alpine >/dev/null 2>&1
    docker rmi nginx:1.27-alpine-slim >/dev/null 2>&1
  steps:
    - do: "Show how the image `nginx:1.27-alpine` was built: one line per build step, the newest on top."
      command: docker history nginx:1.27-alpine
      expect:
        cmd: '^docker (image )?history\b.*\bnginx:1\.27-alpine\b'
      note: "Read the `SIZE` column. Lines with a size created a layer. The bottom line (`ADD alpine-minirootfs…`) is the Alpine Linux base. Lines with `0B` only changed a setting, such as `CMD`, the program to start."
    - do: "Look at the same image as data. The layers are listed near the end, under `RootFS`."
      command: docker image inspect nginx:1.27-alpine
      expect:
        cmd: '^docker (image )?inspect\b.*\bnginx:1\.27-alpine\b'
      note: "Under `Layers` there is one `sha256:…` line per layer. Every layer has its own digest, so the engine can recognise a layer it already has."
    - do: "Pull a close relative: the same nginx without its extra modules. Watch what is downloaded."
      predict:
        question: "You already have `nginx:1.27-alpine`. How much will Docker download for `nginx:1.27-alpine-slim`?"
        options:
          - text: "The whole image again"
          - text: "Almost nothing: its layers are already here"
            correct: true
      command: docker pull nginx:1.27-alpine-slim
      expect:
        cmd: '^docker (image )?pull\b.*\bnginx:1\.27-alpine-slim\b'
        test: |
          docker image inspect nginx:1.27-alpine-slim >/dev/null 2>&1
      note: "Every layer says `Already exists`. The slim image is made of layers you already had, so only a small description of the image was downloaded."
    - do: "List your images and look at the two nginx lines."
      command: docker images
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "`DISK USAGE` is the space an image takes on your disk; `CONTENT SIZE` is its compressed size, which is what travels over the network. Each line counts **all** layers of that image, shared or not."
    - do: "Ask the engine how much disk space is really used."
      command: docker system df
      expect:
        cmd: '^docker system df\b'
      note: "The `Images` line gives the true total for all your images, with every shared layer counted once. `RECLAIMABLE` is what you could win back by deleting images that no container uses."
    - do: "Ask for the details. `-v` (verbose) lists every image."
      command: docker system df -v
      expect:
        cmd: '^docker system df\b.*(-v|--verbose)\b'
      note: "Look at the first table. For `nginx:1.27-alpine-slim`, the `UNIQUE SIZE` is almost nothing: nearly everything it needs is `SHARED` with `nginx:1.27-alpine`."
    - do: "Your turn: show the build steps of the slim image, `nginx:1.27-alpine-slim`."
      solution: |
        docker history nginx:1.27-alpine-slim
      expect:
        cmd: '^docker (image )?history\b.*\bnginx:1\.27-alpine-slim\b'
      note: "Compare with the first step of this lab. The lists are the same, except that the big step at the top is missing here. `nginx:1.27-alpine` is the slim image plus one more layer."
---
When you pulled nginx in Level 1, Docker printed several `Pull complete` lines. Each of those lines was a **layer**. Now you will see what that means, and why it saves a lot of time and disk space.

## An image is a stack of layers

A **layer** is a set of file changes: the files that one step of building the image added, changed or removed. An image is a list of layers, stacked in order. The bottom layer usually holds a minimal Linux system, for example Alpine. The layers above it add the program, its settings, and so on.

> **Analogy:** think of transparent sheets laid on top of each other. Each sheet adds a bit of drawing. Looking from above you see one complete picture. That picture is the file system a container gets.

Layers are **read-only**, and each layer has its own digest (its fingerprint, as in the previous lesson).

## Looking at the layers

```bash
docker history nginx:1.27-alpine
```

It prints one line per build step, the newest on top. Shortened:

```text
IMAGE          CREATED BY                                      SIZE
65645c7bb6a0   RUN /bin/sh -c set -x     && apkArch="$(cat …   39.7MB
<missing>      CMD ["nginx" "-g" "daemon off;"]                0B
<missing>      COPY docker-entrypoint.sh / # buildkit          8.19kB
<missing>      RUN /bin/sh -c set -x     && addgroup -g 101…   5.43MB
<missing>      ADD alpine-minirootfs-3.21.3-aarch64.tar.gz …   8.84MB
```

A step with a size created a layer. A step with `0B` only changed a setting and added no files. `<missing>` is normal: only the top line is an image that you can use by itself.

`docker image inspect nginx:1.27-alpine` shows the image as data. Near the end, under `RootFS`, it lists the layers with their digests.

## Stored once, downloaded once

Many images start from the same lower layers. The engine keeps each layer **once**, however many images use it. When you pull, a layer you already have is reported as `Already exists` and skipped.

This is why sizes do not add up. `docker images` shows, for every image, the size of *all* its layers. If two images share 20 MB, both lines include those 20 MB. For the truth, ask:

```bash
docker system df       # real disk use: shared layers are counted once
docker system df -v    # per image: SHARED SIZE and UNIQUE SIZE
```

> **Key idea:** layers are shared between images. A layer is downloaded once and stored once.

Press **play** on the right. The picture is simplified: the real nginx images have a few more small layers than it shows.

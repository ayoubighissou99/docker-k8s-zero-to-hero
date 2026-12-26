---
title: Keep your images tidy
scene:
  title: What docker rmi really removes
  grid: [24, 14]
  nodes:
    - {id: n1, kind: box, tone: amber, label: "nginx:1.27-alpine", at: [0, 1], size: [7.5, 1.5]}
    - {id: n2, kind: box, tone: amber, label: "shop:v1", at: [0, 3.5], size: [7.5, 1.5], hidden: true}
    - {id: imgA, kind: image, label: nginx image, at: [10, 1], size: [6, 4]}
    - {id: ctr, kind: container, label: oldjob, at: [18.5, 1.5], size: [5.5, 3], hidden: true}
    - {id: n4, kind: box, tone: amber, label: "tool:v1", at: [0, 8.5], size: [7.5, 1.5]}
    - {id: imgC, kind: image, label: old image, at: [10, 8], size: [6, 2.5]}
    - {id: imgD, kind: image, label: new image, at: [10, 11], size: [6, 2.5], hidden: true}
  links:
    - {from: n1, to: imgA}
    - {from: n2, to: imgA}
    - {from: ctr, to: imgA, label: uses}
    - {id: k4c, from: n4, to: imgC}
    - {id: k4d, from: n4, to: imgD, hidden: true}
  steps:
    - say: "An image and its names are separate things. `docker tag nginx:1.27-alpine shop:v1` adds a second name. Nothing is copied: two names, one image."
      do:
        - show: [n2]
        - pulse: [n2]
    - say: "`docker rmi shop:v1` removes **that name** only. Docker prints `Untagged`. The image is still there under its other name."
      do:
        - hide: [n2]
        - pulse: [imgA]
    - say: "A container was made from this image. As long as the container exists, running or stopped, Docker refuses to remove the image."
      do:
        - show: [ctr]
        - pulse: [ctr, imgA]
    - say: "Once the container is gone, `docker rmi nginx:1.27-alpine` removes the last name. Now nothing refers to the image, so its data is deleted too: `Deleted`."
      do:
        - hide: [ctr]
        - hide: [n1, imgA]
    - say: "A different case: the tag `tool:v1` moves to a new image. The old image keeps existing, but without any name. It is now **dangling**."
      do:
        - show: [imgD]
        - hide: [k4c]
        - move: {id: n4, at: [0, 11.5]}
        - show: [k4d]
        - set: {id: imgC, label: "<untagged>", tone: slate}
    - say: "`docker image prune` deletes all dangling images in one go and gives the disk space back."
      do:
        - pulse: [imgC]
        - hide: [imgC]
lab:
  intro: "You will add and remove a name, clean up a dangling image, and remove an image that a container is holding on to."
  setup: |
    mkdir -p ~/.zero-to-hero/tmp
    docker rm -f oldjob zth-tmp >/dev/null 2>&1
    docker rmi shop:v1 >/dev/null 2>&1
    docker rmi tool:v1 >/dev/null 2>&1
    docker rmi oldapp:1.0 >/dev/null 2>&1
    docker pull -q nginx:1.27-alpine >/dev/null 2>&1
    docker pull -q alpine:3.20 >/dev/null 2>&1
    docker run --name zth-tmp alpine:3.20 sh -c 'head -c 5000000 /dev/urandom > /tool.bin' >/dev/null 2>&1
    docker commit zth-tmp tool:v1 >/dev/null 2>&1
    docker rm zth-tmp >/dev/null 2>&1
    docker image inspect -f '{{.Id}}' tool:v1 > ~/.zero-to-hero/tmp/tool-v1.id
    docker run --name zth-tmp alpine:3.20 sh -c 'echo "an old application" > /app.txt' >/dev/null 2>&1
    docker commit zth-tmp oldapp:1.0 >/dev/null 2>&1
    docker rm zth-tmp >/dev/null 2>&1
    docker run --name oldjob oldapp:1.0 true >/dev/null 2>&1
  steps:
    - do: "Give the nginx image a second name, `shop:v1`. The pattern is `docker tag <existing image> <new name>`."
      command: docker tag nginx:1.27-alpine shop:v1
      expect:
        test: |
          [ "$(docker image inspect -f '{{.Id}}' shop:v1 2>/dev/null)" = "$(docker image inspect -f '{{.Id}}' nginx:1.27-alpine)" ]
      note: "No output means it worked. In `docker images`, `shop:v1` and `nginx:1.27-alpine` now show the same ID, because they are the same image."
    - do: "Remove the name `shop:v1` again. `rmi` is short for *remove image*."
      command: docker rmi shop:v1
      expect:
        cmd: '^docker (rmi|image (rm|remove))\b.*\bshop:v1\b'
        test: |
          ! docker image inspect shop:v1 >/dev/null 2>&1
          docker image inspect nginx:1.27-alpine >/dev/null 2>&1
      note: "Only `Untagged: shop:v1`. There is no `Deleted` line: the image still has another name, so its data stays."
    - do: "The lab has prepared an image named `tool:v1`. Pretend that a new version has arrived under the same name: move the tag `tool:v1` to the Alpine image."
      command: docker tag alpine:3.20 tool:v1
      expect:
        test: |
          [ "$(docker image inspect -f '{{.Id}}' tool:v1 2>/dev/null)" = "$(docker image inspect -f '{{.Id}}' alpine:3.20)" ]
      note: "The image that was called `tool:v1` a moment ago has lost its only name. It is now dangling."
    - do: "A plain `docker images` hides images without a name. Ask for them with a filter."
      command: docker images --filter dangling=true
      expect:
        cmd: '^docker (images|image (ls|list))\b.*(-f|--filter)[ =]dangling=true\b'
      note: "There it is, listed as `<untagged>`. It still takes up disk space, and nothing can use it by name."
    - do: "Delete all dangling images. `-f` (force) skips the question \"Are you sure?\"."
      command: docker image prune -f
      expect:
        test: |
          ! docker image inspect "$(cat ~/.zero-to-hero/tmp/tool-v1.id 2>/dev/null)" >/dev/null 2>&1
      note: "The last line, `Total reclaimed space`, tells you how much disk space you got back."
    - do: "The lab has also prepared an image `oldapp:1.0`. Try to remove it."
      command: docker rmi oldapp:1.0
      expect:
        cmd: '^docker (rmi|image (rm|remove))\b.*\boldapp:1\.0\b'
        anyExit: true
      note: "Docker refuses: `container … is using its referenced image`. A plain `docker ps` shows no such container, because it is **stopped**. `docker ps -a` shows it: its name is `oldjob`."
    - do: "Your turn: make the image `oldapp:1.0` disappear for real. First deal with what is holding on to it."
      solution: |
        docker rm oldjob
        docker rmi oldapp:1.0
      expect:
        test: |
          ! docker inspect oldjob >/dev/null 2>&1
          ! docker image inspect oldapp:1.0 >/dev/null 2>&1
      note: "This time Docker printed `Untagged` **and** `Deleted`: you removed the last name, and no container needed the image any more."
---
Images are big, and they pile up: every pull leaves something on your disk, and later every build will too. To clean up safely, you first need to know what `docker rmi` really removes.

## Names point to images

An image and its names are separate things. `docker tag` gives an existing image one more name:

```bash
docker tag nginx:1.27-alpine shop:v1
```

Nothing is copied. `docker images` now shows two lines with the **same ID**: two names, one image.

`docker rmi` removes a **name**:

```text
$ docker rmi shop:v1
Untagged: shop:v1
```

The image is still there under its other name. Only when you remove the **last** name does Docker delete the data, and it tells you so:

```text
$ docker rmi nginx:1.27-alpine
Untagged: nginx:1.27-alpine
Deleted: sha256:65645c7bb6a0…
```

Even then, layers that another image shares stay on disk.

## "…is using its referenced image"

Docker refuses to delete an image as long as a container made from it exists, whether that container is running or **stopped**:

```text
Error response from daemon: conflict: unable to delete oldapp:1.0 (must be forced) -
container 5d1c0e7a2f3b is using its referenced image 1a2b3c4d5e6f
```

A container's files come from its image, so the image has to stay. Find the container with `docker ps -a`, remove it with `docker rm`, then run `docker rmi` again.

> **Careful:** the message mentions forcing, and `docker rmi -f` exists. It only takes the name away. The image itself stays on disk for as long as the container exists.

## Dangling images

A tag can move, as you saw two lessons ago. When it moves to a new image, the old image is left with no name at all. An image without any name is called **dangling**. Docker lists it as `<untagged>` (older versions print `<none>`). It still takes up disk space.

```bash
docker images --filter dangling=true    # show only the dangling images
docker image prune                      # delete them all (it asks first)
```

You will produce dangling images all the time in Level 4, whenever you rebuild an image under the same name.

> **Warning:** `docker image prune -a` goes much further. It deletes **every** image that no container uses, with or without a name. You would have to download them all again.

Press **play** on the right to see names come and go, then clean up for real in the lab.

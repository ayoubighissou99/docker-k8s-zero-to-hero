---
title: Anonymous volumes and cleaning up
scene:
  title: The volumes that nobody named
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: img, kind: image, label: redis image, sub: VOLUME /data, at: [7, 0], size: [7, 4]}
    - {id: c1, kind: container, label: guest1, at: [7, 6], size: [7, 4], hidden: true}
    - {id: c2, kind: container, label: guest2, at: [7, 6], size: [7, 4], hidden: true}
    - {id: c3, kind: container, label: guest3, at: [7, 6], size: [7, 4], hidden: true}
    - {id: v1, kind: volume, label: c9913fb23ae4…, sub: anonymous, at: [16, 0.5], size: [8, 3], hidden: true}
    - {id: v2, kind: volume, label: ad168fb3e2e9…, sub: anonymous, at: [16, 4], size: [8, 3], hidden: true}
    - {id: v3, kind: volume, label: b55e240ae399…, sub: anonymous, at: [16, 7.5], size: [8, 3], hidden: true}
    - {id: nv, kind: volume, label: scores-data, sub: named volume, at: [16, 11], size: [8, 3]}
  links:
    - {from: c1, to: v1}
    - {from: c2, to: v2}
    - {from: c3, to: v3}
  steps:
    - say: "The Dockerfile of the `redis` image contains `VOLUME /data`. It marks `/data` as a folder for data, which should not live in the writable layer."
      do:
        - pulse: [img]
    - say: "You start a container **without** `-v`. Docker creates a volume for `/data` by itself. Nobody named it, so it gets a long random name: an **anonymous volume**."
      do:
        - send: {from: you, to: c1, label: run}
        - show: [c1]
        - set: {id: c1, state: running}
        - show: [v1]
    - say: "`docker rm` removes the container. Its anonymous volume **stays** on disk, but nothing will ever use it again."
      do:
        - send: {from: you, to: c1, label: rm, tone: red}
        - hide: [c1]
        - set: {id: v1, sub: not in use, tone: slate}
    - say: "The next container does not reuse it: it gets a new anonymous volume. Remove that container too, and a second leftover remains."
      do:
        - show: [c2]
        - set: {id: c2, state: running}
        - show: [v2]
        - send: {from: you, to: c2, label: rm, tone: red}
        - hide: [c2]
        - set: {id: v2, sub: not in use, tone: slate}
    - say: "`docker rm -v` removes a container **together with** its anonymous volumes. `docker run --rm` does the same when the container ends."
      do:
        - show: [c3]
        - set: {id: c3, state: running}
        - show: [v3]
        - send: {from: you, to: c3, label: rm -v, tone: red}
        - hide: [c3, v3]
    - say: "`docker volume prune` deletes every anonymous volume that no container uses. Named volumes are not touched."
      do:
        - send: {from: you, to: v1, label: volume prune, tone: red}
        - hide: [v1, v2]
        - pulse: [nv]
lab:
  intro: "You will let Docker create anonymous volumes, watch them stay behind, and clean them up."
  setup: |
    docker rm -f -v guest1 guest2 >/dev/null 2>&1 || true
    docker pull -q redis:7-alpine >/dev/null 2>&1 || true
  steps:
    - do: "Ask the Redis image which folders it declares as volumes. (`json` prints the value in JSON form.)"
      command: >-
        docker image inspect -f '{{json .Config.Volumes}}' redis:7-alpine
      expect:
        cmd: '^docker (image )?inspect\b.*\bredis'
      note: "`{\"/data\":{}}`: the image's Dockerfile contains `VOLUME /data`."
    - do: "Start a Redis container **without** any `-v`."
      command: docker run -d --name guest1 redis:7-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' guest1 2>/dev/null)" = true ]
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' guest1 | grep -Eq 'volume:[0-9a-f]{64}:/data '
      note: "Look at the **Volumes** section of the picture: a volume with a strange name appeared, tagged *anonymous* and used by `guest1`. You did not ask for it. The image did."
    - do: "List the volumes."
      command: docker volume ls
      expect:
        cmd: '^docker volume (ls|list)\b'
      note: "The anonymous volume shows its full name: 64 random characters. Your named volumes are in the list too."
    - do: "Remove the container."
      command: docker rm -f guest1
      expect:
        test: |
          ! docker container inspect guest1 >/dev/null 2>&1
      note: "In the picture the anonymous volume is still there, now *not in use*. It is an orphan: no future container will pick it up."
    - do: "Start another Redis container without `-v`. It gets a brand-new anonymous volume."
      command: docker run -d --name guest2 redis:7-alpine
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' guest2 | grep -Eq 'volume:[0-9a-f]{64}:/data '
      note: "Two anonymous volumes now: the orphan of `guest1` and the one that `guest2` uses."
    - do: "Remove this container **with** `-v`, so that its anonymous volume goes with it. (`-f` because it is running.)"
      command: docker rm -f -v guest2
      expect:
        cmd: '^docker (container )?(rm|remove)\b(?=.*\s(-[a-zA-Z]*v[a-zA-Z]*|--volumes)\b)(?=.*\bguest2\b)'
        test: |
          ! docker container inspect guest2 >/dev/null 2>&1
      note: "The volume of `guest2` disappeared with it. The orphan of `guest1` is still there."
    - do: "Your turn: one leftover remains. Delete **all** anonymous volumes that no container uses, with one command. It asks for confirmation: answer `y`."
      solution: |
        docker volume prune -f
      expect:
        test: |
          [ -z "$(docker volume ls -q -f dangling=true | grep -E '^[0-9a-f]{64}$')" ]
      note: "`docker volume prune` lists what it deleted and how much space it freed. Your named volumes are all still there, in use or not. (The solution adds `-f`, which skips the question.)"
---
Run `docker volume ls` on a machine that has used Docker for a few months, and you often find dozens of volumes with names like `c9913fb23ae4e5aa…`. Nobody created them on purpose. Where do they come from?

## The `VOLUME` instruction

A Dockerfile can contain this instruction:

```dockerfile
VOLUME /data
```

It marks `/data` as a folder that holds data. When a container starts from such an image **and you mount nothing on `/data`**, Docker creates a volume for that folder by itself. Nobody chose a name, so the volume gets a random one, 64 characters long. This is an **anonymous volume** (a volume without a name of your choosing). You get the same when you give `docker run` a path without a name: `-v /data`.

The official images of most databases contain a `VOLUME` line. You can ask an image:

```bash
docker image inspect -f '{{json .Config.Volumes}}' redis:7-alpine
```

```text
{"/data":{}}
```

This is also a quick way to find the data folder of an image.

## Why they are a problem

An anonymous volume serves **one** container:

- `docker rm` removes the container but **leaves** its anonymous volume on disk.
- A new container does not reuse it. It gets a fresh, empty one.

So the data still exists, but nothing points to it any more, and every replaced container leaves one more orphan behind. The cure is what you did in lesson 3: mount a **named** volume on that path. Docker then creates no anonymous volume.

## Cleaning up

```bash
docker rm -v guest2      # remove a container and its anonymous volumes
docker volume prune      # delete all anonymous volumes that nobody uses
```

- `docker rm -v` (long form `--volumes`) removes only the **anonymous** volumes of that container. It never touches a named volume. The letter is the same as in `docker run -v`, but the meaning is different.
- `docker run --rm` also deletes the container's anonymous volumes when the container ends.
- `docker volume prune` asks for confirmation first. It deletes only anonymous volumes that no container uses.

> **Warning:** `docker volume prune -a` goes further: it deletes **every** volume that no container uses at that moment, named ones included. The volume of a database whose container you removed five minutes ago counts as unused. Read the warning before you answer `y`.

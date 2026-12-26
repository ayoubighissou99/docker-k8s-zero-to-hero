---
title: A database that keeps its data
scene:
  title: The volume must sit where the database writes
  grid: [24, 14]
  boxes:
    - {id: box, label: Container scores, at: [6, 0], size: [10, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: app, kind: db, label: Redis server, at: [7, 1.5], size: [8, 3]}
    - {id: dir, kind: folder, label: /data, sub: Redis writes here, at: [7, 5.5], size: [8, 3]}
    - {id: wl, kind: layer, label: Writable layer, sub: all other files, at: [7, 9.5], size: [8, 3], tone: blue}
    - {id: vol, kind: volume, label: scores-data, sub: volume, at: [18, 5], size: [6, 4], hidden: true}
  links:
    - {from: dir, to: vol}
  steps:
    - say: "Redis is a small database. Like every database, it keeps its files in **one folder**. For the `redis` image, that folder is `/data`."
      do:
        - pulse: [app, dir]
    - say: "`-v scores-data:/data` mounts a volume exactly there. From now on, whatever Redis writes to `/data` is stored in the volume."
      do:
        - show: [vol]
        - pulse: [vol]
    - say: "You store a value. Redis writes it to a file in `/data`, so it lands in the volume."
      do:
        - send: {from: you, to: app, label: SET highscore 4200}
        - send: {from: app, to: dir}
        - send: {from: dir, to: vol, tone: amber}
        - set: {id: vol, sub: holds 4200}
    - say: "The container is removed. Its writable layer goes with it. The volume stays."
      do:
        - send: {from: you, to: app, label: rm -f, tone: red}
        - hide: [app, dir, wl, box]
        - pulse: [vol]
    - say: "A new container with the same `-v`: Redis starts, finds its files in `/data`, and loads them."
      do:
        - set: {id: box, label: New container scores}
        - show: [box, app, dir, wl]
        - send: {from: vol, to: dir, tone: amber}
        - send: {from: dir, to: app}
    - say: "`GET highscore` answers `4200`. The path is what matters: mount the volume anywhere else and it stays empty, while Redis keeps writing to `/data`."
      do:
        - send: {from: you, to: app, label: GET highscore}
        - send: {from: app, to: you, label: "4200", tone: green}
lab:
  intro: "You will store a value in a Redis database, destroy the container, and get the value back from a new one."
  setup: |
    docker rm -f scores scores2 >/dev/null 2>&1 || true
    docker volume rm scores-data scores2-data >/dev/null 2>&1 || true
  steps:
    - do: "Start Redis with a named volume on its data folder, `/data`. The words after the image name are the command to run: the Redis server, told to record every change on disk (`--appendonly yes`)."
      command: docker run -d --name scores -v scores-data:/data redis:7-alpine redis-server --appendonly yes
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' scores | grep -q 'volume:scores-data:/data '
          docker exec scores redis-cli ping | grep -q PONG
      wait: 15
      note: "The picture shows the new volume `scores-data`, used by the container `scores`."
    - do: "Store a value: the key `highscore` with the value `4200`. `redis-cli` is Redis's own command-line tool. It is part of the image, so `docker exec` can run it inside the container."
      command: docker exec scores redis-cli SET highscore 4200
      expect:
        test: |
          [ "$(docker exec scores redis-cli GET highscore)" = 4200 ]
      note: "`OK` is Redis saying that the value is stored."
    - do: "Check where the container's storage is mounted. In the template, `{{range .Mounts}}…{{end}}` repeats the part in the middle for every mount."
      command: >-
        docker inspect -f '{{range .Mounts}}{{.Type}} {{.Name}} -> {{.Destination}}{{println}}{{end}}' scores
      expect:
        cmd: '^docker (container )?inspect\b.*\bscores\b'
      note: "`volume scores-data -> /data`: the volume sits exactly on the folder that Redis writes to. The tag on the container's card in the picture says the same."
    - do: "Now the frightening part: remove the container, database server and all."
      command: docker rm -f scores
      expect:
        test: |
          ! docker container inspect scores >/dev/null 2>&1
          docker volume inspect scores-data >/dev/null 2>&1
      note: "The container is gone. In the picture, the volume `scores-data` is still there, now marked *not in use*."
    - do: "Start a brand-new Redis container with the **same** `-v`."
      command: docker run -d --name scores -v scores-data:/data redis:7-alpine redis-server --appendonly yes
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' scores | grep -q 'volume:scores-data:/data '
          docker exec scores redis-cli ping | grep -q PONG
      wait: 15
    - do: "Ask the new container for the high score."
      command: docker exec scores redis-cli GET highscore
      expect:
        cmd: '^docker (container )?exec\b.*\bscores\b.*\bredis-cli\b.*\b[gG][eE][tT]\b.*\bhighscore\b'
        test: |
          [ "$(docker exec scores redis-cli GET highscore)" = 4200 ]
      note: "`4200`. This container has never seen your `SET` command. It found the value in the files that the old container left in the volume."
    - do: "Your turn: start a second, separate database. A Redis container named `scores2` that records every change on disk and keeps its data in a volume named `scores2-data`. Then store the key `player` with the value `ada` in it."
      solution: |
        docker run -d --name scores2 -v scores2-data:/data redis:7-alpine redis-server --appendonly yes
        sleep 2   # give Redis a moment to start
        docker exec scores2 redis-cli SET player ada
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' scores2 | grep -q 'volume:scores2-data:/data '
          [ "$(docker exec scores2 redis-cli GET player)" = ada ]
      wait: 15
      note: "Two databases, two volumes. Each container sees only the volume you mounted into it."
---
Time to use a volume for what it was invented for: a database.

**Redis** is a small, fast database. It stores *keys* and their *values*, for example the key `highscore` with the value `4200`. You only need two of its commands here: `SET` stores a value and `GET` reads it back.

## First: where does the program write?

A volume helps only if it is mounted **exactly on the folder where the program keeps its data**. Every database image documents that folder on its Docker Hub page:

| Image | Data folder |
| --- | --- |
| `redis:7-alpine` | `/data` |
| `postgres:16-alpine` | `/var/lib/postgresql/data` |

## Then: mount a volume there

```bash
docker run -d --name scores -v scores-data:/data redis:7-alpine redis-server --appendonly yes
```

Everything after the image name replaces the image's default command (Level 2). Here it starts the Redis server with one setting: `--appendonly yes` makes Redis record every change in a file as it happens. Without it, Redis saves only from time to time, and a change made seconds before the container is removed could be lost.

## Replace the container, keep the data

```bash
docker exec scores redis-cli SET highscore 4200
docker rm -f scores
docker run -d --name scores -v scores-data:/data redis:7-alpine redis-server --appendonly yes
docker exec scores redis-cli GET highscore
```

```text
4200
```

The second container is brand new, but it finds the files of the first one in `/data` and loads them.

This is how a database in a container is updated in real life: pull the newer image, remove the old container, run a new one with the **same volume**.

## Check your mounts

```bash
docker inspect -f '{{range .Mounts}}{{.Type}} {{.Name}} -> {{.Destination}}{{println}}{{end}}' scores
```

```text
volume scores-data -> /data
```

You know `docker inspect -f` from Level 2. `.Mounts` is the list of everything mounted into the container.

> **Common mistake:** a typing error in the path. With `-v scores-data:/date`, Docker mounts the volume at `/date` without any complaint. Redis keeps writing to `/data`, and everything looks fine until the day the container is replaced. After starting a database, always check where its volume is mounted.

Press **play** on the right to see why the path matters, then try it in the lab.

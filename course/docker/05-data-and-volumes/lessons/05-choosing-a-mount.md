---
title: Volume, bind mount or tmpfs?
scene:
  title: Three kinds of mounts, three places for data
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container, at: [0, 0], size: [24, 5.5]}
  nodes:
    - {id: p1, kind: folder, label: /data, at: [1, 1.5], size: [6, 3]}
    - {id: p2, kind: folder, label: /web, at: [9, 1.5], size: [6, 3]}
    - {id: p3, kind: folder, label: /scratch, at: [17, 1.5], size: [6, 3]}
    - {id: s1, kind: volume, label: Volume, sub: Docker's area, at: [1, 9], size: [6, 4], hidden: true}
    - {id: s2, kind: folder, label: Your folder, sub: on the host, at: [9, 9], size: [6, 4], tone: teal, hidden: true}
    - {id: s3, kind: memory, label: Memory, sub: never on disk, at: [17, 9], size: [6, 4], tone: pink, hidden: true}
  links:
    - {from: p1, to: s1}
    - {from: p2, to: s2}
    - {from: p3, to: s3}
  steps:
    - say: "A mount makes a piece of storage appear as a folder inside the container. A container can have several mounts, and there are three kinds."
      do:
        - pulse: [p1, p2, p3]
    - say: "A **volume**: the folder is backed by an area that Docker manages on disk. Best for data that belongs to the app, such as a database."
      do:
        - show: [s1]
        - send: {from: p1, to: s1, tone: amber}
    - say: "A **bind mount**: the folder is backed by a host folder that *you* chose. Best when you want to see or edit the files yourself: source code, settings."
      do:
        - show: [s2]
        - send: {from: p2, to: s2, tone: teal}
    - say: "A **tmpfs mount**: the folder is backed by memory only. It is fast and nothing is ever written to disk. Best for scratch files that nobody needs later."
      do:
        - show: [s3]
        - send: {from: p3, to: s3, tone: pink}
    - say: "`--mount` writes all three in the same explicit way: `type=volume`, `type=bind` or `type=tmpfs`, followed by `source=` and `target=`."
      do:
        - set: {id: p1, sub: type=volume}
        - set: {id: p2, sub: type=bind}
        - set: {id: p3, sub: type=tmpfs}
    - say: "The container stops and is removed. The volume and your folder keep their files. The tmpfs was emptied the moment the container stopped."
      do:
        - hide: [p1, p2, p3, ctr]
        - set: {id: s3, sub: emptied, state: off}
        - pulse: [s1, s2]
lab:
  intro: "You will try a tmpfs mount, then see the one difference between `-v` and `--mount` that matters. Run the commands from your home folder: the prompt shows `~` (type `cd` to go there)."
  setup: |
    docker rm -f scratchpad blog2 >/dev/null 2>&1 || true
    rmdir ~/no-such-folder 2>/dev/null || true
    mkdir -p ~/blog
    [ -s ~/blog/index.html ] || printf '<h1>My blog</h1>\n<p>First post.</p>\n' > ~/blog/index.html
    chmod 644 ~/blog/index.html
  steps:
    - do: "Start a container with a tmpfs mount at `/scratch`."
      command: docker run -d --name scratchpad --tmpfs /scratch nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' scratchpad 2>/dev/null)" = true ]
          docker exec scratchpad grep -q ' /scratch tmpfs ' /proc/mounts
    - do: "Write a file into the tmpfs and read it back. It behaves like any folder."
      command: >-
        docker exec scratchpad sh -c 'echo "work in progress" > /scratch/work.txt && cat /scratch/work.txt'
      expect:
        test: |
          docker exec scratchpad test -s /scratch/work.txt
      note: "The file exists only in the memory of the lab machine. It is not in a volume, and not in the writable layer either."
    - do: "Restart the container."
      command: docker restart scratchpad
      expect:
        cmd: '^docker (container )?(restart|start)\b.*\bscratchpad\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' scratchpad 2>/dev/null)" = true ]
          ! docker exec scratchpad test -e /scratch/work.txt
      note: "Run `docker exec scratchpad ls /scratch`: empty. In lesson 1 a file in the writable layer survived a restart. A tmpfs is wiped every time the container stops."
    - do: "Now `--mount`. Try to bind-mount a folder that does not exist."
      command: docker run --rm --mount type=bind,source="$PWD"/no-such-folder,target=/web alpine:3.20 ls -a /web
      expect:
        cmd: '^docker (container )?run\b.*--mount\b.*no-such-folder'
        anyExit: true
        test: |
          [ ! -e ~/no-such-folder ]
      note: "`bind source path does not exist`. No container was started. A clear error."
    - do: "Make the same mistake with `-v`."
      command: docker run --rm -v "$PWD"/no-such-folder:/web alpine:3.20 ls -a /web
      expect:
        test: |
          [ -d ~/no-such-folder ]
      note: "No error. The container ran and listed an empty folder. Run `ls -d ~/no-such-folder`: Docker **created** the missing folder on the lab machine. With a typing error in a real path, you get an empty folder where you expected your files."
    - do: "Your turn, with `--mount`: start a container named `blog2` from `nginx` that serves your `~/blog` folder. Bind-mount it **read-only** on `/usr/share/nginx/html` and publish the server on port 8086."
      solution: |
        docker run -d --name blog2 -p 8086:80 --mount type=bind,source="$PWD"/blog,target=/usr/share/nginx/html,readonly nginx
      expect:
        cmd: '^docker (container )?run\b.*--mount\b'
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Source}}:{{.Destination}}:{{.RW}} {{end}}' blog2 | grep -q "bind:$HOME/blog:/usr/share/nginx/html:false "
          curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 http://localhost:8086 | grep -q 'My blog'
      wait: 10
      note: "`docker inspect` shows exactly the same mount as for `-v …:ro` in the previous lesson. The two options are two ways to write the same thing. You can now delete the empty folder: `rmdir ~/no-such-folder`."
---
You know two ways to give a container storage outside its writable layer. There is a third one, and there is a clearer way to write all three.

## Three kinds of mounts

| Kind | The data lives | Use it for |
| --- | --- | --- |
| **Volume** | in an area that Docker manages | data that belongs to the app: a database, uploaded files |
| **Bind mount** | in a host folder that you choose | files you work on yourself: source code, settings |
| **tmpfs mount** | in memory, never on disk | scratch files that nobody needs later |

A rule of thumb: if the **app** owns the data, use a volume. If **you** need to see or edit the files on the host, use a bind mount. If **nobody** needs the data once the container stops, use a tmpfs.

One more difference matters in practice. A new, empty **volume** is first filled with the files that the image has at that path. A **bind mount** never is: your folder, even an empty one, simply covers the image's files.

## tmpfs: scratch space in memory

```bash
docker run -d --name scratchpad --tmpfs /scratch nginx
```

`--tmpfs /scratch` gives the container a folder that exists only in the memory of the host (**tmpfs** means *temporary file system*). It is fast, nothing ever reaches the disk, and it is emptied whenever the container stops. Even `docker restart` empties it.

The files use memory, so keep them small. You can set a limit: `--tmpfs /scratch:size=64m`.

## `--mount`: the long, explicit syntax

`-v` packs everything into one short string, and Docker works out the kind from it. `--mount` spells it out as `key=value` pairs, separated by commas (no spaces):

```bash
--mount type=volume,source=notes,target=/data
--mount type=bind,source="$PWD"/blog,target=/usr/share/nginx/html,readonly
--mount type=tmpfs,target=/scratch
```

`source` is the volume name or the host path, `target` is the path inside the container, and `readonly` does what `:ro` does. The result is the same mount, with one difference worth knowing:

> **Careful:** if the host folder of a bind mount does not exist, `-v` silently **creates** it, empty. A typing error in the path gives you an empty folder instead of an error. `--mount` refuses to start the container.

`-v` is fine for a quick command. Prefer `--mount` in scripts and in anything you keep: it is easier to read, and it fails loudly.

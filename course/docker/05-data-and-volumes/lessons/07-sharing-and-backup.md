---
title: Sharing a volume and backing it up
scene:
  title: One volume, several containers
  grid: [24, 14]
  nodes:
    - {id: writer, kind: container, label: writer, sub: writes pages, at: [0, 0], size: [6, 4], state: running}
    - {id: vol, kind: volume, label: pages, sub: volume, at: [8.5, 0], size: [7, 4]}
    - {id: reader, kind: container, label: reader, sub: serves pages, at: [0, 9.5], size: [6, 4], hidden: true}
    - {id: helper, kind: container, label: helper, sub: runs tar, at: [18, 0], size: [6, 4], hidden: true}
    - {id: file, kind: file, label: pages.tar.gz, sub: in ~/backup, at: [18, 9.5], size: [6, 4], hidden: true}
    - {id: vol2, kind: volume, label: pages-restored, sub: new volume, at: [8.5, 9.5], size: [7, 4], hidden: true}
  links:
    - {from: writer, to: vol}
    - {from: vol, to: reader, label: read-only}
    - {from: vol, to: helper}
    - {from: helper, to: file}
    - {from: file, to: vol2, dashed: true}
  steps:
    - say: "The container `writer` mounts the volume `pages` and writes a web page into it every two seconds."
      do:
        - send: {from: writer, to: vol, label: index.html, tone: amber}
        - pulse: [vol]
    - say: "A second container, `reader`, mounts the **same** volume and serves the page. Two containers, one set of files: what one writes, the other sees at once."
      do:
        - show: [reader]
        - set: {id: reader, state: running}
        - send: {from: vol, to: reader, label: index.html, tone: amber}
    - say: "The reader only needs to read, so it mounts the volume with `:ro`. If it tries to write, the system refuses. The writer is not affected."
      do:
        - send: {from: reader, to: vol, label: write refused, tone: red}
        - pulse: [reader]
    - say: "A backup uses the same idea. A short-lived **helper** container mounts the volume, read-only, and also a folder of the host."
      do:
        - show: [helper]
        - set: {id: helper, state: running}
    - say: "In the helper, `tar` packs all files of the volume into one archive file in the host folder. Then the helper is removed. The archive stays."
      do:
        - send: {from: vol, to: helper, tone: amber}
        - show: [file]
        - send: {from: helper, to: file, label: tar czf, tone: amber}
        - hide: [helper]
    - say: "To restore, a helper does the reverse: `tar` unpacks the archive into a volume. Here it is a new one, so you now have two copies of the data."
      do:
        - show: [vol2]
        - send: {from: file, to: vol2, label: tar xzf, tone: amber}
        - pulse: [vol2]
lab:
  intro: "You will let two containers share one volume, then back the volume up and restore it into a new one. Run the commands from your home folder: the prompt shows `~` (type `cd` to go there)."
  setup: |
    docker rm -f writer reader mirror >/dev/null 2>&1 || true
    docker volume rm pages pages-restored >/dev/null 2>&1 || true
    rm -f ~/backup/pages.tar.gz
  steps:
    - do: "Start `writer`: a container that mounts the volume `pages` at `/out` and runs a tiny loop. Every two seconds it writes the current time into `index.html`."
      command: >-
        docker run -d --name writer -v pages:/out alpine:3.20 sh -c 'while true; do date > /out/index.html; sleep 2; done'
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' writer 2>/dev/null)" = true ]
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' writer | grep -q 'volume:pages:/out '
    - do: "Start `reader`: an nginx that mounts the **same** volume, read-only, on the folder it serves pages from."
      command: docker run -d --name reader -p 8087:80 -v pages:/usr/share/nginx/html:ro nginx
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}}:{{.RW}} {{end}}' reader | grep -q 'volume:pages:/usr/share/nginx/html:false '
          curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 http://localhost:8087 >/dev/null
      wait: 10
      note: "In the picture, the volume `pages` now names two containers: `writer` and `reader`."
    - do: "Ask the reader for the page."
      command: curl http://localhost:8087
      expect:
        cmd: '^curl\b.*\blocalhost:8087\b'
      note: "Run it again a few seconds later: the time has changed. One container writes, the other serves, and all they share is the volume."
    - do: "Try to change the page from inside the reader."
      command: >-
        docker exec reader sh -c 'echo hacked > /usr/share/nginx/html/index.html'
      expect:
        cmd: '^docker (container )?exec\b.*\breader\b'
        anyExit: true
        test: |
          ! grep -q hacked "$(docker volume inspect -f '{{.Mountpoint}}' pages)/index.html"
      note: "`Read-only file system`. The reader is a **consumer**: it can show the data but cannot damage it."
    - do: "Back the volume up. A helper container mounts the volume (read-only) and the host folder `backup`, and `tar` packs everything in `/data` into one archive file."
      command: docker run --rm -v pages:/data:ro -v "$PWD"/backup:/backup alpine:3.20 tar czf /backup/pages.tar.gz -C /data .
      expect:
        test: |
          tar tzf ~/backup/pages.tar.gz | grep -q 'index.html'
      note: "Run `ls -l backup`: the archive `pages.tar.gz` is a normal file on the lab machine. You can copy it anywhere. (`-v` created the folder `backup` for you, as you saw in lesson 5.)"
    - do: "Restore the backup into a **new** volume, `pages-restored`. This time the volume is writable and the backup folder is read-only, and `tar` extracts (`x`)."
      command: docker run --rm -v pages-restored:/data -v "$PWD"/backup:/backup:ro alpine:3.20 tar xzf /backup/pages.tar.gz -C /data
      expect:
        test: |
          [ -s "$(docker volume inspect -f '{{.Mountpoint}}' pages-restored)/index.html" ]
      note: "A second volume appeared in the picture. It holds a copy of the page as it was at the moment of the backup."
    - do: "Your turn: serve the restored copy. Start a container named `mirror` from `nginx` that mounts the volume `pages-restored` **read-only** on `/usr/share/nginx/html`, published on port 8088."
      solution: |
        docker run -d --name mirror -p 8088:80 -v pages-restored:/usr/share/nginx/html:ro nginx
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}}:{{.RW}} {{end}}' mirror | grep -q 'volume:pages-restored:/usr/share/nginx/html:false '
          curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 http://localhost:8088 >/dev/null
      wait: 10
      note: "`curl http://localhost:8088` shows a time that no longer changes: the moment of the backup. `curl http://localhost:8087` still moves on. Two volumes, two independent copies."
---
A volume is not tied to one container. Several containers can mount it, even at the same time. Two useful things follow from that.

## Sharing a volume

```bash
docker run -d --name writer -v pages:/out alpine:3.20 sh -c 'while true; do date > /out/index.html; sleep 2; done'
docker run -d --name reader -p 8087:80 -v pages:/usr/share/nginx/html:ro nginx
```

- `writer` runs a tiny loop: every two seconds it writes the current time into `index.html`. It sees the volume as `/out`.
- `reader` is an nginx that serves the same volume. It sees it as `/usr/share/nginx/html`.

Each container chooses its own path for the mount, but the files are the same. What one writes, the other sees at once.

The reader only needs to read, so it gets `:ro`. Make this a habit: write access for the one container that produces the data, read-only for every **consumer** (a container that only uses the data). A mistake or a break-in in a consumer then cannot destroy anything.

> **Careful:** Docker does not coordinate writers. Two programs that write to the same file at the same time will damage it. In particular, one database volume belongs to one database container.

## Backing up a volume

To copy the content of a volume out, use the same idea. Start a short-lived **helper container** that mounts two things, the volume and a host folder, and copies from one to the other:

```bash
docker run --rm -v pages:/data:ro -v "$PWD"/backup:/backup alpine:3.20 tar czf /backup/pages.tar.gz -C /data .
```

- `-v pages:/data:ro`: the volume, read-only, so the backup cannot change it.
- `-v "$PWD"/backup:/backup`: a bind mount, the host folder that receives the backup.
- `tar` packs many files into one **archive** file. `c` means create, `z` compress, `f` "into this file". `-C /data .` means "go to `/data` and take everything there".

## Restoring

Do the reverse. The volume is writable, the backup folder is read-only, and `tar` extracts (`x`) into `/data`:

```bash
docker run --rm -v pages-restored:/data -v "$PWD"/backup:/backup:ro alpine:3.20 tar xzf /backup/pages.tar.gz -C /data
```

> **Good to know:** before you back up the volume of a database, stop its container, and start it again afterwards. Files that change while they are being copied can give a backup that does not work.

Finish the lab, then take the **exam** to unlock Level 6.

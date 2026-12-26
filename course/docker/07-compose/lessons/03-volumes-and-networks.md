---
title: Volumes and networks of a project
scene:
  title: What docker compose down keeps
  grid: [24, 16]
  boxes:
    - {id: proj, label: "Project: notes", at: [15, 0], size: [9, 16]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: in ~/notes, at: [0, 1.5], size: [5, 3]}
    - {id: site, kind: folder, label: ~/notes/site, sub: your own folder, at: [0, 10.5], size: [6.5, 3.5]}
    - {id: eng, kind: engine, label: Docker engine, at: [8.5, 6], size: [5, 4]}
    - {id: net, kind: network, label: notes_default, at: [16, 2], size: [7, 2]}
    - {id: web, kind: container, label: web, sub: nginx, at: [16, 5], size: [7, 3], state: running}
    - {id: db, kind: container, label: db, sub: redis, at: [16, 9], size: [7, 3], state: running}
    - {id: vol, kind: volume, label: notes_db-data, at: [16, 13], size: [7, 2]}
  links:
    - {from: you, to: eng}
    - {from: site, to: web, dashed: true, label: bind mount}
    - {from: db, to: vol}
  steps:
    - say: "The service `db` keeps its files in the named volume `db-data`, which the file declares in its top-level `volumes:` section. Its real name is `notes_db-data`."
      do:
        - pulse: [db, vol]
    - say: "The service `web` uses a **bind mount**: your folder `site`, next to `compose.yaml`, appears inside the container. Change a file there and the container sees it at once."
      do:
        - send: {from: site, to: web, label: index.html, tone: teal}
        - pulse: [site]
    - say: "`db` saves a note. The data lands in the volume, which lives **outside** the container."
      do:
        - send: {from: db, to: vol, label: note, tone: amber}
        - set: {id: vol, tone: amber}
    - say: "`docker compose down` removes the containers and the network. The volume and your folder are not touched."
      do:
        - send: {from: you, to: eng, label: down}
        - hide: [web, db, net]
        - pulse: [vol, site]
    - say: "`docker compose up -d` creates brand-new containers and plugs the same volume in again. The note is still there."
      do:
        - send: {from: you, to: eng, label: up -d}
        - show: [net, web, db]
        - send: {from: vol, to: db, label: note, tone: amber}
    - say: "Only `docker compose down -v` also deletes the project's named volumes. The data is gone for good. Your bind-mounted folder is never deleted: it belongs to you, not to the project."
      do:
        - send: {from: you, to: eng, label: down -v, tone: red}
        - hide: [web, db, net, vol]
        - pulse: [site]
lab:
  intro: "A tiny notes application: `web` shows a page from a folder of yours, and `db` (Redis) keeps a note in a named volume."
  setup: |
    docker compose -p notes down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf ~/notes
  steps:
    - do: "Create the Compose file and start the project. `web` has a bind mount (`./site`), `db` has a named volume (`db-data`), declared at the bottom of the file."
      file:
        path: notes/compose.yaml
        content: |
          services:
            web:
              image: nginx:1.27-alpine
              ports:
                - "8091:80"
              volumes:
                - ./site:/usr/share/nginx/html:ro
            db:
              image: redis:7-alpine
              volumes:
                - db-data:/data

          volumes:
            db-data:
      command: cd ~/notes && docker compose up -d
      solution: |
        mkdir -p ~/notes
        cat > ~/notes/compose.yaml <<'EOF'
        services:
          web:
            image: nginx:1.27-alpine
            ports:
              - "8091:80"
            volumes:
              - ./site:/usr/share/nginx/html:ro
          db:
            image: redis:7-alpine
            volumes:
              - db-data:/data

        volumes:
          db-data:
        EOF
        cd ~/notes && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' notes-web-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' notes-db-1 2>/dev/null)" = true ]
          docker volume inspect notes_db-data >/dev/null 2>&1
      note: "Compose created the volume `notes_db-data`. The folder `~/notes/site` did not exist, so Docker created it, empty. That is why `web` has nothing to show yet."
    - do: "Put a page into the bind-mounted folder, then ask the web server for it. Do **not** restart anything."
      file:
        path: notes/site/index.html
        content: |
          <h1>My notes</h1>
          <p>This page is a file in ~/notes/site on the lab machine.</p>
      command: curl localhost:8091
      solution: |
        mkdir -p ~/notes/site
        cat > ~/notes/site/index.html <<'EOF'
        <h1>My notes</h1>
        <p>This page is a file in ~/notes/site on the lab machine.</p>
        EOF
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 5 localhost:8091
      expect:
        cmd: '^curl\b.*\b8091\b'
        test: |
          curl -fsS --max-time 5 http://localhost:8091 | grep -q 'My notes'
      note: "The running container served the new file at once. A bind mount is a window onto your folder, not a copy."
    - do: "Store a note in the database. `redis-cli set` saves a value under a name."
      command: cd ~/notes && docker compose exec db redis-cli set note "buy milk"
      expect:
        test: |
          [ "$(docker exec notes-db-1 redis-cli get note 2>/dev/null)" = "buy milk" ]
    - do: "Remove the project's containers and network."
      command: cd ~/notes && docker compose down
      expect:
        test: |
          ! docker inspect notes-db-1 >/dev/null 2>&1
          ! docker inspect notes-web-1 >/dev/null 2>&1
          docker volume inspect notes_db-data >/dev/null 2>&1
      note: "The container that held the note is deleted. Check with `docker volume ls`: the volume `notes_db-data` is still there."
    - do: "Start the project again. These are brand-new containers."
      command: cd ~/notes && docker compose up -d
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bup\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' notes-db-1 2>/dev/null)" = true ]
      note: "This time the output has no `Volume … Created` line: the volume already existed, so Compose simply plugged it in."
    - do: "Ask the new database container for the note."
      command: cd ~/notes && docker compose exec db redis-cli get note
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bexec\b.*\bget note\b'
        test: |
          [ "$(docker exec notes-db-1 redis-cli get note 2>/dev/null)" = "buy milk" ]
      note: "`buy milk` survived, because it was never inside the container: it lives in the volume."
    - do: "Your turn: you are done with this project **and** its data. Remove the containers, the network and the named volume with one command."
      solution: |
        cd ~/notes && docker compose down -v
      expect:
        test: |
          ! docker inspect notes-db-1 >/dev/null 2>&1
          ! docker inspect notes-web-1 >/dev/null 2>&1
          ! docker volume inspect notes_db-data >/dev/null 2>&1
      note: "The volume is gone, and the note with it. Your folder `~/notes/site` is still there: Compose never deletes a bind-mounted folder."
---
Containers are throw-away, and `docker compose down` throws them away for you. So a database in a Compose project needs a volume, as in Level 5. And sometimes one shared network is not what you want. Volumes and networks are declared in the same way: in their own top-level section of the file, next to `services:`.

## Named volumes

```yaml
services:
  db:
    image: redis:7-alpine
    volumes:
      - db-data:/data      # volume name : path in the container

volumes:
  db-data:                 # declared once, here
```

The line under the service is the `-v name:/path` you know. The new part is the top-level `volumes:` section: every named volume must be listed there. The empty value after the colon is normal; it means "default settings". If you forget the declaration, Compose stops with `service "db" refers to undefined volume db-data`.

In a project named `notes`, `up` creates this volume as `notes_db-data`.

## Bind mounts

A source that starts with `./` or `/` is a path on the host, so it is a bind mount:

```yaml
  web:
    image: nginx:1.27-alpine
    volumes:
      - ./site:/usr/share/nginx/html:ro
```

`./site` is relative to the folder of the Compose file. `:ro` makes it read-only for the container, as in Level 5. A bind mount is not declared at the top: it is simply a folder of yours.

## What `down` keeps

| | `down` | `down -v` |
| --- | --- | --- |
| Containers and network | removed | removed |
| Named volumes | **kept** | **deleted** |
| Bind-mounted folders | kept | kept |

So `down` followed by `up -d` gives you new containers with the old data.

> **Warning:** `docker compose down -v` deletes the data in the project's named volumes for good. There is no undo.

## Your own networks

By default every service joins one network, `<project>_default`. To separate services, as you did with two networks in Level 6, declare networks at the top and list for each service the ones it joins:

```yaml
services:
  web:
    image: nginx:1.27-alpine
    networks:
      - front
  api:
    image: traefik/whoami
    networks:
      - front
      - back
  db:
    image: redis:7-alpine
    networks:
      - back

networks:
  front:
  back:
```

Here `web` cannot reach `db`; it cannot even look up its name. Only `api` sits on both networks. A service that lists networks no longer joins the default one. You will build this layout in the last lesson.

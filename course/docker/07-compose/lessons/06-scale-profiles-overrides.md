---
title: "One file, several shapes: overrides, profiles and scaling"
scene:
  title: Three ways to change what runs, without editing compose.yaml
  grid: [24, 16]
  boxes:
    - {id: proj, label: "Project: fleet", at: [9.5, 0], size: [14.5, 16]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: in ~/fleet, at: [0, 1.5], size: [5, 3]}
    - {id: over, kind: file, label: override file, at: [0, 6], size: [6.5, 3], tone: teal, hidden: true}
    - {id: file, kind: file, label: compose.yaml, sub: 3 services, at: [0, 10.5], size: [6.5, 3.5]}
    - {id: web, kind: container, label: web, sub: no port, at: [11, 2], size: [5.5, 3], hidden: true}
    - {id: tools, kind: container, label: tools, sub: optional, at: [17.5, 2], size: [5.5, 3], state: "off"}
    - {id: api1, kind: container, label: api-1, at: [11, 7], size: [5.5, 3], hidden: true}
    - {id: api2, kind: container, label: api-2, at: [17.5, 7], size: [5.5, 3], hidden: true}
    - {id: api3, kind: container, label: api-3, at: [11, 12], size: [5.5, 3], hidden: true}
  links:
    - {from: over, to: file, dashed: true, label: merged}
  steps:
    - say: "`docker compose up -d` starts `web` and `api`. The third service, `tools`, has a `profiles:` key, so a plain `up` leaves it out."
      do:
        - send: {from: you, to: file, label: up -d}
        - show: [web, api1]
        - set: {id: web, state: running}
        - set: {id: api1, state: running}
    - say: "An **override file** named `compose.override.yaml`, next to `compose.yaml`, is merged on top of it automatically. This one gives `web` a published port. Nothing else changes."
      do:
        - show: [over]
        - send: {from: over, to: file, tone: teal}
        - set: {id: web, sub: port 8095, tone: teal}
        - pulse: [web]
    - say: "`--profile debug` switches the optional service on: `docker compose --profile debug up -d`."
      do:
        - send: {from: you, to: file, label: --profile debug}
        - set: {id: tools, state: running, sub: profile debug}
        - pulse: [tools]
    - say: "`--scale api=3` asks for three containers of the same service. Compose adds `api-2` and `api-3` next to the one that is already running."
      do:
        - send: {from: you, to: file, label: --scale api=3}
        - show: [api2, api3]
        - set: {id: api2, state: running}
        - set: {id: api3, state: running}
    - say: "Inside the project network, the name `api` now leads to all three copies. A request from `tools` lands on one of them."
      do:
        - send: {from: tools, to: api2, label: api, tone: green}
        - send: {from: tools, to: api1, label: api, tone: green}
        - send: {from: tools, to: api3, label: api, tone: green}
    - say: "`--scale` holds for one command only. The next `up -d` without it goes back to what the file says: one copy of `api`."
      do:
        - send: {from: you, to: file, label: up -d}
        - hide: [api2, api3]
lab:
  intro: "A small project with a public page (`web`), an API you can run in several copies (`api`) and a toolbox for debugging that is normally switched off (`tools`)."
  setup: |
    docker compose -p fleet down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf ~/fleet
  steps:
    - do: "Create the project and start it. Notice that the file publishes no port at all, and that `tools` belongs to a profile named `debug`."
      file:
        path: fleet/compose.yaml
        content: |
          services:
            web:
              image: nginx:1.27-alpine

            api:
              image: traefik/whoami

            tools:
              image: busybox:1.36
              command: sleep infinity
              profiles:
                - debug
      command: cd ~/fleet && docker compose up -d
      solution: |
        mkdir -p ~/fleet
        cat > ~/fleet/compose.yaml <<'EOF'
        services:
          web:
            image: nginx:1.27-alpine

          api:
            image: traefik/whoami

          tools:
            image: busybox:1.36
            command: sleep infinity
            profiles:
              - debug
        EOF
        cd ~/fleet && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' fleet-web-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' fleet-api-1 2>/dev/null)" = true ]
      note: "Two containers, not three: Compose did not even create `fleet-tools-1`. A service with `profiles:` is left out until its profile is switched on."
    - do: "On your own machine you want to see the page of `web`, so it needs a published port. Do not touch `compose.yaml`: put the extra setting into an **override file** next to it, and run `up` again."
      file:
        path: fleet/compose.override.yaml
        content: |
          services:
            web:
              ports:
                - "8095:80"
      command: cd ~/fleet && docker compose up -d
      solution: |
        mkdir -p ~/fleet
        cat > ~/fleet/compose.override.yaml <<'EOF'
        services:
          web:
            ports:
              - "8095:80"
        EOF
        cd ~/fleet && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' fleet-web-1 2>/dev/null)" = 8095 ]
      note: "Compose read both files, merged them, saw that `web` had changed and recreated it. `curl localhost:8095` now answers. To see the merged file, run `docker compose config`."
    - do: "Something needs a closer look, so switch the debugging toolbox on. `--profile` is an option of `docker compose` itself, so it comes **before** `up`."
      command: cd ~/fleet && docker compose --profile debug up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' fleet-tools-1 2>/dev/null)" = true ]
      note: "`fleet-tools-1` was created and started. The other two containers were left alone: they were already as the files describe them."
    - do: "Now run three copies of `api`. Keep `--profile debug` in the command, so that the toolbox stays part of what you ask for."
      command: cd ~/fleet && docker compose --profile debug up -d --scale api=3
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' fleet-api-2 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' fleet-api-3 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' fleet-tools-1 2>/dev/null)" = true ]
      note: "Compose kept `fleet-api-1` and added `fleet-api-2` and `fleet-api-3`. `docker compose ps` lists all of them."
    - do: "Use the toolbox: ask the DNS of the project network which addresses the name `api` has."
      command: cd ~/fleet && docker compose exec tools nslookup api
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bexec\b.*\btools\b.*\bnslookup\b.*\bapi\b'
      note: "Three addresses for one name: one per copy. A program that calls `api` reaches one of them. Try `docker compose exec tools wget -qO- http://api` a few times and watch the `Hostname:` line change."
    - do: "Your turn: three copies are more than you need. Bring `api` down to **two** copies."
      solution: |
        cd ~/fleet && docker compose --profile debug up -d --scale api=2
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' fleet-api-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' fleet-api-2 2>/dev/null)" = true ]
          ! docker inspect fleet-api-3 >/dev/null 2>&1
      note: "`--scale` states how many copies should exist, so Compose removed one. When you are done, remove everything with `cd ~/fleet && docker compose --profile debug down`. It takes about ten seconds, because `sleep` ignores the polite stop signal and Docker waits before it forces the container to end (Level 1)."
---
A Compose file describes one shape of your application. In practice you need small variations: a published port on your laptop but not on the server, a debugging tool that runs only sometimes, three copies of a service instead of one. Compose has an answer for each, and none of them means editing the main file.

## Override files: different settings in different places

If a file named `compose.override.yaml` sits next to `compose.yaml`, Compose reads **both** and merges them. The override contains only what differs:

```yaml
# compose.override.yaml
services:
  web:
    ports:
      - "8095:80"
```

`web` keeps the `image` from the main file and gains a published port. A typical use: the main file is the same everywhere, and the override holds the settings of one place, such as your laptop. `docker compose config` shows the merged result.

You can also choose the files yourself with `-f`, in order; later files win:

```bash
docker compose -f compose.yaml -f compose.prod.yaml up -d
```

When you name files with `-f`, the automatic override file is not read.

## Profiles: optional services

```yaml
  tools:
    image: busybox:1.36
    command: sleep infinity
    profiles:
      - debug
```

A service with `profiles:` is optional. A plain `up` leaves it out. It starts only when you switch its profile on:

```bash
docker compose --profile debug up -d
```

This is good for things you need from time to time, such as a debugging container or a database admin page.

## Scaling: several copies of one service

```bash
docker compose up -d --scale api=3
```

Compose creates containers until there are three for `api`: `fleet-api-1`, `fleet-api-2` and `fleet-api-3`. On the project network, the name `api` now leads to all three.

Two things to know:

- `--scale` holds for that one command. The next `up -d` without it returns to one copy.
- A service that you scale must not publish a fixed host port. `"8080:80"` can be given to one container only; the second copy fails with *port is already allocated*.

> **Good to know:** Compose runs all copies on one machine. Spreading copies over several machines, and replacing the ones that fail, is the job of Kubernetes, in the second track of this course.

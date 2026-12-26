---
title: "Run a project: up, look around, down"
scene:
  title: What docker compose up creates, and how it names things
  grid: [24, 16]
  boxes:
    - {id: proj, label: "Project: shop", at: [15, 0], size: [9, 16]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: in ~/shop, at: [0, 1.5], size: [5, 3]}
    - {id: file, kind: file, label: compose.yaml, sub: in ~/shop, at: [0, 10.5], size: [6.5, 3.5]}
    - {id: eng, kind: engine, label: Docker engine, at: [8.5, 6], size: [5, 4]}
    - {id: net, kind: network, label: shop_default, at: [16, 2], size: [7, 2], hidden: true}
    - {id: web, kind: container, label: shop-web-1, sub: service web, at: [16, 5], size: [7, 3], hidden: true}
    - {id: cache, kind: container, label: shop-cache-1, sub: service cache, at: [16, 9], size: [7, 3], hidden: true}
    - {id: vol, kind: volume, label: shop_cache-data, at: [16, 13], size: [7, 2], hidden: true}
  links:
    - {from: you, to: eng}
    - {from: file, to: eng, dashed: true}
    - {from: web, to: cache}
  steps:
    - say: "You are in the folder `shop` and type `docker compose up -d`. Compose finds `compose.yaml` there, and takes the folder's name as the **project name**: `shop`."
      do:
        - send: {from: you, to: file, label: up -d}
        - pulse: [file]
    - say: "Everything Compose creates carries the project name. First the network, `shop_default`, and the volume, `shop_cache-data`."
      do:
        - send: {from: file, to: eng, tone: purple}
        - show: [net, vol]
    - say: "Then one container per service. Their full names are `shop-web-1` and `shop-cache-1`: project, service, and a number."
      do:
        - show: [cache, web]
        - set: {id: cache, state: running}
        - set: {id: web, state: running}
    - say: "You rarely type those long names. `docker compose ps`, `logs` and `exec` take the **service** name, and Compose finds the container: `docker compose logs web`."
      do:
        - send: {from: you, to: eng, label: logs web}
        - send: {from: eng, to: web}
        - pulse: [web]
    - say: "Inside the network it is just as short. Every service answers to its service name, so `web` finds Redis at the address `cache`."
      do:
        - send: {from: web, to: cache, label: "cache:6379", tone: green}
    - say: "`docker compose stop` stops the containers but keeps them, like `docker stop`. `docker compose start` wakes them up again."
      do:
        - send: {from: you, to: eng, label: stop}
        - set: {id: web, state: stopped}
        - set: {id: cache, state: stopped}
    - say: "`docker compose down` goes further: it removes the containers and the network. The volume stays. Run `up` again and you get fresh containers."
      do:
        - send: {from: you, to: eng, label: down}
        - hide: [web, cache, net]
        - pulse: [vol]
lab:
  intro: "You will run the file from the previous lesson as a project named `shop`. Every command starts with `cd ~/shop`, so that it works wherever your terminal is."
  setup: |
    docker compose -p shop down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf ~/shop
  steps:
    - do: "Create the Compose file in a new folder named `shop` (the button writes it for you). Then start the project: `up` creates what is missing and starts it, and `-d` runs it in the background, exactly like `docker run -d`."
      file:
        path: shop/compose.yaml
        content: |
          services:
            web:
              image: nginx:1.27-alpine
              ports:
                - "8090:80"
              environment:
                SHOP_NAME: Corner
            cache:
              image: redis:7-alpine
              volumes:
                - cache-data:/data

          volumes:
            cache-data:
      command: cd ~/shop && docker compose up -d
      solution: |
        mkdir -p ~/shop
        cat > ~/shop/compose.yaml <<'EOF'
        services:
          web:
            image: nginx:1.27-alpine
            ports:
              - "8090:80"
            environment:
              SHOP_NAME: Corner
          cache:
            image: redis:7-alpine
            volumes:
              - cache-data:/data

        volumes:
          cache-data:
        EOF
        cd ~/shop && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' shop-web-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' shop-cache-1 2>/dev/null)" = true ]
      note: "Read the lines Compose printed: a network (`shop_default`), a volume (`shop_cache-data`) and two containers (`shop-web-1`, `shop-cache-1`). All of them start with the project name, `shop`."
    - do: "List the containers of this project. It is `docker ps`, limited to the project of the folder you are in."
      command: cd ~/shop && docker compose ps
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bps\b'
      note: "The `SERVICE` column shows the short names you use with Compose. Under `PORTS`, only `web` is published to the outside: `0.0.0.0:8090->80/tcp`."
    - do: "Read what the service `web` has printed so far. You give the service name, not the container name."
      command: cd ~/shop && docker compose logs web
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\blogs\b'
      note: "Each line starts with `web-1  |`, so you can tell the services apart when you ask for all of them with plain `docker compose logs`. Add `-f` to keep following, as with `docker logs -f`."
    - do: "Now prove that services find each other by name. Run `ping` inside the `web` container and aim it at the name `cache` (`-c 2` sends two pings and stops)."
      command: cd ~/shop && docker compose exec web ping -c 2 cache
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bexec\b.*\bweb\b.*\bping\b.*\bcache\b'
      note: "The name `cache` was translated to an address such as `172.18.0.2` by the DNS of the project network. You never created that network, and you never looked up an IP address."
    - do: "Stop the project **without** removing anything."
      command: cd ~/shop && docker compose stop
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' shop-web-1 2>/dev/null)" = exited ]
          [ "$(docker inspect -f '{{.State.Status}}' shop-cache-1 2>/dev/null)" = exited ]
      note: "Both containers still exist (`docker compose ps -a` lists them as exited). `docker compose start` would wake them up again."
    - do: "Your turn: you no longer need this project. Remove its containers and its network with **one** Compose command."
      solution: |
        cd ~/shop && docker compose down
      expect:
        test: |
          ! docker inspect shop-web-1 >/dev/null 2>&1
          ! docker inspect shop-cache-1 >/dev/null 2>&1
          ! docker network inspect shop_default >/dev/null 2>&1
      note: "Containers and network are gone, yet `docker volume ls` still shows `shop_cache-data`. Compose protects data by default. The next lesson shows how that works, and how to delete a volume when you really want to."
---
In the last lesson you read a Compose file. Now you run one. Every Compose command starts with `docker compose`, and looks for a file named `compose.yaml` **in the folder you are in**.

## Start everything: `up`

```bash
cd ~/shop
docker compose up -d
```

`up` compares the file with what exists, creates whatever is missing and starts it. `-d` (*detached*) runs everything in the background, as it does for `docker run`. Compose reports what it did, in lines like these:

```text
Network shop_default      Created
Volume shop_cache-data    Created
Container shop-cache-1    Started
Container shop-web-1      Started
```

Look at the names. Compose puts the **project name** in front of everything, and by default the project name is the name of the folder that holds the file:

| Created | Name | Pattern |
| --- | --- | --- |
| Network | `shop_default` | `project_default` |
| Volume | `shop_cache-data` | `project_volume` |
| Containers | `shop-web-1` | `project-service-number` |

These are ordinary containers, networks and volumes: `docker ps` and `docker network ls` show them too.

## Look around

```bash
docker compose ps            # the containers of this project
docker compose logs web      # what the service web printed (-f keeps following)
docker compose exec web sh   # a shell, or any command, inside the running web container
```

These work like `docker ps`, `docker logs` and `docker exec`, with one comfort: you give the short **service** name, and Compose finds the container.

## Services call each other by name

The project network is a user-defined network, like the ones you created in Level 6, so it has a built-in DNS. Each service is reachable under its service name: a program in `web` reaches Redis at `cache:6379`. Traffic between services needs no published port. `ports:` is only for what must be reachable from outside, such as your browser.

## Stop, or remove

| Command | Effect |
| --- | --- |
| `docker compose stop` | Stops the containers and keeps them. `docker compose start` resumes them. |
| `docker compose down` | Stops **and removes** the containers and the network. |

If you change `compose.yaml`, run `docker compose up -d` again: Compose recreates only the services whose settings changed.

> **Common mistake:** running a Compose command in the wrong folder gives `no configuration file provided: not found`. Go to the folder of the project first, or point at the file: `docker compose -f ~/shop/compose.yaml ps`.

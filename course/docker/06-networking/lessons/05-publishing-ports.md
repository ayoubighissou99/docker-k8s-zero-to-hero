---
title: Publishing ports, in depth
scene:
  title: "Publishing a port: one door in the wall"
  grid: [24, 14]
  boxes:
    - {id: lab, label: Lab machine, at: [8, 0], size: [16, 14]}
  nodes:
    - {id: out, kind: browser, label: Another computer, at: [0, 1], size: [6, 3.5]}
    - {id: you, kind: terminal, label: Lab terminal, at: [0, 9.5], size: [6, 3.5]}
    - {id: d1, kind: box, label: "0.0.0.0:3061", at: [9, 1.75], size: [7, 2], tone: amber, hidden: true}
    - {id: d2, kind: box, label: "127.0.0.1:3062", at: [9, 10.25], size: [7, 2], tone: amber, hidden: true}
    - {id: shop, kind: container, label: shop, sub: port 80, at: [18, 1], size: [5, 3.5], state: running}
    - {id: admin, kind: container, label: admin, sub: port 80, at: [18, 9.5], size: [5, 3.5], state: running, hidden: true}
    - {id: front, kind: network, label: front, at: [18, 5.75], size: [5, 2.5], hidden: true}
  links:
    - {from: d1, to: shop}
    - {from: d2, to: admin}
    - {from: shop, to: front}
    - {from: front, to: admin}
  steps:
    - say: "`shop` listens on port 80 of its own private address. From another computer there is no way in: the lab machine passes nothing on."
      do:
        - set: {id: out, sub: cannot get in, state: error}
        - pulse: [shop]
    - say: "`-p 3061:80` tells Docker: open port 3061 on the lab machine, and forward whatever arrives there to port 80 of `shop`."
      do:
        - set: {id: out, sub: "", state: ""}
        - show: [d1]
        - pulse: [d1]
    - say: "A request from another computer to port 3061 is now passed on to the container. `0.0.0.0` means: on **every** address of the machine."
      do:
        - send: {from: out, to: d1, label: ":3061", tone: green}
        - send: {from: d1, to: shop, label: ":80", tone: green}
        - pulse: [shop]
    - say: "`-p 127.0.0.1:3062:80` opens the port on the machine's `localhost` address only."
      do:
        - show: [admin, d2]
        - pulse: [d2]
    - say: "Programs on the lab machine itself can use it: your terminal, the Preview tab."
      do:
        - send: {from: you, to: d2, label: "localhost:3062", tone: green}
        - send: {from: d2, to: admin, label: ":80", tone: green}
    - say: "Other computers cannot: for them this door does not exist. Use this form for everything that is not meant for the public."
      do:
        - set: {id: out, sub: "3062: refused", state: error}
        - pulse: [out, d2]
    - say: "Containers on the same network need no published port at all. They call each other directly, by name, on the **container** port."
      do:
        - set: {id: out, sub: "", state: ""}
        - show: [front]
        - send: {from: shop, to: front, label: "admin:80", tone: green}
        - send: {from: front, to: admin, label: "admin:80", tone: green}
lab:
  intro: "You will publish the same web server in two different ways and test both from \"inside\" and from \"outside\". The lab uses `front` and `web` from lesson 3; if they are missing, it creates them."
  setup: |
    docker network create front >/dev/null 2>&1 || true
    docker run -d --name web --network front nginx:1.27-alpine >/dev/null 2>&1 || docker start web >/dev/null 2>&1 || true
    docker network connect front web >/dev/null 2>&1 || true
    docker rm -f shop admin auto >/dev/null 2>&1 || true
  steps:
    - do: "Start a `whoami` server and publish it the way you know: port 3061 of the lab machine is forwarded to port 80 of the container."
      command: docker run -d --name shop --network front -p 3061:80 traefik/whoami
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' shop 2>/dev/null)" = true ]
          docker port shop 80 | grep -q ':3061$'
          curl -s -o /dev/null --max-time 5 http://localhost:3061
    - do: "Start a second one, published on the address `127.0.0.1` only. The form is `-p ADDRESS:HOST_PORT:CONTAINER_PORT`."
      command: docker run -d --name admin --network front -p 127.0.0.1:3062:80 traefik/whoami
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' admin 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{range (index .NetworkSettings.Ports "80/tcp")}}{{.HostIp}}:{{.HostPort}} {{end}}' admin)" = "127.0.0.1:3062 " ]
          curl -s -o /dev/null --max-time 5 http://localhost:3062
    - do: "Compare them in the `PORTS` column."
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))\b'
      note: "`shop` shows `0.0.0.0:3061->80/tcp` (and the same with `[::]`, for IPv6): open on **all** addresses of the lab machine. `admin` shows `127.0.0.1:3062->80/tcp`. `web` shows only `80/tcp`: that is the image's `EXPOSE` label, nothing is published."
    - do: "Play \"another computer\": call the lab machine by its network address instead of `localhost`. The shell replaces `$(hostname -i)` by that address before it runs `curl`; `-m 3` gives up after 3 seconds. First `shop`, on port 3061."
      command: curl -m 3 http://$(hostname -i):3061
      expect:
        cmd: '^curl\b.*https?://(\$\(hostname\b[^)]*\)|(?!127\.)\d+\.\d+\.\d+\.\d+):3061\b'
      note: "`shop` answers: its port is open on every address of the machine."
    - do: "Now `admin`, on port 3062, the same way."
      command: curl -m 3 http://$(hostname -i):3062
      expect:
        cmd: '^curl\b.*https?://(\$\(hostname\b[^)]*\)|(?!127\.)\d+\.\d+\.\d+\.\d+):3062\b'
        anyExit: true
      note: "`Could not connect`. Port 3062 is open on `127.0.0.1` only, so it can be reached as `http://localhost:3062` from the lab machine itself (try it, or use the Preview tab), and from nowhere else."
    - do: "Last test, from another container on the same network: `web` calls `admin` by name, on the container port 80."
      command: docker exec web wget -qO- -T 3 http://admin
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bwget\b.*https?://admin\b'
      note: "It answers. Between containers the published port plays no part at all: `http://admin:3062` would be refused, because 3062 exists only on the lab machine."
    - do: "Your turn: start a container named `auto` from `nginx:1.27-alpine` and let Docker publish **all** the ports its image exposes on free ports of its choice. Then find out which port of the lab machine leads to it."
      solution: |
        docker run -d --name auto -P nginx:1.27-alpine
        docker port auto
      expect:
        cmd: '^docker (container )?port\b.*\bauto\b|^docker (ps|container (ls|list))\b|^docker (container )?inspect\b.*\bauto\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' auto 2>/dev/null)" = true ]
          docker port auto 80 | grep -q ':[0-9][0-9]*$'
      note: "`-P` (capital) read the `EXPOSE 80` label of the image and picked a free high port, such as 32768. `docker port auto` tells you which one."
---
In Level 2 you used `-p 8080:80` to make a web server reachable. Here is the full picture.

A container's ports live on its private address. From outside the machine, nobody can reach them. **Publishing** a port means: Docker opens a port on the **host** (the machine the engine runs on; for you, the lab machine) and forwards everything that arrives there to a port of the container.

## The forms of `-p`

| You write | Port opened on the host | Who can connect |
| --- | --- | --- |
| `-p 3061:80` | 3061, on **all** its addresses | The host itself, and every computer that can reach it |
| `-p 127.0.0.1:3062:80` | 3062, on `127.0.0.1` only | Only programs on the host itself |
| `-p 80` | A free port chosen by Docker | Same as the first form |
| `-P` | A free port for **each** port the image `EXPOSE`s | Same as the first form |

The order is always `host:container`. `docker port NAME` shows what was really opened; `0.0.0.0` in its output means "all addresses". Repeat `-p` to publish several ports. Ports are of the kind `tcp` unless you say otherwise (web servers and databases use it); for the other kind, add `/udp`: `-p 5353:53/udp`.

> **Warning:** on a server connected to the internet, `-p 3061:80` opens that port to the whole world. For things only you need, such as an admin page or a database during development, publish on `127.0.0.1`.

## `EXPOSE` is not publishing

`EXPOSE 80` in a Dockerfile (Level 4) is a label: "the program in this image listens on port 80". It opens nothing. `docker ps` shows such a port as `80/tcp`, and a published one as `0.0.0.0:3061->80/tcp`. The only option that reads the label is `-P`.

## Containers do not need published ports

Publishing is for traffic that comes from **outside** Docker. Two containers on the same network talk directly: by name, on the **container** port.

```bash
docker exec web wget -qO- -T 3 http://admin        # works: port 80 of the container
docker exec web wget -qO- -T 3 http://admin:3062   # refused: 3062 exists only on the host
```

So a database that only other containers use needs no `-p` at all. Not publishing it is the safest choice.

> **Remember:** published ports are fixed when a container is created. To change them, remove the container and run a new one.

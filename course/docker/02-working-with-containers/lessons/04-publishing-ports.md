---
title: Publish a port
scene:
  title: A door from the host into the container
  grid: [24, 14]
  boxes:
    - {id: host, label: The lab (host), at: [7, 0], size: [17, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: curl or Preview, at: [0, 5], size: [5, 4]}
    - {id: p1, kind: box, label: port 8080, tone: teal, at: [8.5, 2.5], size: [5, 2], hidden: true}
    - {id: c1, kind: container, label: site, sub: nginx on port 80, at: [16, 1.5], size: [7, 4], state: running}
    - {id: p2, kind: box, label: port 8081, tone: teal, at: [8.5, 9.5], size: [5, 2], hidden: true}
    - {id: c2, kind: container, label: site2, sub: nginx on port 80, at: [16, 8.5], size: [7, 4], hidden: true}
  links:
    - {from: you, to: p1}
    - {from: p1, to: c1}
    - {from: you, to: p2}
    - {from: p2, to: c2}
  steps:
    - say: "nginx listens on **port 80**, but inside its container. A container has its own private network, like a room with no door to the street."
      do:
        - pulse: [c1]
    - say: "From outside, nothing answers: `curl localhost:80` reports that it *could not connect*. The container runs fine. It is only unreachable."
      do:
        - send: {from: you, to: p1, label: "localhost:80 ?", tone: red}
    - say: "`-p 8080:80` builds a door. Docker now listens on **host port 8080** and passes everything that arrives there to **container port 80**."
      do:
        - show: [p1]
        - pulse: [p1]
    - say: "A request to `localhost:8080` goes through the door to nginx, and the page travels back the same way."
      do:
        - send: {from: you, to: p1, label: GET /}
        - send: {from: p1, to: c1}
        - send: {from: c1, to: you, label: Welcome to nginx!, tone: green}
    - say: "A second container can listen on its *own* port 80: container ports never clash. But host port 8080 is taken, so a second `-p 8080:80` fails: `port is already allocated`."
      do:
        - show: [c2]
        - send: {from: c2, to: p1, label: 8080 is taken, tone: red}
        - set: {id: c2, state: error}
    - say: "Choose another host port, for example `-p 8081:80`. Two doors, two containers, both reachable."
      do:
        - show: [p2]
        - set: {id: c2, state: running}
        - send: {from: you, to: p2, label: GET /}
        - send: {from: p2, to: c2}
lab:
  intro: "The lab has started a web server named `hidden`, without publishing anything. You will see that it cannot be reached, then start one that can."
  setup: |
    docker rm -f hidden site site2 >/dev/null 2>&1 || true
    docker run -d --name hidden nginx >/dev/null 2>&1 || true
  steps:
    - do: "`hidden` is an nginx container started the way you did in Level 1. nginx listens on port 80. Ask for its page with `curl`, a browser for the command line: it requests a web address and prints the answer."
      command: curl localhost:80
      expect:
        cmd: '^curl\b.*\blocalhost(:80)?/?$'
        anyExit: true
      note: "`Could not connect to server`: nothing listens on port 80 **of the lab**. nginx is running, but its port 80 is inside the container. (Asking from the inside works: try `docker exec hidden curl -s localhost:80` if you are curious.)"
    - do: "Start a second web server, this time with a published port. `-p 8080:80` connects port 8080 of the lab to port 80 of the container."
      command: docker run -d --name site -p 8080:80 nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' site 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' site 2>/dev/null)" = 8080 ]
          curl -fsS -o /dev/null --max-time 5 http://localhost:8080
      note: "In the picture on the right, `site` now shows its published port."
    - do: "Ask for the page again, on the published port."
      command: curl localhost:8080
      expect:
        cmd: '^curl\b.*\blocalhost:8080\b'
      note: "This is the HTML text of nginx's welcome page. Look for `<h1>Welcome to nginx!</h1>` in it."
    - do: "See the same page the way a browser shows it: in the right-hand panel, open the **Preview** tab and choose port `8080`."
      expect:
        manual: true
      note: "The Preview tab is a small browser that runs inside the lab. Your own browser cannot reach the lab's ports directly."
    - do: "Ask Docker which ports of `site` are published."
      command: docker port site
      expect:
        cmd: '^docker (container )?port\b.*\bsite\b'
      note: "`80/tcp -> 0.0.0.0:8080`: container port 80 is reachable on port 8080 of the host. `docker ps` shows the same in its `PORTS` column. For `hidden`, that column only says `80/tcp`, without an arrow: nothing is published."
    - do: "Try to start another web server on the **same** host port."
      command: docker run -d --name site2 -p 8080:80 nginx
      expect:
        cmd: '^docker (container )?run\b.*\bsite2\b'
        anyExit: true
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' site2 2>/dev/null)" = created ]
      note: "`Bind for 0.0.0.0:8080 failed: port is already allocated`. Host port 8080 belongs to `site`. Notice that Docker had already **created** `site2` before the start failed: `docker ps -a` lists it with the status `Created`."
    - do: "Your turn: remove the half-made `site2`, then start it again so that it answers on host port **8081**."
      solution: |
        docker rm site2
        docker run -d --name site2 -p 8081:80 nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' site2 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' site2 2>/dev/null)" = 8081 ]
          curl -fsS --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://localhost:8081 | grep -q 'nginx'
      note: "Both containers use port 80 inside, and that is fine: each container has its own ports. Only the **host** port must be free."
---
In Level 1 you started `nginx`, a web server, but you never saw a web page. The server was running and still nobody could reach it. This lesson explains why, and opens the door.

## Ports, and why the container's ports are private

A **port** is a number between 1 and 65535 that tells network traffic which program on a machine it is meant for. Web servers traditionally listen on port 80.

Each container has its own private network, with its own set of ports. When nginx listens on port 80 **in its container**, nothing listens on port 80 of the **host** (the machine that runs Docker, here your lab). A request from outside finds no one.

> **Analogy:** a container without a published port is a room with no door to the street. People inside can work, but no visitor gets in.

## `-p HOST:CONTAINER`

```bash
docker run -d --name site -p 8080:80 nginx
```

`-p` (*publish*) builds the door. Read `8080:80` from left to right, **outside first**: port 8080 of the host leads to port 80 of the container.

- The **container port** (80) must be the port on which the program inside listens.
- The **host port** (8080) is your choice. Any free port will do.

`docker port` shows what is published:

```bash
docker port site
```

```text
80/tcp -> 0.0.0.0:8080
80/tcp -> [::]:8080
```

(`tcp` is the kind of traffic the web uses. `0.0.0.0` and `[::]` both mean "every network address of the host", in the two address systems of the Internet, IPv4 and IPv6.)

## Seeing the page

In the terminal, `curl localhost:8080` prints the page as text. `localhost` means "this machine", which is the lab. To see the page as a browser draws it, use the **Preview** tab of the right-hand panel.

## Port conflicts

A host port can be used by only one program at a time. A second container with `-p 8080:80` fails:

```text
Bind for 0.0.0.0:8080 failed: port is already allocated
```

The fix is another host port, such as `-p 8081:80`. The container port stays 80.

> **Careful:** ports are fixed when a container is created. To publish a port on an existing container, or to change one, remove the container and create it again.

> **Key idea:** `-p HOST:CONTAINER` makes a container port reachable through a host port. Without `-p`, a container can only be reached from the inside.

Press **play** on the right, then publish your first port in the lab below. Level 6 returns to `-p` and to container networks in depth.

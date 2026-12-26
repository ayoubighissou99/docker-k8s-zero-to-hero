---
title: Every container has its own network
scene:
  title: Two containers, two private network stacks
  grid: [24, 14]
  boxes:
    - {id: c1, label: Container solo, at: [0, 0], size: [11.5, 10.5], tone: blue}
    - {id: c2, label: Container solo2, at: [12.5, 0], size: [11.5, 10.5], tone: blue, hidden: true}
  nodes:
    - {id: app1, kind: app, label: nginx, sub: listens on port 80, at: [1.5, 1.3], size: [8.5, 2.5]}
    - {id: lo1, kind: network, label: lo, sub: 127.0.0.1 = localhost, at: [1.5, 4.1], size: [8.5, 2.5], tone: slate, hidden: true}
    - {id: eth1, kind: network, label: eth0, sub: 172.17.0.2, at: [1.5, 6.9], size: [8.5, 2.5], hidden: true}
    - {id: app2, kind: app, label: nginx, sub: listens on port 80, at: [14, 1.3], size: [8.5, 2.5], hidden: true}
    - {id: lo2, kind: network, label: lo, sub: 127.0.0.1 = localhost, at: [14, 4.1], size: [8.5, 2.5], tone: slate, hidden: true}
    - {id: eth2, kind: network, label: eth0, sub: 172.17.0.3, at: [14, 6.9], size: [8.5, 2.5], hidden: true}
    - {id: you, kind: terminal, label: Lab terminal, at: [0, 11.2], size: [7, 2.8]}
    - {id: net, kind: network, label: Docker network, at: [8.5, 11.2], size: [7, 2.8], hidden: true}
  links:
    - {from: eth1, to: net}
    - {from: eth2, to: net}
  steps:
    - say: "Docker gives every container a private **network stack**: its own network interfaces, its own addresses, its own ports. This is the container `solo`, running nginx."
      do:
        - pulse: [app1]
    - say: "`lo` is the **loopback** interface. Its address is always `127.0.0.1`, also called `localhost`. It leads back to the container itself and nowhere else."
      do:
        - show: [lo1]
        - pulse: [lo1]
    - say: "`eth0` is the door to the outside. Docker gives it an **IP address**, here `172.17.0.2`. Other containers use that address to reach `solo`."
      do:
        - show: [eth1]
        - pulse: [eth1]
    - say: "A second container gets a complete stack of its own, with another address. Both run nginx on port 80 without a conflict: each port 80 belongs to a different stack."
      do:
        - show: [c2, app2, lo2, eth2]
        - pulse: [app1, app2]
    - say: "Inside `solo`, `localhost:80` reaches solo's own nginx. It can never reach `solo2`, and it can never reach the lab machine."
      do:
        - send: {from: lo1, to: app1, label: "localhost:80", tone: green}
        - pulse: [app1]
    - say: "In the lab terminal, `localhost` means the lab machine itself. Nothing listens on port 80 there, so `curl localhost` fails. Same word, different machine."
      do:
        - set: {id: you, sub: "curl localhost: refused", state: error}
        - pulse: [you]
    - say: "Each `eth0` is plugged into a virtual network that Docker manages. Which network, and who else is on it, decides whom a container can talk to. That is the subject of this level."
      do:
        - set: {id: you, sub: "", state: ""}
        - show: [net]
        - pulse: [net]
lab:
  intro: "You will look at a container's network from the inside, and meet the `localhost` trap."
  setup: |
    docker rm -f solo solo2 >/dev/null 2>&1 || true
  steps:
    - do: "List the networks that Docker manages."
      command: docker network ls
      expect:
        cmd: '^docker network (ls|list)\b'
      note: "`bridge`, `host` and `none` exist on every Docker engine. You will use all three in this level. (Other lines, if you have any, were created by tools you ran earlier.)"
    - do: "Start a web server in the background. `nginx:1.27-alpine` is a small nginx image that also contains a few network tools."
      command: docker run -d --name solo nginx:1.27-alpine
      wait: 15
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' solo 2>/dev/null)" = true ]
          docker exec solo wget -qO- -T 2 http://localhost >/dev/null 2>&1
      note: "Look at the card of `solo` on the right. The tag `bridge` followed by numbers shows the network it was plugged into and the IP address it received."
    - do: "Look at the network interfaces **inside** the container. `ip addr` is the Linux command that lists them."
      command: docker exec solo ip addr
      expect:
        cmd: '^docker (container )?exec\b.*\bsolo\b.*\bip (-\S+ )*a'
      note: "Two interfaces. `lo` has `inet 127.0.0.1`: that is localhost. `eth0` has an `inet` address such as `172.17.0.2`: that is the container's IP address, the same one as on its card."
    - do: "Still inside the container, ask for the page at `localhost`. `wget -qO-` downloads a page and prints it (`-q`: no progress messages, `-O-`: write to the screen instead of a file)."
      command: docker exec solo wget -qO- http://localhost
      expect:
        cmd: '^docker (container )?exec\b.*\bsolo\b.*\bwget\b.*\blocalhost\b'
      note: "The nginx welcome page. Inside the container, `localhost` is the container, and nginx listens there on port 80."
    - do: "Now ask for the very same address from the lab terminal, **outside** the container. (`curl` also downloads a page and prints it.)"
      command: curl http://localhost
      expect:
        cmd: '^curl\b.*\blocalhost(:80)?/?( |$)'
        anyExit: true
      note: "`Could not connect`. Here `localhost` is the lab machine, and nothing listens on its port 80. The word is the same; the machine it points to is not."
    - do: "Your turn: start a second nginx container named `solo2` from the same image, then look at its network interfaces. Does it have the same address as `solo`?"
      solution: |
        docker run -d --name solo2 nginx:1.27-alpine
        docker exec solo2 ip addr
      expect:
        cmd: '^docker (container )?exec\b.*\bsolo2\b.*\b(ip|ifconfig|hostname)\b|^docker (container )?inspect\b.*\bsolo2\b|^docker network inspect\b.*\bbridge\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' solo2 2>/dev/null)" = true ]
      note: "A different address, usually the next number. Both containers listen on port 80 at the same time without a conflict, because each one has its own network stack."
---
In Level 2 you published a port with `-p` and a web page appeared. That was all you needed to know about networking then. This level opens the box: how containers get addresses, how they find each other, and how you decide who may talk to whom.

## A private network stack

When Docker creates a container, it gives it a private **network stack** (everything a machine needs to talk on a network: its network interfaces, its addresses and its own set of ports). The container shares none of this with the lab machine or with other containers.

Inside every normal container you find two **network interfaces** (an interface is a connection point to a network, like the socket that a network cable plugs into):

| Interface | Address | What it is |
| --- | --- | --- |
| `lo` | `127.0.0.1` | **Loopback**, also called `localhost`: the container talking to itself |
| `eth0` | for example `172.17.0.2` | The way out, towards other containers and the internet |

The address of `eth0` is the container's **IP address** (the number that identifies a machine on a network, a bit like a phone number). Docker picks a free one every time a container starts.

## Two consequences

**Ports never clash between containers.** Ten containers can all listen on port 80, because each port 80 belongs to a different stack.

**`localhost` is private.** It always means "this very machine". Inside a container that is the container itself: not the lab machine, and not the container next door.

> **Common mistake:** a web app is told to find its database at `localhost:5432`, while the database runs in a second container. The app looks inside *its own* container, finds nothing there, and reports "connection refused". The database lives at another address.

> **Analogy:** each container is a flat with an internal phone. Dial the internal number (`localhost`) and it rings in your own flat only. To call a neighbour you need their number (their IP address) and a line between the flats (a network).

## What is `eth0` plugged into?

Into a virtual network that Docker manages. Three of them exist on every Docker engine:

```bash
docker network ls
```

```text
NETWORK ID     NAME      DRIVER    SCOPE
c147ebb38d4f   bridge    bridge    local
3aa22f895315   host      host      local
4652c80c10c0   none      null      local
```

The next lessons explain all three, and then you create your own. Press **play** on the right, then do the lab.

---
title: "Your own network: names instead of addresses"
scene:
  title: A network of your own comes with a phone book
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 9.5], size: [5, 3.5]}
    - {id: web, kind: container, label: web, sub: 172.19.0.3, at: [0, 1], size: [6, 4], hidden: true}
    - {id: front, kind: network, label: front, sub: your network, at: [9, 1.5], size: [6, 3], hidden: true}
    - {id: api, kind: container, label: api, sub: 172.19.0.2, at: [18, 1], size: [6, 4], hidden: true}
    - {id: dns, kind: server, label: Docker DNS, sub: 127.0.0.11, at: [9, 7], size: [6, 3], tone: purple, hidden: true}
    - {id: n1, kind: note, label: "api = 172.19.0.2", at: [7, 10.6], size: [10, 1.3], hidden: true}
    - {id: n2, kind: note, label: "web = 172.19.0.3", at: [7, 12], size: [10, 1.3], hidden: true}
  links:
    - {from: web, to: front}
    - {from: front, to: api}
    - {from: web, to: dns, dashed: true}
  steps:
    - say: "`docker network create front` makes a new, empty network that belongs to you: a **user-defined network**."
      do:
        - show: [front]
        - send: {from: you, to: front, label: network create}
        - pulse: [front]
    - say: "Every user-defined network comes with a small **DNS server** run by Docker. It keeps a phone book for that network: container name, current address."
      do:
        - show: [dns]
        - pulse: [dns]
    - say: "`docker run --network front` plugs a container into it. Docker writes each new member into the phone book."
      do:
        - show: [api, n1]
        - set: {id: api, state: running}
        - show: [web, n2]
        - set: {id: web, state: running}
    - say: "`web` wants `http://api`. First it asks the DNS server, which every container finds at `127.0.0.11`: *what is the address of api?*"
      do:
        - send: {from: web, to: dns, label: "api = ?"}
        - pulse: [n1]
    - say: "The DNS server answers with the address that `api` has **right now**."
      do:
        - send: {from: dns, to: web, label: 172.19.0.2, tone: green}
    - say: "`web` connects to that address, across the network. You only ever typed the name."
      do:
        - send: {from: web, to: api, label: GET /, tone: green}
        - pulse: [api]
    - say: "Replace `api` by a new container and it may get another address. The phone book is updated, so the name `api` keeps working. Names are stable; addresses are not."
      do:
        - set: {id: api, sub: 172.19.0.4, tone: amber}
        - set: {id: n1, label: "api = 172.19.0.4"}
        - pulse: [api, n1]
lab:
  intro: "You will create a network, put two containers on it, and let one call the other by name."
  setup: |
    docker rm -f api api2 web >/dev/null 2>&1 || true
    docker network rm front >/dev/null 2>&1 || true
  steps:
    - do: "Create a network named `front`."
      command: docker network create front
      expect:
        test: |
          docker network inspect front >/dev/null 2>&1
      note: "The long line is the new network's ID. On the right, a `front` card appeared in the Networks zone, with its own address range."
    - do: "Start the `whoami` web server on it. `--network front` plugs the container into `front` instead of the default bridge."
      command: docker run -d --name api --network front traefik/whoami
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' api 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' api | grep -q '"front"'
    - do: "Start a second container on the same network. It is an nginx web server, and its image also contains `wget`, `ping` and `nslookup`, so it can play the caller."
      command: docker run -d --name web --network front nginx:1.27-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' web 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' web | grep -q '"front"'
      note: "Watch the picture: `web` joined `front`. The network card lists two members."
    - do: "From inside `web`, call `api` **by name**."
      command: docker exec web wget -qO- -T 3 http://api
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bwget\b.*https?://api\b'
      note: "It answers. You never looked up an address: the name was enough. `RemoteAddr` shows the address of the caller, `web`."
    - do: "Ask the DNS server yourself: which address belongs to the name `api`?"
      command: docker exec web nslookup api
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bnslookup\b.*\bapi\b'
      note: "`Server: 127.0.0.11` is Docker's built-in DNS server. `Address:` under `Name: api` is the current address of `api`. (Ignore the words `Non-authoritative answer`.)"
    - do: "You do not need a long-running container to test a network. Start a **throw-away tools container** on `front`: it runs one tool and removes itself (`--rm`)."
      command: docker run --rm --network front busybox:1.36 ping -c 2 api
      expect:
        cmd: '^docker (container )?run\b.*--(network|net)[= ]front\b.*\bping\b.*\bapi\b'
      note: "Two replies from `api`. The tools container joined the network, did its job and is gone again: `docker ps -a` does not list it."
    - do: "Your turn: start a second `traefik/whoami` server named `api2` on `front`, which also answers to the extra name `backup`. Then fetch `http://backup` from inside `web`."
      solution: |
        docker run -d --name api2 --network front --network-alias backup traefik/whoami
        docker exec web nslookup backup
        docker exec web wget -qO- -T 3 http://backup
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bwget\b.*https?://backup\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' api2 2>/dev/null)" = true ]
          docker exec web wget -qO- -T 3 http://backup | grep -q "Hostname: $(docker inspect -f '{{.Config.Hostname}}' api2)"
      note: "The `Hostname` in the answer is the ID of `api2`: the alias `backup` leads to that container. `http://api2` works as well."
---
Addresses change; names stay. To let containers find each other by name, you put them on a network that you created yourself: a **user-defined network**.

```bash
docker network create front
docker run -d --name api --network front traefik/whoami
```

`--network front` plugs the new container into `front` instead of the default bridge.

## The built-in DNS server

**DNS** (Domain Name System) is the service that translates names into IP addresses: the phone book of a network. On every user-defined network, Docker runs a small DNS server for the containers. It knows the name and the *current* address of each container on that network. Containers find it at the fixed address `127.0.0.11`.

So any container on `front` can simply use the name:

```bash
docker exec web wget -qO- -T 3 http://api
```

The name is looked up each time a connection is made. If `api` is replaced by a new container with another address, `http://api` still works. Names that Docker does not know, such as `docker.com`, are passed on to the normal DNS servers.

> **Key idea:** on a user-defined network, a container's name is its address. Write names into your configuration, never IP addresses.

## A second name: aliases

`--network-alias` gives a container an extra name on its network:

```bash
docker run -d --name api2 --network front --network-alias backup traefik/whoami
```

Now both `api2` and `backup` lead to this container. Use an alias when a program expects a fixed host name (say `db`) that is not the name of your container.

## Default bridge or your own network?

| | Default `bridge` | User-defined network |
| --- | --- | --- |
| Reach others by IP address | Yes | Yes |
| Reach others by **name** | No | Yes |
| Members | Every container started without `--network` | Only the ones you put there |

## Managing networks

```bash
docker network ls               # list the networks
docker network inspect front    # details and members of one network
docker network rm front         # delete it (only when no container is connected)
docker network prune            # delete all networks that no container uses
```

In the lab you also meet the **throw-away tools container**: `docker run --rm --network front busybox:1.36 …` runs one tool on a network and removes itself afterwards (`--rm`, from Level 2).

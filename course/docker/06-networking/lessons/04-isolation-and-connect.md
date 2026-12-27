---
title: Isolation, and one container on two networks
scene:
  title: Networks are walls; connect opens a door
  grid: [24, 14]
  nodes:
    - {id: web, kind: container, label: web, at: [0, 1], size: [6, 3.5], state: running}
    - {id: api, kind: container, label: api, at: [9, 1], size: [6, 3.5], state: running}
    - {id: db, kind: db, label: db, sub: database, at: [18, 1], size: [6, 3.5], state: running}
    - {id: front, kind: network, label: front, at: [3, 9.5], size: [7, 3]}
    - {id: back, kind: network, label: back, at: [14, 9.5], size: [7, 3]}
  links:
    - {from: web, to: front}
    - {from: api, to: front}
    - {from: db, to: back}
    - {id: door, from: api, to: back, hidden: true}
  steps:
    - say: "Two networks. `web` and `api` are plugged into `front`. The database `db` is alone on `back`."
      do:
        - pulse: [front, back]
    - say: "`web` calls `api`. They share `front`: the name is found and the request arrives."
      do:
        - send: {from: web, to: front, label: api, tone: green}
        - send: {from: front, to: api, label: api, tone: green}
        - pulse: [api]
    - say: "`web` calls `db`. They share no network. The DNS of `front` has never heard of `db`, and Docker lets no traffic pass from one network to another: `bad address 'db'`."
      do:
        - send: {from: web, to: front, label: "db = ?", tone: red}
        - set: {id: web, state: error}
    - say: "`docker network connect back api` plugs the running `api` into `back` as well. It receives a second interface and a second address there. Nothing is restarted."
      do:
        - set: {id: web, state: running}
        - show: [door]
        - set: {id: api, sub: on 2 networks}
        - pulse: [api]
    - say: "Now `api` reaches `db` over `back`, and still answers `web` over `front`."
      do:
        - send: {from: api, to: back, label: db, tone: green}
        - send: {from: back, to: db, label: db, tone: green}
        - pulse: [db]
    - say: "`web` is still shut out. `api` does not pass traffic along from one network to the other. Only the container that needs the database can reach it."
      do:
        - send: {from: web, to: front, label: "db = ?", tone: red}
        - set: {id: web, state: error}
        - focus: [web, front, db]
lab:
  intro: "You will put a database on its own network, see that `web` cannot reach it, and open the door for the right container only. The lab uses `front`, `api` and `web` from the previous lesson; if they are missing, it creates them."
  setup: |
    docker network create front >/dev/null 2>&1 || true
    docker run -d --name api --network front traefik/whoami >/dev/null 2>&1 || docker start api >/dev/null 2>&1 || true
    docker run -d --name web --network front nginx:1.27-alpine >/dev/null 2>&1 || docker start web >/dev/null 2>&1 || true
    docker network disconnect back web >/dev/null 2>&1 || true
    docker network disconnect back api >/dev/null 2>&1 || true
    docker rm -f db >/dev/null 2>&1 || true
    docker network rm back >/dev/null 2>&1 || true
  steps:
    - do: "Create a second network, for the data tier."
      command: docker network create back
      expect:
        test: |
          docker network inspect back >/dev/null 2>&1
    - do: "Start a database on it. Redis is a small, fast database; here it only plays the part of \"something precious\"."
      command: docker run -d --name db --network back redis:7-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' db 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' db | grep -q '"back"'
      note: "In the picture, `db` is the only member of `back`."
    - do: "Try to reach the database from `web`, which is on `front`. `ping -c 1` sends a single test packet."
      predict:
        question: "`web` is on the network `front`; `db` is on the network `back`. Can `web` reach `db`?"
        options:
          - text: "Yes: containers on the same machine can always reach each other"
          - text: "No: they are on different networks"
            correct: true
      command: docker exec web ping -c 1 db
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bping\b.*\bdb\b'
        anyExit: true
      note: "`bad address 'db'`. For `web`, the database does not exist: another network, another phone book."
    - do: "Open a door: connect the running container `web` to the network `back` as well. The order is: network first, then container."
      command: docker network connect back web
      expect:
        test: |
          docker inspect -f '{{json .NetworkSettings.Networks}}' web | grep -q '"back"'
      note: "Look at the card of `web`: it now carries two network tags, with one address on each network."
    - do: "Try the same ping again."
      command: docker exec web ping -c 1 db
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bping\b.*\bdb\b'
      note: "One packet sent, one received. Nothing was restarted: the new connection worked at once."
    - do: "That was only a demonstration: a public web server has no business talking to the database. Unplug `web` from `back` again."
      command: docker network disconnect back web
      expect:
        test: |
          docker inspect web >/dev/null 2>&1
          ! docker inspect -f '{{json .NetworkSettings.Networks}}' web | grep -q '"back"'
    - do: "Your turn: the container that really needs the database is `api`. Put `api` on **both** networks, `front` and `back`, without stopping it."
      solution: |
        docker network connect back api
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' api 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' api | grep -q '"front"'
          docker inspect -f '{{json .NetworkSettings.Networks}}' api | grep -q '"back"'
      note: "This is the classic layout: `web` reaches `api`, `api` reaches `db`, and `web` cannot reach `db`. Check it: `docker network inspect back` lists `api` and `db` as members, and not `web`."
---
A network does two things at once. It connects its members, and it **separates** them from everybody else. Containers on different networks cannot reach each other:

- not by name, because every network has its own DNS phone book,
- not by IP address, because Docker blocks traffic between its networks.

## Why you want walls

A database should be reachable by the program that uses it, and by nothing else. If an attacker breaks into your public web server, a database on another network cannot even be seen from there. This habit has a name: **least privilege** (give every part only the access it really needs).

The usual design is one network for each group of containers that must talk:

| Network | Members |
| --- | --- |
| `front` | `web`, `api` |
| `back` | `api`, `db` |

`web` can reach `api`. `api` can reach `db`. `web` cannot reach `db`.

## One container, two networks

`--network` on `docker run` chooses the first network. More are added later, without restarting anything:

```bash
docker network connect back api       # plug api into back as well
docker network disconnect back api    # unplug it again
```

Each connection gives the container one more interface (`eth1`, `eth2`…) with its own address on that network. Add `--alias NAME` to `docker network connect` and the container also gets an extra name there, as `--network-alias` does on `docker run`.

> **Careful:** a container on two networks is not a passage between them. `web` still cannot reach `db` "through" `api`. Only what the program inside `api` decides to do with a request goes any further.

> **Analogy:** networks are rooms. People in the same room can talk. A container on two networks stands in the doorway: it can talk to both rooms, but the two rooms still cannot hear each other.

## Who is on which network?

```bash
docker network inspect back                                   # the members of one network
docker inspect -f '{{json .NetworkSettings.Networks}}' api    # the networks of one container
```

In the lab, the live picture shows the same facts: every container card carries one tag for each network it is on, with its address there.

---
title: "The special networks: host and none"
scene:
  title: "Three choices: own stack, the host's stack, no network"
  grid: [24, 14]
  nodes:
    - {id: c1, kind: container, label: normal, sub: own stack, at: [0.5, 0.5], size: [7, 3.5], state: running}
    - {id: brn, kind: network, label: bridge network, at: [0.5, 5.5], size: [7, 2.5]}
    - {id: c2, kind: container, label: onhost, sub: "--network host", at: [8.5, 0.5], size: [7, 3.5], hidden: true}
    - {id: c3, kind: container, label: sealed, sub: "--network none", at: [16.5, 0.5], size: [7, 3.5], hidden: true}
    - {id: stack, kind: server, label: Lab machine, sub: its addresses and all its ports, at: [0.5, 10], size: [15, 3.5]}
    - {id: www, kind: internet, label: Internet, at: [17.5, 10], size: [6, 3.5]}
  links:
    - {from: c1, to: brn}
    - {from: brn, to: stack}
    - {from: c2, to: stack}
    - {from: stack, to: www, dashed: true}
  steps:
    - say: "The normal case: a container has its own network stack and is plugged into a Docker network. Outsiders reach it only through a published port."
      do:
        - pulse: [c1, brn]
    - say: "`--network host` removes the separation. The container gets **no** stack of its own: it uses the lab machine's interfaces, addresses and ports directly."
      do:
        - show: [c2]
        - set: {id: c2, state: running}
        - pulse: [c2, stack]
    - say: "A server inside it listens straight on a port of the machine. No `-p` is needed. But there is no isolation either, and a port that is busy on the machine is busy for the container."
      do:
        - send: {from: c2, to: stack, label: "listen on :3066", tone: amber}
        - set: {id: stack, sub: port 3066 is taken by onhost}
    - say: "`--network none` is the opposite extreme: the container gets a stack with only `lo`. No `eth0`, no IP address, no way out and no way in."
      do:
        - show: [c3]
        - set: {id: c3, state: running, sub: only lo}
        - pulse: [c3]
    - say: "It can still compute, and read and write its volumes. Use it for jobs that must not talk to anybody."
      do:
        - set: {id: c3, sub: "ping: unreachable", tone: slate}
        - pulse: [c3]
lab:
  intro: "You will run one container on the lab machine's own network and one without any network."
  setup: |
    docker rm -f onhost sealed >/dev/null 2>&1 || true
  steps:
    - do: "Start a `whoami` server on the **host** network. The words after the image name are options for the whoami program itself: `--port 3066` makes it listen on port 3066 instead of 80."
      command: docker run -d --name onhost --network host traefik/whoami --port 3066
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' onhost 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' onhost)" = host ]
          curl -s -o /dev/null --max-time 5 http://localhost:3066
      note: "Its card on the right shows the network `host` and no IP address: the container has none of its own."
    - do: "There is no `-p` in that command. Ask the lab machine's port 3066 anyway."
      command: curl http://localhost:3066
      expect:
        cmd: '^curl\b.*\b(localhost|127\.0\.0\.1):3066\b'
      note: "It answers. The program listens directly on the lab machine's port. Read the `Hostname` and `IP` lines: they are the name and the addresses of the **lab machine**, not of a container."
    - do: "Look at the interfaces a host-network container sees."
      command: docker run --rm --network host busybox:1.36 ip addr
      expect:
        cmd: '^docker (container )?run\b.*--(network|net)[= ]host\b.*\bip (-\S+ )*a'
      note: "A long list: `eth0` of the lab machine, `docker0` (the default bridge) and one `br-…` interface for each network you created. Compare with lesson 1, where a normal container saw only `lo` and its own `eth0`."
    - do: "Now the opposite: the interfaces of a container started with `--network none`."
      command: docker run --rm --network none busybox:1.36 ip addr
      expect:
        cmd: '^docker (container )?run\b.*--(network|net)[= ]none\b.*\bip (-\S+ )*a'
      note: "Only `lo`. No `eth0`, no address."
    - do: "Try to reach the internet from such a container. `1.1.1.1` is a public server that normally answers pings."
      command: docker run --rm --network none busybox:1.36 ping -c 1 1.1.1.1
      expect:
        cmd: '^docker (container )?run\b.*--(network|net)[= ]none\b.*\bping\b'
        anyExit: true
      note: "`Network is unreachable`: there is no road out of this container."
    - do: "Your turn: start a container named `sealed` from `busybox:1.36` that runs `sleep 1d` in the background and has **no network at all**."
      solution: |
        docker run -d --name sealed --network none busybox:1.36 sleep 1d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' sealed 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' sealed)" = none ]
      note: "On the right, `sealed` carries the tag `none` and no address. It can still work on files, for example in a volume."
---
`docker network ls` showed two more networks that are always there: `host` and `none`. They are not networks that you plug containers into. They are two special settings for a container's network stack.

## `--network host`: no separation

The container gets **no** network stack of its own. It uses the stack of the **host** (the machine the engine runs on; here, the lab machine): the same interfaces, the same IP addresses, the same ports.

```bash
docker run -d --name onhost --network host traefik/whoami --port 3066
```

The program listens directly on port 3066 of the lab machine. Nothing has to be forwarded, so `-p` is not needed. If you add it, Docker ignores it and prints a warning.

| You gain | You lose |
| --- | --- |
| No forwarding step, and the program sees the machine's real network | Isolation: the container reaches everything the host reaches, even services on the host's `localhost` |
| | Free choice of ports: a port in use on the host is in use for the container |
| | Names: it cannot join your own networks, so it cannot call other containers by name |

Use it rarely: for tools that must watch or manage the machine's own network, or for programs that need a very large number of ports.

> **Good to know:** "host" always means the machine where the Docker engine runs. On a Mac or a Windows PC that is Docker's small Linux VM (Level 1), not your desktop itself, so host networking can behave differently there.

## `--network none`: no network

The container gets a stack with only `lo`. No `eth0`, no IP address, no way out and no way in.

```bash
docker run --rm --network none busybox:1.36 ping -c 1 1.1.1.1
```

```text
ping: sendto: Network is unreachable
```

Use it for jobs that only compute, or only work on files in a volume (Level 5), and must not talk to anybody: converting documents, running code you do not fully trust, creating a backup archive.

## Side by side

| | Own stack? | Whom it can reach | Typical use |
| --- | --- | --- | --- |
| Bridge network | Yes | Members of the same network, and the internet | Almost everything |
| `host` | No, the host's | Whatever the host reaches | Network tools, special cases |
| `none` | Yes, but only `lo` | Nobody | Jobs that need no network |

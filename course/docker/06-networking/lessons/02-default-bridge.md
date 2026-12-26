---
title: The default bridge network
scene:
  title: "The default bridge: an address works, a name does not"
  grid: [24, 14]
  boxes:
    - {id: lab, label: Lab machine, at: [0, 0], size: [24, 8]}
  nodes:
    - {id: box, kind: container, label: box, sub: 172.17.0.3, at: [1, 2], size: [6, 4], hidden: true}
    - {id: br, kind: network, label: bridge, sub: default network, at: [9, 2.5], size: [6, 3]}
    - {id: hello, kind: container, label: hello, sub: 172.17.0.2, at: [17, 2], size: [6, 4], hidden: true}
    - {id: www, kind: internet, label: Internet, at: [9, 10.5], size: [6, 3]}
  links:
    - {from: box, to: br}
    - {from: br, to: hello}
    - {from: br, to: www, dashed: true}
  steps:
    - say: "Start a container without `--network` and Docker plugs it into the network named `bridge`: the **default bridge**. The container receives a free address from the network's range."
      do:
        - show: [hello]
        - set: {id: hello, state: running}
        - pulse: [br]
    - say: "The next container lands on the same network and gets the next free address."
      do:
        - show: [box]
        - set: {id: box, state: running}
    - say: "`box` calls `hello` by its **address**. Both are plugged into the same bridge, so the request goes straight across. It works."
      do:
        - send: {from: box, to: hello, label: 172.17.0.2, tone: green}
        - pulse: [hello]
    - say: "`box` calls `hello` by its **name**. A name must first be translated into an address, and on the default bridge nobody does that: `bad address 'hello'`."
      do:
        - send: {from: box, to: br, label: "hello = ?", tone: red}
        - set: {id: box, state: error}
    - say: "Traffic to the internet leaves through the lab machine, which forwards it. Nothing can come **in** from outside, unless you publish a port."
      do:
        - set: {id: box, state: running}
        - send: {from: box, to: br, label: docker.com}
        - send: {from: br, to: www, label: docker.com}
    - say: "Addresses are handed out again at every start. Start things in another order and `hello` gets a different one. An address is not something to write into a configuration."
      do:
        - set: {id: hello, sub: "172.17.0.4 ?", tone: amber}
        - pulse: [hello]
lab:
  intro: "Two containers on the default bridge: you will see that they can talk by address, and that names do not work there."
  setup: |
    docker rm -f hello hello2 box >/dev/null 2>&1 || true
  steps:
    - do: "Start a tiny web server. `traefik/whoami` answers every request with facts about itself: its hostname and its IP addresses. No `--network` option, so it lands on the default bridge."
      command: docker run -d --name hello traefik/whoami
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' hello 2>/dev/null)" = true ]
    - do: "Start a toolbox container next to it. `sleep 1d` does nothing for one day: it only keeps the container alive, so that you can run tools in it with `docker exec`."
      command: docker run -d --name box busybox:1.36 sleep 1d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' box 2>/dev/null)" = true ]
      note: "On the right, the `bridge` network card now lists both containers, and each container card shows its address on that network."
    - do: "Ask Docker to describe the default bridge network."
      command: docker network inspect bridge
      expect:
        cmd: '^docker network inspect\b.*\bbridge\b'
      note: "Find `Subnet`: the range of addresses this network hands out. Then find `Containers`: every member is listed with its `IPv4Address`. Note the address of `hello` (without the `/16` at the end)."
    - do: "From inside `box`, ask for the page of `hello` **by address**. Type this command yourself and put the address of `hello` in place of `ADDRESS`: `docker exec box wget -qO- -T 3 http://ADDRESS` (`-T 3` gives up after 3 seconds)."
      solution: |
        # With the address typed by hand it looks like this:  docker exec box wget -qO- -T 3 http://172.17.0.2
        # This line looks the address of hello up for you and puts it into the URL:
        docker exec box wget -qO- -T 3 http://$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' hello)
      expect:
        cmd: '^docker (container )?exec\b.*\bbox\b.*\bwget\b.*https?://(\d+\.\d+\.\d+\.\d+|\$\()'
      note: "`hello` answered. Its `IP:` lines are its own addresses (loopback and `eth0`). `RemoteAddr` is who called: the address of `box`. The two containers talked directly over the bridge."
    - do: "Now try the same **by name**."
      command: docker exec box wget -qO- -T 3 http://hello
      expect:
        cmd: '^docker (container )?exec\b.*\bbox\b.*\bwget\b.*https?://hello\b'
        anyExit: true
      note: "`bad address 'hello'`: the name could not be translated into an address. On the default bridge, containers do not know each other's names."
    - do: "Your turn: start a second server named `hello2` from `traefik/whoami`, find its address, and fetch its page from `box` by address."
      solution: |
        docker run -d --name hello2 traefik/whoami
        # Read the address of hello2 under "Containers":
        docker network inspect bridge
        # Then use it. This line looks the address up for you and puts it into the URL:
        docker exec box wget -qO- -T 3 http://$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' hello2)
      expect:
        cmd: '^docker (container )?exec\b.*\bbox\b.*\bwget\b.*https?://(\d+\.\d+\.\d+\.\d+|\$\()'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' hello2 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' hello2 | grep -q '"bridge"'
      note: "Each new container received the next free address. Stop them all and start them in another order, and the addresses are dealt out differently. One more reason not to rely on them."
---
A container's `eth0` has to be plugged into something. If you do not say where, Docker chooses the network named `bridge`: the **default bridge network**.

A **bridge network** is a virtual switch inside one machine. (A switch is the box that all the computers of an office are plugged into, so that they can talk to each other.) Docker's switch is made of software, and containers are plugged into it with virtual cables.

## What a container gets there

- An IP address from the network's range, for example `172.17.0.2`.
- A way **out**: traffic to the internet leaves through the lab machine, which forwards it. That is why a program in a container can download things without any setup.
- No way **in** from outside, unless you publish a port (lesson 5 of this level).
- Contact with the other containers on the same network, **by IP address**.

## What it does not get: names

```bash
docker exec box wget -qO- -T 3 http://hello
```

```text
wget: bad address 'hello'
```

`bad address` means: this name could not be translated into an IP address. On the default bridge nobody does that translation.

Using the address instead is not a real solution. Addresses are handed out again at every start, so tomorrow `172.17.0.2` may belong to a different container.

> **Key idea:** the default bridge connects containers, but only by address. It is fine for a single container. As soon as two containers must talk, you create your own network (next lesson).

## Two tools for looking

`docker network inspect bridge` describes a network: its address range (`Subnet`) and, under `Containers`, every member with its address.

Most images contain only their own program and no network tools. So professionals keep a tiny **toolbox image** at hand and run it next to whatever they investigate. `busybox:1.36` is only a few megabytes and contains:

| Tool | The question it answers |
| --- | --- |
| `ping -c 2 ADDRESS` | Can I reach that machine at all? (`-c 2`: send two packets, then stop) |
| `wget -qO- -T 3 URL` | Does the web server there answer? (`-T 3`: give up after 3 seconds) |
| `nslookup NAME` | Which address belongs to this name? |

Watch the picture on the right while you do the lab: the `bridge` network card lists its members.

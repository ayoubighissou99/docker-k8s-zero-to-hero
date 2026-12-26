---
title: The life of a container
scene:
  title: Running, stopped, gone
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 4], size: [5, 5]}
    - {id: eng, kind: engine, label: Docker engine, at: [8, 4], size: [6, 5]}
    - {id: ctr, kind: container, label: web1, sub: its files + its program, at: [17, 1], size: [7, 5], hidden: true}
    - {id: ps, kind: note, label: "docker ps: not listed", at: [15, 8], size: [9, 2]}
    - {id: psa, kind: note, label: "docker ps -a: not listed", at: [15, 10], size: [9, 2]}
  links:
    - {from: you, to: eng}
    - {from: eng, to: ctr}
  steps:
    - say: "`docker run` creates a container **and** starts it. It is now *running*, and both `docker ps` and `docker ps -a` list it."
      do:
        - send: {from: you, to: eng, label: run}
        - show: [ctr]
        - set: {id: ctr, state: running}
        - set: {id: ps, label: "docker ps: listed", tone: green}
        - set: {id: psa, label: "docker ps -a: listed", tone: green}
    - say: "`docker stop` asks the program to shut down. The container is now *exited* (stopped). **It still exists**, with all its files, but only `docker ps -a` shows it."
      ask:
        question: "The next command is `docker stop`. What will it do to the container?"
        options:
          - text: "Delete it, files included"
          - text: "End its program; the container itself stays, with its files"
            correct: true
          - text: "Freeze its program, to continue later"
      do:
        - send: {from: you, to: eng, label: stop}
        - set: {id: ctr, state: stopped, sub: exited · files kept}
        - set: {id: ps, label: "docker ps: not listed", tone: slate}
    - say: "`docker start` wakes the *same* container up again: same name, same settings, same files."
      do:
        - send: {from: you, to: eng, label: start}
        - set: {id: ctr, state: running, sub: its files + its program}
        - set: {id: ps, label: "docker ps: listed", tone: green}
    - say: "`docker rm` deletes a container for good. Whatever it had written inside itself is gone. (A running container must be stopped first, or removed with `-f`.)"
      do:
        - send: {from: you, to: eng, label: rm}
        - hide: [ctr]
        - set: {id: ps, label: "docker ps: not listed", tone: slate}
        - set: {id: psa, label: "docker ps -a: not listed", tone: slate}
    - say: "The image is untouched by all of this, so a fresh container is always one `docker run` away."
lab:
  intro: "You will use the two web servers from the previous lesson. If they are missing, the lab starts them for you."
  setup: |
    docker run -d --name web1 nginx >/dev/null 2>&1 || docker start web1 >/dev/null 2>&1 || true
    docker run -d --name web2 nginx >/dev/null 2>&1 || docker start web2 >/dev/null 2>&1 || true
  steps:
    - do: "See what `web1` has printed since it started."
      command: docker logs web1
      expect:
        cmd: '^docker (container )?logs\b.*\bweb1\b'
      note: "These are nginx's start-up messages. Docker keeps everything a container's main program prints, so you can read it later, even after the container has stopped."
    - do: "Stop `web1`."
      command: docker stop web1
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' web1 2>/dev/null)" = exited ]
      note: "Watch its card in the picture turn grey: stopped, but still there."
    - do: "List all containers and find `web1`."
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "`web1` is `Exited`, `web2` is still `Up`."
    - do: "Start `web1` again. This is the same container waking up, not a new one."
      command: docker start web1
      expect:
        cmd: '^docker (container )?start\b.*\bweb1\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' web1 2>/dev/null)" = true ]
    - do: "Remove `web2` while it is running. Plain `docker rm web2` would refuse, so add `-f` (force)."
      predict:
        question: "You are about to remove the container `web2`. What happens to the `nginx` image it came from?"
        options:
          - text: "It is removed too"
          - text: "Nothing: the image stays"
            correct: true
          - text: "It stays only as long as `web1` exists"
        explain: "Removing a container deletes that container and its own writable layer. Images are separate objects: `docker rmi` removes those."
      command: docker rm -f web2
      expect:
        test: |
          ! docker inspect web2 >/dev/null 2>&1
      note: "`-f` kills the container, then deletes it. Handy, but abrupt: the program gets no chance to shut down cleanly."
    - do: "Your turn, without a hint: remove `web1` too. Do it the polite way, in two commands: stop it, then remove it."
      solution: |
        docker stop web1
        docker rm web1
      expect:
        test: |
          ! docker inspect web1 >/dev/null 2>&1
      note: "Both containers are gone. The `nginx` image is still here: run `docker images` to check."
---
A container is not simply "on" or "off". It moves through a few states, and knowing them removes a lot of mystery.

## The states

| State | Meaning | Listed by |
| --- | --- | --- |
| **running** | Its main program is alive | `docker ps` |
| **exited** | The program ended or was stopped. The container still exists, files included | `docker ps -a` |
| *(removed)* | Deleted. Gone for good | nothing |

> **Key idea:** a container lives exactly as long as its **main program**. When that program ends, whether by finishing, crashing or being stopped, the container stops.

That is why `hello-world` stopped immediately (its program printed a message and ended), while `nginx` keeps running (a web server waits for visitors forever).

## The commands

```bash
docker stop web1     # ask the program to shut down
docker start web1    # wake the same container up again
docker restart web1  # stop, then start
docker rm web1       # delete a stopped container
docker rm -f web1    # delete it even if it is running
```

`docker stop` is polite: it sends the program a "please finish" signal and waits up to 10 seconds. Only if the program ignores it does Docker force it to end. Its impatient cousin `docker kill` skips the waiting and ends the program at once.

## Reading the output: `docker logs`

A container running in the background (`-d`) prints nothing in your terminal. Its output is not lost: Docker records it.

```bash
docker logs web1       # everything printed so far
docker logs -f web1    # ...and keep following (Ctrl+C to stop watching)
```

When a container stops unexpectedly, `docker logs` is the first place to look. It works on stopped containers too.

## What is lost when you remove a container?

Everything the container wrote **inside itself**. The image is never modified, so a new container always starts clean. (Level 5 shows how to keep data safe in *volumes*.)

> **Remember:** `stop` keeps the container; `rm` deletes it. Stopped containers pile up quietly, so check `docker ps -a` from time to time.

Finish the lab, then take the **exam** to unlock Level 2.

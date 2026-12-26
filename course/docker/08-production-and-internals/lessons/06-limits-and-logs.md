---
title: "Protect the host: limits, logs and clean-up"
scene:
  title: A memory limit at work
  grid: [24, 14]
  boxes:
    - {id: host, label: "One host, shared by all containers", at: [0, 0.5], size: [24, 13]}
  nodes:
    - {id: ctr, kind: container, label: greedy, sub: no limit, at: [2, 2.5], size: [7, 4]}
    - {id: mem, kind: memory, label: memory used, sub: 5 MB, at: [2, 8.5], size: [7, 3.5]}
    - {id: krn, kind: kernel, label: Kernel, sub: OOM killer, at: [11, 5], size: [5, 4]}
    - {id: oth, kind: container, label: other apps, at: [18, 2.5], size: [5, 4], state: running}
    - {id: busy, kind: container, label: busy, sub: "--cpus 0.5", at: [18, 8.5], size: [5, 3.5], hidden: true}
  links:
    - {from: krn, to: ctr}
  steps:
    - say: "All containers share the memory, the processors and the disk of one host. Without limits, a single greedy container can take everything, and the others suffer."
      do:
        - set: {id: ctr, state: running}
        - pulse: [ctr, oth]
    - say: "`--memory 32m` draws a line: the processes of this container may use 32 MB together, and not more."
      do:
        - set: {id: ctr, sub: "limit: 32 MB", tone: blue}
    - say: "The program keeps asking for more memory."
      do:
        - set: {id: mem, sub: 31 MB, tone: amber}
        - pulse: [mem]
    - say: "At the limit, the kernel's **OOM killer** ends the process with SIGKILL. The container stops with exit code 137, and `OOMKilled` is `true`."
      do:
        - send: {from: krn, to: ctr, label: SIGKILL, tone: red}
        - set: {id: mem, sub: "32 MB: the limit", tone: red}
        - set: {id: ctr, state: error, sub: exit code 137}
    - say: "CPU works differently. With `--cpus 0.5`, a busy container is only **slowed down** to half a processor. It is never killed for using too much CPU."
      do:
        - show: [busy]
        - set: {id: busy, state: running}
    - say: "The other containers on the host noticed nothing. That is what limits are for."
      do:
        - set: {id: oth, state: ok}
        - pulse: [oth]
lab:
  intro: "You will let the kernel kill a greedy container, slow down a busy one, and start one with production settings."
  setup: |
    docker rm -f greedy busy capped >/dev/null 2>&1 || true
  steps:
    - do: "`tail /dev/zero` is a classic way to eat memory: it reads an endless stream and keeps all of it. Run it with a limit of 32 MB. There is no `-d`, so you get your prompt back when the container ends."
      command: docker run --name greedy --memory 32m alpine:3.20 tail /dev/zero
      expect:
        anyExit: true
        test: |
          [ "$(docker inspect -f '{{.State.OOMKilled}}' greedy 2>/dev/null)" = true ]
      note: "After a moment the container ended by itself. Nobody stopped it."
    - do: "Find out how it ended: print its exit code and whether the kernel's OOM killer was involved."
      command: docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' greedy
      expect:
        cmd: '^docker (container )?inspect\b.*OOMKilled.*\bgreedy\b'
      note: "`137 true`. 137 is 128 + 9, a SIGKILL, and `OOMKilled` tells you who sent it: the kernel, because the container went over its memory limit."
    - do: "The engine wrote down that moment. Ask it for the `oom` events of the last 30 minutes; `--until 0s` makes the command stop at \"now\" instead of waiting for new events."
      command: docker events --since 30m --until 0s --filter event=oom
      expect:
        cmd: '^docker (system )?events\b.*\boom\b'
      note: "One line: `container oom …`, with `name=greedy` at the end. Without `--filter` you would also see `create`, `start` and `die` for every container."
    - do: "Now a container that only burns CPU, with an endless empty loop. Give it half a processor, 64 MB of memory and at most 20 processes."
      command: docker run -d --name busy --cpus 0.5 --memory 64m --pids-limit 20 alpine:3.20 sh -c 'while true; do :; done'
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' busy 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.HostConfig.NanoCpus}}' busy)" = 500000000 ]
    - do: "Look at what it uses. `--no-stream` prints one snapshot instead of a live table."
      command: docker stats --no-stream busy
      expect:
        cmd: '^docker (container )?stats\b.*\bbusy\b'
      note: "`CPU %` stays near 50, however hard the loop tries: the container is throttled, not killed. `MEM USAGE / LIMIT` ends in `/ 64MiB`, and `PIDS` counts its processes."
    - do: "Test the process limit: try to start 30 background processes inside the container."
      command: docker exec busy sh -c 'for i in $(seq 30); do sleep 60 & done'
      expect:
        cmd: '^docker (container )?exec\b.*\bbusy\b.*\bsleep\b'
        anyExit: true
      note: "`can't fork: Resource temporarily unavailable`: at 20 processes the kernel refused to start more. A program that multiplies without end can no longer take the host down."
    - do: "Your turn. Start a container named `capped` from `nginx:1.27-alpine` in the background, with at most 128 MB of memory and 1 CPU, and with logs limited to 3 files of 5 MB each."
      solution: |
        docker rm -f capped >/dev/null 2>&1 || true
        docker run -d --name capped --memory 128m --cpus 1 --log-opt max-size=5m --log-opt max-file=3 nginx:1.27-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' capped 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.HostConfig.Memory}}' capped)" = 134217728 ]
          [ "$(docker inspect -f '{{.HostConfig.NanoCpus}}' capped)" = 1000000000 ]
          docker inspect -f '{{index .HostConfig.LogConfig.Config "max-size"}}' capped | grep -qiE '^5mb?$'
          [ "$(docker inspect -f '{{index .HostConfig.LogConfig.Config "max-file"}}' capped)" = 3 ]
      note: "This container can never use more than 128 MB of memory, one processor and 15 MB of log files, whatever happens inside it. When a log file is full, Docker renames it to `…-json.log.1` and starts a new one. Clean up with `docker rm -f greedy busy capped`."
---
All containers on a machine share its memory, its processors and its disk. By default, each of them may take as much as it wants. One app that leaks memory, or one that logs too much, can bring down everything else on the host. In production you set limits.

## Memory, CPU, processes

| Option | Limits | At the limit |
| --- | --- | --- |
| `--memory 256m` | memory | the kernel kills a process in the container |
| `--cpus 1.5` | CPU time, counted in processors | the container is slowed down (*throttled*), never killed |
| `--pids-limit 100` | the number of processes | starting one more process fails |

When a container needs more memory than its limit, the kernel's **OOM killer** (OOM: out of memory) ends one of its processes with SIGKILL. If that is the main process, the container stops with exit code 137. To tell this from any other kill, ask:

```bash
docker inspect -f '{{.State.OOMKilled}}' api     # true
```

`docker stats` (Level 2) shows the use next to the limit, for example `12MiB / 256MiB`. `docker update --cpus 2 api` changes a limit of an existing container; for memory, give `--memory` and `--memory-swap` together.

## Logs can fill a disk

Everything a container prints is stored by the `json-file` logging driver, in a file on the host. That file has **no size limit**. Give it one:

```bash
docker run -d --log-opt max-size=10m --log-opt max-file=3 nginx
```

Docker now keeps at most 3 files of 10 MB each and deletes the oldest. The same two settings can be made the default for all new containers in the engine's configuration file, `/etc/docker/daemon.json`.

## What happened? `docker events`

The engine reports everything it does: `create`, `start`, `die`, `oom`, `health_status` and more.

```bash
docker events --since 30m --until 0s --filter event=oom
```

`--since` reaches back in time. Without `--until`, the command keeps waiting for new events until you press Ctrl+C.

## Keeping the disk clean

`docker system df` (Level 3) shows how much space images, containers, volumes and the build cache take. The `prune` commands free it:

| Command | Removes |
| --- | --- |
| `docker container prune` | all stopped containers |
| `docker image prune` | dangling images; with `-a`, every image no container uses |
| `docker builder prune` | unused build cache |
| `docker system prune` | all of the above, and unused networks |

> **Warning:** pruning cannot be undone. `docker system prune -a --volumes` also removes every image that no container uses, and every unused anonymous volume with the data in it. Read the list it prints before you answer `y`.

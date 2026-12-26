---
title: "Stopping well: signals, PID 1 and exit codes"
scene:
  title: Why docker stop sometimes takes 10 seconds
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container, at: [13.5, 0.5], size: [10.5, 13]}
  nodes:
    - {id: you, kind: terminal, label: docker stop, at: [0, 5], size: [5, 4]}
    - {id: eng, kind: engine, label: Docker engine, at: [6.5, 5], size: [5.5, 4]}
    - {id: p1, kind: process, label: "PID 1: a shell", sub: started the worker, at: [15, 2.5], size: [7.5, 3.5]}
    - {id: app, kind: app, label: worker, sub: child of the shell, at: [15, 8.5], size: [7.5, 3.5]}
    - {id: timer, kind: clock, label: 10 seconds, at: [6.5, 10.5], size: [5.5, 2.5], hidden: true}
  links:
    - {from: you, to: eng}
    - {from: eng, to: p1}
    - {from: p1, to: app}
  steps:
    - say: "`docker stop` asks the engine to end the container. The engine sends the signal **SIGTERM** to process number 1 of the container."
      do:
        - send: {from: you, to: eng, label: stop}
        - send: {from: eng, to: p1, label: SIGTERM, tone: amber}
    - say: "Here PID 1 is a shell that started the real program. A shell does not pass signals on, and PID 1 ignores a signal it has no handler for. The worker hears nothing."
      do:
        - set: {id: p1, tone: amber}
        - pulse: [p1]
    - say: "The engine waits. 10 seconds go by."
      do:
        - show: [timer]
        - pulse: [timer]
    - say: "Then it sends **SIGKILL**. Nothing can ignore that one: every process in the container dies at once, in the middle of its work. Exit code 137."
      do:
        - send: {from: eng, to: p1, label: SIGKILL, tone: red}
        - set: {id: p1, state: error, tone: red}
        - set: {id: app, state: error, tone: red}
    - say: "With the exec form, or `exec` at the end of a start script, your program is PID 1 itself. SIGTERM reaches it directly."
      do:
        - hide: [timer, app]
        - set: {id: p1, kind: app, label: "PID 1: worker", sub: handles SIGTERM, tone: blue, state: running}
        - send: {from: eng, to: p1, label: SIGTERM, tone: amber}
    - say: "It finishes its work and exits by itself with code 0, long before the 10 seconds are over. That is a graceful shutdown."
      do:
        - set: {id: p1, sub: exit code 0, tone: green, state: ok}
lab:
  intro: "You will build a worker that knows how to shut down, hide it behind a shell, watch `docker stop` fail to reach it, and then fix the image."
  setup: |
    docker rm -f w1 w2 >/dev/null 2>&1 || true
  steps:
    - do: "A pretend worker. The `trap` line is how a shell script handles a signal: when SIGTERM (`TERM`) arrives, it prints a goodbye and ends with exit code 0. Create the file."
      file:
        path: worker/worker.sh
        content: |
          #!/bin/sh
          # A pretend worker. It handles SIGTERM: it says goodbye and ends with code 0.
          trap 'echo "SIGTERM received: finishing my work, goodbye"; exit 0' TERM
          echo "worker started"
          while true; do sleep 1; done
      solution: |
        mkdir -p ~/worker
        cat > ~/worker/worker.sh <<'EOF'
        #!/bin/sh
        # A pretend worker. It handles SIGTERM: it says goodbye and ends with code 0.
        trap 'echo "SIGTERM received: finishing my work, goodbye"; exit 0' TERM
        echo "worker started"
        while true; do sleep 1; done
        EOF
      expect:
        test: |
          grep -q 'trap' ~/worker/worker.sh
    - do: "Someone wanted the worker's output in a file as well, and wrote the `CMD` in **shell form**, with a pipe to `tee` (a program that copies what it reads to a file and to the screen). Create this Dockerfile and build it."
      file:
        path: worker/Dockerfile
        content: |
          FROM alpine:3.20
          COPY worker.sh /worker.sh
          CMD sh /worker.sh | tee /tmp/worker.log
      command: docker build -t worker:shell ~/worker
      solution: |
        mkdir -p ~/worker
        cat > ~/worker/Dockerfile <<'EOF'
        FROM alpine:3.20
        COPY worker.sh /worker.sh
        CMD sh /worker.sh | tee /tmp/worker.log
        EOF
        docker build -t worker:shell ~/worker
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bworker:shell\b'
        test: |
          docker image inspect -f '{{json .Config.Cmd}}' worker:shell 2>/dev/null | grep -q 'tee'
      note: "The builder printed a warning, `JSONArgsRecommended`: it knows that the shell form causes trouble with signals. You are about to see that trouble."
    - do: "Start the worker."
      command: docker run -d --name w1 worker:shell
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' w1 2>/dev/null)" = true ]
    - do: "List the processes of the container (Level 2), and read the `CMD` column."
      command: docker top w1
      expect:
        cmd: '^docker (container )?(top\b.*\bw1\b|exec\b.*\bw1\b.*\bps\b)'
      note: "Find the line `/bin/sh -c sh /worker.sh | tee /tmp/worker.log`. That shell is PID 1 of the container, and its `PID` is the `PPID` (the parent) of the other lines. The worker, `sh /worker.sh`, is only a child."
    - do: "Stop the container, and measure how long that takes: `time` in front of a command prints its duration (the `real` line)."
      command: time docker stop w1
      expect:
        cmd: '^(time )?docker (container )?stop\b.*\bw1\b'
        test: |
          [ "$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' w1 2>/dev/null)" = "exited 137" ]
      note: "About 10 seconds. `docker ps -a` shows `Exited (137)`, and `docker logs w1` has no goodbye. The SIGTERM went to the shell, which ignored it. The worker never heard it and was killed in the middle of its work."
    - do: "The fix is the **exec form**: no shell and no pipe, so the worker is PID 1 itself. (Its output is in `docker logs` anyway.) Replace the Dockerfile and build under a new tag."
      file:
        path: worker/Dockerfile
        content: |
          FROM alpine:3.20
          COPY worker.sh /worker.sh
          CMD ["sh", "/worker.sh"]
      command: docker build -t worker:exec ~/worker
      solution: |
        cat > ~/worker/Dockerfile <<'EOF'
        FROM alpine:3.20
        COPY worker.sh /worker.sh
        CMD ["sh", "/worker.sh"]
        EOF
        docker build -t worker:exec ~/worker
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bworker:exec\b'
        test: |
          docker image inspect -f '{{json .Config.Cmd}}' worker:exec 2>/dev/null | grep -q '"sh","/worker.sh"'
    - do: "Your turn. Start a container named `w2` from `worker:exec`, give it a second, then stop it. Measure the time, and compare the exit code and the logs with `w1`."
      solution: |
        docker rm -f w2 >/dev/null 2>&1 || true
        docker run -d --name w2 worker:exec
        sleep 2
        time docker stop w2
      expect:
        test: |
          docker inspect -f '{{.Config.Image}}' w2 2>/dev/null | grep -q '^worker:exec$'
          [ "$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' w2 2>/dev/null)" = "exited 0" ]
          docker logs w2 2>&1 | grep -q 'goodbye'
      note: "A second or so instead of ten, the goodbye in `docker logs w2`, and `Exited (0)`. For a program without any handler, try the other fix: `docker run -d --init --name napper alpine:3.20 sleep 3600`, then `time docker stop napper`. It stops at once, with exit code 143."
---
In Level 1 you learned that `docker stop` is polite: it asks, waits up to 10 seconds, then forces. Now look at what "asks" means, because many containers never hear the question.

## Signals

A **signal** is a short message that the kernel delivers to a process.

- **SIGTERM** means "please finish". A program can contain a **handler** for it: code that runs when the signal arrives, saves the work, closes connections and exits. That is a **graceful shutdown**.
- **SIGKILL** cannot be caught. The kernel ends the process at once, in the middle of whatever it was doing.

`docker stop` sends SIGTERM to the container's main process, and SIGKILL 10 seconds later if the process is still there.

## PID 1 is special

Inside a container, the main process has the process number 1. The kernel protects PID 1: a signal for which the program has no handler is simply **ignored**. So a program that was never written to handle SIGTERM does not stop:

```bash
docker run -d --name slow alpine:3.20 sleep 3600
time docker stop slow     # about 10 seconds, then exit code 137
```

There are two fixes, for two different causes.

- **The app handles SIGTERM, but something stands in front of it.** With the shell form (`CMD python app.py`) or with a start script, PID 1 may be a shell, and a shell does not pass signals on to the program it started. Use the exec form, `CMD ["python", "app.py"]`. In a start script, write `exec` in front of the last command: the app then *replaces* the shell and becomes PID 1.
- **The app has no handler at all.** Start the container with `--init`. Docker then runs a tiny program as PID 1 that forwards signals to your app and cleans up after finished child processes. Now `sleep` stops at once, with exit code 143.

Two smaller settings: `STOPSIGNAL SIGQUIT` in a Dockerfile makes `docker stop` send a different signal (the `nginx` image does that), and `docker stop -t 30` waits 30 seconds instead of 10.

## Exit codes tell the story

| Code | Meaning |
| --- | --- |
| `0` | ended normally |
| `1` and other small numbers | the app reported an error |
| `125` | `docker run` itself failed: wrong option, missing image |
| `126` | the command exists but cannot be executed |
| `127` | the command was not found |
| `137` | killed by SIGKILL (128 + 9) |
| `139` | crashed: it touched memory that is not its own, SIGSEGV (128 + 11) |
| `143` | ended by SIGTERM (128 + 15) |

> **Key idea:** a code above 128 means "ended by a signal". Subtract 128 to get the number of the signal.

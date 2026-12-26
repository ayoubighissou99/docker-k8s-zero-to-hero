---
title: Start in the right order
scene:
  title: Started is not the same as ready
  grid: [24, 16]
  boxes:
    - {id: proj, label: "Project: orders", at: [15, 0], size: [9, 16]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: in ~/orders, at: [0, 1.5], size: [5, 3]}
    - {id: file, kind: file, label: compose.yaml, sub: in ~/orders, at: [0, 10.5], size: [6.5, 3.5]}
    - {id: eng, kind: engine, label: Docker engine, at: [8.5, 6], size: [5, 4]}
    - {id: queue, kind: container, label: queue, sub: still loading, at: [16, 2], size: [7, 3], hidden: true}
    - {id: hc, kind: check, label: "health: starting", at: [16, 6.5], size: [7, 2], tone: amber, hidden: true}
    - {id: worker, kind: container, label: worker, sub: needs queue, at: [16, 11], size: [7, 3], hidden: true}
  links:
    - {from: you, to: eng}
    - {from: file, to: eng, dashed: true}
  steps:
    - say: "`docker compose up -d` starts `queue` and, a moment later, `worker`. With a plain `depends_on`, that is all the waiting there is: `queue` only has to be *started*."
      do:
        - send: {from: you, to: eng, label: up -d}
        - show: [queue]
        - set: {id: queue, state: pending}
        - show: [worker]
        - set: {id: worker, state: running}
    - say: "But `queue` needs a few more seconds before it accepts connections. `worker` knocks too early, gets *connection refused*, and gives up."
      do:
        - send: {from: worker, to: queue, label: anyone there?, tone: red}
        - set: {id: worker, state: error, sub: exited (1)}
    - say: "A **healthcheck** removes the blind spot. Every few seconds Docker runs a small command inside the container, here `redis-cli ping`. As long as it fails, the health status is `starting`."
      do:
        - hide: [worker]
        - show: [hc]
        - send: {from: eng, to: queue, label: redis-cli ping}
        - pulse: [hc]
    - say: "The first time the command succeeds, the container is reported as `healthy`."
      do:
        - send: {from: eng, to: queue, label: redis-cli ping}
        - set: {id: queue, state: running, sub: ready}
        - set: {id: hc, label: "health: healthy", tone: green}
    - say: "With `condition: service_healthy`, Compose holds `worker` back until that moment, and only then starts it."
      do:
        - set: {id: worker, state: pending, sub: needs queue}
        - show: [worker]
        - send: {from: eng, to: worker, label: start}
        - set: {id: worker, state: running}
    - say: "`worker` connects at the first attempt. The start-up order now follows *ready*, not just *started*."
      do:
        - send: {from: worker, to: queue, label: connect, tone: green}
        - set: {id: worker, sub: connected}
lab:
  intro: "Two services: `queue` is a Redis server that is deliberately slow to start, and `worker` is a program that connects to it at start-up and waits for orders."
  setup: |
    docker compose -p orders down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf ~/orders
  steps:
    - do: "Create the project and start it. `queue` sleeps 8 seconds before it starts Redis, to imitate a database that needs time to load its data. `worker` has a plain `depends_on`."
      file:
        path: orders/compose.yaml
        content: |
          services:
            queue:
              image: redis:7-alpine
              command: sh -c "sleep 8 && exec redis-server"

            worker:
              image: redis:7-alpine
              command: redis-cli -h queue subscribe orders
              depends_on:
                - queue
      command: cd ~/orders && docker compose up -d
      solution: |
        mkdir -p ~/orders
        cat > ~/orders/compose.yaml <<'EOF'
        services:
          queue:
            image: redis:7-alpine
            command: sh -c "sleep 8 && exec redis-server"

          worker:
            image: redis:7-alpine
            command: redis-cli -h queue subscribe orders
            depends_on:
              - queue
        EOF
        cd ~/orders && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' orders-queue-1 2>/dev/null)" = true ]
          docker inspect orders-worker-1 >/dev/null 2>&1
      note: "Compose reports both containers as `Started`, `queue` first. Everything looks fine."
    - do: "List the containers of the project, **including stopped ones** (`-a`)."
      command: cd ~/orders && docker compose ps -a
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bps\b.*(-[a-z]*a[a-z]*|--all)\b'
      note: "`worker` shows `Exited (1)`: it started, and stopped with an error straight away. Plain `docker compose ps` would not even list it."
    - do: "Find out why: read the logs of `worker`."
      command: cd ~/orders && docker compose logs worker
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\blogs\b.*\bworker\b'
      note: "`Could not connect to Redis at queue:6379: Connection refused`. The container `queue` existed, but Redis inside it was not running yet. `depends_on` alone waited for *started*, not for *ready*."
    - do: "Replace the file with this version. `queue` gets a **healthcheck**, and `worker` now waits for `condition: service_healthy`. Then run `up` again: Compose applies the changes."
      file:
        path: orders/compose.yaml
        content: |
          services:
            queue:
              image: redis:7-alpine
              command: sh -c "sleep 8 && exec redis-server"
              healthcheck:
                test: ["CMD", "redis-cli", "ping"]
                interval: 2s
                timeout: 2s
                retries: 10

            worker:
              image: redis:7-alpine
              command: redis-cli -h queue subscribe orders
              depends_on:
                queue:
                  condition: service_healthy
      command: cd ~/orders && docker compose up -d
      solution: |
        mkdir -p ~/orders
        cat > ~/orders/compose.yaml <<'EOF'
        services:
          queue:
            image: redis:7-alpine
            command: sh -c "sleep 8 && exec redis-server"
            healthcheck:
              test: ["CMD", "redis-cli", "ping"]
              interval: 2s
              timeout: 2s
              retries: 10

          worker:
            image: redis:7-alpine
            command: redis-cli -h queue subscribe orders
            depends_on:
              queue:
                condition: service_healthy
        EOF
        cd ~/orders && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Health.Status}}' orders-queue-1 2>/dev/null)" = healthy ]
          [ "$(docker inspect -f '{{.State.Running}}' orders-worker-1 2>/dev/null)" = true ]
      wait: 30
      note: "This time the command took several seconds, and you could watch it: `queue` went from `Waiting` to `Healthy`, and only then was `worker` started."
    - do: "Look at the project again."
      command: cd ~/orders && docker compose ps
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bps\b'
      note: "Both services are `Up`, and `queue` is marked `(healthy)`. If you like, send the worker an order with `docker compose exec queue redis-cli publish orders pizza`, then read `docker compose logs worker`."
    - do: "Your turn: the shop needs a second program that depends on the queue. Open `~/orders/compose.yaml` with the **Files** button and add a service named `printer`: image `redis:7-alpine`, command `redis-cli -h queue subscribe receipts`. Like `worker`, it must wait until `queue` is healthy. Then apply the change."
      solution: |
        cat > ~/orders/compose.yaml <<'EOF'
        services:
          queue:
            image: redis:7-alpine
            command: sh -c "sleep 8 && exec redis-server"
            healthcheck:
              test: ["CMD", "redis-cli", "ping"]
              interval: 2s
              timeout: 2s
              retries: 10

          worker:
            image: redis:7-alpine
            command: redis-cli -h queue subscribe orders
            depends_on:
              queue:
                condition: service_healthy

          printer:
            image: redis:7-alpine
            command: redis-cli -h queue subscribe receipts
            depends_on:
              queue:
                condition: service_healthy
        EOF
        cd ~/orders && docker compose up -d
      expect:
        test: |
          docker compose -f ~/orders/compose.yaml config --format json | jq -e '.services.printer.depends_on.queue.condition == "service_healthy"' >/dev/null
          [ "$(docker inspect -f '{{.State.Running}}' orders-printer-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' orders-worker-1 2>/dev/null)" = true ]
      wait: 30
      note: "`up -d` left `queue` and `worker` alone and only created `printer`. It started at once, because `queue` was already healthy. When you are done, remove the project with `cd ~/orders && docker compose down -v`. That takes about ten seconds: `redis-cli` ignores the polite stop signal, so Docker waits before it forces the containers to end (Level 1)."
---
`docker compose up` starts all services at almost the same moment. Often that is fine. But some programs need another service to be **ready** before they start: a worker that connects to its database at start-up, and gives up if nobody answers.

## `depends_on`: the order

```yaml
services:
  worker:
    image: redis:7-alpine
    command: redis-cli -h queue subscribe orders
    depends_on:
      - queue
```

(`command:` replaces the default command of the image, like the words after the image name in `docker run`.)

With `depends_on`, Compose starts `queue` first, then `worker`. But *started* is not *ready*. A container counts as started the instant its main program is launched. A database may then need several seconds before it accepts connections, and Compose cannot see that from the outside.

## `healthcheck`: a way to ask "are you ready?"

A **healthcheck** is a command that Docker runs *inside* the container, again and again. If the command succeeds (exit code 0), the container is healthy.

```yaml
  queue:
    image: redis:7-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 2s
      timeout: 2s
      retries: 10
```

| Key | Meaning |
| --- | --- |
| `test` | The command to run. `["CMD", "redis-cli", "ping"]` runs `redis-cli ping`. |
| `interval` | The pause between two checks. |
| `timeout` | A check that takes longer than this counts as failed. |
| `retries` | After this many failures in a row, the container is `unhealthy`. |
| `start_period` | Time after the start during which failures are not counted. |

The health status begins as `starting`, then becomes `healthy` or `unhealthy`. `docker compose ps` shows it.

## `condition: service_healthy`: wait for it

`depends_on` has a longer form that states *what* to wait for:

```yaml
    depends_on:
      queue:
        condition: service_healthy
```

Now `up` starts `queue`, waits until it is healthy, and only then starts `worker`. If `queue` turns `unhealthy` instead, `up` stops with an error and does not start `worker` at all.

> **Common mistake:** setting `retries` too low for a slow service. The checks fail while it is still loading, it is declared `unhealthy`, and everything that depends on it never starts. Give slow services more `retries` or a `start_period`.

A healthcheck only reports; it does not repair anything. Level 8 comes back to healthchecks.

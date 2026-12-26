---
title: "Health checks: running is not the same as working"
scene:
  title: What Docker knows about a broken app
  grid: [24, 14]
  nodes:
    - {id: eng, kind: engine, label: Docker engine, at: [0, 4], size: [6, 5]}
    - {id: ctr, kind: container, label: web, sub: "process: alive", at: [9.5, 4], size: [7, 5]}
    - {id: rp, kind: controller, label: restart policy, sub: waits for an exit, at: [18.5, 4], size: [5.5, 5]}
    - {id: hs, kind: note, label: "health: starting", at: [8.5, 10.5], size: [9, 1.5]}
  links:
    - {from: eng, to: ctr}
    - {from: ctr, to: rp, dashed: true}
  steps:
    - say: "The container starts. Its main process is alive, so `docker ps` says `Up`. Whether the app *works* is not known yet: the health state is `starting`."
      do:
        - set: {id: ctr, state: running}
        - pulse: [hs]
    - say: "Every `interval`, the engine runs the `HEALTHCHECK` command inside the container. It ends with exit code 0, so the state becomes `healthy`."
      do:
        - send: {from: eng, to: ctr, label: wget …}
        - send: {from: ctr, to: eng, label: exit 0, tone: green}
        - set: {id: hs, label: "health: healthy", tone: green}
    - say: "Now the app breaks, but its process stays alive. The next check fails."
      do:
        - set: {id: ctr, sub: "app: broken", tone: amber}
        - send: {from: eng, to: ctr, label: wget …}
        - send: {from: ctr, to: eng, label: exit 1, tone: red}
    - say: "After `retries` failures in a row, the state is `unhealthy`."
      do:
        - send: {from: eng, to: ctr, label: wget …}
        - send: {from: ctr, to: eng, label: exit 1, tone: red}
        - set: {id: hs, label: "health: unhealthy", tone: red}
        - set: {id: ctr, state: error}
    - say: "And Docker? It only reports. A restart policy waits for the main process to **exit**, and that process never did. Nothing is restarted."
      do:
        - pulse: [rp]
    - say: "Something else must act on the state: Compose with `condition: service_healthy`, an orchestrator such as Kubernetes, or your monitoring."
      do:
        - focus: [ctr, hs]
lab:
  intro: "You will give a web server a health check, break the server without stopping it, and watch what Docker does about it."
  setup: |
    docker rm -f hc hc2 >/dev/null 2>&1 || true
  steps:
    - do: "Add a health check to the `nginx` image: every 3 seconds, fetch the home page from inside the container. Two failures in a row mean `unhealthy`. Create this Dockerfile and build it."
      file:
        path: health/Dockerfile
        content: |
          FROM nginx:1.27-alpine
          HEALTHCHECK --interval=3s --timeout=2s --retries=2 \
            CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
      command: docker build -t web:health ~/health
      solution: |
        mkdir -p ~/health
        cat > ~/health/Dockerfile <<'EOF'
        FROM nginx:1.27-alpine
        HEALTHCHECK --interval=3s --timeout=2s --retries=2 \
          CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
        EOF
        docker build -t web:health ~/health
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bweb:health\b'
        test: |
          docker image inspect -f '{{json .Config.Healthcheck}}' web:health 2>/dev/null | grep -q 'wget'
      note: "`wget -q -O /dev/null` downloads the page quietly and throws it away: only its exit code matters. `127.0.0.1` is the container itself."
    - do: "Start a container from it. Give it the strongest restart policy, `--restart always` (Level 2), to see later whether that policy cares about health."
      command: docker run -d --name hc --restart always web:health
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' hc 2>/dev/null)" = true ]
    - do: "List the containers and read the `STATUS` column of `hc`. Repeat the command after a few seconds, until the status ends in `(healthy)`."
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))\b'
        test: |
          [ "$(docker inspect -f '{{.State.Health.Status}}' hc 2>/dev/null)" = healthy ]
      wait: 30
      note: "First `(health: starting)`, then, after the first successful check, `(healthy)`."
    - do: "Break the app **without** stopping its process: delete the home page. nginx keeps running, but now answers with an error."
      command: docker exec hc rm /usr/share/nginx/html/index.html
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' hc 2>/dev/null)" = true ]
          ! docker exec hc test -f /usr/share/nginx/html/index.html
    - do: "Ask for the health state alone. Two checks must fail, which takes about six seconds: repeat the command until it says `unhealthy`."
      command: docker inspect -f '{{.State.Health.Status}}' hc
      expect:
        cmd: '^docker (container )?inspect\b.*Health.*\bhc\b'
        test: |
          [ "$(docker inspect -f '{{.State.Health.Status}}' hc 2>/dev/null)" = unhealthy ]
      wait: 40
      note: "To see why, read the record of the last checks: `docker inspect -f '{{json .State.Health}}' hc | jq` (`jq` only makes the JSON readable). Each entry has the exit code and the output of one check, here `wget: server returned error: HTTP/1.1 403 Forbidden`."
    - do: "So what did Docker do about it? Print the container's state, its health, and how often it was restarted."
      command: docker inspect -f '{{.State.Status}} {{.State.Health.Status}} restarts={{.RestartCount}}' hc
      expect:
        cmd: '^docker (container )?inspect\b.*RestartCount.*\bhc\b'
      note: "`running unhealthy restarts=0`. In spite of `--restart always`, Docker did not restart anything: the main process never exited. `docker ps` shows `Up … (unhealthy)`."
    - do: "Your turn. Start a second container named `hc2` from the plain `nginx:1.27-alpine` image, which has no health check, and give it one on the command line: the same `wget` command, every 3 seconds. The lesson lists the options."
      solution: |
        docker rm -f hc2 >/dev/null 2>&1 || true
        docker run -d --name hc2 --health-cmd 'wget -q -O /dev/null http://127.0.0.1/ || exit 1' --health-interval 3s nginx:1.27-alpine
      expect:
        test: |
          docker inspect -f '{{.Config.Image}}' hc2 2>/dev/null | grep -q '^nginx:1.27-alpine$'
          [ "$(docker inspect -f '{{.State.Health.Status}}' hc2 2>/dev/null)" = healthy ]
      wait: 40
      note: "`hc2` reports `healthy` although its image knows nothing about health checks. When you have looked, remove both: `docker rm -f hc hc2`."
---
`docker ps` says `Up` as long as the main process of a container exists. That tells you the program is **running**. It does not tell you the program is **working**: a web server can be alive and answer every request with an error, and an app can hang in a loop for ever.

## Let Docker ask the app

A **health check** is a command that Docker runs inside the container, again and again. Exit code 0 means healthy, exit code 1 means unhealthy. You met the idea in Compose (Level 7). In a Dockerfile it is the `HEALTHCHECK` instruction, and every container made from the image is checked:

```dockerfile
FROM nginx:1.27-alpine
HEALTHCHECK --interval=3s --timeout=2s --retries=2 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
```

Here `wget` fetches the home page from inside the container. If that fails, `|| exit 1` reports the failure. The `\` only continues the line.

| Option | Meaning | Default |
| --- | --- | --- |
| `--interval` | time between two checks | 30s |
| `--timeout` | a check that takes longer counts as failed | 30s |
| `--retries` | failures in a row before the state is `unhealthy` | 3 |
| `--start-period` | time after the start in which failures do not count | 0s |

For an image without a health check, `docker run` has the same settings: `--health-cmd`, `--health-interval`, `--health-timeout`, `--health-retries`.

## Three states

| State | Meaning |
| --- | --- |
| `starting` | the container is new and no check has succeeded yet |
| `healthy` | a check succeeded |
| `unhealthy` | `retries` checks in a row failed |

`docker ps` shows the state in brackets: `Up 2 minutes (healthy)`. To read it alone:

```bash
docker inspect -f '{{.State.Health.Status}}' web
```

## What Docker does with an unhealthy container

Nothing. This surprises almost everyone.

A restart policy (Level 2) reacts when the main process **exits**. An unhealthy container is still running, so even `--restart always` leaves it alone. The health state is **information**, and something else has to act on it:

- Compose waits for it with `condition: service_healthy`.
- Orchestrators such as Kubernetes replace containers that fail their checks. (Kubernetes ignores `HEALTHCHECK` and uses its own *probes*.)
- Your monitoring can raise an alarm.

> **Remember:** `Up` means the process exists. `healthy` means the app answered. Only an exit triggers a restart policy.

Press **play**, then make a container unhealthy and see for yourself.

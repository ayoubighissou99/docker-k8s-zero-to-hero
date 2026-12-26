---
title: Liveness and startup probes
scene:
  title: A liveness probe restarts a frozen app
  grid: [24, 14]
  nodes:
    - {id: kubelet, kind: kubelet, label: kubelet, sub: runs the probes, at: [0, 4.5], size: [7, 5]}
    - {id: app, kind: container, label: app, sub: working, state: running, at: [11, 4.5], size: [7, 5]}
    - {id: fails, kind: note, label: "failed probes: 0", at: [0, 11], size: [9, 2]}
    - {id: restarts, kind: note, label: "restarts: 0", at: [11, 11], size: [9, 2]}
    - {id: start, kind: clock, label: startup probe, sub: not passed yet, at: [18, 0], size: [6, 3.5], hidden: true}
  links:
    - {from: kubelet, to: app}
  steps:
    - say: "The kubelet runs the **liveness probe** again and again: is the app still working? As long as the app answers, nothing happens."
      do:
        - send: {from: kubelet, to: app, label: "GET /"}
        - send: {from: app, to: kubelet, label: 200 OK, tone: green}
    - say: "Then the app freezes. Its process is still there, so without a probe Kubernetes would see a healthy, `Running` container."
      do:
        - set: {id: app, sub: frozen, state: pending}
        - pulse: [app]
    - say: "The probe gets no answer. One failure is not enough: the kubelet waits for `failureThreshold` failures in a row, 3 by default."
      do:
        - send: {from: kubelet, to: app, label: "GET /"}
        - set: {id: fails, label: "failed probes: 3", tone: red}
    - say: "Then it kills the container and starts a fresh one **in the same Pod**. The restart counter goes up by one."
      do:
        - set: {id: app, sub: new container, state: running}
        - set: {id: fails, label: "failed probes: 0", tone: slate}
        - set: {id: restarts, label: "restarts: 1", tone: amber}
        - pulse: [app]
    - say: "A slow app needs more care. While it is still loading, the liveness probe would fail and kill it, again and again. A **startup probe** prevents that: until it passes once, the other probes are switched off."
      do:
        - show: [start]
        - set: {id: app, sub: still loading, state: pending}
    - say: "When the startup probe passes, it never runs again. Liveness and readiness probes take over for the rest of the container's life."
      do:
        - set: {id: start, sub: passed, tone: green}
        - set: {id: app, sub: working, state: running}
        - send: {from: kubelet, to: app, label: "GET /"}
        - send: {from: app, to: kubelet, label: 200 OK, tone: green}
lab:
  intro: "You will break a container on purpose and watch its liveness probe bring it back. Then you will rescue a slow starter with a startup probe."
  setup: |
    kubectl delete pod live slow --ignore-not-found --grace-period=1 >/dev/null 2>&1 || true
    rm -f ~/live.yaml ~/slow.yaml
  steps:
    - do: "Create a Pod with a liveness probe: every 5 seconds the kubelet requests `/` on port 80, and after 2 failures in a row it restarts the container."
      file:
        path: live.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: live
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                livenessProbe:
                  httpGet:
                    path: /
                    port: 80
                  periodSeconds: 5
                  failureThreshold: 2
      command: kubectl apply -f live.yaml
      solution: |
        cat > ~/live.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: live
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              livenessProbe:
                httpGet:
                  path: /
                  port: 80
                periodSeconds: 5
                failureThreshold: 2
        EOF
        kubectl apply -f ~/live.yaml
      expect:
        test: |
          [ "$(kubectl get pod live -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          [ -n "$(kubectl get pod live -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.port}')" ]
      wait: 180
    - do: "Make the app \"sick\": delete the page it serves. nginx keeps running, but from now on it answers `/` with the error 403."
      command: kubectl exec live -- rm /usr/share/nginx/html/index.html
      expect:
        test: |
          [ "$(kubectl get pod live -o jsonpath='{.status.containerStatuses[0].restartCount}')" -ge 1 ]
      wait: 90
      note: "Within about 10 seconds (2 failures × 5 seconds) the kubelet gave up on the container and restarted it."
    - do: "Look at the Pod."
      command: kubectl get pod live
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*\blive\b'
      note: "`RESTARTS` shows `1`, and the Pod is `Running` and `1/1` again. On the right, the Pod's tile carries a small **↻1**. The Pod itself was never deleted: same name, same IP address."
    - do: "Read what happened in the Pod's events."
      command: kubectl describe pod live
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]live\b'
      note: "`Liveness probe failed: HTTP probe failed with statuscode: 403`, then `Container web failed liveness probe, will be restarted`. The new container starts from the image again, so the deleted page is back and the probe passes."
    - do: "Now a slow starter. This container needs 20 seconds before nginx is up, and its liveness probe is impatient."
      file:
        path: slow.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: slow
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                command: ["sh", "-c", "echo loading for 20 seconds; sleep 20; exec nginx -g 'daemon off;'"]
                livenessProbe:
                  httpGet:
                    path: /
                    port: 80
                  periodSeconds: 5
                  failureThreshold: 2
      command: kubectl apply -f slow.yaml
      solution: |
        cat > ~/slow.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: slow
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              command: ["sh", "-c", "echo loading for 20 seconds; sleep 20; exec nginx -g 'daemon off;'"]
              livenessProbe:
                httpGet:
                  path: /
                  port: 80
                periodSeconds: 5
                failureThreshold: 2
        EOF
        kubectl apply -f ~/slow.yaml
      expect:
        test: |
          [ "$(kubectl get pod slow -o jsonpath='{.status.containerStatuses[0].restartCount}')" -ge 1 ]
      wait: 120
      note: "The probe fails twice before the 20 seconds are over, so the container is killed while it is still loading, every time. Run `kubectl get pod slow` now and then: `RESTARTS` keeps growing. This app can never start."
    - do: "Your turn. Rescue `slow` with a **startup probe** that allows it up to 60 seconds to start: the same `httpGet` check, `periodSeconds: 5`, `failureThreshold: 12`. Add it to `slow.yaml` (the **Files** button opens an editor), delete the Pod and create it again. Keep the liveness probe."
      solution: |
        cat > ~/slow.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: slow
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              command: ["sh", "-c", "echo loading for 20 seconds; sleep 20; exec nginx -g 'daemon off;'"]
              startupProbe:
                httpGet:
                  path: /
                  port: 80
                periodSeconds: 5
                failureThreshold: 12
              livenessProbe:
                httpGet:
                  path: /
                  port: 80
                periodSeconds: 5
                failureThreshold: 2
        EOF
        kubectl delete pod slow --grace-period=1
        kubectl apply -f ~/slow.yaml
      expect:
        test: |
          [ -n "$(kubectl get pod slow -o jsonpath='{.spec.containers[0].startupProbe}')" ]
          [ -n "$(kubectl get pod slow -o jsonpath='{.spec.containers[0].livenessProbe}')" ]
          [ "$(kubectl get pod slow -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          [ "$(kubectl get pod slow -o jsonpath='{.status.containerStatuses[0].restartCount}')" = 0 ]
      wait: 120
      note: "After about 20 seconds the startup probe passes, the Pod becomes `1/1`, and `RESTARTS` stays at `0`. Only then does the liveness probe begin its watch."
---
A readiness probe protects your users from a Pod that cannot serve. It never repairs anything. Some problems need a repair: a program can **freeze** (a deadlock, an endless loop) while its process stays alive. Kubernetes sees a `Running` container and does nothing. The only cure is a restart.

## Liveness probe: "are you still working?"

A **liveness probe** is written like a readiness probe, with the same three kinds of check. The difference is what a failure means: after `failureThreshold` failures in a row, the kubelet **kills the container and starts a new one** in the same Pod. The `RESTARTS` column goes up.

```yaml
livenessProbe:
  httpGet:
    path: /
    port: 80
  periodSeconds: 10
  failureThreshold: 3
```

## Tuning

All three probes accept the same timing fields:

| Field | Meaning | Default |
| --- | --- | --- |
| `initialDelaySeconds` | Wait this long after the container starts before the first check | 0 |
| `periodSeconds` | Time between two checks | 10 |
| `timeoutSeconds` | How long one check may take | 1 |
| `failureThreshold` | Failures in a row before the probe counts as failed | 3 |

So the time to react is about `periodSeconds × failureThreshold`: 30 seconds with the defaults.

## Startup probe: "have you finished starting?"

Some apps need a minute to load. A liveness probe would kill them before they are up, over and over. A **startup probe** runs first; while it has not passed, liveness and readiness probes are switched off. Give it a generous budget:

```yaml
startupProbe:
  httpGet:
    path: /
    port: 80
  periodSeconds: 5
  failureThreshold: 12     # up to 12 × 5 = 60 seconds to start
```

If the budget runs out, the container is restarted. Once the probe passes, it never runs again.

## The three probes side by side

| Probe | Question | When it fails |
| --- | --- | --- |
| Readiness | Can you take traffic now? | Removed from Services, **not** restarted |
| Liveness | Are you still working? | Container **restarted** |
| Startup | Have you finished starting? | Container **restarted**; the other probes wait for it |

> **Warning:** a liveness probe must test only the app **itself**. If it also tests the database, a short database outage makes Kubernetes restart every Pod, which repairs nothing and makes the outage worse. Checks of other services belong in the readiness probe.

Press **play** on the right, then break a container in the lab.

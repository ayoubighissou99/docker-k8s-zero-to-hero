---
title: Restart, pause and Recreate
scene:
  title: Two strategies for the same update
  grid: [24, 14]
  boxes:
    - {id: roll, label: "strategy: RollingUpdate", at: [0, 0], size: [24, 6.5]}
    - {id: recr, label: "strategy: Recreate", at: [0, 7.5], size: [24, 6.5]}
  nodes:
    - {id: r1, kind: pod, label: v1, at: [1.5, 2], size: [5, 3], state: running}
    - {id: r2, kind: pod, label: v1, at: [9.5, 2], size: [5, 3], state: running}
    - {id: r3, kind: pod, label: v1, at: [17.5, 2], size: [5, 3], state: running}
    - {id: r1n, kind: pod, label: v2, at: [1.5, 2], size: [5, 3], hidden: true, tone: green}
    - {id: r2n, kind: pod, label: v2, at: [9.5, 2], size: [5, 3], hidden: true, tone: green}
    - {id: r3n, kind: pod, label: v2, at: [17.5, 2], size: [5, 3], hidden: true, tone: green}
    - {id: c1, kind: pod, label: v1, at: [1.5, 9.5], size: [5, 3], state: running}
    - {id: c2, kind: pod, label: v1, at: [9.5, 9.5], size: [5, 3], state: running}
    - {id: c3, kind: pod, label: v1, at: [17.5, 9.5], size: [5, 3], state: running}
    - {id: c1n, kind: pod, label: v2, at: [1.5, 9.5], size: [5, 3], hidden: true, tone: green}
    - {id: c2n, kind: pod, label: v2, at: [9.5, 9.5], size: [5, 3], hidden: true, tone: green}
    - {id: c3n, kind: pod, label: v2, at: [17.5, 9.5], size: [5, 3], hidden: true, tone: green}
  steps:
    - say: "Two Deployments with 3 Pods each, all on version 1. Both receive the same new image. Only their `strategy` differs."
    - say: "**RollingUpdate** replaces the Pods a few at a time. One Pod changes; the two others keep serving."
      do:
        - hide: [r1]
        - show: [r1n]
        - set: {id: r1n, state: running}
    - say: "**Recreate** begins by stopping **all** the old Pods."
      do:
        - set: {id: c1, state: stopped}
        - set: {id: c2, state: stopped}
        - set: {id: c3, state: stopped}
    - say: "For a moment, no Pod of that app runs at all: this is downtime. The rolling update, meanwhile, simply continues."
      do:
        - hide: [c1, c2, c3]
        - hide: [r2]
        - show: [r2n]
        - set: {id: r2n, state: running}
    - say: "Only when every old Pod is gone does Recreate start the new ones, all together."
      do:
        - show: [c1n, c2n, c3n]
        - set: {id: c1n, state: running}
        - set: {id: c2n, state: running}
        - set: {id: c3n, state: running}
        - hide: [r3]
        - show: [r3n]
        - set: {id: r3n, state: running}
    - say: "Same result, different journey. Recreate costs a short downtime, but version 1 and version 2 **never run at the same time**. Some apps need exactly that."
      do:
        - focus: [recr, c1n, c2n, c3n]
lab:
  intro: "You will hold back an update with pause, release it, restart all Pods, and then see what the Recreate strategy looks like."
  setup: |
    mkdir -p ~/deploy
    kubectl rollout resume deployment/web >/dev/null 2>&1 || true
    kubectl get deployment web >/dev/null 2>&1 || kubectl apply -f - >/dev/null 2>&1 <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: web
    spec:
      replicas: 4
      strategy:
        type: RollingUpdate
        rollingUpdate:
          maxSurge: 1
          maxUnavailable: 0
      selector:
        matchLabels:
          app: web
      template:
        metadata:
          labels:
            app: web
        spec:
          containers:
            - name: nginx
              image: nginx:1.27-alpine
    EOF
    kubectl set image deployment/web nginx=nginx:1.27-alpine >/dev/null 2>&1 || true
    kubectl rollout status deployment/web --timeout=90s >/dev/null 2>&1 || true
    [ "$(kubectl get deployment api -o jsonpath='{.spec.selector.matchLabels.app}' 2>/dev/null)" = api ] || kubectl delete deployment api --ignore-not-found >/dev/null 2>&1
    kubectl get deployment api >/dev/null 2>&1 || kubectl apply -f - >/dev/null 2>&1 <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: api
    spec:
      replicas: 1
      selector:
        matchLabels:
          app: api
      template:
        metadata:
          labels:
            app: api
        spec:
          containers:
            - name: httpd
              image: httpd:2.4-alpine
    EOF
  steps:
    - do: "Pause the Deployment `web`. From now on it accepts changes, but does not act on them."
      command: kubectl rollout pause deployment/web
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.paused}' 2>/dev/null)" = true ]
      note: "`deployment.apps/web paused`. The card `web` now carries the mark **paused**."
    - do: "Change the image while the Deployment is paused."
      command: kubectl set image deployment/web nginx=nginx:1.28-alpine
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null)" = nginx:1.28-alpine ]
          [ "$(kubectl get deployment web -o jsonpath='{.spec.paused}')" = true ]
      note: "The command says `image updated`, yet no tile moves and no new Pod appears. The new template is stored, and it waits."
    - do: "Release the update, and watch the card."
      command: kubectl rollout resume deployment/web
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.paused}' 2>/dev/null)" != true ]
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}')" = nginx:1.28-alpine ]
          kubectl rollout status deployment/web --timeout=5s
      wait: 120
      note: "Now it rolls out, one Pod at a time, as in Lesson 5. The cluster runs 1.28 again: the version that your file `~/deploy/web.yaml` from Lesson 5 asks for."
    - do: "Next, give `web` a fresh set of Pods without changing anything about it."
      command: kubectl rollout restart deployment/web
      expect:
        test: |
          [ -n "$(kubectl get deployment web -o jsonpath='{.spec.template.metadata.annotations.kubectl\.kubernetes\.io/restartedAt}' 2>/dev/null)" ]
      note: "Another rolling update: every tile is replaced by a new one, yet there are never fewer than 4 ready Pods. Same image, new Pods, and the `rev` number went up."
    - do: "Now the other strategy. This version of `api.yaml` asks for 2 replicas and `strategy: type: Recreate`. Create the file and apply it."
      file:
        path: deploy/api.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: api
          spec:
            replicas: 2
            strategy:
              type: Recreate
            selector:
              matchLabels:
                app: api
            template:
              metadata:
                labels:
                  app: api
              spec:
                containers:
                  - name: httpd
                    image: httpd:2.4-alpine
      command: kubectl apply -f ~/deploy/api.yaml
      solution: |
        mkdir -p ~/deploy
        cat > ~/deploy/api.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: api
        spec:
          replicas: 2
          strategy:
            type: Recreate
          selector:
            matchLabels:
              app: api
          template:
            metadata:
              labels:
                app: api
            spec:
              containers:
                - name: httpd
                  image: httpd:2.4-alpine
        EOF
        kubectl apply -f ~/deploy/api.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bapi\.yaml\b'
        test: |
          [ "$(kubectl get deployment api -o jsonpath='{.spec.strategy.type}' 2>/dev/null)" = Recreate ]
          [ "$(kubectl get deployment api -o jsonpath='{.status.readyReplicas}')" = 2 ]
      wait: 90
      note: "The card `api` has two squares now. Nothing was replaced: like `replicas`, the strategy is not part of the Pod template."
    - do: "Your turn. Restart the Deployment `api`, and keep your eyes on its card while you press Enter."
      solution: |
        kubectl rollout restart deployment/api
        kubectl rollout status deployment/api --timeout=90s
      expect:
        test: |
          [ -n "$(kubectl get deployment api -o jsonpath='{.spec.template.metadata.annotations.kubectl\.kubernetes\.io/restartedAt}' 2>/dev/null)" ]
          [ "$(kubectl get deployment api -o jsonpath='{.status.readyReplicas}')" = 2 ]
          kubectl rollout status deployment/api --timeout=5s
      wait: 120
      note: "Did you see it? Both squares went empty and both tiles left **before** the new ones arrived. For a moment `api` had no Pod at all. That is the price of Recreate."
---
You can now run, scale, update and roll back an application. Three more tools complete the set.

## Restart every Pod

```bash
kubectl rollout restart deployment/web
```

This replaces every Pod with a fresh one: same image, same settings, new Pods. It follows the Deployment's update strategy: normally a rolling update, so there is no downtime.

How does it work, when nothing changed? `kubectl` writes the current time into an annotation of the Pod template. That counts as a change of the template, so a rollout starts and a new revision appears.

Use it when an app misbehaves after running for days, or when Pods must read their configuration again (Level 5). It is the tidy alternative to deleting Pods by hand.

## Pause and resume

```bash
kubectl rollout pause deployment/web
kubectl rollout resume deployment/web
```

A **paused** Deployment still accepts changes to its template, but does not roll them out. This lets you make several changes and ship them as *one* rollout when you resume.

While a Deployment is paused, self-healing and scaling still work. `rollout undo` and `rollout restart` are refused until you resume.

> **Common mistake:** forgetting to resume. The symptom is confusing: you change the image, the command succeeds, and no new Pod ever appears. `kubectl describe deployment web` gives it away with the word `DeploymentPaused` under `Conditions`.

## The Recreate strategy

`RollingUpdate` is the default strategy. There is one other:

```yaml
spec:
  strategy:
    type: Recreate
```

With `Recreate`, every update first stops **all** old Pods, and only then starts the new ones. `maxSurge` and `maxUnavailable` do not exist here.

| | RollingUpdate | Recreate |
| --- | --- | --- |
| Old and new Pods run together | Yes, for a short time | Never |
| Downtime during an update | None | A short one |
| Use it for | Almost everything | Apps where two versions must not run side by side |

A typical case for Recreate: an app that may only run as one copy at a time, or whose new version cannot share data with the old one.

## What you can do now

Keep copies of an app running, heal it, scale it, update it without downtime, and go back when an update fails. One thing is still missing: Pods come and go, and each new Pod has a new IP address. How do users find them? That is the job of a **Service**, in Level 4.

Finish the lab, then take the **exam** to unlock Level 4.

---
title: Rolling updates
scene:
  title: A rolling update, one Pod at a time
  grid: [24, 14]
  nodes:
    - {id: dep, kind: deployment, label: web, sub: image 1.27, at: [8, 0], size: [8, 3]}
    - {id: old, kind: replicaset, label: ReplicaSet, sub: 1.27 · 3 Pods, at: [1, 4.5], size: [9, 3]}
    - {id: new, kind: replicaset, label: ReplicaSet, sub: 1.28 · 0 Pods, at: [14, 4.5], size: [9, 3], hidden: true, tone: green}
    - {id: o1, kind: pod, label: "1.27", at: [0.5, 10], size: [3.5, 2.5], state: running}
    - {id: o2, kind: pod, label: "1.27", at: [4.25, 10], size: [3.5, 2.5], state: running}
    - {id: o3, kind: pod, label: "1.27", at: [8, 10], size: [3.5, 2.5], state: running}
    - {id: n1, kind: pod, label: "1.28", at: [12.5, 10], size: [3.5, 2.5], hidden: true, tone: green}
    - {id: n2, kind: pod, label: "1.28", at: [16.25, 10], size: [3.5, 2.5], hidden: true, tone: green}
    - {id: n3, kind: pod, label: "1.28", at: [20, 10], size: [3.5, 2.5], hidden: true, tone: green}
  links:
    - {from: dep, to: old}
    - {from: dep, to: new}
  steps:
    - say: "Three Pods run nginx 1.27, kept by one ReplicaSet. You change the image in the Deployment to 1.28."
      do:
        - set: {id: dep, sub: image 1.28}
        - pulse: [dep]
    - say: "The Deployment leaves the old Pods alone. It creates a **second ReplicaSet** for the new template, with 0 Pods at first."
      do:
        - show: [new]
    - say: "It scales the new ReplicaSet up by one. `maxSurge: 1` allows one Pod more than the 3 you asked for."
      do:
        - send: {from: new, to: n1, tone: green}
        - show: [n1]
        - set: {id: n1, state: running}
        - set: {id: new, sub: 1.28 · 1 Pod}
    - say: "Only when the new Pod is ready does it remove one old Pod. `maxUnavailable: 0` means: never fewer than 3 ready Pods."
      do:
        - hide: [o1]
        - set: {id: old, sub: 1.27 · 2 Pods}
    - say: "One up, one down, again and again. At every moment, enough Pods are there to serve your users."
      do:
        - show: [n2]
        - set: {id: n2, state: running}
        - hide: [o2]
        - show: [n3]
        - set: {id: n3, state: running}
        - hide: [o3]
        - set: {id: new, sub: 1.28 · 3 Pods}
        - set: {id: old, sub: 1.27 · 0 Pods}
    - say: "Finished. The old ReplicaSet stays, with 0 Pods. It remembers the old version, in case you need to go back."
      do:
        - set: {id: old, tone: slate, state: off}
        - pulse: [new]
lab:
  intro: "You will ship a new version of `web` while it keeps running. This is where the **Cluster** view is at its best: watch the card `web` and the Pod tiles during the rollout."
  setup: |
    mkdir -p ~/deploy
    [ -f ~/deploy/web.yaml ] || cat > ~/deploy/web.yaml <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: web
    spec:
      replicas: 2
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
    kubectl rollout resume deployment/web >/dev/null 2>&1 || true
    kubectl get deployment web >/dev/null 2>&1 || kubectl apply -f ~/deploy/web.yaml >/dev/null 2>&1
    kubectl rollout status deployment/web --timeout=60s >/dev/null 2>&1 || true
  steps:
    - do: "First, prepare the Deployment. This version of the file asks for **4** replicas and states the update rules: one extra Pod at most (`maxSurge: 1`), and never a Pod missing (`maxUnavailable: 0`). The image stays the same. Create the file and apply it."
      file:
        path: deploy/web.yaml
        content: |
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
      command: kubectl apply -f ~/deploy/web.yaml
      solution: |
        mkdir -p ~/deploy
        cat > ~/deploy/web.yaml <<'EOF'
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
        kubectl apply -f ~/deploy/web.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bweb\.yaml\b'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.strategy.rollingUpdate.maxUnavailable}' 2>/dev/null)" = 0 ]
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}')" = nginx:1.27-alpine ]
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}')" = 4 ]
          kubectl rollout status deployment/web --timeout=5s
      wait: 120
      note: "Four squares on the card. The Pods you already had were **not** replaced: `replicas` and `strategy` are not part of the Pod template, so changing them is not a new version."
    - do: "Ship the new version. In `nginx=nginx:1.28-alpine`, the word before `=` is the **container name** from the template, and the part after it is the new image. Press Enter, then look at the card `web` at once."
      command: kubectl set image deployment/web nginx=nginx:1.28-alpine
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null)" = nginx:1.28-alpine ]
      note: "While it runs, the card is marked **rolling out** and **2 ReplicaSets**, with a fifth square for the extra Pod. On the nodes, new tiles arrive and old ones leave, one by one."
    - do: "Follow the rollout in the terminal. The command returns when the rollout is complete."
      command: kubectl rollout status deployment/web
      expect:
        cmd: '^(kubectl|k) rollout status (deployments?(\.apps)?|deploy)[ /]web\b'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.status.updatedReplicas}' 2>/dev/null)" = 4 ]
          kubectl rollout status deployment/web --timeout=5s
      wait: 120
      note: "It ends with `deployment \"web\" successfully rolled out`. The card shows the new image, and its `rev` number went up by one: every version of the Pod template gets a number."
    - do: "List the ReplicaSets of `web`."
      command: kubectl get replicasets -l app=web
      expect:
        cmd: '^(kubectl|k) get (replicasets?(\.apps)?|rs)\b'
      note: "Two of them. The new one has 4 Pods. The old one has 0, but it still exists: it is the memory of version 1.27."
    - do: "See how carefully the Deployment worked. Read the **Events** at the end of the output, from top to bottom."
      command: kubectl describe deployment web
      expect:
        cmd: '^(kubectl|k) describe (deployments?(\.apps)?|deploy)[ /]web\b'
      note: "Find the pattern: the new ReplicaSet is scaled up `from 0 to 1`, then the old one down `from 4 to 3`, then the new one up `from 1 to 2`… One up, one down: exactly what `maxSurge: 1` and `maxUnavailable: 0` ask for. (Kubernetes folds the last events of a long list into one line, marked *combined from similar events*.) Near the top, `RollingUpdateStrategy` repeats your two settings."
    - do: "Your turn. The cluster now runs 1.28, but your file still says 1.27: whoever applies it next would bring the old version back by accident. Change the image in `~/deploy/web.yaml` to `nginx:1.28-alpine` (**Files** button or `nano`), then apply the file."
      solution: |
        sed -i 's/nginx:1.27-alpine/nginx:1.28-alpine/' ~/deploy/web.yaml
        kubectl apply -f ~/deploy/web.yaml
      expect:
        test: |
          grep -q 'image: nginx:1.28-alpine' ~/deploy/web.yaml
          kubectl get deployment web -o jsonpath='{.metadata.annotations.kubectl\.kubernetes\.io/last-applied-configuration}' | grep -q 'nginx:1.28-alpine'
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}')" = nginx:1.28-alpine ]
      wait: 30
      note: "No Pod was replaced, because the cluster already ran this image. `kubectl diff -f ~/deploy/web.yaml` now prints nothing: file and cluster agree again."
---
Your app runs, and a new version is ready. Stopping all Pods to start new ones would mean downtime. A Deployment does better: a **rolling update** (replacing the Pods a few at a time, so that some are always running).

## Start one

Any change to the **Pod template** starts a rollout. The usual change is the image:

```bash
kubectl set image deployment/web nginx=nginx:1.28-alpine
```

`deployment/web` is the Deployment. `nginx` before the `=` is the name of the container in the template; after it comes the new image.

The declarative way does the same: change the `image:` line in your file and run `kubectl apply`.

Changing `replicas` is **not** a rollout. Scaling makes more Pods of the same version.

## What the Deployment does

1. It creates a **new ReplicaSet** for the new template, with 0 Pods.
2. It scales the new one up and the old one down, in small steps.
3. At the end the old ReplicaSet has 0 Pods. It is kept, so that you can go back (next lesson).

Follow it with:

```bash
kubectl rollout status deployment/web
```

```text
Waiting for deployment "web" rollout to finish: 2 out of 4 new replicas have been updated...
deployment "web" successfully rolled out
```

The command returns when the rollout is complete.

## How careful: `maxSurge` and `maxUnavailable`

Two settings decide the size of the steps:

```yaml
spec:
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
```

| Setting | During a rollout… | Default |
| --- | --- | --- |
| `maxSurge` | how many Pods **more** than `replicas` may exist | 25%, rounded up |
| `maxUnavailable` | how many Pods **fewer** than `replicas` may be ready | 25%, rounded down |

Each can be a number or a percentage of `replicas`. With 4 replicas, the defaults allow 1 extra Pod and 1 missing Pod: at most 5 Pods exist, and at least 3 are ready.

`maxSurge: 1` with `maxUnavailable: 0` is the careful choice: a new Pod must be ready before an old one is removed, so you never have fewer ready Pods than you asked for.

> **Good to know:** for now, "ready" only means that the container has started. In Level 8 you teach Kubernetes to check that your app really answers before a Pod counts as ready.

Press **play** on the right to watch one rollout step by step. Then do it for real, with one eye on the **Cluster** view.

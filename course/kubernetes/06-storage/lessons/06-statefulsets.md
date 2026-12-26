---
title: StatefulSets
scene:
  title: A StatefulSet builds its Pods one by one
  grid: [24, 14]
  nodes:
    - {id: sts, kind: statefulset, label: kv, sub: StatefulSet, at: [0, 5], size: [5.5, 4]}
    - {id: p0, kind: pod, label: kv-0, at: [8.5, 1], size: [6, 3], hidden: true}
    - {id: d0, kind: note, label: "DNS name: kv-0.kv", at: [7.5, 4.2], size: [8, 1.5], hidden: true}
    - {id: c0, kind: volume, label: data-kv-0, sub: claim, at: [17.5, 1], size: [6.5, 3], hidden: true}
    - {id: p1, kind: pod, label: kv-1, at: [8.5, 8.5], size: [6, 3], hidden: true}
    - {id: d1, kind: note, label: "DNS name: kv-1.kv", at: [7.5, 11.7], size: [8, 1.5], hidden: true}
    - {id: c1, kind: volume, label: data-kv-1, sub: claim, at: [17.5, 8.5], size: [6.5, 3], hidden: true}
  links:
    - {from: sts, to: p0}
    - {from: sts, to: p1}
    - {from: p0, to: c0}
    - {from: p1, to: c1}
  steps:
    - say: "You apply a StatefulSet named `kv` with 2 replicas. It does not create both Pods at once. First comes `kv-0`, with a claim of its own, `data-kv-0`, made from the claim template."
      do:
        - send: {from: sts, to: p0, label: create}
        - show: [p0, c0]
        - set: {id: p0, state: pending}
    - say: "Only when `kv-0` is Running and Ready does the StatefulSet create `kv-1`, again with its own claim: `data-kv-1`."
      do:
        - set: {id: p0, state: running}
        - send: {from: sts, to: p1, label: create}
        - show: [p1, c1]
        - set: {id: p1, state: running}
    - say: "The headless Service `kv` gives every Pod a DNS name of its own. Other programs can reach exactly the Pod they want."
      do:
        - show: [d0, d1]
        - pulse: [d0, d1]
    - say: "`kv-0` dies. Its replacement gets the **same name**, the same DNS name and the same claim, so it finds its old data."
      do:
        - set: {id: p0, state: error}
        - pulse: [c0]
        - set: {id: p0, state: pending}
        - set: {id: p0, state: running}
    - say: "You scale down to 1. The highest number, `kv-1`, is removed first. Its claim `data-kv-1` **stays**, with the data in it."
      do:
        - hide: [p1, d1]
        - set: {id: c1, sub: kept}
        - pulse: [c1]
    - say: "Scale up again and the new `kv-1` gets `data-kv-1` back. Even deleting the whole StatefulSet leaves the claims in place: only you delete them."
      do:
        - show: [p1, d1]
        - set: {id: p1, state: running}
        - set: {id: c1, sub: claim}
lab:
  intro: "You will run two Redis servers as a StatefulSet and check, one by one, the promises this lesson makes."
  setup: |
    kubectl delete statefulset kv --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete service kv --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pvc data-kv-0 data-kv-1 data-kv-2 --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a headless Service named `kv` and a StatefulSet named `kv` with 2 replicas of Redis. Each Pod gets a 100Mi claim from the template `data`, mounted at `/data`."
      file:
        path: kv.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: kv
          spec:
            clusterIP: None
            selector:
              app: kv
            ports:
              - port: 6379
          ---
          apiVersion: apps/v1
          kind: StatefulSet
          metadata:
            name: kv
          spec:
            serviceName: kv
            replicas: 2
            selector:
              matchLabels:
                app: kv
            template:
              metadata:
                labels:
                  app: kv
              spec:
                containers:
                  - name: redis
                    image: redis:7-alpine
                    args: ["redis-server", "--appendonly", "yes"]
                    volumeMounts:
                      - name: data
                        mountPath: /data
            volumeClaimTemplates:
              - metadata:
                  name: data
                spec:
                  accessModes: ["ReadWriteOnce"]
                  resources:
                    requests:
                      storage: 100Mi
      command: kubectl apply -f kv.yaml
      solution: |
        cat > kv.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: kv
        spec:
          clusterIP: None
          selector:
            app: kv
          ports:
            - port: 6379
        ---
        apiVersion: apps/v1
        kind: StatefulSet
        metadata:
          name: kv
        spec:
          serviceName: kv
          replicas: 2
          selector:
            matchLabels:
              app: kv
          template:
            metadata:
              labels:
                app: kv
            spec:
              containers:
                - name: redis
                  image: redis:7-alpine
                  args: ["redis-server", "--appendonly", "yes"]
                  volumeMounts:
                    - name: data
                      mountPath: /data
          volumeClaimTemplates:
            - metadata:
                name: data
              spec:
                accessModes: ["ReadWriteOnce"]
                resources:
                  requests:
                    storage: 100Mi
        EOF
        kubectl apply -f kv.yaml
      expect:
        test: |
          [ "$(kubectl get statefulset kv -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 2 ]
          [ "$(kubectl get service kv -o jsonpath='{.spec.clusterIP}')" = None ]
      wait: 240
      note: "Watch the picture: `kv-0` appears first, and `kv-1` only when `kv-0` is ready. Each one waits for its own volume, so this takes a moment."
    - do: "List the Pods and the claims. `sts` is the short name of `statefulset`."
      command: kubectl get sts,pods,pvc
      expect:
        cmd: '^(kubectl|k) get \S*(pods?|po|pvc|persistentvolumeclaims?)\b'
      note: "Pods `kv-0` and `kv-1`: no random letters. Claims `data-kv-0` and `data-kv-1`: one per Pod, named after the template and the Pod."
    - do: "Store a value in the Redis of `kv-0`. `redis-cli` is the Redis client inside the image; `set colour blue` saves the value `blue` under the key `colour`."
      command: kubectl exec kv-0 -- redis-cli set colour blue
      expect:
        test: |
          kubectl exec kv-0 -- redis-cli get colour | grep -q blue
          mkdir -p ~/.zero-to-hero/tmp
          kubectl get pod kv-0 -o jsonpath='{.metadata.uid}' > ~/.zero-to-hero/tmp/k8s-06-kv-0.uid
      wait: 20
    - do: "Ask `kv-1` for the same key."
      command: kubectl exec kv-1 -- redis-cli get colour
      expect:
        cmd: '^(kubectl|k) exec\b.*\bkv-1\b.*\bredis-cli\b.*\bget colour\b'
      note: "An empty answer: `kv-1` has never heard of it. Each Pod has its own disk and its own data. A StatefulSet does not copy data between Pods."
    - do: "Now reach `kv-0` **from** `kv-1`, by its stable DNS name. `-h` tells `redis-cli` which host to connect to."
      command: kubectl exec kv-1 -- redis-cli -h kv-0.kv get colour
      expect:
        cmd: '^(kubectl|k) exec\b.*\bredis-cli\b.*-h kv-0\.kv\b.*\bget colour\b'
      note: "`blue`. The name `kv-0.kv` (Pod name, a dot, the headless Service) always leads to the Pod `kv-0`, whatever its IP address is today."
    - do: "Delete `kv-0` and let the StatefulSet replace it."
      command: kubectl delete pod kv-0
      expect:
        test: |
          OLD=$(cat ~/.zero-to-hero/tmp/k8s-06-kv-0.uid 2>/dev/null || echo none)
          [ "$(kubectl get pod kv-0 -o jsonpath='{.metadata.uid}' 2>/dev/null)" != "$OLD" ]
          kubectl exec kv-0 -- redis-cli get colour | grep -q blue
      wait: 120
      note: "The new Pod is called `kv-0` again, it mounted `data-kv-0` again, and `kubectl exec kv-0 -- redis-cli get colour` still answers `blue`."
    - do: "Your turn. Scale the StatefulSet `kv` to 3 replicas, then list the Pods and the claims. Which names do you expect?"
      solution: |
        kubectl scale statefulset kv --replicas=3
        kubectl get pods,pvc
      expect:
        test: |
          [ "$(kubectl get statefulset kv -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 3 ]
          [ "$(kubectl get pvc data-kv-2 -o jsonpath='{.status.phase}')" = Bound ]
      wait: 180
      note: "A new Pod `kv-2` with a new claim `data-kv-2`. `kubectl scale` works on a StatefulSet as it does on a Deployment."
---
A **StatefulSet** is a controller, like a Deployment: you give it a Pod template and a number of replicas, and it keeps that many Pods running. The difference: its Pods are **not interchangeable**. Each one keeps an identity.

## What each Pod gets

- **A stable name.** The name of the StatefulSet plus a number, starting at 0: `kv-0`, `kv-1`. If `kv-1` dies, its replacement is called `kv-1` again.
- **Its own claim.** You do not name a claim. You write a claim *template* under `volumeClaimTemplates`, and the StatefulSet creates one claim per Pod, named `<template>-<pod>`: `data-kv-0`, `data-kv-1`. A new `kv-1` always gets `data-kv-1` back.
- **A stable address.** A StatefulSet works together with a **headless Service** (Level 4: a Service with `clusterIP: None`, which has no virtual IP). Through it, every Pod gets a DNS name of its own: `kv-0.kv`, or in full `kv-0.kv.default.svc.cluster.local`.
- **A place in the order.** `kv-0` is created first. `kv-1` is created only when `kv-0` is Running and Ready. Scaling down removes the highest number first.

## The manifest

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: kv
spec:
  serviceName: kv            # the headless Service that names the Pods
  replicas: 2
  selector:
    matchLabels:
      app: kv
  template:                  # a Pod template, as in a Deployment
    metadata:
      labels:
        app: kv
    spec:
      containers:
        - name: redis
          image: redis:7-alpine
          args: ["redis-server", "--appendonly", "yes"]
          volumeMounts:
            - name: data     # the claim template below
              mountPath: /data
  volumeClaimTemplates:      # one claim per Pod is made from this
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 100Mi
```

Redis is a small database that keeps keys and values in memory. `--appendonly yes` makes it also write every change to a file in `/data`, so the data survives a restart.

## Claims outlive the StatefulSet

Scaling down, and even deleting the StatefulSet, removes Pods but **keeps their claims**. Kubernetes prefers a forgotten disk to lost data. Scale up again and `kv-1` finds its old data. To free the storage, you delete the claims yourself.

> **Careful:** a StatefulSet gives each Pod its own disk. It does **not** copy data between them. `kv-0` and `kv-1` are two separate Redis servers until you configure Redis itself to replicate. That is the job of the database, not of Kubernetes.

Press **play** on the right, then check each of these promises in the lab.

---
title: Your first Deployment
scene:
  title: One command, three kinds of object
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 0], size: [5, 4]}
    - {id: dep, kind: deployment, label: hello, sub: Deployment, at: [8, 0], size: [8, 3], hidden: true}
    - {id: rs, kind: replicaset, label: hello-5d9c8f6b7d, sub: ReplicaSet, at: [8, 5], size: [8, 3], hidden: true}
    - {id: pa, kind: pod, label: hello-5d9c8f6b7d-x7k2p, sub: Pod, at: [1, 10], size: [10, 3], hidden: true}
    - {id: pb, kind: pod, label: hello-5d9c8f6b7d-q4m8z, sub: Pod, at: [13, 10], size: [10, 3], hidden: true}
    - {id: sel, kind: note, label: "counts Pods with app=hello", at: [16.5, 5.5], size: [7.5, 2], hidden: true}
  links:
    - {from: you, to: dep}
    - {from: dep, to: rs}
    - {from: rs, to: pa}
    - {from: rs, to: pb}
  steps:
    - say: "You run `kubectl create deployment hello --image=nginx:1.27-alpine --replicas=2`. The cluster stores one new object: the **Deployment** `hello`."
      do:
        - send: {from: you, to: dep, label: create deployment}
        - show: [dep]
    - say: "The Deployment creates a **ReplicaSet**. Its name is the Deployment's name plus a short code computed from the Pod template."
      do:
        - send: {from: dep, to: rs}
        - show: [rs]
    - say: "The ReplicaSet creates 2 Pods. Each Pod's name is the ReplicaSet's name plus 5 random characters."
      do:
        - send: {from: rs, to: pa}
        - show: [pa]
        - set: {id: pa, state: running}
        - send: {from: rs, to: pb}
        - show: [pb]
        - set: {id: pb, state: running}
    - say: "A **label** holds them together. Every Pod carries `app=hello`, and the ReplicaSet counts the Pods that carry it."
      do:
        - show: [sel]
        - set: {id: pa, sub: app=hello}
        - set: {id: pb, sub: app=hello}
        - pulse: [pa, pb]
    - say: "Each object also remembers its **owner**: the Pods belong to the ReplicaSet, and the ReplicaSet belongs to the Deployment."
      do:
        - pulse: [rs, dep]
    - say: "That is why deleting the Deployment removes everything below it, too."
      do:
        - set: {id: dep, state: off}
        - hide: [sel, pa, pb, rs]
lab:
  intro: "You will create a Deployment with one command, look at the three kinds of object it leads to, and then remove it again."
  setup: |
    kubectl delete deployment hello --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a Deployment named `hello` that keeps **2** Pods of `nginx:1.27-alpine` running. Watch the **Cluster** view on the right while you press Enter."
      command: kubectl create deployment hello --image=nginx:1.27-alpine --replicas=2
      expect:
        test: |
          [ "$(kubectl get deployment hello -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 2 ]
      wait: 90
      note: "Under **Workloads** there is now a card named `hello`. Its two squares are the Pods it wants; they fill in when the Pods are ready. The Pods themselves appeared as tiles on the nodes."
    - do: "List the Deployments. (The short name `deploy` works too.)"
      command: kubectl get deployments
      expect:
        cmd: '^(kubectl|k) get (deployments?(\.apps)?|deploy)\b'
      note: "`READY 2/2` means: 2 Pods are ready, out of 2 wanted. `UP-TO-DATE` counts the Pods that run the newest version, and `AVAILABLE` the Pods that can do work right now."
    - do: "You did not create a ReplicaSet, but there is one. List it. (Short name: `rs`.)"
      command: kubectl get replicasets
      expect:
        cmd: '^(kubectl|k) get (replicasets?(\.apps)?|rs)\b'
      note: "Its name starts with `hello-`, followed by a code. `DESIRED` is the number it must keep, `CURRENT` the number of Pods that exist."
    - do: "Now the Pods, with their labels."
      command: kubectl get pods --show-labels
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*--show-labels\b'
      note: "Two Pods named `hello-<code>-<5 characters>`. Both carry `app=hello`. The second label, `pod-template-hash`, is the code from the ReplicaSet's name."
    - do: "Read the whole story in one place."
      command: kubectl describe deployment hello
      expect:
        cmd: '^(kubectl|k) describe (deployments?(\.apps)?|deploy)[ /]hello\b'
      note: "Find `Selector: app=hello`, the line `Replicas: 2 desired | 2 updated | 2 total | 2 available`, and `NewReplicaSet`. The last event says the Deployment scaled its ReplicaSet up to 2."
    - do: "Your turn. Delete the Deployment `hello`, then check that its ReplicaSet and its Pods are gone as well."
      solution: |
        kubectl delete deployment hello
        kubectl get replicasets,pods -l app=hello
      expect:
        test: |
          ! kubectl get deployment hello >/dev/null 2>&1
          [ -z "$(kubectl get pods -l app=hello,pod-template-hash -o name 2>/dev/null)" ]
      wait: 60
      note: "One command removed three kinds of object. The card and the Pod tiles have left the picture."
---
Time to create a Deployment. The fastest way is one command.

## One command

```bash
kubectl create deployment hello --image=nginx:1.27-alpine --replicas=2
```

Read it as a sentence: *"create a Deployment named `hello`, whose Pods run the image `nginx:1.27-alpine`, and keep 2 of them running."* Without `--replicas` you get 1 Pod.

## Three kinds of object appear

```bash
kubectl get deployments     # short name: deploy
kubectl get replicasets     # short name: rs
kubectl get pods
```

```text
NAME    READY   UP-TO-DATE   AVAILABLE   AGE
hello   2/2     2            2           15s
```

`READY 2/2` is the line to look at first: 2 Pods ready, 2 wanted.

## Reading the names

A Pod of a Deployment has a name in three parts:

```text
hello-5d9c8f6b7d-x7k2p
```

| Part | Meaning |
| --- | --- |
| `hello` | The Deployment |
| `5d9c8f6b7d` | A code for this version of the Pod template. `hello-5d9c8f6b7d` is the name of the ReplicaSet |
| `x7k2p` | Five random characters for this one Pod |

You never choose these names, and you should not rely on them: a replaced Pod gets a new one.

## Labels are the glue

How does the ReplicaSet know which Pods are its own? Not by name. It uses **labels** (the key=value tags from Level 2).

`kubectl create deployment hello` puts the label `app=hello` on every Pod it will create, and gives the Deployment the **selector** `app=hello`. A selector is a rule that says "my Pods are the ones with these labels". The ReplicaSet counts the Pods that match.

Kubernetes adds a second label by itself, `pod-template-hash`, with the code from the ReplicaSet's name. It keeps the Pods of different versions apart.

```bash
kubectl get pods --show-labels
kubectl get pods -l app=hello
```

## Who owns whom

Each object also records its owner. `kubectl describe pod` shows a line `Controlled By: ReplicaSet/hello-…`. Because of this chain, one command removes everything:

```bash
kubectl delete deployment hello
```

The ReplicaSet and the Pods are deleted with it.

> **Common mistake:** deleting the Pods to stop an application. The ReplicaSet creates new ones at once. To stop the app, delete (or scale down) the **Deployment**.

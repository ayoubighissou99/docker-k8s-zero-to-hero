---
title: Finding your way
scene:
  title: Where the answers come from
  grid: [24, 14]
  nodes:
    - {id: hb, kind: file, label: help text, sub: inside kubectl, at: [0, 0.3], size: [6, 3.8]}
    - {id: you, kind: terminal, label: kubectl, at: [0, 6], size: [5, 4]}
    - {id: api, kind: apiserver, label: API server, sub: knows every kind, at: [9.5, 5.5], size: [6.5, 5]}
    - {id: kp, kind: pod, label: pods, at: [18, 0.5], size: [6, 3.6], hidden: true}
    - {id: kn, kind: node, label: nodes, at: [18, 5.2], size: [6, 3.6], hidden: true}
    - {id: kns, kind: namespace, label: namespaces, at: [18, 9.9], size: [6, 3.6], hidden: true}
  links:
    - {from: you, to: hb, dashed: true}
    - {from: you, to: api}
  steps:
    - say: "`kubectl run --help` never leaves your terminal. The help text is built into the `kubectl` program: a description, examples, and every option of the command."
      do:
        - focus: [you, hb]
        - send: {from: you, to: hb, label: run --help}
        - send: {from: hb, to: you, label: examples + options, tone: green}
    - say: "`kubectl api-resources` is different: it asks the **API server** which kinds of objects it knows. Only the cluster can answer that, because clusters can know different kinds."
      do:
        - send: {from: you, to: api, label: which kinds?}
        - show: [kp, kn, kns]
    - say: "The answer is a table. For each kind it gives a **short name**, and says whether the kind lives inside a namespace. Pods do. Nodes and namespaces do not."
      do:
        - set: {id: kp, sub: po · namespaced}
        - set: {id: kn, sub: no · cluster-wide}
        - set: {id: kns, sub: ns · cluster-wide}
        - pulse: [kp, kn, kns]
    - say: "Short names save typing: `kubectl get po` means `kubectl get pods`, `no` means nodes, and `ns` means namespaces."
      do:
        - focus: [you, api, kp]
        - send: {from: you, to: api, label: get po}
        - pulse: [kp]
    - say: "`kubectl explain pod` asks the API server for its documentation of one kind: what it is, and which fields it has. Add dots to go deeper: `kubectl explain pod.spec.containers`."
      do:
        - focus: [you, api, kp]
        - send: {from: you, to: api, label: explain pod}
        - send: {from: api, to: you, label: fields + docs, tone: green}
lab:
  intro: "You will look things up the way professionals do: without leaving the terminal."
  setup: |
    kubectl create namespace dev >/dev/null 2>&1 || true
    kubectl create namespace staging >/dev/null 2>&1 || true
  steps:
    - do: "Ask `kubectl` how its `run` command works."
      command: kubectl run --help
      expect:
        cmd: '^(kubectl|k) run (.* )?(--help|-h)\b'
      note: "Scroll up to `Examples:`. The first example is the command you already know. Under `Options:`, find `--image`."
    - do: "Ask the cluster which kinds of objects it knows."
      command: kubectl api-resources
      expect:
        cmd: '^(kubectl|k) api-resources\b'
      note: "A long list: you know three of these kinds, and this course will teach you the important ones. Find the line `pods`. Its short name is `po`, and `NAMESPACED` is `true`."
    - do: "Use a short name: list the Pods of all namespaces, typing `po` instead of `pods`."
      command: kubectl get po -A
      expect:
        cmd: '^(kubectl|k) get po\b'
      note: "Exactly the same result as `kubectl get pods -A`."
    - do: "Ask for the documentation of the kind Pod."
      command: kubectl explain pod
      expect:
        cmd: '^(kubectl|k) explain (pods?|po)( |$)'
      note: "A description of what a Pod is, then its top-level **fields**. The field `spec` holds what you want (the desired state), and `status` holds what the cluster observed (the actual state)."
    - do: "Go deeper with dots. Ask what the field `image` of a Pod's containers means."
      command: kubectl explain pod.spec.containers.image
      expect:
        cmd: '^(kubectl|k) explain (pods?|po)\.spec\.containers\.image\b'
      note: "This is the field that `--image=` filled in when you typed `kubectl run`. From Level 2 on you will write such fields yourself, in files, and `kubectl explain` will be your dictionary."
    - do: "Your turn, without a hint. `kubectl api-resources` can filter its list. Use its `--help` to find the option that keeps only the kinds that do **not** live in a namespace, then run the command with that option."
      solution: |
        kubectl api-resources --help
        kubectl api-resources --namespaced=false
      expect:
        cmd: '^(kubectl|k) api-resources\b.*--namespaced=false\b'
      note: "`nodes` and `namespaces` are in this list, and `pods` is not. These kinds belong to the whole cluster, so `-n` means nothing for them."
    - do: "Last step: tidy up. `delete` works on every kind, and it accepts several names. Deleting a namespace deletes **everything inside it**, so both `web` Pods go too. The command needs a little while to finish."
      command: kubectl delete namespace dev staging
      expect:
        test: |
          ! kubectl get namespace dev >/dev/null 2>&1
          ! kubectl get namespace staging >/dev/null 2>&1
      wait: 90
      note: "Your cluster is clean again, and ready for Level 2. Be careful with this command on a real cluster: it does not ask \"are you sure?\"."
---
Kubernetes knows dozens of kinds of objects, and every command has many options. Nobody remembers them all. What professionals have is the habit of **looking things up quickly**, without leaving the terminal. Three tools are enough.

## 1. `--help`: how do I use this command?

Every `kubectl` command explains itself:

```bash
kubectl --help          # all commands, in groups
kubectl run --help      # one command: description, examples, options
```

Read the `Examples:` section first. Very often it contains the exact line you need.

## 2. `api-resources`: which kinds exist?

A **resource** is a kind of object that the API server knows: Pods, nodes, namespaces and many more.

```bash
kubectl api-resources
```

```text
NAME         SHORTNAMES   APIVERSION   NAMESPACED   KIND
namespaces   ns           v1           false        Namespace
nodes        no           v1           false        Node
pods         po           v1           true         Pod
```

| Column | Meaning |
| --- | --- |
| `NAME` | What you type after `get`, `describe` or `delete` |
| `SHORTNAMES` | A shorter way to type it: `kubectl get po` |
| `NAMESPACED` | `true`: lives inside a namespace. `false`: belongs to the whole cluster |
| `KIND` | The official name of the kind |

`kubectl` is tolerant about names: `pod`, `pods` and `po` all work.

## 3. `explain`: what does this field mean?

Every object is a record made of **fields**. You have already seen some of them in `kubectl describe`: a name, a node, a list of containers, an image for each container.

```bash
kubectl explain pod                          # what a Pod is, and its top-level fields
kubectl explain pod.spec.containers.image    # one field, found by following the dots
```

The documentation comes from the API server itself, so it always matches the version of your cluster.

> **Remember:** `--help` explains a **command**. `explain` explains a **kind of object** and its fields. `api-resources` lists the kinds.

## What you can do now

You know why Kubernetes exists and what a cluster is made of. You can inspect nodes, run a Pod, read its Events and its logs, delete it, work in namespaces, and find help by yourself.

Finish the lab, then take the **exam** to unlock Level 2. Five of its questions are hands-on, so keep your cluster running.

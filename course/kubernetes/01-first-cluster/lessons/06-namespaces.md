---
title: Namespaces
scene:
  title: One cluster, several namespaces
  grid: [24, 16]
  boxes:
    - {id: nsd, label: "namespace: default", at: [5.6, 0.8], size: [18.4, 4.6], tone: blue}
    - {id: nss, label: "namespace: kube-system", at: [5.6, 6], size: [18.4, 4.6], tone: purple}
    - {id: nsv, label: "namespace: dev", at: [5.6, 11.2], size: [18.4, 4.6], tone: green, hidden: true}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 6.3], size: [4.6, 4]}
    - {id: w1, kind: pod, label: web, at: [6.8, 2.2], size: [5, 2.2], state: running}
    - {id: c1, kind: pod, label: cache, at: [12.4, 2.2], size: [5, 2.2], state: running}
    - {id: dns, kind: pod, label: coredns, at: [6.8, 7.4], size: [5, 2.2], state: running}
    - {id: tr, kind: pod, label: traefik, at: [12.4, 7.4], size: [5, 2.2], state: running}
    - {id: more, kind: note, label: and a few more, at: [18, 7.4], size: [5, 2.2]}
    - {id: w2, kind: pod, label: web, at: [6.8, 12.6], size: [5, 2.2], hidden: true}
  steps:
    - say: "A cluster is shared by many apps and teams. **Namespaces** divide it into named sections, a little like folders on a disk."
      do:
        - pulse: [you]
    - say: "Everything you have created so far went into the namespace `default`, because you never named another one."
      do:
        - focus: [you, nsd, w1, c1]
        - pulse: [w1, c1]
    - say: "`kube-system` holds the cluster's own Pods: DNS, the entry point for outside traffic, and more. They were running all along. You simply never looked there."
      do:
        - focus: [nss, dns, tr, more]
        - pulse: [dns, tr]
    - say: "`kubectl` looks into **one** namespace at a time. Plain `kubectl get pods` reads `default`. With `-n kube-system` it reads that namespace instead. With `-A` it reads all of them."
      do:
        - send: {from: you, to: w1, label: get pods}
        - send: {from: you, to: dns, label: -n kube-system, tone: purple}
    - say: "`kubectl create namespace dev` adds a new, empty section to the cluster."
      do:
        - show: [nsv]
    - say: "`kubectl run web -n dev` puts a Pod into it. Two Pods named `web` now exist, and that is fine: a name must be unique only **inside** its namespace."
      do:
        - send: {from: you, to: w2, label: run web -n dev, tone: green}
        - show: [w2]
        - set: {id: w2, state: running}
        - pulse: [w1, w2]
lab:
  intro: "You will look into the cluster's own namespace, then create one for yourself."
  setup: |
    kubectl delete namespace dev staging --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "List the namespaces of your cluster."
      command: kubectl get namespaces
      expect:
        cmd: '^(kubectl|k) get (namespaces?|ns)\b'
      note: "Four namespaces exist in a new cluster. Your Pods went into `default`. The cluster's own Pods are in `kube-system`."
    - do: "Look into `kube-system`. The option `-n` (long form: `--namespace`) tells `kubectl` which namespace to read."
      command: kubectl get pods -n kube-system
      expect:
        cmd: '^(kubectl|k) (?=.*(-n ?|--namespace[= ])kube-system\b).*\bget (pods?|po)\b'
      note: "These Pods were running the whole time: `coredns` (lets Pods find each other by name), `metrics-server` (measures CPU and memory use), `traefik` (lets outside traffic in) and `local-path-provisioner` (creates storage). Later levels use every one of them. You may also see Pods named `svclb-…` and `helm-install-…`: they are helpers of traefik."
    - do: "Now list the Pods of **all** namespaces at once, with `-A` (long form: `--all-namespaces`)."
      command: kubectl get pods -A
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-A|--all-namespaces)\b'
      note: "A new first column, `NAMESPACE`, says where each Pod lives. `-A` is the fastest way to find a Pod when you do not know its namespace."
    - do: "Create a namespace of your own, named `dev`."
      command: kubectl create namespace dev
      expect:
        test: |
          kubectl get namespace dev >/dev/null 2>&1
      note: "`namespace/dev created`. It is empty for now."
    - do: "Run a Pod **inside** `dev`. The only new part is `-n dev` at the end."
      command: kubectl run web --image=nginx:1.27-alpine -n dev
      expect:
        test: |
          kubectl get pod web -n dev >/dev/null 2>&1
      note: "Without `-n dev`, the Pod would have gone into `default`."
    - do: "List the Pods of `dev`, and repeat until `web` is `Running`. Then try the same command without `-n dev` and compare."
      command: kubectl get pods -n dev
      expect:
        cmd: '^(kubectl|k) (?=.*(-n ?|--namespace[= ])dev\b).*\bget (pods?|po)\b'
        test: |
          [ "$(kubectl get pod web -n dev -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]
      wait: 60
      note: "Plain `kubectl get pods` answers `No resources found in default namespace.` The Pod exists, but `kubectl` only looked in `default`. The **Cluster** view on the right now shows namespace buttons: click `dev`."
    - do: "Your turn, without a hint: create a namespace named `staging`, and run a Pod named `web` in it from the image `httpd:2.4-alpine`."
      solution: |
        kubectl create namespace staging
        kubectl run web --image=httpd:2.4-alpine -n staging
      expect:
        test: |
          [ "$(kubectl get pod web -n staging -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]
          kubectl get pod web -n staging -o jsonpath='{.spec.containers[0].image}' | grep -q 'httpd'
      wait: 60
      note: "Two Pods are named `web` now, one in `dev` and one in `staging`, with different images. `kubectl get pods -A` shows both."
---
So far every Pod you created landed in one big pile. On a real cluster, many teams and many apps share the same nodes. With one pile, names would clash, and sooner or later somebody would delete the wrong thing.

## A cluster in sections

A **namespace** is a named section of a cluster that keeps a group of objects apart from the others.

> **Analogy:** folders on a disk. Two files may have the same name if they are in different folders. In the same way, two Pods may both be called `web` if they are in different namespaces.

The analogy stops in two places. Namespaces cannot be nested: there are no sub-folders. And a namespace separates **names**, not the network: a Pod can still talk to a Pod in another namespace, unless you add rules (Level 7).

A new cluster already has four namespaces:

| Namespace | What it is for |
| --- | --- |
| `default` | Where your objects go when you do not name a namespace |
| `kube-system` | The cluster's own Pods: the helpers Kubernetes needs to work |
| `kube-public`, `kube-node-lease` | Internal bookkeeping. You can ignore them |

## Choosing the namespace

`kubectl` reads **one** namespace at a time: `default`, unless you say otherwise.

```bash
kubectl get namespaces               # list them (short: kubectl get ns)
kubectl get pods -n kube-system      # -n: look in this namespace
kubectl get pods -A                  # -A: look in all namespaces
kubectl create namespace dev         # make a new one
kubectl run web --image=nginx:1.27-alpine -n dev    # create a Pod inside it
```

`-n` works with every command that touches an object: `get`, `describe`, `logs`, `delete`, `run`.

> **Common mistake:** `kubectl get pods` answers `No resources found in default namespace`, and you conclude that your Pod is gone. Often it is alive in another namespace. Read the message again: it tells you where `kubectl` looked. `kubectl get pods -A` finds the Pod.

## Not everything lives in a namespace

Pods do. **Nodes** do not, and namespaces themselves do not: they belong to the whole cluster. That is why `kubectl get nodes` never needed `-n`.

> **Good to know:** on many clusters, `kube-system` also shows the API server, the scheduler and etcd as Pods. This lab runs **k3s**, a small edition of Kubernetes that packs the control plane into a single program on the server node. So you will not see those parts as Pods here, but they do the same work. With a single control-plane node, k3s also replaces etcd by a lighter database that plays the same role.

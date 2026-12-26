---
title: From commands to files
scene:
  title: Two ways to ask for a Pod
  grid: [24, 14]
  boxes:
    - {id: cluster, label: Cluster, at: [8, 2], size: [16, 9]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 0], size: [5, 4]}
    - {id: hist, kind: note, label: "only in your shell history", at: [0, 4.2], size: [6, 1.7], hidden: true}
    - {id: file, kind: file, label: web.yaml, sub: your manifest, at: [0, 6], size: [5, 4], hidden: true}
    - {id: git, kind: folder, label: Git, sub: history, at: [0, 11], size: [5, 3], hidden: true}
    - {id: api, kind: apiserver, label: API server, at: [9.5, 4.5], size: [6, 4]}
    - {id: pod, kind: pod, label: web, sub: nginx 1.27, at: [18, 5], size: [5, 3], hidden: true}
  links:
    - {from: you, to: api}
    - {from: api, to: pod}
    - {from: file, to: api, dashed: true}
    - {from: file, to: git, dashed: true}
  steps:
    - say: "The **imperative** way: you type `kubectl run web --image=nginx:1.27-alpine`. The order goes to the API server, and a Pod appears."
      do:
        - send: {from: you, to: api, label: run web}
        - show: [pod]
        - set: {id: pod, state: running}
    - say: "It works. But the order itself is gone. Three weeks later, nobody knows exactly how this Pod was made, and nobody could review it first."
      do:
        - show: [hist]
        - pulse: [you]
    - say: "Start again, the **declarative** way. You describe the Pod you want in a file, called a **manifest**. So far nothing happens: it is only text."
      do:
        - hide: [hist, pod]
        - show: [file]
        - pulse: [file]
    - say: "`kubectl apply -f web.yaml` hands the file to the API server: *make the cluster match this*. The Pod is missing, so it is created."
      do:
        - send: {from: file, to: api, label: apply}
        - show: [pod]
        - set: {id: pod, state: running}
    - say: "To change something, you edit the file and apply it again. `kubectl` compares the file with what exists, and sends only the difference."
      do:
        - set: {id: file, sub: edited, tone: amber}
        - send: {from: file, to: api, label: the difference, tone: amber}
        - set: {id: pod, sub: nginx 1.28, tone: amber}
        - pulse: [pod]
    - say: "The file lives in **Git** with your code: every change has an author, a date and a review. Apply the same file to another cluster and you get the same Pod."
      do:
        - show: [git]
        - send: {from: file, to: git, label: commit, tone: green}
        - set: {id: file, sub: your manifest, tone: green}
---
In Level 1 you created your first Pod with one command, `kubectl run`. For example:

```bash
kubectl run web --image=nginx:1.27-alpine
```

This style is called **imperative** (you give an order, and it is carried out once). It is quick, and it is fine for an experiment. It becomes a problem on the day the Pod matters:

- *What exactly is running?* The command is gone. Only your shell history remembers it.
- *Can a colleague create the same Pod on another cluster?* They have to guess what you typed.
- *Can the Pod get a second container, or a shared folder?* `kubectl run` has no option for that.

## Write down what you want

The other style is **declarative** (you describe the result you want, and the tool works out how to get there). You write the description in a file called a **manifest**:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27-alpine
```

Then you hand the file to the cluster:

```bash
kubectl apply -f web.yaml
```

`apply` means *make the cluster match this file*. If the Pod is missing, it is created. If it exists and the file has changed, only the difference is sent. If nothing has changed, nothing happens.

This is the **desired state** idea from Level 1 (you declare, the cluster reconciles). The manifest is the place where the desired state is written down.

> **Analogy:** imperative is guiding a taxi driver turn by turn: "left, right, straight on". Declarative is giving the address. With the address, the driver still arrives after a closed road, and you can give the same address to any driver.

## Why files win

| | Commands | Manifests |
| --- | --- | --- |
| Record of what you asked for | Your shell history | A file, kept in Git |
| Review before it happens | No | Yes, like any code change |
| Same thing on another cluster | Type it again | Apply the same file |
| Change something later | Find the right command | Edit the file, apply again |

Commands do not disappear. You keep using them to **look** (`get`, `describe`, `logs`) and for quick tests. But everything that should *stay* goes into a file. That is how professional teams work, and how the rest of this course works.

> **Key idea:** a manifest is your desired state, written down. `kubectl apply` asks the cluster to match it.

Press **play** on the right to compare the two ways. In the next lesson you write and apply your first manifest.

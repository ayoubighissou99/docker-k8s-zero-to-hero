---
title: Meet your cluster
scene:
  title: What happens when you type kubectl get nodes
  grid: [24, 14]
  boxes:
    - {id: eng, label: The lab's Docker engine, at: [8, 0.8], size: [16, 13.2], tone: blue}
  nodes:
    - {id: cfg, kind: config, label: kubeconfig, sub: ~/.kube/config, at: [0, 0.4], size: [6, 3.8]}
    - {id: you, kind: terminal, label: kubectl, at: [0, 6.5], size: [5, 4]}
    - {id: n0, kind: controlplane, label: server-0, sub: API server inside, at: [12.5, 2.2], size: [7, 3.8]}
    - {id: n1, kind: node, label: agent-0, sub: worker, at: [9.5, 8.4], size: [6, 4]}
    - {id: n2, kind: node, label: agent-1, sub: worker, at: [17, 8.4], size: [6, 4]}
  links:
    - {from: you, to: cfg, dashed: true}
    - {from: you, to: n0}
    - {from: n1, to: n0, dashed: true}
    - {from: n2, to: n0, dashed: true}
  steps:
    - say: "`kubectl` is only a client, like `docker`. First it reads your **kubeconfig** file to learn *where* the API server is and *who* you are."
      do:
        - send: {from: you, to: cfg, label: where?}
        - send: {from: cfg, to: you, label: address + key, tone: teal}
        - pulse: [cfg]
    - say: "Then it sends your request to the **API server**, which runs on the control-plane node: *list the nodes, please*."
      do:
        - send: {from: you, to: n0, label: get nodes}
        - pulse: [n0]
    - say: "How does the API server know that a node is healthy? The **kubelet** of every node reports in every few seconds. A node that keeps reporting is `Ready`."
      do:
        - send: {from: n1, to: n0, label: alive, tone: green}
        - send: {from: n2, to: n0, label: alive, tone: green}
        - set: {id: n0, state: ok}
        - set: {id: n1, state: ok}
        - set: {id: n2, state: ok}
    - say: "The API server answers, and `kubectl` prints the answer as a table: three nodes, all `Ready`."
      do:
        - send: {from: n0, to: you, label: 3 nodes · Ready, tone: green}
    - say: "In this lab the nodes are not real servers. Each node is a **container** in the lab's Docker engine, so `docker ps` lists them. Kubernetes does not mind: a node is any machine that runs a kubelet."
      do:
        - set: {id: n0, kind: container, sub: k3d-lab-server-0}
        - set: {id: n1, kind: container, sub: k3d-lab-agent-0}
        - set: {id: n2, kind: container, sub: k3d-lab-agent-1}
        - pulse: [n0, n1, n2]
lab:
  intro: "You need a running cluster for this lab. If a notice at the top of this page offers **Start the cluster**, press it and wait until the top bar says **Cluster running** (the first start takes a minute or two)."
  steps:
    - do: "Ask the cluster where it is. This is the quickest way to check that `kubectl` can reach the API server."
      command: kubectl cluster-info
      expect:
        cmd: '^(kubectl|k) cluster-info\b'
      note: "The first line is the address of the **API server** (`Kubernetes control plane is running at …`). `kubectl` found that address in your kubeconfig file."
    - do: "List the nodes of your cluster."
      command: kubectl get nodes
      expect:
        cmd: '^(kubectl|k) get (nodes?|no)\b'
      note: "Three nodes, all `Ready`. Look at the `ROLES` column: one node has the role `control-plane`, and the two with `<none>` are workers."
    - do: "Ask for the same list with more columns. `-o wide` means *output: wide*, and it works with almost every `kubectl get`."
      command: kubectl get nodes -o wide
      expect:
        cmd: '^(kubectl|k) get (nodes?|no)\b.*(-o ?|--output[= ])wide\b'
      note: "New columns: each node's IP address (`INTERNAL-IP`), its operating system, and its `CONTAINER-RUNTIME`. That is `containerd`, the program that will run your containers on that node."
    - do: "Now look at the same three nodes from the outside, with a command you know from the Docker track."
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))\b'
      note: "Find the same names in the `NAMES` column: `k3d-lab-server-0`, `k3d-lab-agent-0`, `k3d-lab-agent-1`. Each node of your cluster is a container in the lab's Docker engine. The **Docker** view on the right hides these containers at first: press **System** above it to see them."
    - do: "Read the full report about one worker node. `describe` prints everything the API server knows about **one** object."
      command: kubectl describe node k3d-lab-agent-0
      expect:
        cmd: '^(kubectl|k) describe (nodes?|no)[ /]k3d-lab-agent-0\b'
      note: "It is long, so scroll up. The last line of `Conditions` is `Ready`, with the status `True`: the kubelet is reporting in. `Capacity` shows the node's CPUs and memory. `System Info` names the kubelet version and the container runtime."
    - do: "Your turn, without a hint: print the full report about the **control-plane** node, and find the line `Roles:` near the top."
      solution: |
        kubectl describe node k3d-lab-server-0
      expect:
        cmd: '^(kubectl|k) describe (nodes?|no)[ /]k3d-lab-server-0\b'
      note: "The `Roles:` line contains `control-plane`. Further down, `Non-terminated Pods` lists what already runs on this node: the cluster's own helper programs. You will meet them in the lesson about namespaces."
---
Enough theory. This course gives you a real cluster with three nodes, running inside your lab. Nothing you do to it can affect your own computer.

## Start the cluster

The cluster needs about 1 GB of memory, so it only runs when you ask for it. Press **Start the cluster** in the notice at the top of this page (the cluster menu in the top bar has the same button). When the top bar says **Cluster running**, you are ready.

## `kubectl`: your remote control

**`kubectl`** (say "kube control") is the command-line client of Kubernetes. Like `docker`, it does almost nothing itself: it sends your request to the **API server** and prints the answer.

How does it know where the API server is? It reads a file called the **kubeconfig**, by default `~/.kube/config`. The file holds three things: the address of the API server, the credentials that prove who you are, and a **context** (a named pair "this cluster, as this user") that says which ones to use right now. The lab wrote this file for you when the cluster started. For a cluster at work, an administrator or the cloud provider gives you one.

## One pattern for everything

```bash
kubectl get nodes                  # a list, one line per object
kubectl get nodes -o wide          # the same list with more columns
kubectl describe node NAME         # a full report about one object
```

Almost every command has the shape **`kubectl <verb> <kind> [name]`**. Today the kind is `nodes`. In the next lessons you use the same verbs on other kinds of objects.

What the columns of `kubectl get nodes` mean:

| Column | Meaning |
| --- | --- |
| `STATUS` | `Ready`: the node's kubelet is reporting in, and the node can take work |
| `ROLES` | `control-plane`, or `<none>` for a worker |
| `AGE` | Time since the node joined the cluster |
| `VERSION` | The Kubernetes version of the node's kubelet |

## Your nodes are containers

In a company, a node is a physical server or a virtual machine. In this lab, each node is a **container** running in the lab's Docker engine. You can see them with `docker ps`.

That is only a trick to fit three "machines" on one laptop. From the inside it is a real cluster: three kubelets, one API server, and a scheduler that chooses between nodes.

Do the lab now. When you run a `kubectl` command, the right-hand panel switches to the **Cluster** view: a live picture of your nodes, drawn as boxes.

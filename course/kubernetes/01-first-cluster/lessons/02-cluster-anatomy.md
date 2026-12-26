---
title: What a cluster is made of
scene:
  title: One request travels through the cluster
  grid: [24, 16]
  boxes:
    - {id: cp, label: Control plane, at: [4.4, 0.8], size: [19.6, 8.7], tone: purple}
    - {id: wk, label: Worker node, at: [4.4, 10.4], size: [19.6, 5.6]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 5.3], size: [3.6, 3.8], layout: column}
    - {id: etcd, kind: etcd, label: etcd, at: [5.6, 2.2], size: [5.3, 2.4]}
    - {id: sched, kind: scheduler, label: scheduler, at: [11.45, 2.2], size: [5.3, 2.4]}
    - {id: ctrl, kind: controller, label: controller manager, at: [17.3, 2.2], size: [5.5, 2.4]}
    - {id: api, kind: apiserver, label: API server, at: [10.6, 5.9], size: [7, 2.6]}
    - {id: proxy, kind: network, label: kube-proxy, at: [5.6, 11.8], size: [4, 3.2], layout: column}
    - {id: kubelet, kind: kubelet, label: kubelet, at: [10.5, 11.8], size: [3.7, 3.2], layout: column}
    - {id: rt, kind: engine, label: container runtime, at: [15.1, 11.8], size: [3.7, 3.2], layout: column}
    - {id: app, kind: container, label: nginx, at: [19.7, 11.8], size: [3.1, 3.2], layout: column, hidden: true}
  links:
    - {from: you, to: api}
    - {from: api, to: etcd}
    - {from: sched, to: api, dashed: true}
    - {from: ctrl, to: api, dashed: true}
    - {from: kubelet, to: api, dashed: true}
  steps:
    - say: "A cluster has two kinds of machines, called **nodes**. The **control plane** is the brain: it decides. **Worker nodes** do the work: they run your containers."
      do:
        - pulse: [api, kubelet]
    - say: "Every request enters through the **API server**. Here `kubectl` asks: *run one nginx, please*. Nothing else in the cluster is ever contacted directly."
      do:
        - focus: [you, cp, api]
        - send: {from: you, to: api, label: run nginx}
        - pulse: [api]
    - say: "The API server saves this wish in **etcd**, the cluster's database. What is stored there is the cluster's memory: the desired state and the actual state."
      do:
        - focus: [cp, api, etcd]
        - send: {from: api, to: etcd, label: save}
        - pulse: [etcd]
    - say: "The **scheduler** watches the API server for new work that has no node yet. It picks a node with enough free CPU and memory, and reports its choice to the API server."
      do:
        - focus: [cp, api, sched]
        - send: {from: api, to: sched, label: new work}
        - send: {from: sched, to: api, label: use this node}
    - say: "On the chosen node, the **kubelet** (the node's agent) sees that it has a new job. It asks the **container runtime** to download the image and start the container."
      do:
        - focus: [wk, api, kubelet, rt, app]
        - send: {from: api, to: kubelet, label: your job}
        - send: {from: kubelet, to: rt, label: start}
        - show: [app]
        - set: {id: app, state: running}
    - say: "The **controller manager** runs the reconciliation loops. It keeps comparing desired and actual state through the API server, and orders a repair when they differ."
      do:
        - focus: [cp, api, ctrl, etcd]
        - send: {from: ctrl, to: api, label: all as desired?}
        - pulse: [ctrl]
    - say: "**kube-proxy** runs on every node too. It sets up the network rules that let traffic find your containers. You will meet it again in Level 4."
      do:
        - focus: [wk, proxy, app]
        - pulse: [proxy]
---
The previous lesson treated Kubernetes as one box that "does things". Now open the box. Knowing the parts makes every later lesson easier, because each error message you will ever read comes from one of them.

A cluster is made of machines called **nodes**. There are two kinds.

## The control plane: the brain

The **control plane** is the set of programs that manage the cluster. It decides; it does not need to run your apps. It has four parts:

| Part | Its job |
| --- | --- |
| **API server** | The front door. Every request, from you or from another part of the cluster, goes through it. |
| **etcd** | The database. It stores the desired state and the actual state of everything. |
| **Scheduler** | Chooses a node for each new piece of work, looking at free CPU and memory. |
| **Controller manager** | Runs the reconciliation loops (called **controllers**) that compare desired and actual state and correct the difference. |

## Worker nodes: the hands

A **worker node** is a machine that runs your containers. Every node has three parts:

| Part | Its job |
| --- | --- |
| **kubelet** | The node's agent. It asks the API server "what should run here?", makes it run, and reports back. |
| **Container runtime** | The program that really downloads images and runs containers. In this course's cluster it is `containerd`, the same runtime that Docker uses inside. |
| **kube-proxy** | Sets up network rules on the node so that traffic reaches the right containers (Level 4). |

> **Analogy:** a restaurant kitchen. Every order arrives at one counter (the API server) and is pinned on the order board (etcd). The head chef decides which cook takes it (the scheduler). Each cook (a kubelet) watches the board for their own orders and prepares them.

## One rule that explains a lot

> **Key idea:** every part talks **only to the API server**. The scheduler never calls a kubelet. The kubelet never reads etcd. Each part watches the API server, does its own small job, and writes the result back.

That is why the cluster survives failures so well. If one part stops for a moment, the others simply continue, and the stopped part catches up when it returns.

Press **play** on the right and follow one request, "run one nginx", through all seven parts.

> **Good to know:** the cluster in this course has three nodes: one control-plane node and two workers. In a small cluster like this one, the control-plane node also runs normal work. In large clusters it is usually kept free for the control plane alone.

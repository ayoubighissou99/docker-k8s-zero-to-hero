---
title: Why not bare Pods?
scene:
  title: A bare Pod is alone. A Deployment keeps count.
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 0], size: [5, 4]}
    - {id: dep, kind: deployment, label: Deployment, sub: "wish: 3 Pods", at: [8.5, 0], size: [7, 3], hidden: true}
    - {id: rs, kind: replicaset, label: ReplicaSet, sub: counts the Pods, at: [8.5, 5], size: [7, 3], hidden: true}
    - {id: lone, kind: pod, label: Pod, sub: bare, at: [9, 10], size: [6, 3], state: running}
    - {id: p1, kind: pod, label: Pod 1, at: [1, 10], size: [6, 3], hidden: true}
    - {id: p2, kind: pod, label: Pod 2, at: [9, 10], size: [6, 3], hidden: true}
    - {id: p3, kind: pod, label: Pod 3, at: [17, 10], size: [6, 3], hidden: true}
    - {id: p4, kind: pod, label: Pod 4, sub: brand new, at: [9, 10], size: [6, 3], hidden: true}
  links:
    - {from: you, to: lone, label: kubectl run}
    - {from: you, to: dep}
    - {from: dep, to: rs}
    - {from: rs, to: p1}
    - {from: rs, to: p2}
    - {from: rs, to: p3}
    - {from: rs, to: p4}
  steps:
    - say: "In Level 2 you created Pods yourself. A Pod made this way is a **bare Pod**: no controller looks after it."
      do:
        - pulse: [lone]
    - say: "Somebody deletes it, or the node it runs on fails. The Pod is gone and **nothing brings it back**. Your app is down until a person notices."
      do:
        - set: {id: lone, state: error, sub: lost}
        - pulse: [lone]
    - say: "With a **Deployment** you do not create Pods. You write down a wish: *keep 3 Pods like this one running*."
      do:
        - hide: [lone]
        - show: [dep]
        - send: {from: you, to: dep, label: 3 replicas}
    - say: "The Deployment creates a **ReplicaSet**, and the ReplicaSet creates the Pods. Its only job is to count them and compare the count with the wish."
      do:
        - show: [rs]
        - send: {from: dep, to: rs}
        - show: [p1, p2, p3]
        - set: {id: p1, state: running}
        - set: {id: p2, state: running}
        - set: {id: p3, state: running}
    - say: "One Pod is lost. The ReplicaSet counts 2, but the wish says 3."
      do:
        - set: {id: p2, state: error, sub: lost}
        - pulse: [rs]
    - say: "So it creates a new Pod at once. The lost Pod is not repaired: this is a brand-new one. Nobody had to wake up. This is **self-healing**."
      do:
        - hide: [p2]
        - send: {from: rs, to: p4, tone: green}
        - show: [p4]
        - set: {id: p4, state: running}
---
In Level 2 you wrote Pods by hand: one manifest, one Pod. A Pod created directly like that is called a **bare Pod** (a Pod that no controller looks after). For learning, that is fine. For a real application, it has three problems.

## What goes wrong with a bare Pod

- **Nobody replaces it.** If a container crashes, the kubelet restarts it inside the same Pod (the `restartPolicy` from Level 2). But if the Pod itself is deleted, or its node fails, nothing creates a new one. A Pod never moves to another node.
- **One copy is not enough.** While that single Pod is away, nobody answers your users. For five copies you would write five manifests, and watch over all of them yourself.
- **Updating means downtime.** To ship a new version, you delete the Pod and create a new one. In between, your app is off.

Level 1 gave the cure a name: **desired state**. You declare what you want, and the cluster works until reality matches.

## Say how many, not which ones

You stop creating Pods yourself. Instead you create a **Deployment**: an object that says "keep *this many* copies of *this* Pod running".

Three kinds of object then work as a chain:

| Object | Its job | Created by |
| --- | --- | --- |
| **Deployment** | Holds your wish: which Pod, how many, how to update | You |
| **ReplicaSet** | Keeps exactly that number of identical Pods running | The Deployment |
| **Pod** | Runs your containers | The ReplicaSet |

The **ReplicaSet** is the simple worker in the middle. It counts the Pods that belong to it. Too few? It creates one. Too many? It deletes one. You almost never create or edit a ReplicaSet yourself.

Why the extra layer? Each *version* of your app gets its own ReplicaSet. To ship a new version, the Deployment creates a second ReplicaSet and moves the Pods over, a few at a time. You will do that in Lesson 5.

> **Analogy:** a shop must always have 3 cashiers at work. The owner (the Deployment) decides the number. The shift manager (the ReplicaSet) counts heads all day. When a cashier goes home ill, the manager calls in somebody else: not the same person, but one who does the same job. In the same way, a replaced Pod is a *new* Pod, with a new name and a new IP address.

> **Key idea:** you manage the Deployment. The Deployment manages the Pods.

Press **play** on the right to watch a bare Pod disappear, and a Deployment heal itself. In the next lesson you create your first Deployment.

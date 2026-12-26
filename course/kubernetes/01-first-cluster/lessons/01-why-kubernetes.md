---
title: Why Kubernetes exists
scene:
  title: You declare, the cluster reconciles
  grid: [24, 14]
  boxes:
    - {id: m1, label: Machine 1, at: [0, 6], size: [7.5, 8]}
    - {id: m2, label: Machine 2, at: [8.25, 6], size: [7.5, 8]}
    - {id: m3, label: Machine 3, at: [16.5, 6], size: [7.5, 8]}
  nodes:
    - {id: you, kind: user, label: You, at: [0, 0.5], size: [5, 4]}
    - {id: k8s, kind: controlplane, label: Kubernetes, sub: waiting for your wish, at: [8, 0.5], size: [9, 4]}
    - {id: a1, kind: container, label: app, at: [1, 10.6], size: [5.5, 2.4], hidden: true}
    - {id: a2, kind: container, label: app, at: [9.25, 10.6], size: [5.5, 2.4], hidden: true}
    - {id: a3, kind: container, label: app, at: [17.5, 10.6], size: [5.5, 2.4], hidden: true}
    - {id: a4, kind: container, label: app, at: [17.5, 7.6], size: [5.5, 2.4], hidden: true}
  links:
    - {from: you, to: k8s}
  steps:
    - say: "You have three machines and one app that must never be offline. Instead of starting containers yourself on each machine, you tell **Kubernetes** what you want."
      do:
        - pulse: [you, k8s]
    - say: "You declare a **desired state**: *three copies of my app should be running*. You do not say on which machine, and you do not say how."
      do:
        - send: {from: you, to: k8s, label: 3 copies please}
        - set: {id: k8s, sub: desired 3 · actual 0}
    - say: "Kubernetes compares: desired 3, actual 0. So it **acts**. It starts three copies and chooses the machines itself."
      do:
        - send: {from: k8s, to: a2, label: start}
        - show: [a1, a2, a3]
        - set: {id: a1, state: running}
        - set: {id: a2, state: running}
        - set: {id: a3, state: running}
        - set: {id: k8s, sub: desired 3 · actual 3}
    - say: "In the middle of the night, Machine 2 breaks. Its copy of the app is gone. The actual state is now **2**."
      do:
        - set: {id: m2, label: Machine 2 is down, tone: red}
        - set: {id: a2, state: error}
        - hide: [a2]
        - set: {id: k8s, sub: desired 3 · actual 2}
    - say: "Kubernetes **observes** the difference and repairs it: a new copy starts on a machine that still works. Nobody had to wake up."
      do:
        - pulse: [k8s]
        - send: {from: k8s, to: a4, label: start}
        - show: [a4]
        - set: {id: a4, state: running}
        - set: {id: k8s, sub: desired 3 · actual 3}
    - say: "Observe, compare, act, again and again. This loop is called **reconciliation**. You declare what you want; the cluster makes it true and *keeps* it true."
      do:
        - pulse: [k8s]
        - focus: [you, k8s, a1, a3, a4]
---
In the Docker track you ran containers on **one** machine, by hand: `docker run`, `docker stop`, `docker rm`. That is perfect for learning, and for a small project.

A real application is different. It must answer its users day and night, so it runs as **many containers on several machines**. Now imagine managing that by hand.

## What goes wrong at scale

| Problem | The question you must answer |
| --- | --- |
| **Crashes** | A container stops, or a whole machine dies at night. Who notices, and who starts a replacement? |
| **Updates** | Twenty copies run version 1. How do you move to version 2 without switching the app off? |
| **Load** | Twice as many visitors arrive. Who starts more copies, and who removes them later? |
| **Placement** | Which machine still has enough free memory for one more container? |

You could write scripts for all of this. Many teams did, and every team wrote the same scripts again.

**Kubernetes** is the open-source system that does this work for you. It is a container **orchestrator**: a program that runs containers across a group of machines and keeps them running. A group of machines managed by Kubernetes is called a **cluster**. You will often see the name shortened to **K8s** ("K", eight letters, "s").

## The big idea: desired state

With Docker you gave **orders**: "start this container", "stop that one". With Kubernetes you write down a **desired state**, a description of what should exist. For example: *three copies of my web app should be running*.

Kubernetes then works in a loop that never stops:

1. **Observe:** what is really running? This is the **actual state**.
2. **Compare** it with the desired state.
3. **Act** to remove the difference: start what is missing, stop what is extra.

This loop is called **reconciliation** (making two things agree).

> **Analogy:** a thermostat. You do not switch the heating on and off yourself. You set 21 °C, and the thermostat measures, compares and acts, all day long. Kubernetes is a thermostat for containers. The difference: a thermostat watches one number, and Kubernetes watches every object in the cluster.

Now look at the table again. A machine dies at night: the actual state drops to two copies, the desired state still says three, so Kubernetes starts one more on a machine that has room. You sleep.

> **Key idea:** you **declare** what you want. The cluster **reconciles** reality with it, again and again.

Press **play** on the right to watch this loop repair a failure. In the next lesson you look inside a cluster, and after that you start your own.

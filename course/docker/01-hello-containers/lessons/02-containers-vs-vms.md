---
title: Containers and virtual machines
scene:
  title: Two ways to run several apps on one machine
  grid: [28, 16]
  boxes:
    - {id: vmside, label: Virtual machines, at: [0, 1], size: [13, 15]}
    - {id: ctside, label: Containers, at: [15, 1], size: [13, 15]}
    - {id: vm1, label: VM 1, at: [1, 2], size: [5.5, 9], tone: amber}
    - {id: vm2, label: VM 2, at: [6.5, 2], size: [5.5, 9], tone: amber}
  nodes:
    - {id: hw1, kind: hardware, label: Hardware, at: [1, 13.5], size: [11, 2]}
    - {id: hv, kind: os, label: Hypervisor, at: [1, 11.3], size: [11, 2]}
    - {id: gos1, kind: os, label: Guest OS, at: [1.5, 8.4], size: [4.5, 2.2], tone: amber}
    - {id: bins1, kind: file, label: Libraries, at: [1.5, 5.8], size: [4.5, 2.2]}
    - {id: appa, kind: app, label: App A, at: [1.5, 3.2], size: [4.5, 2.2]}
    - {id: gos2, kind: os, label: Guest OS, at: [7, 8.4], size: [4.5, 2.2], tone: amber}
    - {id: bins2, kind: file, label: Libraries, at: [7, 5.8], size: [4.5, 2.2]}
    - {id: appb, kind: app, label: App B, at: [7, 3.2], size: [4.5, 2.2]}
    - {id: hw2, kind: hardware, label: Hardware, at: [16, 13.5], size: [11, 2]}
    - {id: hos, kind: os, label: "Host: one shared kernel", at: [16, 11.3], size: [11, 2]}
    - {id: eng, kind: engine, label: Docker engine, at: [16, 9.1], size: [11, 2]}
    - {id: ca, kind: container, label: App A, sub: + libs, at: [16, 3], size: [3.4, 5.4], layout: column}
    - {id: cb, kind: container, label: App B, sub: + libs, at: [19.8, 3], size: [3.4, 5.4], layout: column}
    - {id: cc, kind: container, label: App C, sub: + libs, at: [23.6, 3], size: [3.4, 5.4], layout: column, hidden: true}
  steps:
    - say: "Both approaches run several apps on one machine without letting them interfere. They differ in *how much* each app carries around."
    - say: "A **virtual machine** imitates a whole computer. Each VM contains its own complete operating system (the *guest OS*)."
      do:
        - focus: [vmside, vm1, vm2, hw1, hv, gos1, gos2, bins1, bins2, appa, appb]
        - pulse: [gos1, gos2]
    - say: "Strongly isolated, but heavy: every guest OS takes **gigabytes** of disk and memory, and **minutes** to boot."
      do:
        - focus: [vmside, vm1, vm2, hw1, hv, gos1, gos2, bins1, bins2, appa, appb]
        - set: {id: gos1, tone: red}
        - set: {id: gos2, tone: red}
        - pulse: [gos1, gos2]
    - say: "A **container** is just a normal program on the host, fenced off so that it only sees its own files, processes and network. All containers **share the host's kernel**, the core of its operating system: there is no guest OS."
      do:
        - focus: [ctside, hw2, hos, eng, ca, cb]
        - pulse: [hos]
        - set: {id: ca, state: running}
        - set: {id: cb, state: running}
    - say: "Nothing to boot, so a container starts in a fraction of a second and weighs megabytes instead of gigabytes. One machine can run many of them."
      do:
        - focus: [ctside, hw2, hos, eng, ca, cb, cc]
        - show: [cc]
        - set: {id: cc, state: running}
    - say: "The two work well together: cloud servers are usually VMs, and containers run inside them. On Mac and Windows, Docker itself quietly uses a small Linux VM, because containers need a Linux kernel."
---
You may have met **virtual machines** (VMs) before: programs like VirtualBox, VMware or Parallels that let you run "a computer inside your computer". They solve a similar problem, so the first question everyone asks is: *what is the difference?*

## A virtual machine: a whole pretend computer

A VM imitates complete hardware. Inside it you install a full operating system (the **guest OS**), then your app.

- Very strong separation: each VM believes it is alone on its own machine.
- Heavy: each one needs its own operating system, which costs **gigabytes** of disk and memory and takes **minutes** to start.

## A container: a fenced-off program

A container does not pretend to be a computer. It is an ordinary program running on the host, but the operating system puts a fence around it. From the inside, the program sees:

- only **its own files** (the ones packed in the box),
- only **its own processes**,
- its own **network address**.

All containers on a machine share one operating system core, called the **kernel**. Because there is no guest OS to load:

- a container starts in **well under a second**,
- it typically weighs **megabytes**, not gigabytes,
- one laptop can run dozens of them at once.

> **Analogy:** virtual machines are separate **houses**: each has its own foundations, plumbing and heating. Containers are **apartments** in one building: private rooms and your own key, but shared foundations and pipes.

## Side by side

| | Virtual machine | Container |
| --- | --- | --- |
| Contains | App + libraries + **a full OS** | App + libraries |
| Typical size | Gigabytes | Megabytes |
| Start time | Minutes | Less than a second |
| Isolation | Very strong (own kernel) | Strong (shared kernel) |
| Good for | Running a different OS, hard separation | Packaging and running apps |

They are not rivals. Most cloud servers are VMs, and containers run inside those VMs.

> **Good to know:** containers use features of the **Linux** kernel. That is why Docker on a Mac or a Windows PC quietly runs a small Linux VM in the background, and your containers live inside it.

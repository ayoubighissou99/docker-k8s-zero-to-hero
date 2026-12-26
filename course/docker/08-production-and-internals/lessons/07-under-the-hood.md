---
title: "Under the hood: a container is a process"
scene:
  title: What a container really is
  grid: [24, 14]
  boxes:
    - {id: nsbox, label: "Namespaces: what it can see", at: [8, 0.5], size: [16, 7.5], tone: blue, hidden: true}
    - {id: cgbox, label: "cgroup: what it may use", at: [8, 9], size: [16, 5], tone: amber, hidden: true}
  nodes:
    - {id: you, kind: terminal, label: You, sub: on the host, at: [0, 5], size: [5, 4]}
    - {id: proc, kind: process, label: sleep 3600, sub: host PID 1777, at: [10, 2.5], size: [6, 3.5]}
    - {id: npid, kind: note, label: "pid: I am PID 1", at: [17, 1.6], size: [6, 1.2], hidden: true}
    - {id: nnet, kind: note, label: "net: my own IP", at: [17, 3], size: [6, 1.2], hidden: true}
    - {id: nmnt, kind: note, label: "mnt: the image is /", at: [17, 4.4], size: [6, 1.2], hidden: true}
    - {id: nuts, kind: note, label: "uts: my hostname", at: [17, 5.8], size: [6, 1.2], hidden: true}
    - {id: mem, kind: memory, label: memory.max, sub: 64 MB, at: [10, 10.5], size: [6, 2.5], hidden: true}
    - {id: cpu, kind: cpu, label: cpu.max, sub: no limit, at: [17, 10.5], size: [6, 2.5], hidden: true}
  links:
    - {from: you, to: proc}
  steps:
    - say: "On the host, the main program of a container is an ordinary process with an ordinary number. `ps` on the host lists it like any other."
      do:
        - send: {from: you, to: proc, label: ps}
        - pulse: [proc]
    - say: "What makes it a container? First, **namespaces**. The kernel gives this process a private view of parts of the system."
      do:
        - show: [nsbox]
    - say: "In its **pid** namespace it is process 1. Its **net** namespace holds its own IP address, its **mnt** namespace shows the image's files as `/`, and its **uts** namespace holds its hostname."
      do:
        - show: [npid, nnet, nmnt, nuts]
        - set: {id: proc, sub: PID 1 inside}
    - say: "Second, a **cgroup**. The kernel counts what the processes in the group use, and enforces the numbers that `--memory`, `--cpus` and `--pids-limit` wrote into its files."
      do:
        - show: [cgbox, mem, cpu]
        - pulse: [mem]
    - say: "`nsenter` starts a program from the host inside those namespaces. `docker exec` does the same thing for you."
      do:
        - send: {from: you, to: proc, label: nsenter, tone: purple}
    - say: "The kernel has no object called *container*. A container is a process, plus namespaces, plus a cgroup, plus an image as its files."
      do:
        - set: {id: proc, sub: host PID 1777}
        - pulse: [proc]
lab:
  intro: "Your lab machine plays the host. You will look at one container from the outside, with ordinary Linux tools."
  setup: |
    docker rm -f inside >/dev/null 2>&1 || true
  steps:
    - do: "Start a container to study. `--hostname box` sets the hostname it sees; `--memory 64m` gives it a limit you can look for later."
      command: docker run -d --name inside --hostname box --memory 64m alpine:3.20 sleep 3600
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' inside 2>/dev/null)" = true ]
    - do: "Ask the engine for the **host PID** of the container's main program: the number this process has outside the container."
      command: docker inspect -f '{{.State.Pid}}' inside
      expect:
        cmd: '^docker (container )?inspect\b.*State\.Pid.*\binside\b'
      note: "Inside the container the same program is PID 1. Out here it has a much larger number. The next steps put this command inside `$( )`, so the shell fills the number in for you."
    - do: "Look for that process in the **host's** process list. `-p` selects one PID, `-o` chooses the columns."
      command: ps -o pid,user,args -p $(docker inspect -f '{{.State.Pid}}' inside)
      expect:
        cmd: '^ps\b'
      note: "`sleep 3600`, run by `root`, in the process list of the host. The program in your container is a normal process on this machine."
    - do: "List the **namespaces** this process lives in."
      command: lsns -p $(docker inspect -f '{{.State.Pid}}' inside)
      expect:
        cmd: '^(lsns\b|ls\b.*/proc/.*/ns)'
      note: "The lines `mnt`, `uts`, `ipc`, `pid` and `net` (and two more kinds, `cgroup` and `time`) show `sleep 3600` alone in its own namespaces. The `user` line names another program: that namespace is shared with the host, so root in this container is the host's root."
    - do: "Run the host's `ip addr` **inside the container's network namespace**. `-t` gives the target PID, `-n` enters only its net namespace."
      command: nsenter -t $(docker inspect -f '{{.State.Pid}}' inside) -n ip addr
      expect:
        cmd: '^nsenter\b.*(-n|--net)\b.*\bip\b'
      note: "You see the container's `eth0` and its IP address, although `ip` is a program of the host. This works even when the image contains no tools at all."
    - do: "Read the memory limit where the kernel keeps it: a file in the container's **cgroup** folder, named after the full container ID."
      command: cat /sys/fs/cgroup/docker/$(docker inspect -f '{{.Id}}' inside)/memory.max
      expect:
        cmd: '^cat\b.*/sys/fs/cgroup/.*memory\.max'
      note: "`67108864` bytes: exactly the 64 MB you asked for. The files `cpu.max`, `pids.max` and `memory.current` live next to it."
    - do: "Your turn. The hostname lives in the **uts** namespace, and `nsenter` enters it with `-u`. From the outside, without `docker exec`, run `hostname inside-out` in the uts namespace of `inside` to rename it."
      solution: |
        nsenter -t $(docker inspect -f '{{.State.Pid}}' inside) -u hostname inside-out
      expect:
        test: |
          [ "$(docker exec inside hostname 2>/dev/null)" = inside-out ]
      note: "`docker exec inside hostname` now answers `inside-out`, and the hostname of your lab machine did not change. You reached into one namespace of a container with nothing but a kernel feature."
---
Since Level 1 you have read that a container is "a fenced-off program". Now you can look at the fence. It is made of two features of the Linux kernel, and of nothing else.

## Namespaces: what a process can see

A **namespace** gives a process its own private view of one part of the system.

| Namespace | The process gets its own… |
| --- | --- |
| `pid` | process numbers: it is PID 1 and sees only its own children |
| `net` | network interfaces, IP address and ports |
| `mnt` | filesystem tree: the image's files appear as `/` |
| `uts` | hostname |
| `ipc` | memory areas that processes share with each other |
| `user` | user IDs. Docker does **not** use it by default, so root inside is root outside (the reason for lesson 2) |

## cgroups: what a process can use

A **cgroup** (control group) is a group of processes whose memory, CPU time and number of processes the kernel counts and limits. The options `--memory`, `--cpus` and `--pids-limit` only write numbers into files under `/sys/fs/cgroup`.

> **Key idea:** the kernel has no object called "container". A container is a normal **process**, started inside its own namespaces and its own cgroup, with an image as its filesystem.

## Looking from the host

The engine tells you which process on the host is the container's main program:

```bash
docker inspect -f '{{.State.Pid}}' inside
```

Say it answers `1777`. Ordinary Linux tools now work on it:

```bash
ps -p 1777                     # it is in the host's process list
ls -l /proc/1777/ns            # its namespaces, one entry each
lsns -p 1777                   # the same, as a table
grep NSpid /proc/1777/status   # prints: NSpid: 1777 1
```

The last line shows one process with two numbers: 1777 on the host, and 1 inside its own PID namespace.

`nsenter` ("namespace enter") starts a program inside the namespaces of another process:

```bash
nsenter -t 1777 -n ip addr     # -t: the target PID, -n: only its net namespace
```

The `ip` program comes from the host, but it sees the container's network. This is how you debug a `scratch` image that has no shell. `docker exec` works the same way: it starts a new process inside all the namespaces of the container.

The limits are plain files:

```bash
cat /sys/fs/cgroup/docker/<full container ID>/memory.max
```

> **Good to know:** in this course "the host" is your lab machine. On another Linux server the cgroup folder can have a different name, and on a Mac or a Windows PC the host is the hidden Linux VM, so these commands work only inside it.

## The end of the track

You started with `docker run hello-world`. You can now build small images, run them with few rights and firm limits, stop them cleanly, and explain what the kernel does underneath.

Finish the lab, then take the **exam**. It is the last one of the Docker track, and most of its hands-on tasks give you something broken to repair.

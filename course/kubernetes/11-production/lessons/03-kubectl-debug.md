---
title: Look inside with kubectl debug
scene:
  title: A toolbox you bring with you
  grid: [24, 14]
  boxes:
    - {id: pod, label: Pod whoami, at: [7, 0], size: [17, 9.5]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: kubectl, at: [0, 4], size: [5, 5]}
    - {id: app, kind: container, label: whoami, sub: no shell inside, at: [8, 2], size: [6.5, 5.5]}
    - {id: dbg, kind: container, label: debugger, sub: busybox tools, tone: amber, at: [16.5, 2], size: [6.5, 5.5], hidden: true}
    - {id: node, kind: node, label: Node, sub: the machine under the Pod, at: [8, 10.5], size: [15, 3]}
  steps:
    - say: "A good production image holds the program and nothing else: no shell, no `ls`, no `wget`. Small and safe, but `kubectl exec` finds nothing it could run."
      do:
        - send: {from: you, to: app, label: exec ls, tone: red}
        - set: {id: app, sub: "ls: not found"}
        - pulse: [app]
    - say: "`kubectl debug` adds an **ephemeral container** to the running Pod: a temporary container from an image *you* choose, full of tools. The app is not restarted."
      do:
        - set: {id: app, sub: no shell inside, state: running}
        - send: {from: you, to: dbg, label: debug}
        - show: [dbg]
        - set: {id: dbg, state: running}
    - say: "All containers of a Pod share one network. From the debugger, `localhost` *is* the app, so `wget -qO- localhost` tests it from the closest possible place."
      do:
        - send: {from: dbg, to: app, label: "localhost:80"}
        - pulse: [app]
    - say: "With `--target=whoami` the debugger also sees the app's **processes**: `ps` lists them, and `/proc/1/root` leads to the app's files."
      do:
        - send: {from: dbg, to: app, label: ps, tone: purple}
        - pulse: [app]
    - say: "An ephemeral container is never restarted and cannot be removed. It ends when you leave the shell, and it disappears together with the Pod."
      do:
        - set: {id: dbg, state: stopped, sub: exited}
    - say: "The same command can look at a **node**: `kubectl debug node/NAME` starts a Pod on that node, with the node's files under `/host`."
      do:
        - send: {from: you, to: node, label: debug node}
        - pulse: [node]
lab:
  intro: "A Pod named `whoami` runs in the namespace `toolbox`. Its image (`traefik/whoami`) contains one program and no shell at all."
  setup: |
    kubectl create namespace toolbox >/dev/null 2>&1 || true
    kubectl delete pods --all -n toolbox --ignore-not-found >/dev/null 2>&1
    kubectl run whoami -n toolbox --image=traefik/whoami --port=80 >/dev/null 2>&1
    kubectl wait pod/whoami -n toolbox --for=condition=Ready --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Try the tool you know: run `ls` inside the container with `kubectl exec`."
      predict:
        question: "The image of this Pod contains only the app itself: no shell, no tools. What happens when you ask it to run `ls`?"
        options:
          - text: "It lists the files, as usual"
          - text: "It fails: there is no `ls` program inside the container"
            correct: true
      command: kubectl exec whoami -n toolbox -- ls /
      expect:
        cmd: '^(kubectl|k) (?=.*\btoolbox\b).*\bexec\b.*\bwhoami\b'
        anyExit: true
      note: "`executable file not found`: the image has no `ls`, and no shell either. `kubectl exec` can only start programs that exist inside the container."
    - do: "Bring your own tools. This adds an ephemeral container from `busybox:1.36` to the Pod and opens a shell in it (`-it`). `--target=whoami` lets it see the processes of the container `whoami`. In the shell, try `ps`, then `wget -qO- localhost`, then leave with `exit`."
      command: kubectl debug -it whoami -n toolbox --image=busybox:1.36 --target=whoami
      solution: |
        kubectl debug whoami -n toolbox --image=busybox:1.36 --target=whoami -- sh -c 'ps; wget -qO- localhost'
      wait: 60
      expect:
        test: |
          kubectl get pod whoami -n toolbox -o jsonpath='{.spec.ephemeralContainers[*].name}' | grep -q .
      note: "`ps` showed `/whoami` as process 1: the app's own process, seen from another container. `wget` reached it on `localhost`. The app never noticed: its `RESTARTS` are still 0."
    - do: "You do not always want a shell. Give the ephemeral container a name with `-c`, and one command after `--`. Without `-it`, kubectl adds the container and returns at once. The container runs the command once."
      command: kubectl debug whoami -n toolbox --image=busybox:1.36 --target=whoami -c fetch -- wget -qO- localhost
      wait: 60
      expect:
        test: |
          kubectl get pod whoami -n toolbox -o jsonpath='{.spec.ephemeralContainers[*].name}' | tr ' ' '\n' | grep -qx fetch
    - do: "The output of an ephemeral container is kept like any other container output. Read it with `kubectl logs` and `-c`, the name of the container."
      command: kubectl logs whoami -n toolbox -c fetch
      solution: |
        for i in $(seq 1 30); do kubectl logs whoami -n toolbox -c fetch 2>/dev/null | grep -q . && break; sleep 2; done
        kubectl logs whoami -n toolbox -c fetch
      expect:
        cmd: '^(kubectl|k) (?=.*\btoolbox\b).*\blogs\b.*\bfetch\b'
      note: "The answer of the app (`Hostname: whoami`, its IP addresses, the request it received), fetched from inside its own Pod. If the output is still empty, the container was not finished yet: run the command again."
    - do: "Look at what the Pod has become."
      command: kubectl describe pod whoami -n toolbox
      expect:
        cmd: '^(kubectl|k) (?=.*\btoolbox\b).*\bdescribe (pods?|po)\b.*\bwhoami\b'
      note: "Under `Containers` there is still only `whoami`. A new section, `Ephemeral Containers`, lists your two helpers, both `Terminated`. They stay in the list until the Pod is deleted."
    - do: "Now a node. This starts a Pod on `k3d-lab-agent-0` that uses the node's network and process list, with the node's files under `/host`. In the shell, try `ls /host/var/log/pods`, then `exit`."
      command: kubectl debug node/k3d-lab-agent-0 -it -n toolbox --image=busybox:1.36
      solution: |
        kubectl debug node/k3d-lab-agent-0 -n toolbox --image=busybox:1.36 -- ls /host/var/log/pods
      wait: 60
      expect:
        test: |
          kubectl get pods -n toolbox -o name | grep -q '^pod/node-debugger-'
      note: "`/host/var/log/pods` holds one folder per Pod on that node: this is where the kubelet keeps the logs that `kubectl logs` shows you. The debugging Pod (`node-debugger-…`) is an ordinary Pod: it stays until you delete it."
    - do: "Your turn. On which ports is the app listening? Add one more ephemeral container to `whoami`, named `ports`, from `busybox:1.36`, that runs `netstat -tln` once. Then read its output."
      solution: |
        kubectl debug whoami -n toolbox --image=busybox:1.36 --target=whoami -c ports -- netstat -tln
        for i in $(seq 1 30); do kubectl logs whoami -n toolbox -c ports 2>/dev/null | grep -q . && break; sleep 2; done
        kubectl logs whoami -n toolbox -c ports
      wait: 60
      expect:
        test: |
          kubectl get pod whoami -n toolbox -o jsonpath='{.spec.ephemeralContainers[*].name}' | tr ' ' '\n' | grep -qx ports
      note: "Look for the line with `LISTEN`: something listens on port 80 (`:::80` means on every address). `netstat` ran in a busybox container, yet it listed the sockets of the app, because both containers share the Pod's network. Clean up when you like: `kubectl delete namespace toolbox`."
---
`kubectl exec` has two limits. It needs a container that is **running**, and it can only start programs that **exist in the image**. Good production images are small on purpose (Docker Level 8): the program, its libraries, and often not even a shell. That is safer, but when something goes wrong there is no `sh`, no `ls`, no `wget` to investigate with.

## Ephemeral containers

`kubectl debug` solves this with an **ephemeral container**: a temporary container that is added to a Pod that is already running. You choose its image, so you choose its tools.

```bash
kubectl debug -it POD --image=busybox:1.36 --target=CONTAINER
```

- `--image` is the toolbox: `busybox:1.36` is small and has `ps`, `wget`, `netstat`, `nslookup`.
- `-it` opens an interactive shell, as with `kubectl exec -it`.
- `--target=CONTAINER` lets the new container see the **processes** of that container.

What the ephemeral container shares with the app:

| Shared | What you can do |
| --- | --- |
| The Pod's network | `wget -qO- localhost:PORT`, `netstat -tln` |
| The target's processes (with `--target`) | `ps`, and its files under `/proc/1/root` |

It does **not** share the app's filesystem directly, and it changes nothing in the app's container. The app is not restarted.

> **Analogy:** the room (the Pod) has no tools in it. Instead of rebuilding the room, a mechanic walks in with a toolbox, works, and leaves.

An ephemeral container is never restarted, and it cannot be removed from the Pod: it stays in the Pod's description as `Terminated` until the Pod is deleted.

## One command instead of a shell

Add a name and a command, and leave out `-it`. The container is added, runs the command once, and keeps its output for `kubectl logs`:

```bash
kubectl debug POD --image=busybox:1.36 --target=CONTAINER -c NAME -- netstat -tln
kubectl logs POD -c NAME
```

## Debugging a node

Sometimes the problem is under the Pods: a full disk, a network setting. Often you cannot log in to a node directly, but you can ask for a Pod on it:

```bash
kubectl debug node/NODE -it --image=busybox:1.36
```

This Pod uses the node's network and process list, and finds the node's whole filesystem under `/host`. It is a normal Pod named `node-debugger-…`: delete it when you are done.

> **Careful:** a node debugging Pod can read every file of the node, including the data of all Pods on it. In a real cluster, only administrators should be allowed to create one (RBAC, Level 10).

## A crashing container

An ephemeral container needs a Pod whose containers can start. For a container that crashes at once, make a **copy** of the Pod with another command, and look around in the copy:

```bash
kubectl debug POD -it --copy-to=POD-debug --container=CONTAINER -- sh
```

Press **play** on the right, then try it in the lab.

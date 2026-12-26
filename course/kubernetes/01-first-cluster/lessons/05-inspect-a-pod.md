---
title: Look inside a Pod, then remove it
scene:
  title: Three commands, three different sources
  grid: [24, 14]
  boxes:
    - {id: cp, label: Control plane, at: [6.5, 0.8], size: [8, 13.2], tone: purple}
    - {id: nb, label: agent-1, at: [16, 0.8], size: [8, 13.2]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 6.1], size: [5, 4]}
    - {id: etcd, kind: etcd, label: etcd, at: [7.75, 2.2], size: [5.5, 3]}
    - {id: api, kind: apiserver, label: API server, at: [7.75, 6.6], size: [5.5, 3]}
    - {id: kubelet, kind: kubelet, label: kubelet, at: [17.25, 2.2], size: [5.5, 3]}
    - {id: pod, kind: pod, label: web, sub: Running, state: running, at: [17.25, 6.3], size: [5.5, 3.5]}
    - {id: logf, kind: file, label: its output, at: [17.25, 10.8], size: [5.5, 2.2]}
  links:
    - {from: you, to: api}
    - {from: api, to: etcd}
    - {from: kubelet, to: api, dashed: true}
    - {from: pod, to: logf}
  steps:
    - say: "`kubectl describe pod web` asks the API server for everything it has stored about the Pod: its settings, its current state, and its **Events**."
      do:
        - focus: [you, cp, api, etcd]
        - send: {from: you, to: api, label: describe}
        - send: {from: etcd, to: api, label: Pod + events, tone: amber}
        - send: {from: api, to: you, label: full report, tone: green}
    - say: "**Events** are short notes that the scheduler and the kubelet wrote while they worked on the Pod: *Scheduled, Pulling, Pulled, Created, Started*. They are the Pod's diary."
      do:
        - focus: [cp, api, etcd, nb, kubelet, pod]
        - send: {from: kubelet, to: api, label: "event: Started"}
        - pulse: [etcd]
    - say: "`kubectl logs web` is different. What the program prints is **not** stored in etcd. It stays on the node, so the API server asks that node's kubelet to read it."
      do:
        - focus: [you, api, nb, kubelet, pod, logf]
        - send: {from: you, to: api, label: logs}
        - send: {from: api, to: kubelet, label: logs of web?}
        - pulse: [logf]
        - send: {from: kubelet, to: api, label: output, tone: green}
        - send: {from: api, to: you, label: output, tone: green}
    - say: "`kubectl delete pod web`: the kubelet asks the program to shut down, as `docker stop` does, and waits up to 30 seconds. Then the Pod is removed from the node and from etcd."
      do:
        - send: {from: you, to: api, label: delete}
        - send: {from: api, to: kubelet, label: stop web}
        - set: {id: pod, sub: Terminating, state: stopped}
        - hide: [pod, logf]
    - say: "Nothing brings the Pod back. You declared one Pod, and you have just removed that declaration, so desired and actual state agree: no Pod. Keeping copies alive is the job of a **Deployment** (Level 3)."
      do:
        - pulse: [api]
lab:
  intro: "This lab uses the Pods `web` and `cache` from the previous lesson. If they are missing, the lab creates them for you."
  setup: |
    kubectl get pod web >/dev/null 2>&1 || kubectl run web --image=nginx:1.27-alpine >/dev/null 2>&1 || true
    kubectl get pod cache >/dev/null 2>&1 || kubectl run cache --image=redis:7-alpine >/dev/null 2>&1 || true
    kubectl delete pod oops --ignore-not-found --now >/dev/null 2>&1 || true
  steps:
    - do: "Print the full report about the Pod `web`. It is long: after reading the top, look at the last lines, under `Events`."
      command: kubectl describe pod web
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]web\b'
      note: "Near the top: `Node:` and `IP:`. Under `Containers:` the image and `State: Running`. At the bottom, the Events tell the story in order: `Scheduled`, `Pulling`, `Pulled`, `Created`, `Started`. (Events are kept for about an hour, so an older Pod shows `<none>` there.)"
    - do: "Read what the program inside the Pod has printed."
      command: kubectl logs web
      expect:
        cmd: '^(kubectl|k) logs\b.*\bweb\b'
      note: "These are the start-up messages of nginx: the same lines `docker logs` showed you in the Docker track. They come from the program, not from Kubernetes."
    - do: "Now break something on purpose. Create a Pod named `oops` with a spelling mistake in the image name (`ngnix` instead of `nginx`)."
      predict:
        question: "Look closely: the image name has a typo (`ngnix`). What will `kubectl run` answer?"
        options:
          - text: "An error, because the image does not exist"
          - text: "`pod/oops created`: the mistake only shows later"
            correct: true
        explain: "The API server stores what you declare. Whether the image exists is found out later, by the node that tries to download it."
      command: kubectl run oops --image=ngnix:1.27-alpine
      expect:
        cmd: '^(kubectl|k) run\b.*\boops\b'
        test: |
          kubectl get pod oops >/dev/null 2>&1
      note: "`pod/oops created`. The API server accepted it: it stores what you declare and does not check whether the image exists."
    - do: "List the Pods and look at the `STATUS` of `oops`. Repeat the command until the status is no longer `ContainerCreating`."
      command: kubectl get pods
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          kubectl get pod oops -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}' | grep -Eq 'ErrImagePull|ImagePullBackOff'
      wait: 60
      note: "`ErrImagePull` or `ImagePullBackOff`, and `READY 0/1`: the node cannot download the image. The status says *what* is wrong, but not *why*."
    - do: "Ask for the full report about `oops` and read its Events."
      command: kubectl describe pod oops
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]oops\b'
      note: "The Events with the type `Warning` give the reason: `Failed to pull image \"ngnix:1.27-alpine\"`. There are no logs to read, because no program ever started. Level 2 explains these failure statuses one by one."
    - do: "Remove the broken Pod. `delete` uses the same pattern as `get` and `describe`: verb, kind, name."
      command: kubectl delete pod oops
      expect:
        test: |
          ! kubectl get pod oops >/dev/null 2>&1
      wait: 60
      note: "The Pod is gone. To repair a Pod like this one, you delete it and create it again with the right image."
    - do: "Your turn, without a hint: delete the Pods `web` and `cache` as well. Then list the Pods and check that nothing came back."
      solution: |
        kubectl delete pod web cache
        kubectl get pods
      expect:
        test: |
          ! kubectl get pod web >/dev/null 2>&1
          ! kubectl get pod cache >/dev/null 2>&1
      wait: 60
      note: "`No resources found in default namespace.` You removed the Pods, and nobody had asked the cluster to keep them alive. Watch the **Cluster** view: the node boxes are empty again."
---
Your Pod is running. In real work, three questions come up all day long: *what exactly is this Pod? What is the program inside it saying? How do I remove it?*

## `describe`: the full report

```bash
kubectl describe pod web
```

It is the same verb you used on a node. The most useful parts of the report:

| Part | What it tells you |
| --- | --- |
| `Node:` | Where the Pod runs |
| `Status:` and `IP:` | Its state and its address |
| `Containers:` | For each container: the image, the state, the number of restarts |
| `Events:` | The Pod's diary, at the very end |

**Events** are short notes that the parts of the cluster write while they work on an object:

```text
Reason     From
------     ----
Scheduled  default-scheduler
Pulling    kubelet
Pulled     kubelet
Created    kubelet
Started    kubelet
```

Each Event also carries a message, such as `Successfully assigned default/web to k3d-lab-agent-1`. Together they retell the previous lesson: the scheduler chose a node, then that node's kubelet did the rest.

> **Key idea:** when a Pod is not `Running`, read its Events first. They almost always say why.

## `logs`: what the program says

```bash
kubectl logs web
```

This works like `docker logs`: it shows everything the container's main program has printed.

| | Written by | Answers the question |
| --- | --- | --- |
| Events | The cluster (scheduler, kubelet) | "Why does my Pod not start?" |
| Logs | The program in the container | "What is my app doing?" |

## `delete`: remove it

```bash
kubectl delete pod web
```

The kubelet asks the program to shut down, as `docker stop` does, and waits up to 30 seconds before it forces it. Then the Pod is gone.

Two things are different from Docker:

- There is no stopped Pod to wake up later. Kubernetes has no `kubectl stop` or `kubectl start`: a Pod is deleted, and a new one is created.
- Nothing brings a deleted Pod back. You declared *one Pod*, and you removed that declaration. In Level 3 you will declare *three copies of this*, and then the cluster replaces every Pod that disappears.

> **Good to know:** Events are kept for about one hour. For an older Pod, `describe` shows `Events: <none>`.

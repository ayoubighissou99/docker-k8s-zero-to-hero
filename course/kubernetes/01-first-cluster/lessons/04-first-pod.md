---
title: Your first Pod
scene:
  title: What happens when you type kubectl run web
  grid: [24, 15]
  boxes:
    - {id: cp, label: Control plane, at: [4.6, 0.8], size: [19.4, 5.2], tone: purple}
    - {id: b0, label: server-0, at: [0, 7.2], size: [7.5, 7.8]}
    - {id: b1, label: agent-0, at: [8.25, 7.2], size: [7.5, 7.8]}
    - {id: b2, label: agent-1, at: [16.5, 7.2], size: [7.5, 7.8]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 1.4], size: [3.8, 4], layout: column}
    - {id: api, kind: apiserver, label: API server, sub: stores every object, at: [5.8, 1.9], size: [8.2, 3.1]}
    - {id: sched, kind: scheduler, label: scheduler, at: [16.6, 1.9], size: [6.3, 3.1]}
    - {id: k0, kind: kubelet, label: kubelet, at: [1, 8.6], size: [5.5, 1.9]}
    - {id: k1, kind: kubelet, label: kubelet, at: [9.25, 8.6], size: [5.5, 1.9]}
    - {id: k2, kind: kubelet, label: kubelet, at: [17.5, 8.6], size: [5.5, 1.9]}
    - {id: pod, kind: pod, label: web, sub: Pending, state: pending, at: [17.5, 11.1], size: [5.5, 2.9], hidden: true}
  links:
    - {from: you, to: api}
    - {from: sched, to: api, dashed: true}
  steps:
    - say: "`kubectl run web --image=nginx:1.27-alpine` sends the description of a **Pod** to the API server: *a Pod named web, with one container made from this image*."
      do:
        - send: {from: you, to: api, label: Pod web}
        - pulse: [api]
    - say: "The API server checks the request and stores the Pod in etcd. `kubectl` prints `pod/web created` and returns. So far the Pod exists only on paper: its status is `Pending`."
      do:
        - set: {id: api, sub: "web: Pending"}
        - send: {from: api, to: you, label: pod/web created, tone: green}
    - say: "The **scheduler** sees a Pod that has no node yet. It compares the three nodes and picks one. In this picture it picks `agent-1`."
      do:
        - send: {from: api, to: sched, label: web has no node}
        - send: {from: sched, to: api, label: agent-1}
        - set: {id: b2, tone: green}
        - show: [pod]
    - say: "The **kubelet** on `agent-1` sees a Pod assigned to its node. It tells the container runtime to download the image and create the container. Status: `ContainerCreating`."
      do:
        - send: {from: api, to: k2, label: your Pod}
        - pulse: [k2]
        - set: {id: pod, sub: creating…}
    - say: "The container starts. The kubelet reports this to the API server, and the Pod's status becomes `Running`."
      do:
        - set: {id: pod, sub: Running, state: running}
        - send: {from: k2, to: api, label: Running, tone: green}
        - set: {id: api, sub: "web: Running"}
    - say: "Notice what `kubectl run` did *not* do: it started nothing itself. It only declared a Pod. The scheduler and one kubelet did the rest, each by watching the API server."
      do:
        - focus: [cp, api, sched, b2, k2, pod]
lab:
  intro: "You will run a web server on your cluster and find out where it landed. The cluster must be running (the top bar says **Cluster running**)."
  setup: |
    kubectl delete pod web cache --ignore-not-found --now >/dev/null 2>&1 || true
  steps:
    - do: "Create a Pod named `web` whose container uses the image `nginx:1.27-alpine`."
      command: kubectl run web --image=nginx:1.27-alpine
      expect:
        cmd: '^(kubectl|k) run\b.*\bweb\b'
        test: |
          kubectl get pod web >/dev/null 2>&1
      note: "`pod/web created` means: the API server has stored your Pod. The container may still be starting."
    - do: "List the Pods. If `STATUS` shows `ContainerCreating`, a node is still downloading the image: run the command again after a few seconds, until you see `Running`."
      command: kubectl get pods
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get pod web -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]
      wait: 60
      note: "`READY 1/1`: one container out of one is ready. Open the **Cluster** tab of the right-hand panel: your Pod has appeared inside one of the node boxes."
    - do: "Find out where the Pod runs. `-o wide` adds the Pod's IP address and its node."
      command: kubectl get pods -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?|--output[= ])wide\b'
      note: "The `NODE` column names the node the scheduler chose. You did not choose it. The `IP` is the Pod's own address inside the cluster."
    - do: "Run the very same `kubectl run` command a second time. It will fail, and that is the point of this step."
      command: kubectl run web --image=nginx:1.27-alpine
      expect:
        cmd: '^(kubectl|k) run\b.*\bweb\b'
        anyExit: true
      note: "`AlreadyExists`: a Pod's name must be unique. Docker refused a second container with the same name in exactly the same way."
    - do: "Your turn, without a hint: start a second Pod, named `cache`, from the image `redis:7-alpine`. Then check that it reaches `Running`."
      solution: |
        kubectl run cache --image=redis:7-alpine
        kubectl get pods
      expect:
        test: |
          [ "$(kubectl get pod cache -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]
          kubectl get pod cache -o jsonpath='{.spec.containers[0].image}' | grep -q 'redis'
      wait: 60
      note: "Two Pods. Run `kubectl get pods -o wide` and compare the `NODE` column: the scheduler decides for each Pod separately, so they may be on different nodes."
---
You have a cluster. Time to run something on it. Kubernetes puts every container into a wrapper called a **Pod**, so you will run your first Pod.

## The Pod: the smallest thing Kubernetes runs

Kubernetes does not run containers directly. It runs **Pods**. A **Pod** is a wrapper around one or more containers that belong together. The containers of a Pod always run on the same node, start and stop together, and share one network address.

Most Pods hold exactly **one** container, and that is all you need for now. Level 2 opens Pods with several.

> **Analogy:** peas in a pod. The pea is your container. The pod is the shell around it, and it is the thing Kubernetes picks up, places on a node and counts. Unlike a real pea pod, most Pods hold a single pea.

Why a wrapper? Kubernetes needs a place to write what it knows about a running thing: its name, its node, its IP address, its status. All of that lives on the Pod, and the container inside stays an ordinary container, like the ones you ran with Docker.

## From `docker run` to `kubectl run`

```bash
docker run -d --name web nginx:1.27-alpine      # Docker: start a container on this machine
kubectl run web --image=nginx:1.27-alpine       # Kubernetes: declare a Pod, the cluster finds it a node
```

- `web` is the name of the Pod.
- `--image=` is the image for its container. Nodes download images from Docker Hub, as Docker does.
- There is no `-d`. `kubectl` never stays attached: it hands the Pod to the API server and returns at once.

The answer is `pod/web created`. Read "created" as "stored". The real work starts after that. Press **play** on the right to follow it.

## Watching it arrive

```bash
kubectl get pods
```

```text
NAME   READY   STATUS              RESTARTS   AGE
web    0/1     ContainerCreating   0          3s
```

`READY` counts containers: `1/1` means one container is ready, out of one. `RESTARTS` counts how often the kubelet had to restart a container of the Pod. `STATUS` tells you which stage the Pod has reached:

| `STATUS` | Meaning |
| --- | --- |
| `Pending` | The Pod is stored, but no node has been chosen yet |
| `ContainerCreating` | A node was chosen; it is downloading the image and creating the container |
| `Running` | The container has started |

> **Good to know:** `docker ps` in the lab does not list your Pod's container. The container is started by the container runtime *inside* the node, and the lab's Docker engine only sees the three node containers themselves.

Now run your first Pod, and watch it appear on a node in the **Cluster** view.

---
title: Requests and limits
scene:
  title: How the scheduler uses a request
  grid: [24, 15]
  boxes:
    - {id: na, label: Node A · 2 CPUs, at: [14, 0], size: [10, 6]}
    - {id: nb, label: Node B · 2 CPUs, at: [14, 7], size: [10, 8]}
  nodes:
    - {id: pod, kind: pod, label: Pod web, sub: requests 500m, at: [0, 5], size: [6, 4]}
    - {id: sched, kind: scheduler, label: Scheduler, at: [8, 5], size: [5, 4]}
    - {id: ra, kind: cpu, label: 300m free, sub: 1700m reserved, at: [15, 1.5], size: [8, 3.5]}
    - {id: rb, kind: cpu, label: 1500m free, sub: 500m reserved, at: [15, 8.3], size: [8, 3]}
    - {id: placed, kind: pod, label: Pod web, at: [15, 11.8], size: [8, 2.2], hidden: true}
  links:
    - {from: pod, to: sched}
  steps:
    - say: "A new Pod asks for `500m` of CPU: half a processor core. That number is its **request**."
      do:
        - pulse: [pod]
    - say: "The **scheduler** must pick a node. For every node it adds up the requests of the Pods already placed there. It never looks at how busy the node really is."
      do:
        - send: {from: pod, to: sched, label: 500m}
        - pulse: [sched]
    - say: "Node A: 1700m of its 2000m are already reserved. Only 300m are free, so the Pod does **not** fit."
      do:
        - send: {from: sched, to: ra, label: "room?"}
        - set: {id: ra, tone: red}
        - pulse: [ra]
    - say: "Node B still has 1500m free. The Pod fits, and the scheduler binds it to node B."
      do:
        - send: {from: sched, to: rb, label: "room?"}
        - set: {id: rb, tone: green}
        - hide: [pod]
        - show: [placed]
        - set: {id: placed, state: running}
    - say: "From now on 500m of node B are **reserved** for this Pod, even while it does nothing. Only 1000m are left for others."
      do:
        - set: {id: rb, label: 1000m free, sub: 1000m reserved}
        - pulse: [rb]
    - say: "The **limit** plays no part in placement. The node enforces it later, while the container runs. And if no node had room, the Pod would stay `Pending`."
      do:
        - focus: [placed, rb, nb]
lab:
  intro: "You will give a Pod requests and limits, see where the cluster keeps count of them, and ask for more than any node has."
  setup: |
    kubectl delete pod sized big --ignore-not-found >/dev/null 2>&1 || true
    rm -f ~/sized.yaml ~/big.yaml
  steps:
    - do: "Create this Pod. Its container reserves a tenth of a core and 64 MiB of memory, and may use at most twice that."
      file:
        path: sized.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: sized
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                resources:
                  requests:
                    cpu: 100m
                    memory: 64Mi
                  limits:
                    cpu: 200m
                    memory: 128Mi
      command: kubectl apply -f sized.yaml
      solution: |
        cat > ~/sized.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: sized
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              resources:
                requests:
                  cpu: 100m
                  memory: 64Mi
                limits:
                  cpu: 200m
                  memory: 128Mi
        EOF
        kubectl apply -f ~/sized.yaml
      expect:
        test: |
          [ "$(kubectl get pod sized -o jsonpath='{.spec.containers[0].resources.requests.cpu}')" = 100m ]
          [ "$(kubectl get pod sized -o jsonpath='{.status.phase}')" = Running ]
      wait: 180
    - do: "Look at the Pod's details and find the two blocks you wrote."
      command: kubectl describe pod sized
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]sized\b'
      note: "Under **Containers** you see `Limits:` and `Requests:` with your numbers. Near the bottom, `QoS Class: Burstable` is a label Kubernetes derived from them. The next lesson explains it."
    - do: "Every node keeps a running total of what has been reserved on it. Print that part of each node's description. `grep -A 5` shows the matching line and the 5 lines after it."
      command: kubectl describe nodes | grep -A 5 "Allocated resources"
      expect:
        cmd: '^(kubectl|k) describe (nodes?|no)\b'
      note: "One block per node. The `Requests` column is what the scheduler counts. One of the nodes now includes the 100m and 64Mi of `sized`."
    - do: "Compare that with what the nodes are **really** using right now. (If the answer is `metrics not available yet`, the cluster has only just started: try again in a minute.)"
      command: kubectl top nodes
      solution: |
        for i in $(seq 1 60); do kubectl top nodes >/dev/null 2>&1 && break; sleep 5; done
        kubectl top nodes
      expect:
        cmd: '^(kubectl|k) top (nodes?|no)\b'
      note: "`kubectl top` shows measured use, not reservations. The two can be far apart: a Pod can reserve a lot and use little. The scheduler only looks at reservations."
    - do: "Now ask for far too much. This Pod requests **100 whole CPU cores**, more than any node in your lab has."
      file:
        path: big.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: big
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                resources:
                  requests:
                    cpu: "100"
                    memory: 64Mi
      command: kubectl apply -f big.yaml
      solution: |
        cat > ~/big.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: big
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              resources:
                requests:
                  cpu: "100"
                  memory: 64Mi
        EOF
        kubectl apply -f ~/big.yaml
      expect:
        test: |
          kubectl get pod big >/dev/null 2>&1
      note: "The command succeeds: the API server accepts the Pod. Whether a node can run it is a separate question."
    - do: "Find out what happened to it. Read the **Events** at the end."
      command: kubectl describe pod big
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]big\b'
      note: "`FailedScheduling … 0/3 nodes are available: 3 Insufficient cpu.` The Pod is `Pending` and will wait forever. Nothing was started \"a bit smaller\"."
    - do: "Your turn. Make `big` run: delete the Pod, lower its CPU request to `100m` in `big.yaml` (the **Files** button opens an editor), and create it again."
      solution: |
        kubectl delete pod big
        sed -i 's/cpu: "100"/cpu: 100m/' ~/big.yaml
        kubectl apply -f ~/big.yaml
      expect:
        test: |
          [ "$(kubectl get pod big -o jsonpath='{.spec.containers[0].resources.requests.cpu}')" = 100m ]
          [ "$(kubectl get pod big -o jsonpath='{.status.phase}')" = Running ]
      wait: 180
      note: "With a request that fits, the scheduler found a node within a second."
---
So far your Pods never said how much CPU or memory they need. Kubernetes then knows nothing: the **scheduler** (the part of the control plane that picks a node for each new Pod) places them blindly, and one greedy container can take everything its node has and starve its neighbours.

You fix this with two numbers per resource, for every container.

| | Meaning | Who uses it |
| --- | --- | --- |
| **Request** | "Reserve at least this much for me" | The scheduler, to choose a node |
| **Limit** | "Never let me use more than this" | The node, while the container runs |

> **Analogy:** a request is a table booked in a restaurant: it is kept for you, whether you come hungry or not. A limit is the house rule "at most three plates per guest".

## In the manifest

```yaml
spec:
  containers:
    - name: web
      image: nginx:1.27-alpine
      resources:
        requests:
          cpu: 100m
          memory: 64Mi
        limits:
          cpu: 200m
          memory: 128Mi
```

Requests and limits belong to a **container**. For a Pod with several containers, Kubernetes adds them up.

## The units

- **CPU** is counted in cores. `1` is one full core. The suffix `m` means *thousandths*: `250m` is a quarter of a core, `100m` a tenth. (`0.1` is the same as `100m`.)
- **Memory** is counted in bytes. `Mi` is a mebibyte (1024 × 1024 bytes) and `Gi` a gibibyte: `128Mi`, `1Gi`.

> **Common mistake:** writing `memory: 128m`. The small `m` still means thousandths, so this asks for 0.128 **bytes**. Memory wants `Mi`.

## What the scheduler does with a request

For each node, the scheduler adds up the requests of the Pods already there and compares the total with the node's size. A new Pod only goes to a node where its request still fits. Press **play** on the right to watch it.

Two consequences are worth remembering:

- The scheduler counts **reservations, not real use**. A node can be idle and still be "full".
- If the request fits on **no** node, the Pod stays `Pending`. Its events say why, for example `Insufficient cpu`.

Limits are different: they are enforced on the node while the container runs. The next lesson shows what happens to a container that goes over.

> **Good to know:** to change the numbers of a Deployment without editing a file, use `kubectl set resources deployment web --requests=cpu=100m,memory=64Mi --limits=memory=128Mi`. It starts a rolling update, like `kubectl set image` in Level 3.

In the lab you will set both numbers, see the nodes count them, and build a Pod that fits nowhere.

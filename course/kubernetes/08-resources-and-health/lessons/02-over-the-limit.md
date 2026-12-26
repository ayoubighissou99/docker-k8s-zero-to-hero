---
title: "Over the limit: throttling, OOMKilled and QoS"
scene:
  title: Too much CPU is slowed down, too much memory is killed
  grid: [24, 14]
  nodes:
    - {id: app, kind: container, label: app, sub: running, state: running, at: [0, 4.5], size: [6, 5]}
    - {id: cpu, kind: cpu, label: CPU, sub: 150m of 200m, at: [9, 1], size: [7, 3.5]}
    - {id: mem, kind: memory, label: Memory, sub: 90Mi of 128Mi, at: [9, 9.5], size: [7, 3.5]}
    - {id: kern, kind: kernel, label: Kernel, sub: of the node, at: [18.5, 5], size: [5.5, 4]}
  links:
    - {from: app, to: cpu}
    - {from: app, to: mem}
  steps:
    - say: "A container runs with a CPU limit of `200m` and a memory limit of `128Mi`. While it stays below both, nobody interferes."
      do:
        - pulse: [app]
    - say: "It gets busy and wants more CPU than its limit. The node's kernel hands out no more than 200m: the container is **throttled**. It works more slowly, but it keeps running."
      do:
        - set: {id: cpu, sub: 200m of 200m, tone: amber}
        - send: {from: kern, to: cpu, label: no more, tone: amber}
        - set: {id: app, sub: slower}
    - say: "Memory is different. A program cannot work with less memory than it is using: there is nothing to slow down."
      do:
        - set: {id: mem, sub: 128Mi of 128Mi, tone: amber}
        - pulse: [mem]
    - say: "So when the container asks for more memory than its limit, the kernel **kills** it. Kubernetes reports the reason `OOMKilled` (out of memory) and exit code 137."
      do:
        - set: {id: mem, tone: red}
        - send: {from: kern, to: app, label: kill, tone: red}
        - set: {id: app, sub: OOMKilled · 137, state: error}
    - say: "The kubelet restarts the container, as after any crash. If the same happens again and again, the restart count grows and the Pod shows `CrashLoopBackOff`."
      do:
        - set: {id: app, sub: restarted, state: running}
        - set: {id: mem, sub: 20Mi of 128Mi, tone: blue}
        - set: {id: cpu, sub: 50m of 200m, tone: blue}
lab:
  intro: "You will run an app that needs more memory than its limit allows, read the evidence, and fix the limit."
  setup: |
    kubectl delete deployment hungry --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pod steady --ignore-not-found >/dev/null 2>&1 || true
    rm -f ~/hungry.yaml ~/steady.yaml
  steps:
    - do: "Create this Deployment. Its program loads 80 MiB of data into memory and then waits. Look at the memory limit."
      file:
        path: hungry.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: hungry
          spec:
            replicas: 1
            selector:
              matchLabels:
                app: hungry
            template:
              metadata:
                labels:
                  app: hungry
              spec:
                containers:
                  - name: app
                    image: python:3.12-alpine
                    command:
                      - python
                      - -c
                      - |
                        import time
                        data = b"x" * (80 * 1024 * 1024)
                        print("loaded 80 MiB of data", flush=True)
                        time.sleep(3600)
                    resources:
                      requests:
                        cpu: 50m
                        memory: 32Mi
                      limits:
                        memory: 64Mi
      command: kubectl apply -f hungry.yaml
      solution: |
        cat > ~/hungry.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: hungry
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: hungry
          template:
            metadata:
              labels:
                app: hungry
            spec:
              containers:
                - name: app
                  image: python:3.12-alpine
                  command:
                    - python
                    - -c
                    - |
                      import time
                      data = b"x" * (80 * 1024 * 1024)
                      print("loaded 80 MiB of data", flush=True)
                      time.sleep(3600)
                  resources:
                    requests:
                      cpu: 50m
                      memory: 32Mi
                    limits:
                      memory: 64Mi
        EOF
        kubectl apply -f ~/hungry.yaml
      expect:
        test: |
          kubectl get pods -l app=hungry -o jsonpath='{.items[*].status.containerStatuses[0].lastState.terminated.reason}{.items[*].status.containerStatuses[0].state.terminated.reason}' | grep -q OOMKilled
      wait: 240
    - do: "Look at the Pod of the Deployment. `-l app=hungry` selects it by its label."
      command: kubectl get pods -l app=hungry
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-l|--selector)[ =]?app=hungry\b'
      note: "The status is `OOMKilled` or `CrashLoopBackOff`, and `RESTARTS` is going up: the program is killed every time it reaches 64 MiB. Run the command again in a few seconds to see the count grow. The Pod's tile on the right shows the restarts too (**↻**)."
    - do: "Read the evidence. Look for `Last State` in the output."
      command: kubectl describe pod -l app=hungry
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)\b.*(-l|--selector)[ =]?app=hungry\b'
      note: "`Last State: Terminated`, `Reason: OOMKilled`, `Exit Code: 137`. That trio always means: this container went over its memory limit."
    - do: "Fix it without touching the file: raise the memory limit of the Deployment to `128Mi`. This starts a rolling update with a new Pod."
      command: kubectl set resources deployment hungry --limits=memory=128Mi
      expect:
        test: |
          [ "$(kubectl get deploy hungry -o jsonpath='{.spec.template.spec.containers[0].resources.limits.memory}')" = 128Mi ]
          [ "$(kubectl get deploy hungry -o jsonpath='{.status.readyReplicas}')" = 1 ]
          kubectl logs deploy/hungry | grep -q 'loaded 80 MiB'
      wait: 180
      note: "The new Pod is `Running` with 0 restarts, and `kubectl logs deploy/hungry` now shows `loaded 80 MiB of data`."
    - do: "Measure what the app really uses. The numbers need up to a minute to appear for a new Pod: if you get `metrics not available yet`, wait a little and run it again."
      command: kubectl top pod -l app=hungry
      solution: |
        for i in $(seq 1 36); do kubectl top pod -l app=hungry --no-headers 2>/dev/null | grep -q hungry && break; sleep 5; done
        kubectl top pod -l app=hungry
      expect:
        cmd: '^(kubectl|k) top (pods?|po)\b.*(-l|--selector)[ =]?app=hungry\b'
        test: |
          kubectl top pod -l app=hungry --no-headers 2>/dev/null | grep -q hungry
      wait: 180
      note: "Under `MEMORY(bytes)` you see a little under 90Mi: more than the old limit of 64Mi, less than the new 128Mi. Measuring first and then choosing the limit is the right order."
    - do: "Your turn. Create a Pod named `steady` from the image `nginx:1.27-alpine` whose QoS class is **Guaranteed**. Check with `kubectl describe pod steady`."
      solution: |
        cat > ~/steady.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: steady
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              resources:
                requests:
                  cpu: 100m
                  memory: 64Mi
                limits:
                  cpu: 100m
                  memory: 64Mi
        EOF
        kubectl apply -f ~/steady.yaml
      expect:
        test: |
          [ "$(kubectl get pod steady -o jsonpath='{.status.qosClass}')" = Guaranteed ]
      wait: 60
      note: "CPU and memory limits on every container, and requests equal to them: that is the whole recipe. `hungry` is only `Burstable`, because its limit is higher than its request."
---
A limit is a promise that a container will not take more than its share. But what does Kubernetes do when the program inside wants more? The answer is different for CPU and for memory.

| | Over the **CPU** limit | Over the **memory** limit |
| --- | --- | --- |
| What happens | The container is **throttled**: it gets no more CPU time than the limit | The container is **killed** |
| What you see | The app is slow | `OOMKilled`, exit code 137, restarts |

CPU can be given in smaller portions: the program just advances more slowly. Memory cannot: a program cannot keep working with less memory than it already uses. So the node's kernel ends it. **OOM** means "out of memory". Exit code 137 is 128 + 9, the mark of a process that was killed by force.

The kubelet then restarts the container, as it does after any crash. If the app needs that memory every time, you get a loop:

```text
NAME                      READY   STATUS             RESTARTS      AGE
hungry-7c9f5b6d8c-x2x4q   0/1     CrashLoopBackOff   3 (20s ago)   70s
```

`kubectl describe pod` gives the proof:

```text
    Last State:     Terminated
      Reason:       OOMKilled
      Exit Code:    137
```

Press **play** on the right to compare the two cases.

## When the node itself runs out: QoS classes

Limits may add up to more than a node really has. If the node runs short of memory, the kubelet **evicts** Pods: it stops them to save the node. Which ones go first depends on their **QoS class** (quality of service), which Kubernetes works out from your requests and limits:

| Class | You get it when… | Evicted |
| --- | --- | --- |
| `Guaranteed` | every container has CPU **and** memory limits, with requests equal to them | last |
| `Burstable` | at least one request or limit is set, but not as above | in between |
| `BestEffort` | nothing is set at all | first |

You cannot choose the class directly. `kubectl describe pod` prints it as `QoS Class:`, and it is stored in the Pod's `status.qosClass`.

> **Good to know:** if you write only a limit, Kubernetes sets the request to the same value.

> **Key idea:** too much CPU makes a container slow; too much memory gets it killed. Set memory limits from what the app really uses, which `kubectl top pod` shows.

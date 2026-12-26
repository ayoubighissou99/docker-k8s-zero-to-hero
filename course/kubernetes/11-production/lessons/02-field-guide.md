---
title: A field guide to failures
scene:
  title: Where did the Pod get stuck?
  grid: [24, 17]
  nodes:
    - {id: s1, kind: scheduler, label: Find a node, at: [0, 0], size: [9, 2]}
    - {id: s2, kind: image, label: Pull the image, at: [0, 3], size: [9, 2]}
    - {id: s3, kind: config, label: Create container, at: [0, 6], size: [9, 2]}
    - {id: s4, kind: container, label: Run the program, at: [0, 9], size: [9, 2]}
    - {id: s5, kind: check, label: Pass readiness, at: [0, 12], size: [9, 2]}
    - {id: s6, kind: service, label: Get traffic, at: [0, 15], size: [9, 2]}
    - {id: n1, kind: note, label: Pending, tone: red, at: [10, 0], size: [14, 2], hidden: true}
    - {id: n2, kind: note, label: ImagePullBackOff, tone: red, at: [10, 3], size: [14, 2], hidden: true}
    - {id: n3, kind: note, label: CreateContainerConfigError, tone: red, at: [10, 6], size: [14, 2], hidden: true}
    - {id: n4, kind: note, label: "CrashLoopBackOff, OOMKilled", tone: red, at: [10, 9], size: [14, 2], hidden: true}
    - {id: n5, kind: note, label: "Running, but READY 0/1", tone: red, at: [10, 12], size: [14, 2], hidden: true}
    - {id: n6, kind: note, label: Service has no endpoints, tone: red, at: [10, 15], size: [14, 2], hidden: true}
  links:
    - {from: s1, to: s2}
    - {from: s2, to: s3}
    - {from: s3, to: s4}
    - {from: s4, to: s5}
    - {from: s5, to: s6}
  steps:
    - say: "Every Pod passes the same stages, in this order. A failure stops it at one stage, and the STATUS column tells you which one."
      do:
        - pulse: [s1, s2, s3, s4, s5, s6]
    - say: "**Find a node.** If no node fits (too little free CPU or memory, a taint, a `nodeSelector`, a claim that is not bound), the Pod stays `Pending`. `describe` shows a `FailedScheduling` event."
      do:
        - set: {id: s1, state: error}
        - show: [n1]
    - say: "**Pull the image.** A typo in the name or the tag, or a private registry without credentials, gives `ErrImagePull`, then `ImagePullBackOff` while the node waits before it tries again."
      do:
        - set: {id: s1, state: ok}
        - set: {id: s2, state: error}
        - show: [n2]
    - say: "**Create the container.** If the Pod refers to a ConfigMap, a Secret or a key that does not exist, the container cannot be built: `CreateContainerConfigError`."
      do:
        - set: {id: s2, state: ok}
        - set: {id: s3, state: error}
        - show: [n3]
    - say: "**Run the program.** If it exits, it is restarted with a longer pause each time: `CrashLoopBackOff`. If it used more memory than its limit, the reason is `OOMKilled`."
      do:
        - set: {id: s3, state: ok}
        - set: {id: s4, state: error}
        - show: [n4]
    - say: "**Pass the readiness probe.** Until it passes, the Pod is `Running` but `READY 0/1`, and no Service sends it traffic."
      do:
        - set: {id: s4, state: ok}
        - set: {id: s5, state: error}
        - show: [n5]
    - say: "**Get traffic.** A Service uses only ready Pods whose labels match its selector. If nothing matches, it has no endpoints and nobody answers."
      do:
        - set: {id: s5, state: ok}
        - set: {id: s6, state: error}
        - show: [n6]
lab:
  intro: "The namespace `failures` holds three broken Deployments: `search`, `cart` and `report`. Each one is stuck at a different stage."
  setup: |
    kubectl create namespace failures >/dev/null 2>&1 || true
    kubectl delete deployment search cart report -n failures --ignore-not-found >/dev/null 2>&1
    kubectl apply -n failures -f - >/dev/null <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: search
    spec:
      replicas: 1
      selector:
        matchLabels:
          app: search
      template:
        metadata:
          labels:
            app: search
        spec:
          containers:
            - name: search
              image: nginx:1.27-alpine
              resources:
                requests:
                  cpu: "50"
                  memory: 32Mi
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: cart
    spec:
      replicas: 1
      selector:
        matchLabels:
          app: cart
      template:
        metadata:
          labels:
            app: cart
        spec:
          containers:
            - name: cart
              image: ngnix:1.27-alpine
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: report
    spec:
      replicas: 1
      selector:
        matchLabels:
          app: report
      template:
        metadata:
          labels:
            app: report
        spec:
          terminationGracePeriodSeconds: 2
          containers:
            - name: report
              image: python:3.12-alpine
              command:
                - python
                - -u
                - -c
                - |
                  print("report: loading 60 MB of sales data")
                  data = b"x" * 60_000_000
                  open("/tmp/ready", "w").close()
                  print("report: ready")
                  import time
                  time.sleep(10**9)
              readinessProbe:
                exec:
                  command: ["test", "-f", "/tmp/ready"]
                periodSeconds: 2
              resources:
                requests:
                  memory: 16Mi
                limits:
                  memory: 32Mi
    EOF
  steps:
    - do: "Get the overview. Three Deployments, three different statuses."
      command: kubectl get pods -n failures
      expect:
        cmd: '^(kubectl|k) (?=.*\bfailures\b).*\bget (pods?|po|all)\b'
      note: "`search` is `Pending`, `cart` shows `ErrImagePull` or `ImagePullBackOff`, and `report` switches between `OOMKilled` and `CrashLoopBackOff`. Each status names a stage of the field guide."
    - do: "`search` is `Pending`: no node accepted it. The reason is in the Events of the Pod."
      command: kubectl describe pod -n failures -l app=search
      expect:
        cmd: '^(kubectl|k) (?=.*\bfailures\b).*\bdescribe (pods?|po)\b.*\bsearch\b'
      note: "The `FailedScheduling` event says `0/3 nodes are available: 3 Insufficient cpu`. Now look at `Requests` a little higher: `cpu: 50`. That is fifty whole CPUs. Somebody forgot the `m`."
    - do: "Fix the request. `kubectl set resources` changes requests and limits in the Pod template of a Deployment. `50m` is fifty thousandths of a CPU."
      command: kubectl set resources deployment/search -n failures --requests=cpu=50m
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy search -n failures -o jsonpath='{.status.readyReplicas}')" = 1 ]
      note: "A new Pod was created, a node accepted it at once, and it is `Running`."
    - do: "Next: `cart`. The image cannot be pulled. Again the Events tell you why."
      command: kubectl describe pod -n failures -l app=cart
      expect:
        cmd: '^(kubectl|k) (?=.*\bfailures\b).*\bdescribe (pods?|po)\b.*\bcart\b'
      note: "Read the `Failed` events slowly: the node tried to pull `ngnix:1.27-alpine`. The letters `g` and `n` are swapped. A registry cannot tell a typo from an image that does not exist."
    - do: "Correct the image name with `kubectl set image` (Level 3). The container is named `cart`."
      command: kubectl set image deployment/cart -n failures cart=nginx:1.27-alpine
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy cart -n failures -o jsonpath='{.status.readyReplicas}')" = 1 ]
          kubectl get deploy cart -n failures -o jsonpath='{.spec.template.spec.containers[0].image}' | grep -q '^nginx:'
    - do: "Last one: `report` starts, dies, and starts again. Look at the state of its container."
      command: kubectl describe pod -n failures -l app=report
      expect:
        cmd: '^(kubectl|k) (?=.*\bfailures\b).*\bdescribe (pods?|po)\b.*\breport\b'
      note: "`Last State: Terminated`, `Reason: OOMKilled`, `Exit Code: 137`. Under `Limits` you see `memory: 32Mi`. The logs (`kubectl logs deployment/report -n failures --previous`) end with `loading 60 MB of sales data`: the program needs more memory than it is allowed to use."
    - do: "Your turn. Give `report` enough memory: set the memory **limit** of the Deployment to `128Mi`. You have used the command for this a moment ago, with another option."
      solution: |
        kubectl set resources deployment/report -n failures --limits=memory=128Mi
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy report -n failures -o jsonpath='{.status.readyReplicas}')" = 1 ]
          [ -n "$(kubectl get deploy report -n failures -o jsonpath='{.spec.template.spec.containers[0].resources.limits.memory}')" ]
      note: "Three failures, three stages, three different places to look. Run `kubectl get pods -n failures` one last time: everything is `Running` and `1/1`."
---
Most failures you will ever meet belong to a short list. Each has a name that appears in the `STATUS` column of `kubectl get pods`, and the name tells you **how far the Pod got** before it was stopped. That tells you where to look.

Press **play** on the right: a Pod has to find a node, pull its image, create its container, run its program, pass its readiness probe, and only then receive traffic.

## The guide

| You see | It means | Look here |
| --- | --- | --- |
| `Pending` | No node accepted the Pod | `describe pod` → Events: `FailedScheduling` |
| `ErrImagePull`, `ImagePullBackOff` | The node cannot download the image | `describe pod` → Events |
| `CreateContainerConfigError` | A ConfigMap, Secret or key is missing | `describe pod` → Events |
| `CrashLoopBackOff` | The program starts, exits, and is restarted | `logs --previous`, then `describe` |
| `OOMKilled` | The container used more memory than its limit | `describe pod` → `Last State` |
| `Running`, but `READY 0/1` | The readiness probe fails | `describe pod` → Events |
| Service gives no answer | The Service has no endpoints | `get endpointslices` |

## The usual causes

- **Pending:** a request that is larger than the free CPU or memory of every node, a taint without a toleration, a `nodeSelector` that no node matches, or a PersistentVolumeClaim that cannot be bound (Levels 6, 8 and 9).
- **ImagePullBackOff:** a typo in the image name or tag, or a private registry without credentials.
- **CreateContainerConfigError:** the Pod names a ConfigMap, a Secret or a key that does not exist in its namespace (Level 5).
- **CrashLoopBackOff:** the program itself ends: a wrong command, a missing setting, a bug. The logs of the previous run say which.
- **OOMKilled:** the kernel killed the container, with **exit code 137**. After a few kills the status changes to `CrashLoopBackOff`, but `Last State` still says `OOMKilled`. Raise the limit, or make the program use less memory.
- **READY 0/1:** the probe asks the wrong port or path, or the program really is not ready (Level 8). If `RESTARTS` grows while the logs look normal, suspect the *liveness* probe instead.
- **No endpoints:** the selector of the Service does not match the labels of the Pods, or no matching Pod is ready (Level 4). If there *are* endpoints but connections are refused, compare the `targetPort` with the port the program listens on.

> **Key idea:** the status tells you the stage. The stage tells you the command: Events for everything before the program starts, logs once it has started.

> **Common mistake:** asking for the logs of a Pod that is `Pending` or in `ImagePullBackOff`. No container ever started, so there are no logs. The answer is in the Events.

In the lab you repair three applications that are stuck at three different stages.

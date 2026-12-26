---
title: The life of a Pod
scene:
  title: From Pending to finished
  grid: [24, 14]
  boxes:
    - {id: node, label: A node, at: [14.5, 0], size: [9.5, 11]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, sub: apply, at: [0, 5], size: [5, 4]}
    - {id: sched, kind: scheduler, label: Scheduler, at: [6.5, 0.5], size: [6.5, 3]}
    - {id: pod, kind: pod, label: Pod once, sub: "phase: Pending", at: [6.5, 5], size: [6.5, 4], hidden: true}
    - {id: kubelet, kind: kubelet, label: kubelet, at: [15.5, 1.4], size: [7.5, 2.6]}
    - {id: ctr, kind: container, label: container, sub: "state: Waiting", at: [15.5, 5.6], size: [7.5, 4], hidden: true}
    - {id: rule, kind: note, label: "restartPolicy decides what happens next", at: [3, 11.6], size: [20, 2], hidden: true}
  links:
    - {from: you, to: pod}
    - {from: pod, to: ctr, dashed: true}
  steps:
    - say: "`kubectl apply` stores the Pod in the cluster. It exists, but it runs nowhere yet. Its **phase** is `Pending`."
      do:
        - show: [pod]
        - send: {from: you, to: pod, label: apply}
        - set: {id: pod, state: pending}
    - say: "The scheduler picks a node. The kubelet on that node downloads the image and creates the container. The Pod is still `Pending`, and its container is `Waiting`."
      do:
        - send: {from: sched, to: pod, label: this node}
        - send: {from: pod, to: kubelet}
        - show: [ctr]
        - set: {id: ctr, state: pending}
        - pulse: [kubelet]
    - say: "The program starts. The container is `Running`, and so is the Pod."
      do:
        - set: {id: ctr, state: running, sub: "state: Running"}
        - set: {id: pod, state: running, sub: "phase: Running"}
    - say: "The program ends with exit code 0. The container is now `Terminated`. What happens next depends on the Pod's `restartPolicy`."
      do:
        - set: {id: ctr, state: stopped, sub: "Terminated, exit 0"}
        - show: [rule]
        - pulse: [ctr]
    - say: "With `Never`, or with `OnFailure` because code 0 is a success, the Pod is finished: phase `Succeeded`. An exit code other than 0 would give `Failed` with `Never`."
      do:
        - set: {id: rule, label: "restartPolicy: Never → the Pod is finished"}
        - set: {id: pod, state: ok, sub: "phase: Succeeded"}
    - say: "With `Always`, the default, the kubelet starts the container again: same Pod, same node. `RESTARTS` goes up by one, and the phase stays `Running`."
      do:
        - set: {id: rule, label: "restartPolicy: Always → start it again"}
        - send: {from: kubelet, to: ctr, label: restart, tone: amber}
        - set: {id: ctr, state: running, sub: "Running, restarts: 1"}
        - set: {id: pod, state: running, sub: "phase: Running"}
lab:
  intro: "You will run the same short task under two restart policies, and read its story in `describe`. Keep an eye on the **Cluster** view on the right."
  setup: |
    mkdir -p ~/pods
    rm -f ~/pods/fail.yaml
    cat > ~/pods/once.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: once
    spec:
      restartPolicy: Never
      containers:
        - name: task
          image: busybox:1.36
          command: ["sh", "-c", "echo working; sleep 5; echo done"]
    EOF
    cat > ~/pods/again.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: again
    spec:
      restartPolicy: Always
      containers:
        - name: task
          image: busybox:1.36
          command: ["sh", "-c", "echo working; sleep 5; echo done"]
    EOF
    kubectl delete pod once again fail --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "This Pod runs a task that takes five seconds, and it must **not** be restarted afterwards. Create the file and apply it."
      file:
        path: pods/once.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: once
          spec:
            restartPolicy: Never
            containers:
              - name: task
                image: busybox:1.36
                command: ["sh", "-c", "echo working; sleep 5; echo done"]
      command: kubectl apply -f ~/pods/once.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bonce\.yaml\b'
        test: |
          [ "$(kubectl get pod once -o jsonpath='{.spec.restartPolicy}' 2>/dev/null)" = Never ]
      wait: 30
      note: "In the Cluster view the Pod goes from waiting (`ContainerCreating`) to running, and a few seconds later to `Completed`."
    - do: "Wait about ten seconds, then look at the Pod."
      command: kubectl get pod once
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get pod once -o jsonpath='{.status.phase}' 2>/dev/null)" = Succeeded ]
      wait: 90
      note: "`STATUS` is `Completed` and `READY` is `0/1`: nothing runs any more. The phase behind it is `Succeeded`. The Pod stays in the list until you delete it, so you can still read its output with `kubectl logs once`."
    - do: "Read the story of this Pod. Look for `State`, `Exit Code` and, at the very end, `Events`."
      command: kubectl describe pod once
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]once\b'
      note: "`State: Terminated`, `Reason: Completed`, `Exit Code: 0`. The Events read like a diary: `Scheduled` (a node was chosen), `Pulled` (the image is on the node; `Pulling` comes first when it had to be downloaded), `Created`, `Started`."
    - do: "Now the same task with `restartPolicy: Always`, which is also what you get when you leave the field out. Create the file and apply it."
      file:
        path: pods/again.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: again
          spec:
            restartPolicy: Always
            containers:
              - name: task
                image: busybox:1.36
                command: ["sh", "-c", "echo working; sleep 5; echo done"]
      command: kubectl apply -f ~/pods/again.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bagain\.yaml\b'
        test: |
          [ "$(kubectl get pod again -o jsonpath='{.spec.restartPolicy}' 2>/dev/null)" = Always ]
      wait: 30
    - do: "Wait about fifteen seconds and look at it. Run the command a few times."
      command: kubectl get pod again
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get pod again -o jsonpath='{.status.containerStatuses[0].restartCount}' 2>/dev/null)" -ge 1 ]
      wait: 120
      note: "`RESTARTS` keeps growing: every time the task ends, the kubelet starts it again. Between two runs the status shows `Completed` or `CrashLoopBackOff` (the next lesson explains that word). `Always` suits a server, not a task that is meant to finish."
    - do: "**Your turn.** Write `~/pods/fail.yaml` (copy `once.yaml` in the **Files** window and change it): a Pod named `fail`, image `busybox:1.36`, that must not be restarted and whose command is `sh -c \"exit 3\"`. Apply it, and check that its status becomes `Error`."
      solution: |
        cat > ~/pods/fail.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: fail
        spec:
          restartPolicy: Never
          containers:
            - name: task
              image: busybox:1.36
              command: ["sh", "-c", "exit 3"]
        EOF
        kubectl apply -f ~/pods/fail.yaml
      expect:
        test: |
          [ "$(kubectl get pod fail -o jsonpath='{.status.phase}' 2>/dev/null)" = Failed ]
          [ "$(kubectl get pod fail -o jsonpath='{.status.containerStatuses[0].state.terminated.exitCode}' 2>/dev/null)" = 3 ]
      wait: 90
      note: "The program ended with an error and may not be restarted, so the phase is `Failed` (shown as `Error`). `kubectl describe pod fail` shows `Exit Code: 3`."
    - do: "Tidy up: delete the three Pods of this lesson. `again` would otherwise restart for ever."
      command: kubectl delete pod once again fail
      expect:
        test: |
          ! kubectl get pod once >/dev/null 2>&1
          ! kubectl get pod again >/dev/null 2>&1
          ! kubectl get pod fail >/dev/null 2>&1
      wait: 90
      note: "The files are still in `~/pods`, so you can bring any of these Pods back with `kubectl apply -f`."
---
In the Docker track you learned that a container lives exactly as long as its main program. A Pod wraps containers, so it has a life of its own. Kubernetes sums it up in one word: the Pod's **phase**.

## The phases

| Phase | Meaning |
| --- | --- |
| `Pending` | The cluster accepted the Pod, but its containers are not running yet: it waits for a node, or the image is still downloading |
| `Running` | The Pod is on a node, and at least one container is running, starting or restarting |
| `Succeeded` | All containers ended with exit code 0, and will not be restarted |
| `Failed` | All containers ended, and at least one of them with an error (an exit code other than 0) |

The `STATUS` column of `kubectl get pods` is more detailed than the phase. It shows `ContainerCreating` while a Pending Pod is being prepared, `Completed` for Succeeded, and `Error` for Failed.

Each **container** in the Pod also has a state of its own: `Waiting` (not running yet), `Running`, or `Terminated` (ended, with an exit code). `kubectl describe pod` shows it.

## Who restarts a container?

When a container ends, the kubelet reads the Pod's `restartPolicy`:

| `restartPolicy` | Starts the container again… | Good for |
| --- | --- | --- |
| `Always` (default) | whenever it ends, even with code 0 | Servers that must stay up |
| `OnFailure` | only when it ended with an error | Tasks to retry until they succeed |
| `Never` | never | Tasks that run once |

A restart happens **inside the same Pod**, on the same node; the `RESTARTS` column counts them. With `Always`, a container that ends is always started again, so the Pod never finishes by itself.

## A Pod that runs a task

The Pods of this lesson run a short task instead of a server:

```yaml
spec:
  restartPolicy: Never
  containers:
    - name: task
      image: busybox:1.36
      command: ["sh", "-c", "echo working; sleep 5; echo done"]
```

`command` replaces the program that the image starts by default, like the words after the image name in `docker run` (more on this in lesson 6). `busybox` is a tiny image that contains a shell and the common Linux tools.

## Reading the story afterwards

You met the **Events** in Level 1: the diary at the end of `kubectl describe pod`. For a healthy Pod it reads `Scheduled`, `Pulling`, `Pulled`, `Created`, `Started`. Above the Events, the container section shows the `State` of each container and, when it has ended, its `Exit Code`.

During the lab, watch the **Cluster** view on the right. It draws every Pod on its node, coloured by status, with a `↻` counter for restarts.

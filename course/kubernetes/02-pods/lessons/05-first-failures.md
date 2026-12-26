---
title: "First failures: ImagePullBackOff and CrashLoopBackOff"
scene:
  title: Two ways to fail, two places to look
  grid: [24, 14]
  nodes:
    - {id: kubelet, kind: kubelet, label: kubelet, at: [0, 5], size: [6, 4]}
    - {id: reg, kind: registry, label: Registry, sub: Docker Hub, at: [8.5, 0], size: [7, 3.6]}
    - {id: ctr, kind: container, label: container, sub: not created, at: [8.5, 6.2], size: [7, 4], state: "off"}
    - {id: events, kind: warning, label: Events, sub: describe pod, at: [17.5, 0], size: [6.5, 3.6], hidden: true}
    - {id: logs, kind: file, label: Logs, sub: logs --previous, at: [17.5, 6.2], size: [6.5, 4], hidden: true}
    - {id: status, kind: note, label: "STATUS: ContainerCreating", at: [2, 11.6], size: [20, 2]}
  links:
    - {from: kubelet, to: reg}
    - {from: kubelet, to: ctr}
    - {from: reg, to: events, dashed: true}
    - {from: ctr, to: logs, dashed: true}
  steps:
    - say: "To run a Pod, the kubelet has two jobs: **download the image**, then **start the program** and keep it running. Each job can fail, and each failure has its own name."
      do:
        - pulse: [kubelet]
    - say: "Failure 1: the image name has a typo. The registry answers *not found*, and the status becomes `ErrImagePull`."
      do:
        - send: {from: kubelet, to: reg, label: "nginx:1.27-alpin ?"}
        - send: {from: reg, to: kubelet, label: not found, tone: red}
        - set: {id: reg, tone: red}
        - set: {id: status, label: "STATUS: ErrImagePull", tone: red}
    - say: "The kubelet tries again, and waits longer after every failure. While it waits, the status is `ImagePullBackOff`. No container exists, so there are **no logs**. The reason is in the **Events**."
      do:
        - set: {id: status, label: "STATUS: ImagePullBackOff", tone: red}
        - show: [events]
        - send: {from: reg, to: events, label: Failed to pull, tone: red}
        - pulse: [events]
    - say: "Failure 2: this time the image is fine and the container starts. But the program inside ends at once with an error."
      do:
        - hide: [events]
        - set: {id: reg, tone: green}
        - send: {from: reg, to: ctr, label: image, tone: green}
        - set: {id: ctr, state: error, sub: "ended, exit 127"}
        - set: {id: status, label: "STATUS: Error", tone: red}
    - say: "The kubelet restarts it. It crashes again. `RESTARTS` grows, and between two tries the status is `CrashLoopBackOff`: a loop of crashes, with the same growing wait."
      do:
        - send: {from: kubelet, to: ctr, label: restart, tone: amber}
        - set: {id: ctr, state: error, sub: "restarts: 3"}
        - set: {id: status, label: "STATUS: CrashLoopBackOff", tone: red}
    - say: "The program did run, so it left a message behind. `kubectl logs --previous` prints the output of the attempt that crashed."
      do:
        - show: [logs]
        - send: {from: ctr, to: logs, label: last words, tone: amber}
        - pulse: [logs]
lab:
  intro: "You will break two Pods on purpose, find the reason for each failure, and repair them. Watch them turn red in the **Cluster** view."
  setup: |
    mkdir -p ~/pods
    cat > ~/pods/typo.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: typo
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpin
    EOF
    cat > ~/pods/crash.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: crash
    spec:
      containers:
        - name: app
          image: busybox:1.36
          command: ["sh", "-c", "echo starting app; sleeep 3600"]
    EOF
    kubectl delete pod typo crash --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "This manifest has a mistake in the image tag: `alpin` instead of `alpine`. Create the file as it is, and apply it."
      file:
        path: pods/typo.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: typo
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpin
      command: kubectl apply -f ~/pods/typo.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\btypo\.yaml\b'
        test: |
          kubectl get pod typo >/dev/null 2>&1
      wait: 30
      note: "`pod/typo created`: the API server accepted it, because the manifest is valid. It cannot know that the image does not exist. Only the kubelet finds out, when it tries to download it."
    - do: "Ask the Pod what is wrong. Read `State` and `Reason` in the container section, then the Events at the end."
      command: kubectl describe pod typo
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]typo\b'
        test: |
          kubectl get pod typo -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}' | grep -Eq 'ErrImagePull|ImagePullBackOff'
      wait: 90
      note: "`State: Waiting`, `Reason: ErrImagePull` or `ImagePullBackOff`. The Events name the cause: `Failed to pull image \"nginx:1.27-alpin\"` … `not found`. `kubectl logs typo` would only say that the container is waiting to start."
    - do: "Repair it. Correct the tag to `nginx:1.27-alpine` (edit the file with the **Files** button, or click **Create this file** to get the corrected version), then apply the file again."
      file:
        path: pods/typo.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: typo
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/pods/typo.yaml
      solution: |
        sed -i 's/alpin$/alpine/' ~/pods/typo.yaml
        kubectl apply -f ~/pods/typo.yaml
      expect:
        test: |
          [ "$(kubectl get pod typo -o jsonpath='{.spec.containers[0].image}' 2>/dev/null)" = nginx:1.27-alpine ]
          [ "$(kubectl get pod typo -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
      wait: 180
      note: "`pod/typo configured`: the image is one of the few things you may change on a living Pod. The kubelet downloads the right image and the Pod turns green."
    - do: "The second broken Pod: its image is fine, but the command contains a typo (`sleeep`). Create the file and apply it."
      file:
        path: pods/crash.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: crash
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sh", "-c", "echo starting app; sleeep 3600"]
      command: kubectl apply -f ~/pods/crash.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bcrash\.yaml\b'
        test: |
          kubectl get pod crash >/dev/null 2>&1
      wait: 30
    - do: "Look at the Pod. Run the command a few times over twenty seconds."
      command: kubectl get pod crash
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get pod crash -o jsonpath='{.status.containerStatuses[0].restartCount}' 2>/dev/null)" -ge 1 ]
      wait: 120
      note: "`STATUS` moves between `Error` and `CrashLoopBackOff`, and `RESTARTS` grows. The Cluster view shows the same: a red Pod with a `↻` counter."
    - do: "The container did run for a moment, so it has logs. `--previous` shows the output of the attempt **before** the current one."
      command: kubectl logs crash --previous
      expect:
        cmd: '^(kubectl|k) logs\b(?=.*\bcrash\b)(?=.*(--previous|-p)\b)'
      note: "`starting app`, then `sh: sleeep: not found`. There is the reason, in the program's own words. `kubectl describe pod crash` would add `Exit Code: 127` under `Last State`."
    - do: "**Your turn.** Repair the Pod `crash`: correct `sleeep` to `sleep` in `~/pods/crash.yaml`. A `command` cannot be changed on a living Pod, so delete the Pod and create it again from the corrected file."
      solution: |
        sed -i 's/sleeep/sleep/' ~/pods/crash.yaml
        kubectl delete -f ~/pods/crash.yaml
        kubectl apply -f ~/pods/crash.yaml
      expect:
        test: |
          kubectl get pod crash -o jsonpath='{.spec.containers[0].command}' | grep -q '; sleep 3600'
          [ -n "$(kubectl get pod crash -o jsonpath='{.status.containerStatuses[0].state.running.startedAt}' 2>/dev/null)" ]
          [ "$(kubectl get pod crash -o jsonpath='{.status.containerStatuses[0].restartCount}' 2>/dev/null)" = 0 ]
      wait: 120
      note: "A new Pod with the same name: `RESTARTS` is back to 0 and it stays `Running`. If you try `kubectl apply` without deleting first, the API server answers `Forbidden: pod updates may not change fields other than…`."
---
Sooner or later, `kubectl get pods` shows something other than `Running`. Two statuses cover most first failures. Both end in **BackOff**, which means: *it failed, I will try again, and I wait longer after every failure* (a few seconds at first, then longer and longer, up to several minutes).

## `ImagePullBackOff`: the image does not arrive

The kubelet cannot download the image. You first see `ErrImagePull` (the download failed), then `ImagePullBackOff` (waiting before the next try). The usual causes:

- a typo in the image name or tag,
- an image that does not exist, or that needs a login,
- no connection to the registry.

The container was never created, so there are no logs to read. The cause is in the Events of `kubectl describe pod`:

```text
Warning  Failed  kubelet  Failed to pull image "nginx:1.27-alpin": … not found
```

## `CrashLoopBackOff`: the program keeps ending

The image arrived and the container started, but its program ended. The kubelet restarted it, it ended again, and so on: a *crash loop*. The usual causes: a wrong `command`, a missing setting, a bug in the app.

This time the program ran, so it left output behind:

```bash
kubectl logs crash              # the current attempt
kubectl logs crash --previous   # the attempt before: the one that crashed
```

`kubectl describe pod` adds the exit code, under `Last State`. Empty logs mean that the program could not even be started; `describe` then shows why.

| Status | What failed | Where to look |
| --- | --- | --- |
| `ErrImagePull`, `ImagePullBackOff` | Downloading the image | Events in `describe pod` |
| `CrashLoopBackOff` | The program in the container | `logs`, `logs --previous`, then `describe pod` |

## Repairing a Pod

Correct the manifest first. Then:

- If you changed only the **image**, `kubectl apply -f` updates the living Pod.
- Almost everything else in the `spec` of a Pod (`command`, `env`, the list of containers) **cannot be changed after creation**. Delete the Pod and create it again:

```bash
kubectl delete -f crash.yaml
kubectl apply -f crash.yaml
```

> **Good to know:** this is a limit of Pods that you manage yourself. In Level 3, a Deployment replaces Pods for you whenever their description changes.

> **Remember:** `get` shows *that* something is wrong. `describe` and `logs` show *why*. Read first, then repair.

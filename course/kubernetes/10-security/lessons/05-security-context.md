---
title: Limit what a container can do
scene:
  title: Taking powers away from a container
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container, at: [0, 0], size: [10, 14]}
  nodes:
    - {id: app, kind: process, label: The app, sub: runs as root, at: [1.5, 1.5], size: [7, 3], tone: red}
    - {id: fs, kind: folder, label: Its files, sub: writable, at: [1.5, 5.5], size: [7, 3], tone: red}
    - {id: caps, kind: key, label: Capabilities, sub: some root powers, at: [1.5, 9.5], size: [7, 3], tone: red}
    - {id: filter, kind: policy, label: seccomp, sub: filter, at: [12, 5.5], size: [5, 3], hidden: true}
    - {id: kernel, kind: kernel, label: Kernel, sub: of the node, at: [19, 5.5], size: [5, 3]}
    - {id: lockn, kind: lock, label: No way back up, at: [12, 10.5], size: [9, 2], hidden: true}
  links:
    - {from: app, to: kernel, dashed: true}
  steps:
    - say: "By default most containers run as **root**, may write anywhere in their own filesystem, and hold a set of root powers. Whoever breaks into the app inherits all of it."
      do:
        - pulse: [app, fs, caps]
    - say: "`runAsUser: 1000` starts the program as an ordinary user. `runAsNonRoot: true` is the safety catch: Kubernetes refuses to start a container that would run as root."
      do:
        - set: {id: app, sub: runs as user 1000, tone: green}
    - say: "`readOnlyRootFilesystem: true`: nothing can be changed or installed in the container's own files. Data that must be written goes to a volume."
      do:
        - set: {id: fs, sub: read-only, tone: green}
    - say: "`capabilities: drop: [\"ALL\"]` removes the pieces of root power, such as changing the owner of files or opening low port numbers."
      do:
        - set: {id: caps, sub: none left, tone: green}
    - say: "`allowPrivilegeEscalation: false`: no program started in the container can ever gain more rights than the first one had."
      do:
        - show: [lockn]
        - pulse: [lockn]
    - say: "`seccompProfile: RuntimeDefault` puts a filter between the container and the **kernel** it shares with the node: rarely needed, dangerous system calls are refused."
      do:
        - show: [filter]
        - send: {from: app, to: filter, label: system call}
        - send: {from: filter, to: kernel, tone: green}
lab:
  intro: "You will compare an ordinary Pod with a hardened one, then repair a Pod that Kubernetes refuses to start."
  setup: |
    kubectl create namespace payments >/dev/null 2>&1 || true
  steps:
    - do: "Start an ordinary Pod, with no security settings."
      command: kubectl run root-pod --image=busybox:1.36 -n payments -- sleep infinity
      expect:
        test: |
          [ "$(kubectl get pod root-pod -n payments -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 90
    - do: "Ask the container which user it runs as. `id` prints the current user."
      command: kubectl exec -n payments root-pod -- id
      expect:
        cmd: '^(kubectl|k) (?=.*\broot-pod\b).*\bexec\b.*\bid\b'
      note: "`uid=0(root)`. Nobody decided that: it is simply what this image does when nothing is said."
    - do: "Now the hardened version. Read the two `securityContext` blocks: one for the whole Pod, one for the container."
      file:
        path: hardened.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: hardened
            namespace: payments
          spec:
            securityContext:
              runAsNonRoot: true
              runAsUser: 1000
              seccompProfile:
                type: RuntimeDefault
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "infinity"]
                securityContext:
                  allowPrivilegeEscalation: false
                  readOnlyRootFilesystem: true
                  capabilities:
                    drop: ["ALL"]
      command: kubectl apply -f hardened.yaml
      solution: |
        cat > hardened.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: hardened
          namespace: payments
        spec:
          securityContext:
            runAsNonRoot: true
            runAsUser: 1000
            seccompProfile:
              type: RuntimeDefault
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "infinity"]
              securityContext:
                allowPrivilegeEscalation: false
                readOnlyRootFilesystem: true
                capabilities:
                  drop: ["ALL"]
        EOF
        kubectl apply -f hardened.yaml
      expect:
        test: |
          [ "$(kubectl get pod hardened -n payments -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 90
    - do: "Same question, same image: which user?"
      command: kubectl exec -n payments hardened -- id
      expect:
        cmd: '^(kubectl|k) (?=.*\bhardened\b).*\bexec\b.*\bid\b'
      note: "`uid=1000`: an ordinary user, because of `runAsUser`."
    - do: "Try to create a file inside the hardened container."
      command: kubectl exec -n payments hardened -- touch /tmp/test
      expect:
        cmd: '^(kubectl|k) (?=.*\bhardened\b).*\bexec\b.*\btouch\b'
        anyExit: true
      note: "`Read-only file system`. An intruder could not download a tool or change a file here. An app that needs a scratch folder gets an `emptyDir` volume mounted at that path."
    - do: "One more Pod. It asks for `runAsNonRoot: true` and nothing else. Apply it, then look at its status with `kubectl get pod stubborn -n payments`."
      file:
        path: stubborn.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: stubborn
            namespace: payments
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "infinity"]
                securityContext:
                  runAsNonRoot: true
      command: kubectl apply -f stubborn.yaml
      solution: |
        cat > stubborn.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: stubborn
          namespace: payments
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "infinity"]
              securityContext:
                runAsNonRoot: true
        EOF
        kubectl apply -f stubborn.yaml
      expect:
        test: |
          kubectl get pod stubborn -n payments
      note: "The Pod was accepted, but it will never be ready: its status is `CreateContainerConfigError`."
    - do: "Your turn: find out why `stubborn` does not start (`kubectl describe pod` tells you), then make it run. Keep `runAsNonRoot: true`. A Pod's security settings cannot be changed while it exists: edit `stubborn.yaml` (Files button), delete the Pod, and apply the file again."
      solution: |
        kubectl describe pod stubborn -n payments | tail -n 5
        cat > stubborn.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: stubborn
          namespace: payments
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "infinity"]
              securityContext:
                runAsNonRoot: true
                runAsUser: 1000
        EOF
        kubectl delete pod stubborn -n payments
        kubectl apply -f stubborn.yaml
      expect:
        test: |
          [ "$(kubectl get pod stubborn -n payments -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          kubectl get pod stubborn -n payments -o jsonpath='{.spec.securityContext.runAsNonRoot}{.spec.containers[0].securityContext.runAsNonRoot}' | grep -q true
          [ "$(kubectl exec -n payments stubborn -- id -u)" != 0 ]
      wait: 90
      note: "The event said: *container has runAsNonRoot and image will run as root*. `runAsNonRoot` only checks. It was `runAsUser: 1000` that changed the user."
---
The first half of this level was about the API: who may ask for what. The second half is about the containers themselves.

A container is a process on a node, and it shares the node's **kernel** (the core of the operating system) with every other container there. By default, most images start their program as **root**, the all-powerful user. If an attacker finds a hole in the application, they continue from inside the container, with whatever powers the container has. Your job is to leave them as few as possible.

## The settings

A **`securityContext`** is a block of the Pod spec that takes powers away:

| Setting | Effect |
| --- | --- |
| `runAsUser: 1000` | Start the program as this user number instead of the image's choice |
| `runAsNonRoot: true` | Refuse to start the container if it would run as root (user 0) |
| `readOnlyRootFilesystem: true` | The container cannot write to its own filesystem |
| `allowPrivilegeEscalation: false` | No program in the container can gain more rights than it started with |
| `capabilities: drop: ["ALL"]` | Give up all **capabilities** (root's power cut into pieces: change file owners, open ports below 1024, and so on) |
| `seccompProfile: type: RuntimeDefault` | Apply **seccomp**, a filter that blocks the system calls (requests to the kernel) that normal programs never need |

Press **play** on the right to watch each setting take one power away.

## Where they go

There are two places:

- `spec.securityContext` applies to **all containers** of the Pod. It accepts `runAsUser`, `runAsNonRoot` and `seccompProfile`.
- `spec.containers[].securityContext` applies to **one container** and wins when both are set. It accepts all six settings. `allowPrivilegeEscalation`, `readOnlyRootFilesystem` and `capabilities` exist only here.

```yaml
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 1000
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: app
      image: busybox:1.36
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: ["ALL"]
```

In a Deployment, both blocks go in the Pod template.

## Not every image accepts it

> **Common mistake:** `runAsNonRoot: true` does not change the user. It is only a check. If the image would start as root, the container is not created and the Pod shows `CreateContainerConfigError`. Add `runAsUser`, or use an image built for an ordinary user.

Some programs really expect to be root. The standard `nginx` image needs to write to folders that belong to root, so it crashes when it is started as user 1000. Images made to run without root exist for this reason, for example `nginxinc/nginx-unprivileged`, which listens on port 8080 instead of 80.

The same holds for a read-only filesystem: if the app must write temporary files, mount an `emptyDir` volume (Level 6) at that folder.

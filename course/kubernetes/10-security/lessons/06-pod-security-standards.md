---
title: Pod Security Standards
scene:
  title: A namespace that refuses unsafe Pods
  grid: [24, 14]
  boxes:
    - {id: ns, label: "vault: restricted", at: [14, 0], size: [10, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: kubectl, at: [0, 5.5], size: [5, 3]}
    - {id: adm, kind: check, label: Pod Security, sub: admission gate, at: [7, 5.5], size: [6, 3]}
    - {id: safe, kind: pod, label: safe, sub: hardened Pod, at: [15.5, 1.5], size: [7, 3], hidden: true}
    - {id: dep, kind: deployment, label: web, sub: Deployment, at: [15.5, 5.5], size: [7, 3], hidden: true}
    - {id: rs, kind: replicaset, label: ReplicaSet, sub: 0 Pods, at: [15.5, 9.5], size: [7, 3], hidden: true}
  links:
    - {from: you, to: adm}
    - {from: dep, to: rs}
  steps:
    - say: "The namespace `vault` carries the label `pod-security.kubernetes.io/enforce=restricted`. From now on, the admission gate checks every new Pod of this namespace against the `restricted` standard."
      do:
        - pulse: [ns, adm]
    - say: "You send an ordinary nginx Pod. It runs as root and drops nothing. The gate refuses it, and the error lists every missing setting."
      do:
        - send: {from: you, to: adm, label: Pod bad}
        - set: {id: adm, state: error}
        - send: {from: adm, to: you, label: Forbidden, tone: red}
    - say: "You send a Pod with a complete `securityContext`. The gate lets it in, and it starts."
      do:
        - set: {id: adm, state: ok}
        - send: {from: you, to: adm, label: Pod safe}
        - send: {from: adm, to: safe, tone: green}
        - show: [safe]
        - set: {id: safe, state: running}
    - say: "A trap: you send a **Deployment** with an unsafe Pod template. A Deployment is not a Pod, so it is accepted, with only a warning."
      do:
        - send: {from: you, to: adm, label: Deployment web}
        - send: {from: adm, to: dep, tone: amber}
        - show: [dep]
    - say: "Its ReplicaSet then tries to create the Pods, and *those* requests are refused. The Deployment stays at 0 Pods, and the reason is written in the events of the ReplicaSet."
      do:
        - show: [rs]
        - send: {from: rs, to: adm, label: create Pod}
        - set: {id: adm, state: error}
        - set: {id: rs, state: error, sub: "0 Pods: forbidden"}
    - say: "Fix the Pod **template** of the Deployment, and the next attempt passes the gate."
      do:
        - set: {id: adm, state: ok}
        - set: {id: rs, state: ok, sub: 1 Pod running}
        - set: {id: dep, state: ok}
lab:
  intro: "You will turn a namespace into a place where only hardened Pods can start, and get a Pod and a Deployment past the check."
  setup: |
    kubectl create namespace vault >/dev/null 2>&1 || true
    kubectl create namespace payments >/dev/null 2>&1 || true
    kubectl get pod web -n payments >/dev/null 2>&1 || kubectl run web --image=nginx:1.27-alpine -n payments >/dev/null 2>&1 || true
  steps:
    - do: "The lab created an empty namespace named `vault`. Make it enforce the `restricted` standard by giving it a label."
      command: kubectl label namespace vault pod-security.kubernetes.io/enforce=restricted
      expect:
        test: |
          [ "$(kubectl get namespace vault -o jsonpath='{.metadata.labels.pod-security\.kubernetes\.io/enforce}')" = restricted ]
    - do: "Try to start an ordinary Pod there."
      command: kubectl run bad --image=nginx -n vault
      expect:
        cmd: '^(kubectl|k) (?=.*\bvault\b).*\brun bad\b'
        anyExit: true
      note: "Refused before anything was created. The message is a to-do list: `allowPrivilegeEscalation`, `capabilities`, `runAsNonRoot`, `seccompProfile`. These are the four settings that `restricted` requires of every container."
    - do: "Here is a Pod that answers every point of that list."
      file:
        path: safe.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: safe
            namespace: vault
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
                  capabilities:
                    drop: ["ALL"]
      command: kubectl apply -f safe.yaml
      solution: |
        cat > safe.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: safe
          namespace: vault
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
                capabilities:
                  drop: ["ALL"]
        EOF
        kubectl apply -f safe.yaml
      expect:
        test: |
          [ "$(kubectl get pod safe -n vault -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 90
      note: "Accepted, and running. `restricted` does not ask for `readOnlyRootFilesystem`, although it remains a good habit."
    - do: "Now the trap. Create a Deployment with an ordinary nginx Pod template in `vault`."
      command: kubectl create deployment web --image=nginx -n vault
      expect:
        test: |
          kubectl get deployment web -n vault
      note: "`deployment.apps/web created`, with a `Warning:` above it. Run `kubectl get deployment web -n vault`: `0/1` ready, and `kubectl get pods -n vault` shows no Pod for it at all."
    - do: "A Deployment makes a ReplicaSet, and the ReplicaSet makes the Pods. Ask the ReplicaSet what went wrong."
      command: kubectl describe replicaset -n vault
      expect:
        cmd: '^(kubectl|k) (?=.*\bvault\b).*\b(describe (replicasets?|rs)|get (events?|ev))\b'
      note: "Under **Events**: `FailedCreate` … `forbidden: violates PodSecurity \"restricted:latest\"`. The check applies to Pods, so it is the ReplicaSet that hits it, not you."
    - do: "Before you label a namespace that is already in use, ask what would break. `--dry-run=server` lets the API server answer without saving anything."
      command: kubectl label --dry-run=server --overwrite namespace payments pod-security.kubernetes.io/enforce=restricted
      expect:
        cmd: '^(kubectl|k) (?=.*--dry-run[= ]server\b)(?=.*\bpayments\b).*\blabel\b.*pod-security\.kubernetes\.io/enforce=restricted'
      note: "A `Warning:` lists the Pods of `payments` that do not meet the standard. Nothing was changed, and even a real label would not stop those Pods: only **new** Pods are checked."
    - do: "Your turn: make the Deployment `web` in `vault` run its Pod, without touching the namespace label. Use the image `nginxinc/nginx-unprivileged:alpine`, which is built to run as an ordinary user, and add the security settings that `restricted` requires. (Write a manifest and apply it, or use `kubectl edit deployment web -n vault`.)"
      solution: |
        cat > web-restricted.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: web
          namespace: vault
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: web
          template:
            metadata:
              labels:
                app: web
            spec:
              securityContext:
                runAsNonRoot: true
                seccompProfile:
                  type: RuntimeDefault
              containers:
                - name: nginx
                  image: nginxinc/nginx-unprivileged:alpine
                  securityContext:
                    allowPrivilegeEscalation: false
                    capabilities:
                      drop: ["ALL"]
        EOF
        kubectl apply -f web-restricted.yaml
        kubectl rollout status deployment/web -n vault --timeout=240s
      expect:
        test: |
          [ "$(kubectl get namespace vault -o jsonpath='{.metadata.labels.pod-security\.kubernetes\.io/enforce}')" = restricted ]
          [ "$(kubectl get deployment web -n vault -o jsonpath='{.status.readyReplicas}')" = 1 ]
      wait: 180
      note: "The ReplicaSet's next attempt passed the gate. This image names a numbered, ordinary user, so `runAsNonRoot: true` is satisfied without `runAsUser`."
---
A `securityContext` is a choice made by whoever writes the manifest. A shared cluster needs more than good intentions: it needs a rule that **refuses** unsafe Pods. This is the job of the third gate from Lesson 1, admission control.

Kubernetes has a built-in check at that gate, named **Pod Security admission**. It compares every new Pod with one of three **Pod Security Standards** (lists of what a Pod may and may not ask for):

| Standard | What it allows |
| --- | --- |
| `privileged` | Everything. This is the default, and it is right for system components |
| `baseline` | Ordinary Pods. It blocks the known dangerous settings, such as privileged containers, the node's own network, or `hostPath` volumes |
| `restricted` | Only hardened Pods: everything in `baseline`, plus four settings that every container must have |

## One label per namespace

You choose the standard for a namespace with a label:

```bash
kubectl label namespace vault pod-security.kubernetes.io/enforce=restricted
```

The last part of the label's name is the **mode**:

| Mode | A Pod that breaks the standard is… |
| --- | --- |
| `enforce` | Rejected |
| `warn` | Accepted, and the person who created it sees a warning |
| `audit` | Accepted, and noted in the cluster's audit log |

A careful team often sets `enforce=baseline` and `warn=restricted` first, reads the warnings for a while, and then tightens `enforce`.

## What `restricted` requires

On top of `baseline`, every container must have these four settings:

- `allowPrivilegeEscalation: false`
- `capabilities: drop: ["ALL"]`
- `runAsNonRoot: true`
- a `seccompProfile` of type `RuntimeDefault`

The last two may be set once for the whole Pod. When a Pod is rejected, the error message lists exactly which of these are missing, so fixing it is a matter of reading.

## Two things that surprise people

> **Careful:** the check happens when a **Pod** is created. A Deployment whose template breaks the standard is accepted, with a warning. Its ReplicaSet then fails to create the Pods. You see a Deployment with 0 Pods and no Pod to describe: the reason is in `kubectl describe replicaset`, or in `kubectl get events`.

> **Good to know:** labelling a namespace does not remove the Pods that already run there. They are checked only when they are created again, for example at the next rollout. Preview the effect with `--dry-run=server` before you label.

Press **play** to watch the gate at work, then try it in the lab.

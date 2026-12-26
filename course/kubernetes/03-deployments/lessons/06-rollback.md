---
title: When a rollout goes wrong
scene:
  title: A bad image stalls the rollout, safely
  grid: [24, 14]
  nodes:
    - {id: dep, kind: deployment, label: web, sub: image 1.28, at: [8, 0], size: [8, 3]}
    - {id: old, kind: replicaset, label: ReplicaSet, sub: rev 2 · 3 Pods, at: [1, 4.5], size: [9, 3]}
    - {id: new, kind: replicaset, label: ReplicaSet, sub: rev 3 · 0 Pods, at: [14, 4.5], size: [9, 3], hidden: true, tone: amber}
    - {id: o1, kind: pod, label: "1.28", at: [0.5, 10], size: [3.5, 2.5], state: running}
    - {id: o2, kind: pod, label: "1.28", at: [4.25, 10], size: [3.5, 2.5], state: running}
    - {id: o3, kind: pod, label: "1.28", at: [8, 10], size: [3.5, 2.5], state: running}
    - {id: b1, kind: pod, label: "1.99", at: [12.5, 10], size: [3.5, 2.5], hidden: true, tone: amber}
    - {id: why, kind: note, label: cannot pull the image, at: [16.5, 10], size: [7.5, 2.5], hidden: true}
  links:
    - {from: dep, to: old}
    - {from: dep, to: new}
  steps:
    - say: "Three Pods run nginx 1.28. This is revision 2 of the Deployment. Somebody changes the image to `nginx:1.99-doesnotexist`: a tag that does not exist."
      do:
        - set: {id: dep, sub: "image 1.99 ?", tone: amber}
        - pulse: [dep]
    - say: "As always, the Deployment creates a new ReplicaSet (revision 3) and gives it one Pod first."
      do:
        - show: [new]
        - send: {from: new, to: b1, tone: amber}
        - show: [b1]
        - set: {id: b1, state: pending}
        - set: {id: new, sub: rev 3 · 1 Pod}
    - say: "The node cannot download the image. The new Pod never becomes ready: `ErrImagePull`, then `ImagePullBackOff`."
      do:
        - set: {id: b1, state: error, tone: red}
        - show: [why]
    - say: "`maxUnavailable: 0` now protects you: no old Pod is removed before a new one is ready. The rollout **waits**, and the old Pods keep serving."
      do:
        - focus: [old, o1, o2, o3]
        - pulse: [o1, o2, o3]
    - say: "`kubectl rollout undo` tells the Deployment to use the previous template again. The broken ReplicaSet goes down to 0 Pods."
      do:
        - hide: [b1, why]
        - set: {id: new, sub: rev 3 · 0 Pods, tone: slate, state: off}
        - set: {id: dep, sub: image 1.28, tone: blue}
    - say: "Going back is a rollout too, so the old template gets a new number: revision 2 becomes revision 4. `kubectl rollout history` lists the revisions you can return to."
      do:
        - set: {id: old, sub: rev 4 · 3 Pods}
        - pulse: [old]
lab:
  intro: "You will break `web` on purpose with an image that does not exist, see that your users would not notice, and repair it in two ways."
  setup: |
    mkdir -p ~/deploy
    kubectl rollout resume deployment/web >/dev/null 2>&1 || true
    kubectl get deployment web >/dev/null 2>&1 || kubectl apply -f - >/dev/null 2>&1 <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: web
    spec:
      replicas: 4
      strategy:
        type: RollingUpdate
        rollingUpdate:
          maxSurge: 1
          maxUnavailable: 0
      selector:
        matchLabels:
          app: web
      template:
        metadata:
          labels:
            app: web
        spec:
          containers:
            - name: nginx
              image: nginx:1.27-alpine
    EOF
    kubectl patch deployment web --type merge -p '{"spec":{"strategy":{"type":"RollingUpdate","rollingUpdate":{"maxSurge":1,"maxUnavailable":0}}}}' >/dev/null 2>&1 || true
    kubectl get rs -l app=web -o jsonpath='{.items[*].spec.template.spec.containers[0].image}' 2>/dev/null | grep -q 'nginx:1.27-alpine' || { kubectl set image deployment/web nginx=nginx:1.27-alpine; kubectl rollout status deployment/web --timeout=90s; } >/dev/null 2>&1
    kubectl set image deployment/web nginx=nginx:1.28-alpine >/dev/null 2>&1 || true
    kubectl rollout status deployment/web --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Ship a version that cannot work: an image tag that does not exist. Then look at the card `web` and the Pod tiles."
      predict:
        question: "This image tag does not exist. What happens to the Pods that are serving users right now?"
        options:
          - text: "They are replaced, so the app goes down"
          - text: "They keep running: the rollout stops at the first broken Pod"
            correct: true
          - text: "Kubernetes refuses the command"
      command: kubectl set image deployment/web nginx=nginx:1.99-doesnotexist
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null)" = nginx:1.99-doesnotexist ]
      note: "The card says **rolling out** and stays that way. One new tile appeared and turned red: it shows `ErrImagePull` or `ImagePullBackOff`. All the old tiles are still there, and still healthy."
    - do: "Ask for the state of the rollout, but wait 20 seconds at most (`--timeout=20s`)."
      command: kubectl rollout status deployment/web --timeout=20s
      expect:
        cmd: '^(kubectl|k) rollout status (deployments?(\.apps)?|deploy)[ /]web\b'
        anyExit: true
      note: "`error: timed out waiting for the condition`. Only the command gave up. The rollout itself is still waiting, and would wait for as long as you let it."
    - do: "Look at the Pods of `web`."
      command: kubectl get pods -l app=web
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = "$(kubectl get deployment web -o jsonpath='{.spec.replicas}')" ]
          kubectl get pods -l app=web -o jsonpath='{.items[*].status.containerStatuses[*].state.waiting.reason}' | grep -Eq 'ErrImagePull|ImagePullBackOff'
      wait: 60
      note: "The old Pods are all `Running`: your users notice nothing. One new Pod is stuck in `ErrImagePull` or `ImagePullBackOff` (Level 2). `kubectl describe pod` on it would name the image that cannot be found."
    - do: "List the versions that the Deployment remembers."
      command: kubectl rollout history deployment/web
      expect:
        cmd: '^(kubectl|k) rollout history (deployments?(\.apps)?|deploy)[ /]web\b'
      note: "Each line is a **revision**. The highest number is the broken one you just made; the one before it is the version that works."
    - do: "Go back to the previous revision, and watch the card."
      command: kubectl rollout undo deployment/web
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null)" != nginx:1.99-doesnotexist ]
          kubectl rollout status deployment/web --timeout=5s
      wait: 90
      note: "`deployment.apps/web rolled back`. The broken Pod is gone, the card is calm again, and its `rev` number went **up**: an undo is a new rollout that uses an old template. The warning that `kubectl` printed first is a reminder: an undo does not change the file you applied."
    - do: "Your turn. Go back further: to the revision that used `nginx:1.27-alpine`. Find its number first: `kubectl rollout history deployment/web --revision=<number>` shows the image of one revision. Then undo with `--to-revision`."
      solution: |
        # Look at the revisions one by one, for example:
        #   kubectl rollout history deployment/web --revision=1
        # This line finds the number of the newest revision that uses nginx:1.27-alpine:
        rev=$(kubectl get replicasets -l app=web --no-headers -o custom-columns='REV:.metadata.annotations.deployment\.kubernetes\.io/revision,IMAGE:.spec.template.spec.containers[0].image' | awk '$2 == "nginx:1.27-alpine" {print $1}' | sort -n | tail -n 1)
        kubectl rollout undo deployment/web --to-revision="$rev"
        kubectl rollout status deployment/web --timeout=90s
      expect:
        cmd: '^(kubectl|k) rollout undo\b.*--to-revision'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null)" = nginx:1.27-alpine ]
          kubectl rollout status deployment/web --timeout=5s
      wait: 90
      note: "All Pods run 1.27 again. Your file `~/deploy/web.yaml` still says 1.28, though: an undo changes the cluster, not your files. You will bring both back in line in the next lesson."
---
Everybody makes this mistake one day: a typing error in an image tag. With bare Pods, your app would be down. With a Deployment, almost nothing happens. This lesson shows why, and how to go back.

## A rollout that stalls

Suppose the new image does not exist. The rollout starts as usual: a new ReplicaSet, one new Pod. But the node cannot download the image, so the Pod is stuck in `ErrImagePull`, then `ImagePullBackOff` (the image errors from Level 2). It never becomes ready.

A rolling update removes old Pods only as fast as its two rules allow, and those rules count **ready** Pods. No new Pod is ready, so the rollout **waits**. With `maxUnavailable: 0`, every old Pod keeps running. With the default of 25%, that share of the old Pods may already be gone, but never more.

> **Key idea:** a failed rollout does not take your app down. It stops half-way, and the old version keeps serving.

Kubernetes does not go back by itself. It waits for you. A check with a time limit shows the problem:

```bash
kubectl rollout status deployment/web --timeout=20s
```

## The history

Each change of the Pod template is stored as a **revision** (a numbered version of the template). Behind each revision is one ReplicaSet: the old ones that you saw with 0 Pods.

```bash
kubectl rollout history deployment/web
```

```text
REVISION  CHANGE-CAUSE
1         <none>
2         <none>
3         <none>
```

Add `--revision=2` to see one revision in detail, including its image. `CHANGE-CAUSE` stays `<none>` unless you write a reason into an annotation named `kubernetes.io/change-cause`.

## Going back

```bash
kubectl rollout undo deployment/web                  # to the previous revision
kubectl rollout undo deployment/web --to-revision=1  # to a revision you choose
```

An undo is itself a rolling update, with the same safety. The old template then becomes the newest revision: after you undo revision 3, the template of revision 2 is listed as revision 4.

By default a Deployment keeps its last 10 old ReplicaSets, so you can go back up to 10 versions.

> **Careful:** `rollout undo` repairs the cluster, not your manifest. If the bad tag is in your file, correct the file too, or the next `kubectl apply` ships the mistake again.

Press **play** on the right to see why the old Pods survive. Then break `web` on purpose, and repair it.

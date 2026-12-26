---
title: Self-healing and scaling
scene:
  title: One loop heals and scales
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 0], size: [5, 4]}
    - {id: rs, kind: replicaset, label: ReplicaSet, sub: wants 2 · has 2, at: [9, 0], size: [8, 4]}
    - {id: pa, kind: pod, label: Pod A, at: [1, 6], size: [6, 3], state: running}
    - {id: pb, kind: pod, label: Pod B, at: [9, 6], size: [6, 3], state: running}
    - {id: pc, kind: pod, label: Pod C, sub: new, at: [17, 6], size: [6, 3], hidden: true}
    - {id: pd, kind: pod, label: Pod D, at: [5, 10], size: [6, 3], hidden: true}
    - {id: pe, kind: pod, label: Pod E, at: [13, 10], size: [6, 3], hidden: true}
    - {id: pf, kind: pod, label: Pod F, at: [9, 6], size: [6, 3], hidden: true}
  links:
    - {from: you, to: rs}
  steps:
    - say: "The ReplicaSet of `web` wants 2 Pods and counts 2. Nothing to do. It compares wish and reality all the time: this is the **reconcile loop**."
      do:
        - pulse: [rs]
    - say: "A Pod disappears: somebody deleted it, or its node failed. The count drops to 1."
      do:
        - set: {id: pb, state: error, sub: lost}
        - set: {id: rs, sub: wants 2 · has 1, tone: amber}
    - say: "The loop closes the gap at once with a **new** Pod: new name, new IP address, empty disk. The lost Pod is not repaired."
      do:
        - hide: [pb]
        - send: {from: rs, to: pc, tone: green}
        - show: [pc]
        - set: {id: pc, state: running}
        - set: {id: rs, sub: wants 2 · has 2, tone: blue}
    - say: "`kubectl scale deployment web --replicas=5` changes only the wish."
      do:
        - send: {from: you, to: rs, label: "replicas: 5"}
        - set: {id: rs, sub: wants 5 · has 2, tone: amber}
    - say: "The same loop creates three more Pods, and the scheduler spreads them over the nodes."
      do:
        - show: [pd, pe, pf]
        - set: {id: pd, state: running}
        - set: {id: pe, state: running}
        - set: {id: pf, state: running}
        - set: {id: rs, sub: wants 5 · has 5, tone: blue}
    - say: "Scale down to 3, and the loop deletes two Pods. One mechanism, both directions."
      do:
        - send: {from: you, to: rs, label: "replicas: 3"}
        - hide: [pe, pf]
        - set: {id: rs, sub: wants 3 · has 3}
lab:
  intro: "You will delete a Pod and watch it being replaced, then change the number of Pods with a command and with the file. Keep an eye on the **Cluster** view."
  setup: |
    mkdir -p ~/deploy
    [ -f ~/deploy/web.yaml ] || cat > ~/deploy/web.yaml <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: web
    spec:
      replicas: 2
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
    kubectl get deployment web >/dev/null 2>&1 || kubectl apply -f ~/deploy/web.yaml >/dev/null 2>&1
    kubectl rollout status deployment/web --timeout=60s >/dev/null 2>&1 || true
  steps:
    - do: "Start a live list of the Pods of `web`. `-w` (*watch*) keeps the command running: it prints a new line each time a Pod changes. Leave it running."
      command: kubectl get pods -l app=web -w
      solution: |
        timeout 5 kubectl get pods -l app=web -w || true
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-w|--watch)\b'
      note: "The command does not return. That is intended: it is waiting for changes."
    - do: "Open a second terminal: click the **+** next to the *Terminal 1* tab. There, delete one Pod of `web`: copy a name from the list and run `kubectl delete pod <name>`. Then go back to *Terminal 1* and read the new lines."
      solution: |
        kubectl delete pod "$(kubectl get pods -l app=web -o jsonpath='{.items[0].metadata.name}')"
      expect:
        cmd: '^(kubectl|k) delete (pods?|po)\b'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = "$(kubectl get deployment web -o jsonpath='{.spec.replicas}')" ]
      wait: 60
      note: "The watch shows the old Pod `Terminating` and, at the same moment, a Pod with a **new name** going `Pending` → `ContainerCreating` → `Running`. In the picture, one tile left and another arrived. Nobody asked for that: the ReplicaSet did it."
    - do: "Now change the wish: ask for **5** Pods instead of 2. Look at the card `web` while you press Enter."
      command: kubectl scale deployment web --replicas=5
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.replicas}' 2>/dev/null)" = 5 ]
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}')" = 5 ]
      wait: 90
      note: "The card shows five squares, which fill in one by one, and three new tiles popped in on the nodes. The scheduler spreads the Pods over all three nodes."
    - do: "The other way to scale is the file. This version asks for **3** replicas. Create it, then ask what applying it would change. `kubectl diff` only compares: it changes nothing."
      file:
        path: deploy/web.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: web
          spec:
            replicas: 3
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
      command: kubectl diff -f ~/deploy/web.yaml
      solution: |
        mkdir -p ~/deploy
        cat > ~/deploy/web.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: web
        spec:
          replicas: 3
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
        kubectl diff -f ~/deploy/web.yaml || true
      expect:
        cmd: '^(kubectl|k) diff\b.*\bweb\.yaml\b'
        anyExit: true
        test: |
          grep -q 'replicas: 3' ~/deploy/web.yaml
      note: "Find the two lines `-  replicas: 5` and `+  replicas: 3`. A line with `-` is the cluster now; a line with `+` is what the file would make of it. (`generation` is only a counter that goes up with every change.)"
    - do: "Apply the file. The cluster has two Pods too many, so two are removed."
      command: kubectl apply -f ~/deploy/web.yaml
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.replicas}' 2>/dev/null)" = 3 ]
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 90
      note: "`deployment.apps/web configured`. The file overruled the `kubectl scale` you ran before: the file is the source of truth again."
    - do: "Your turn. Stop the watch in *Terminal 1* with **Ctrl+C**. Then bring `web` down to **2** Pods, with the command or with the file, as you prefer."
      solution: |
        kubectl scale deployment web --replicas=2
      expect:
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.spec.replicas}' 2>/dev/null)" = 2 ]
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}')" = 2 ]
      wait: 90
      note: "Two squares, two tiles. If you used the command, remember that your file still says 3."
---
A Deployment makes one promise: the number of running Pods equals `replicas`. This lesson shows the mechanism that keeps the promise, and how you use it.

## The loop

The ReplicaSet runs a simple loop, again and again:

1. Count the Pods that match my selector.
2. Compare with the number I must keep.
3. Too few? Create Pods. Too many? Delete Pods.

This is called **reconciliation** (making reality match the wish). Level 1 introduced the idea; here you see it work.

## Self-healing

Delete a Pod, and the count is one too low. The loop creates a replacement within a second. The same happens when a node fails and takes its Pods with it.

The replacement is a **new** Pod: new name, new IP address, and an empty filesystem. So never get attached to one Pod of a Deployment. Treat them all as replaceable.

To see changes as they happen, add `-w` (short for `--watch`) to `kubectl get`:

```bash
kubectl get pods -l app=web -w
```

```text
web-6d5f8b7c4d-x7k2p   1/1   Terminating         0     5m
web-6d5f8b7c4d-q4m8z   0/1   Pending             0     0s
web-6d5f8b7c4d-q4m8z   0/1   ContainerCreating   0     0s
web-6d5f8b7c4d-q4m8z   1/1   Running             0     2s
```

The command keeps running until you press **Ctrl+C**.

> **Good to know:** the ReplicaSet counts by **label**, not by name. If you remove the label `app` from one of its Pods, that Pod no longer counts. The ReplicaSet creates a replacement, and the old Pod keeps running on its own, as a bare Pod.

## Scaling

To **scale** means to change the number of Pods. One command changes the wish:

```bash
kubectl scale deployment web --replicas=5
```

The loop does the rest. It works downwards too, even to `--replicas=0`: the Deployment stays, with no Pods.

## Scaling with the file

The declarative way: change `replicas:` in the manifest and apply it. Before you apply, you can ask what would change:

```bash
kubectl diff -f ~/deploy/web.yaml
kubectl apply -f ~/deploy/web.yaml
```

`kubectl diff` compares the file with the cluster and prints the difference. Lines that start with `-` show the cluster now; lines with `+` show the cluster after an apply. Nothing is changed.

> **Careful:** `kubectl scale` changes the cluster, not your file. The next `kubectl apply` of that file brings the old number back. In a team, the file should be the source of truth.

Press **play** on the right to see the loop, then try it for real.

---
title: The Deployment manifest
scene:
  title: The three parts of a Deployment's spec
  grid: [24, 14]
  boxes:
    - {id: spec, label: "spec of the Deployment", at: [0, 0], size: [10, 14]}
  nodes:
    - {id: rep, kind: box, label: "replicas: 2", sub: how many?, at: [1, 1.5], size: [8, 3], tone: blue}
    - {id: sel, kind: box, label: selector, sub: "app: web", at: [1, 5.5], size: [8, 3], tone: amber}
    - {id: tpl, kind: box, label: template, sub: "labels: app: web", at: [1, 9.5], size: [8, 3], tone: purple}
    - {id: p1, kind: pod, label: Pod, sub: "app: web", at: [15, 2], size: [8, 3], hidden: true}
    - {id: p2, kind: pod, label: Pod, sub: "app: web", at: [15, 6.5], size: [8, 3], hidden: true}
    - {id: bad, kind: cross, label: File refused, at: [15, 11], size: [8, 2.5], hidden: true}
  steps:
    - say: "Under `spec`, a Deployment has three parts. Each one answers one question."
      do:
        - pulse: [rep, sel, tpl]
    - say: "`template` answers *what does one Pod look like?* It is a Pod manifest without a name. Think of it as a rubber stamp."
      do:
        - focus: [spec, tpl]
        - pulse: [tpl]
    - say: "`replicas` answers *how many?* The stamp is used that many times. Every Pod it makes carries the labels written in the template."
      do:
        - send: {from: tpl, to: p1, tone: purple}
        - show: [p1]
        - set: {id: p1, state: running}
        - send: {from: tpl, to: p2, tone: purple}
        - show: [p2]
        - set: {id: p2, state: running}
    - say: "`selector` answers *which Pods are mine?* The Deployment counts the Pods whose labels match it."
      do:
        - send: {from: sel, to: p1, label: "app: web ?", tone: amber}
        - send: {from: sel, to: p2, label: "app: web ?", tone: amber}
        - pulse: [p1, p2]
    - say: "Now imagine the template said `app: shop`, while the selector still asks for `app: web`."
      do:
        - hide: [p1, p2]
        - set: {id: tpl, sub: "labels: app: shop", tone: red}
        - pulse: [tpl, sel]
    - say: "The Deployment would stamp out Pods that it can never find again. Kubernetes refuses such a file: *selector does not match template labels*."
      do:
        - show: [bad]
        - pulse: [bad]
lab:
  intro: "You will write a Deployment as a file, apply it, and then repair a file that the cluster refuses."
  setup: |
    mkdir -p ~/deploy
    kubectl delete deployment web api --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create the file with the button below (it goes into a new folder, `~/deploy`). Then send it to the cluster."
      file:
        path: deploy/web.yaml
        content: |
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
      command: kubectl apply -f ~/deploy/web.yaml
      solution: |
        mkdir -p ~/deploy
        cat > ~/deploy/web.yaml <<'EOF'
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
        kubectl apply -f ~/deploy/web.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bweb\.yaml\b'
        test: |
          [ "$(kubectl get deployment web -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 2 ]
      wait: 90
      note: "`deployment.apps/web created`. In the **Cluster** view, a card `web` with two squares, and two new Pod tiles on the nodes."
    - do: "Look at the Deployment. `-o wide` (from Level 1) adds columns."
      command: kubectl get deployment web -o wide
      expect:
        cmd: '^(kubectl|k) get (deployments?(\.apps)?|deploy)\b.*(-o ?|--output[= ])wide\b'
      note: "The extra columns repeat what you wrote in the file: `CONTAINERS` (nginx), `IMAGES` (nginx:1.27-alpine) and `SELECTOR` (app=web)."
    - do: "Use the same selector yourself to list exactly the Pods of this Deployment."
      command: kubectl get pods -l app=web
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-l ?|--selector[= ])app=web\b'
      note: "Two Pods, with names the ReplicaSet generated from the template."
    - do: "A colleague wrote this second file in a hurry. Look at the two `app:` lines: they do not agree. Create the file and try to apply it."
      file:
        path: deploy/api.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: api
          spec:
            replicas: 1
            selector:
              matchLabels:
                app: api
            template:
              metadata:
                labels:
                  app: backend
              spec:
                containers:
                  - name: httpd
                    image: httpd:2.4-alpine
      command: kubectl apply -f ~/deploy/api.yaml
      solution: |
        mkdir -p ~/deploy
        cat > ~/deploy/api.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: api
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: api
          template:
            metadata:
              labels:
                app: backend
            spec:
              containers:
                - name: httpd
                  image: httpd:2.4-alpine
        EOF
        kubectl apply -f ~/deploy/api.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bapi\.yaml\b'
        anyExit: true
        test: |
          [ -f ~/deploy/api.yaml ]
      note: "Refused. The end of the message says why: the selector does not match the labels of the template. Nothing was created: the cluster checks a manifest before it stores it."
    - do: "Your turn. Repair `~/deploy/api.yaml`: change the label in the template to `app: api`, so that it matches the selector. Then apply the file. To edit it, use the **Files** button or `nano ~/deploy/api.yaml`."
      solution: |
        sed -i 's/app: backend/app: api/' ~/deploy/api.yaml
        kubectl apply -f ~/deploy/api.yaml
      expect:
        test: |
          [ "$(kubectl get deployment api -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 1 ]
      wait: 90
      note: "A second card, `api`, with one Pod. You now run two applications, each described by a file in `~/deploy`."
---
One command created your first Deployment. Level 2 explained why files are better for real work: you can read them, review them, and apply them again and again. Here is a Deployment as a file.

```yaml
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
```

The first four lines follow the pattern you know. One detail is new: `apiVersion` is `apps/v1`, not `v1`. Deployments belong to a group of the API named `apps`.

## The three parts of `spec`

| Field | The question it answers |
| --- | --- |
| `replicas` | **How many** Pods? (1 if you leave it out) |
| `selector` | **Which** Pods are mine? |
| `template` | **What** does one Pod look like? |

Look closely at `template`. Everything under it is a Pod manifest: `metadata` with labels, then a `spec` with containers, exactly as in Level 2. Only `apiVersion`, `kind` and a name are missing, because the ReplicaSet fills them in for every Pod it creates.

> **Analogy:** the template is a rubber stamp, and `replicas` says how many times to use it.

## The rule: selector and labels must match

The selector says "my Pods carry `app: web`". The template says "each new Pod gets the label `app: web`". These two must agree. If they do not, the Deployment would create Pods that it can never find again, so Kubernetes refuses the file:

```text
The Deployment "api" is invalid: spec.template.metadata.labels: Invalid value: {"app":"backend"}: `selector` does not match template `labels`
```

Read the end of the message: that is the whole explanation.

> **Careful:** choose the selector once. After the Deployment exists, its selector cannot be changed. The template and `replicas` can change as often as you like.

## A faster start

Nobody types this file from memory. Level 2 showed how to let `kubectl` write a first version:

```bash
kubectl create deployment web --image=nginx:1.27-alpine --replicas=2 --dry-run=client -o yaml
```

`--dry-run=client` means "do not send it to the cluster", and `-o yaml` prints the manifest. Save the output in a file and edit it.

Press **play** on the right to see how the three parts work together, then do the lab.

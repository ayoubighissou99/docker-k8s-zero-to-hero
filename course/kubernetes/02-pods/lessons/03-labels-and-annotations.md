---
title: Labels, selectors and annotations
scene:
  title: Picking Pods out of a crowd
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: kubectl, sub: get pods, at: [0, 5], size: [7, 4]}
    - {id: p1, kind: pod, label: shop-web, at: [8.5, 0.5], size: [7, 3.6]}
    - {id: p2, kind: pod, label: shop-api, at: [16.5, 0.5], size: [7, 3.6]}
    - {id: p3, kind: pod, label: blog-web, at: [8.5, 5.2], size: [7, 3.6]}
    - {id: p4, kind: pod, label: blog-db, at: [16.5, 5.2], size: [7, 3.6]}
    - {id: svc, kind: service, label: Service, sub: "selector: app=shop", at: [11, 10.4], size: [10, 3.2], hidden: true}
  links:
    - {from: svc, to: p1, dashed: true}
    - {from: svc, to: p2, dashed: true}
  steps:
    - say: "Four Pods in one namespace. Their names give a hint, but `kubectl` cannot search by hint. Which ones belong to the shop? Which ones are front ends?"
      do:
        - pulse: [p1, p2, p3, p4]
    - say: "A **label** is a `key=value` pair that you attach to an object. Each Pod here carries two: which `app` it belongs to, and which `tier` it is."
      do:
        - set: {id: p1, sub: "app=shop tier=frontend"}
        - set: {id: p2, sub: "app=shop tier=backend"}
        - set: {id: p3, sub: "app=blog tier=frontend"}
        - set: {id: p4, sub: "app=blog tier=backend"}
    - say: "A **selector** is a filter on labels. `kubectl get pods -l app=shop` returns only the Pods whose label `app` has the value `shop`."
      do:
        - set: {id: you, sub: "-l app=shop"}
        - focus: [you, p1, p2]
        - pulse: [p1, p2]
    - say: "The same Pods can be cut another way. `-l tier=frontend` returns the front ends of **both** apps."
      do:
        - set: {id: you, sub: "-l tier=frontend"}
        - focus: [you, p1, p3]
        - pulse: [p1, p3]
    - say: "A comma means **and**. `-l app=shop,tier=frontend` matches only the Pods that carry both labels."
      do:
        - set: {id: you, sub: "-l app=…,tier=…"}
        - focus: [you, p1]
        - pulse: [p1]
    - say: "Kubernetes objects find each other the same way. In Level 4, a Service will send traffic to *every Pod that matches its selector*, whatever the Pods are called."
      do:
        - set: {id: you, sub: get pods}
        - show: [svc]
        - send: {from: svc, to: p1, tone: green}
        - send: {from: svc, to: p2, tone: green}
lab:
  intro: "You will create three labelled Pods from one file, filter them, and change labels on a running Pod."
  setup: |
    mkdir -p ~/pods
    cat > ~/pods/shop.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: shop-web
      labels:
        app: shop
        tier: frontend
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpine
    ---
    apiVersion: v1
    kind: Pod
    metadata:
      name: shop-api
      labels:
        app: shop
        tier: backend
    spec:
      containers:
        - name: api
          image: nginx:1.27-alpine
    ---
    apiVersion: v1
    kind: Pod
    metadata:
      name: blog-web
      labels:
        app: blog
        tier: frontend
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpine
    EOF
    kubectl delete pod shop-web shop-api blog-web --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "One file can describe several objects, separated by a line with three dashes (`---`). This one holds three Pods, each with two labels under `metadata`. Create the file, then apply it."
      file:
        path: pods/shop.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-web
            labels:
              app: shop
              tier: frontend
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
          ---
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-api
            labels:
              app: shop
              tier: backend
          spec:
            containers:
              - name: api
                image: nginx:1.27-alpine
          ---
          apiVersion: v1
          kind: Pod
          metadata:
            name: blog-web
            labels:
              app: blog
              tier: frontend
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/pods/shop.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bshop\.yaml\b'
        test: |
          [ "$(kubectl get pod shop-web -o jsonpath='{.metadata.labels.app}' 2>/dev/null)" = shop ]
          [ "$(kubectl get pod shop-api -o jsonpath='{.metadata.labels.tier}' 2>/dev/null)" = backend ]
          [ "$(kubectl get pod blog-web -o jsonpath='{.metadata.labels.app}' 2>/dev/null)" = blog ]
      wait: 30
      note: "Three `created` lines from one command. (To keep things simple, all three Pods run the same nginx image.)"
    - do: "List the Pods with an extra column that shows their labels."
      command: kubectl get pods --show-labels
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*--show-labels\b'
      note: "Each Pod shows its labels as `key=value`, separated by commas. Pods from earlier lessons are listed too; a Pod made by `kubectl run` carries a label `run=…` that `kubectl` added for you."
    - do: "Keep only the Pods of the shop. `-l` (long form: `--selector`) filters by label."
      command: kubectl get pods -l app=shop
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-l ?|-l=|--selector[= ])app=shop\b'
      note: "Two Pods: `shop-api` and `shop-web`. The selector did the work, not the names."
    - do: "Combine two conditions with a comma: the Pods that are part of the shop **and** are a front end."
      command: kubectl get pods -l app=shop,tier=frontend
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-l ?|-l=|--selector[= ])\S*,\S*'
      note: "Only `shop-web` matches both."
    - do: "Labels can be changed while a Pod runs. Add the label `env=test` to `blog-web`."
      command: kubectl label pod blog-web env=test
      expect:
        test: |
          [ "$(kubectl get pod blog-web -o jsonpath='{.metadata.labels.env}' 2>/dev/null)" = test ]
      note: "`pod/blog-web labeled`. To change the value of a label that already exists, add `--overwrite`. To remove the label, write its key followed by a minus sign: `kubectl label pod blog-web env-`."
    - do: "Attach an **annotation**: a note for people and tools, which selectors ignore. Then look for it at the top of `kubectl describe pod blog-web`."
      command: kubectl annotate pod blog-web owner=team-blog@example.com
      expect:
        test: |
          [ -n "$(kubectl get pod blog-web -o jsonpath='{.metadata.annotations.owner}' 2>/dev/null)" ]
      note: "`describe` shows `Labels:` and `Annotations:` next to each other. They look alike, but only labels work with `-l`."
    - do: "**Your turn.** The shop is closing. Delete all Pods that carry the label `app=shop` with **one** command that uses a selector. `blog-web` must survive."
      solution: |
        kubectl delete pods -l app=shop
      expect:
        test: |
          ! kubectl get pod shop-web >/dev/null 2>&1
          ! kubectl get pod shop-api >/dev/null 2>&1
          kubectl get pod blog-web >/dev/null 2>&1
      wait: 60
      note: "Selectors work with most commands, not only `get`. That is powerful, so check with `kubectl get pods -l …` what a selector matches before you delete with it."
---
A real cluster runs hundreds of Pods. Names alone do not tell you which Pods form the shop, which ones are test copies, or which ones a team owns. You need a way to **group** objects and to ask for a group.

## Labels

A **label** is a `key=value` pair attached to an object. You choose the keys and the values. In a manifest, labels go under `metadata`:

```yaml
metadata:
  name: shop-web
  labels:
    app: shop
    tier: frontend
```

> **Analogy:** labels are the stickers on moving boxes: "kitchen", "fragile". A box can carry several, and you can ask for "all kitchen boxes" without opening one.

## Selectors

A **selector** is a filter on labels. With `kubectl`, you write it after `-l`:

```bash
kubectl get pods --show-labels            # show the labels of every Pod
kubectl get pods -l app=shop              # label app has the value shop
kubectl get pods -l app=shop,tier=frontend   # both conditions (comma = and)
kubectl get pods -l 'app!=shop'           # every Pod except those with app=shop
```

`-l` works with most commands: `get`, `describe`, `delete`, `label`.

Selectors are not only for you. Kubernetes objects use them to find each other: a Deployment (Level 3) and a Service (Level 4) both own "all Pods that match my selector". Good labels are what holds an application together.

## Changing labels on a live object

```bash
kubectl label pod blog-web env=test              # add
kubectl label pod blog-web env=prod --overwrite  # change
kubectl label pod blog-web env-                  # remove
```

This is quick, but it is an imperative change: your file does not know about it. Labels that should stay belong in the manifest.

## Annotations

An **annotation** is also a `key=value` pair under `metadata`, but it is a note, not a handle. Use it for information that people or tools read: a contact address, a link to documentation, a build number.

| | Label | Annotation |
| --- | --- | --- |
| Purpose | Group and select objects | Attach information |
| Works with `-l` | Yes | No |
| Value | Short, simple text | Any text, also long |
| Command | `kubectl label` | `kubectl annotate` |

> **Remember:** if you will ever *search* by it, make it a label. If you only want to *read* it, make it an annotation.

Press **play** to see selectors at work, then try them in the lab.

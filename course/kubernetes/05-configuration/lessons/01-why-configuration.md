---
title: Configuration does not belong in the image
scene:
  title: One image, two clusters
  grid: [24, 14]
  boxes:
    - {id: dev, label: Dev cluster, at: [0, 4], size: [11, 10]}
    - {id: prod, label: Production cluster, at: [13, 4], size: [11, 10]}
  nodes:
    - {id: img, kind: image, label: shop image, sub: DB_HOST=dev-db, at: [8, 0], size: [8, 3]}
    - {id: pod1, kind: pod, label: shop Pod, sub: calls dev-db, at: [2, 6], size: [7, 3]}
    - {id: cfg1, kind: config, label: ConfigMap, sub: DB_HOST=dev-db, at: [2, 10], size: [7, 3], hidden: true}
    - {id: pod2, kind: pod, label: shop Pod, sub: calls dev-db, at: [15, 6], size: [7, 3], hidden: true}
    - {id: cfg2, kind: config, label: ConfigMap, sub: DB_HOST=prod-db, at: [15, 10], size: [7, 3], hidden: true}
  links:
    - {from: img, to: pod1}
    - {from: img, to: pod2}
    - {from: cfg1, to: pod1}
    - {from: cfg2, to: pod2}
  steps:
    - say: "Someone wrote the setting `DB_HOST=dev-db` **inside** the image. In the dev cluster that is the right database, so the Pod works."
      do:
        - pulse: [img]
        - set: {id: pod1, state: running}
    - say: "Now the same image starts in production. It still calls `dev-db`: the wrong database."
      do:
        - send: {from: img, to: pod2, label: same image}
        - show: [pod2]
        - set: {id: pod2, state: error}
    - say: "You could build a second image for production. But then you test one image and ship another, and the promise of containers (the same box everywhere) is gone."
      do:
        - pulse: [img]
        - set: {id: pod2, sub: needs prod-db}
    - say: "The fix: take the setting **out** of the image. The image now holds only the program."
      do:
        - set: {id: img, sub: program only}
        - pulse: [img]
    - say: "Each cluster keeps its own settings in a **ConfigMap**, an object stored in the cluster. Passwords go into a **Secret**."
      do:
        - show: [cfg1, cfg2]
        - pulse: [cfg1, cfg2]
    - say: "When a Pod starts, Kubernetes hands it the values. Same image, different configuration, and both Pods work."
      do:
        - send: {from: cfg1, to: pod1, label: dev-db}
        - send: {from: cfg2, to: pod2, label: prod-db}
        - set: {id: pod2, state: running, sub: calls prod-db}
---
Every application needs settings to run: the address of its database, how much detail to write in its logs, a greeting text, a password. Together they are its **configuration** (everything that differs from one place where the app runs to another, while the program stays the same).

Where should those values live?

## Not in the image

You could write them into the image when you build it. But then the image fits only one place. A company usually runs the same app several times: on a developer's cluster, on a test cluster, in production. Each one needs a different database address. With the settings inside, you must build one image per place, and the image you tested is no longer the image you ship.

> **Key idea:** build the image once and run it everywhere. Everything that differs between environments comes from outside the image.

## A first step: `env` in the Pod spec

Level 2 showed one way to pass a value from outside: an environment variable written in the manifest.

```yaml
spec:
  containers:
    - name: shop
      image: nginx:1.27-alpine
      env:
        - name: DB_HOST
          value: dev-db
```

The image stays clean, but now the value is fixed inside the Pod manifest:

- Ten Deployments that need `DB_HOST` each carry their own copy. When the address changes, you edit ten files.
- A whole configuration file (say, 40 lines of web server settings) does not fit well in an environment variable.
- A password written there can be read by everyone who sees the manifest, and manifests are usually stored in Git.

## The Kubernetes answer: two objects

Kubernetes stores configuration in objects of its own, separate from Pods:

| Object | Holds | Example |
| --- | --- | --- |
| **ConfigMap** | Settings that are not secret | `DB_HOST=dev-db`, a config file |
| **Secret** | Sensitive values | a password, an API token |

A Pod does not contain the values. It **refers** to a ConfigMap or a Secret by name, and Kubernetes delivers the values when the container starts: as environment variables, or as files.

> **Analogy:** an image is like a phone straight from the factory: identical for every customer. Configuration is what you enter on the first day: your language, your Wi-Fi password. The factory does not build a different phone for each customer.

Press **play** on the right to watch one image go wrong in production, and how a ConfigMap repairs it. In the next lessons you create ConfigMaps and Secrets yourself, and hand them to Pods in both ways.

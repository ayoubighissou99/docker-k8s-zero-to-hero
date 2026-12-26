---
title: Your first manifest
scene:
  title: From your file to a running Pod, and back
  grid: [24, 14]
  boxes:
    - {id: filebox, label: web.yaml, at: [0, 0], size: [8, 11]}
    - {id: record, label: The Pod "web" as the cluster stores it, at: [10, 5.5], size: [14, 5.5]}
  nodes:
    - {id: ap, kind: box, label: apiVersion, at: [1, 1.5], size: [6, 2]}
    - {id: kd, kind: box, label: kind, at: [1, 3.8], size: [6, 2]}
    - {id: meta, kind: box, label: metadata, at: [1, 6.1], size: [6, 2]}
    - {id: spec, kind: box, label: spec, at: [1, 8.4], size: [6, 2], tone: blue}
    - {id: you, kind: terminal, label: kubectl, at: [0, 11.6], size: [8, 2.4]}
    - {id: api, kind: apiserver, label: API server, at: [10.5, 0.5], size: [6, 3.5]}
    - {id: pod, kind: pod, label: web, sub: on a node, at: [18, 0.5], size: [5.5, 3.5], hidden: true}
    - {id: want, kind: config, label: spec, sub: what you want, at: [11, 7], size: [5.5, 3.2], tone: blue, hidden: true}
    - {id: is, kind: check, label: status, sub: what is true, at: [17.5, 7], size: [5.5, 3.2], tone: green, hidden: true}
  links:
    - {from: api, to: pod}
  steps:
    - say: "A manifest has four parts. `apiVersion` and `kind` say **what type** of object this is. `metadata` says **which one**: its name. `spec` says **what you want**."
      do:
        - pulse: [ap, kd, meta, spec]
    - say: "`kubectl apply -f web.yaml` sends the file to the API server, which checks it. An unknown kind or a misspelt field name is refused here, before anything runs."
      do:
        - send: {from: spec, to: api, label: apply}
        - pulse: [api]
    - say: "The API server stores the object. Your `spec` is now the **desired state** of the Pod `web`."
      do:
        - show: [want]
        - send: {from: api, to: want, label: store}
    - say: "The cluster gets to work, as in Level 1: the scheduler picks a node, and the kubelet on that node starts the container."
      do:
        - show: [pod]
        - set: {id: pod, state: pending}
        - send: {from: api, to: pod}
        - set: {id: pod, state: running}
    - say: "The cluster then writes down what really happened in a part of its own, `status`: the phase, the node, the IP address of the Pod. You never write `status` yourself."
      do:
        - show: [is]
        - send: {from: pod, to: is, label: Running, tone: green}
    - say: "`kubectl get pod web -o yaml` returns the whole object: your fields, the defaults that Kubernetes filled in, and the `status`."
      do:
        - focus: [record, want, is, you]
        - send: {from: is, to: you, label: -o yaml, tone: green}
lab:
  intro: "You will create a Pod from a file, read it back from the cluster, and let `kubectl` write a manifest for you. Start the cluster first if it is not running."
  setup: |
    mkdir -p ~/pods
    rm -f ~/pods/cache.yaml
    cat > ~/pods/web.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: web
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpine
    EOF
    kubectl delete pod web cache --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create the manifest with the **Create this file** button, then ask the cluster to match it. `-f` tells `kubectl` which file to read."
      file:
        path: pods/web.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: web
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/pods/web.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bweb\.yaml\b'
        test: |
          kubectl get pod web -o jsonpath='{.spec.containers[0].image}' | grep -q '^nginx:1.27-alpine$'
      wait: 30
      note: "`pod/web created`. Look at the **Cluster** view on the right: the Pod appears on one of the nodes, first waiting, then running."
    - do: "Ask for the Pod **as the cluster stores it**. `-o yaml` prints the complete object in YAML."
      command: kubectl get pod web -o yaml
      expect:
        cmd: '^(kubectl|k) get\b(?=.*\bweb\b)(?=.*(-o ?|-o=|--output[= ])yaml\b)'
      note: "Your 8 lines came back as a long document. Scroll up: under `spec`, Kubernetes filled in defaults such as `restartPolicy: Always`. The last part, `status`, was written by the cluster: `phase: Running`, `podIP`, and the state of the container."
    - do: "Apply the same file a second time. What do you expect?"
      predict:
        question: "The Pod `web` already exists, created from this very file. What does applying the same file again do?"
        options:
          - text: "It creates a second Pod"
          - text: "It fails, because the Pod already exists"
          - text: "Nothing: the cluster already matches the file"
            correct: true
      command: kubectl apply -f ~/pods/web.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bweb\.yaml\b'
      note: "`pod/web unchanged`. The cluster already matches the file, so there is nothing to do. `apply` is safe to repeat: it never creates a second copy."
    - do: "Now let `kubectl` write a manifest for you. `--dry-run=client` prepares the Pod without sending it to the cluster, and `-o yaml` prints it."
      command: kubectl run cache --image=redis:7-alpine --dry-run=client -o yaml
      expect:
        cmd: '^(kubectl|k) run\b(?=.*--dry-run[= ]client\b)(?=.*(-o ?|-o=|--output[= ])yaml\b)'
      note: "A complete manifest, and nothing was created: `kubectl get pods` still shows only `web`. `kubectl run` added a label `run: cache` and a few default lines. You may keep them or delete them."
    - do: "Run it again, and this time save the result. `>` is plain shell: it writes what a command prints into a file."
      command: kubectl run cache --image=redis:7-alpine --dry-run=client -o yaml > ~/pods/cache.yaml
      expect:
        test: |
          grep -q 'kind: Pod' ~/pods/cache.yaml
          grep -q 'image: redis:7-alpine' ~/pods/cache.yaml
      note: "The command printed nothing: the YAML went into `~/pods/cache.yaml`. Open it with the **Files** button if you want to read it."
    - do: "Create the Pod from the generated file."
      command: kubectl apply -f ~/pods/cache.yaml
      expect:
        test: |
          [ "$(kubectl get pod cache -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]
      wait: 120
      note: "Two Pods, each described by its own file. In the Cluster view, point at `cache` to see its image and its label."
    - do: "**Your turn.** You no longer need `cache`. Delete it **using its file**, not its name. The Pod `web` must stay."
      solution: |
        kubectl delete -f ~/pods/cache.yaml
      expect:
        cmd: '^(kubectl|k) delete\b.*(-f|--filename)'
        test: |
          ! kubectl get pod cache >/dev/null 2>&1
          kubectl get pod web >/dev/null 2>&1
      wait: 60
      note: "`kubectl delete -f` reads the file to learn *which* objects to delete. The file itself stays in `~/pods`, so the Pod is one `apply` away."
---
In the last lesson you saw a manifest. Now you write one, and learn to read it.

A manifest is written in **YAML** (a plain-text format for structured data). Three rules are enough for now:

- `key: value` gives a value a name.
- **Indentation** shows what belongs to what. Use two spaces per step, never tabs.
- A line that starts with `- ` is one item of a list.

## The four parts

```yaml
apiVersion: v1        # which version of the Kubernetes API defines this kind
kind: Pod             # the type of object
metadata:             # which one: its name (and its namespace, its labels…)
  name: web
spec:                 # what you want
  containers:         # a list; this Pod has one container
    - name: web
      image: nginx:1.27-alpine
```

Almost every Kubernetes object has these same four parts. Only the content of `spec` changes from kind to kind. The cluster adds a fifth part by itself, `status`: what is true right now.

> **Tip:** you do not need to know the field names by heart. `kubectl explain pod.spec.containers`, from Level 1, lists them with a description.

## Three commands for files

| Command | What it does |
| --- | --- |
| `kubectl apply -f web.yaml` | Creates the objects in the file, or updates them to match it |
| `kubectl get pod web -o yaml` | Shows the complete object stored in the cluster |
| `kubectl delete -f web.yaml` | Deletes the objects that the file describes |

`-f` is short for `--filename` and `-o` for `--output`. A Pod created from a file lands in your current namespace, unless you add `namespace:` under `metadata` or pass `-n`.

## Never start from an empty page

Typing YAML from memory is slow, and one wrong space breaks it. Let `kubectl` write the first version:

```bash
kubectl run cache --image=redis:7-alpine --dry-run=client -o yaml > cache.yaml
```

- `--dry-run=client` means *prepare the object, but do not send it to the cluster*.
- `-o yaml` prints the prepared object as YAML.
- `> cache.yaml` saves what was printed into a file.

Nothing is created. You get a valid manifest to edit and then apply.

> **Common mistake:** wrong indentation. If `apply` answers `error parsing` or `unknown field`, count the spaces first: `name:` must sit two spaces inside `metadata:`.

In this level, your manifests live in the folder `~/pods`. Lab steps offer a **Create this file** button. To write or change a file yourself, use the **Files** button above the terminal.

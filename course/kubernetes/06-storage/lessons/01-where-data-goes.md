---
title: Where a Pod's data goes
scene:
  title: Three places to write a file, three lifetimes
  grid: [24, 14]
  boxes:
    - {id: n1, label: Node agent-0, at: [0, 0], size: [16, 14]}
    - {id: podbox, label: Pod scratch, at: [1, 1.2], size: [14, 8], tone: blue}
    - {id: n2, label: Node agent-1, at: [17, 0], size: [7, 14]}
  nodes:
    - {id: ctr, kind: container, label: web container, at: [5, 2.4], size: [6, 2]}
    - {id: cfs, kind: layer, label: its own files, sub: /tmp, at: [2, 5.4], size: [5.5, 2.8]}
    - {id: ed, kind: folder, label: emptyDir, sub: /cache, at: [9, 5.4], size: [5, 2.8]}
    - {id: hp, kind: folder, label: hostPath, sub: a node folder, at: [2, 10.2], size: [6, 3], hidden: true}
    - {id: pod2, kind: pod, label: new Pod, at: [18, 3], size: [5, 3], hidden: true}
    - {id: hp2, kind: folder, label: hostPath, sub: empty, at: [18, 10.2], size: [5, 3], hidden: true}
  links:
    - {from: ctr, to: cfs}
    - {from: ctr, to: ed}
  steps:
    - say: "The container `web` writes one file into its own filesystem (`/tmp`) and one into an `emptyDir` volume mounted at `/cache`."
      do:
        - set: {id: ctr, state: running}
        - send: {from: ctr, to: cfs, label: note.txt}
        - set: {id: cfs, sub: note.txt}
        - send: {from: ctr, to: ed, label: note.txt}
        - set: {id: ed, sub: note.txt}
    - say: "The program crashes and Kubernetes **restarts the container**. A restarted container starts from its image again: the file in `/tmp` is gone."
      do:
        - set: {id: ctr, state: error}
        - set: {id: cfs, sub: empty again, tone: red}
        - pulse: [cfs]
        - set: {id: ctr, state: running}
    - say: "The `emptyDir` belongs to the **Pod**, not to the container. Its file is still there after the restart."
      do:
        - focus: [podbox, ctr, ed]
        - pulse: [ed]
    - say: "Now the **Pod** is deleted: by an update, a failing node, or you. The `emptyDir` is deleted with it. Nothing is left."
      do:
        - hide: [podbox, ctr, cfs, ed]
    - say: "A `hostPath` volume keeps the file in a folder of the **node** itself, so the file outlives the Pod…"
      do:
        - show: [hp]
        - set: {id: hp, sub: note.txt}
        - pulse: [hp]
    - say: "…but the replacement Pod may be placed on another node, where that folder is empty. The data is stranded on the first node."
      do:
        - show: [pod2, hp2]
        - set: {id: pod2, state: running}
        - pulse: [hp2]
    - say: "What you need is storage that exists outside every Pod, and that Kubernetes hands to whichever Pod needs it. That is a **PersistentVolume**: the next lesson."
lab:
  intro: "You will write two files in one Pod, then see which one survives a container restart and which one survives the Pod."
  setup: |
    kubectl delete pod scratch --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a Pod named `scratch`. It has one container and an `emptyDir` volume mounted at `/cache`."
      file:
        path: scratch.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: scratch
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                volumeMounts:
                  - name: cache
                    mountPath: /cache
            volumes:
              - name: cache
                emptyDir: {}
      command: kubectl apply -f scratch.yaml
      solution: |
        cat > scratch.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: scratch
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              volumeMounts:
                - name: cache
                  mountPath: /cache
          volumes:
            - name: cache
              emptyDir: {}
        EOF
        kubectl apply -f scratch.yaml
      expect:
        test: |
          [ "$(kubectl get pod scratch -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
          [ -n "$(kubectl get pod scratch -o jsonpath='{.spec.volumes[*].emptyDir}')" ]
      wait: 90
      note: "The Pod appears on one of the nodes in the picture. Give it a few seconds to become `Running`."
    - do: "Write the same small file in two places: `/tmp` is part of the container's own filesystem, `/cache` is the `emptyDir`."
      command: "kubectl exec scratch -- sh -c 'echo hello > /tmp/note.txt; echo hello > /cache/note.txt'"
      expect:
        test: |
          kubectl exec scratch -- sh -c 'test -f /tmp/note.txt && test -f /cache/note.txt'
      wait: 20
      note: "No output means it worked. `sh -c '…'` runs both commands inside the container."
    - do: "Now make the container crash. Inside a container the main program is always process number 1, so `kill 1` stops it, and the container ends."
      command: kubectl exec scratch -- kill 1
      expect:
        anyExit: true
        test: |
          [ "$(kubectl get pod scratch -o jsonpath='{.status.containerStatuses[0].restartCount}')" -ge 1 ]
          [ "$(kubectl get pod scratch -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          kubectl exec scratch -- test -f /cache/note.txt
          ! kubectl exec scratch -- test -f /tmp/note.txt
      wait: 60
      note: "Kubernetes noticed that the container ended and started a new one in the same Pod."
    - do: "Look at the Pod."
      command: kubectl get pod scratch
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
      note: "`RESTARTS` is now `1`. It is still the **same Pod** (same name, same age, same IP address): only its container is new."
    - do: "List both folders in the new container."
      command: kubectl exec scratch -- ls /tmp /cache
      expect:
        cmd: '^(kubectl|k) exec\b.*\bscratch\b.*\bls\b'
      note: "No `note.txt` under `/tmp` any more: that file died with the old container. `/cache` still has its `note.txt`: the `emptyDir` belongs to the Pod."
    - do: "Your turn. Delete the Pod `scratch`, create it again from the same file, and list `/cache` once more. Is `note.txt` still there?"
      solution: |
        kubectl delete pod scratch
        kubectl apply -f scratch.yaml
      expect:
        test: |
          [ "$(kubectl get pod scratch -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
          [ "$(kubectl get pod scratch -o jsonpath='{.status.containerStatuses[0].restartCount}')" = 0 ]
          [ -z "$(kubectl exec scratch -- ls /cache)" ]
      wait: 90
      note: "`/cache` is empty. The new Pod has the same name, but it is a different Pod with a brand-new `emptyDir`. Everything the old Pod stored is gone."
---
In Docker Level 5 you saw that whatever a container writes inside itself disappears with the container. In Kubernetes this matters even more, because Kubernetes replaces things all the time: a crashed container is restarted, an update swaps every Pod for a new one, a failing node loses all its Pods.

So before you store anything, ask: **where does this file really live, and how long does that place exist?** A container in a Pod can write to three kinds of place.

## 1. The container's own filesystem

Every container starts from its image. The files it writes go into a private layer on top. When Kubernetes **restarts the container**, after a crash for example, the new container starts from the image again. The files are gone, although the Pod is still the same Pod.

## 2. An `emptyDir` volume

You met `emptyDir` in Level 2, where two containers of a Pod shared files through it. It is an empty folder that Kubernetes creates when the Pod is placed on a node. It belongs to the **Pod**, so it survives container restarts. When the Pod is deleted, the folder is deleted too.

```yaml
spec:
  containers:
    - name: web
      image: nginx:1.27-alpine
      volumeMounts:
        - name: cache
          mountPath: /cache      # where the container sees the folder
  volumes:
    - name: cache
      emptyDir: {}               # lives and dies with the Pod
```

It is good for caches and temporary files, and for nothing you want to keep.

## 3. A `hostPath` volume

A **`hostPath`** volume mounts a folder of the node itself into the Pod. The files stay on the node when the Pod is gone, which sounds like the answer. It is not:

- The replacement Pod may be placed on **another node**, where that folder is empty.
- A Pod that can read and write the node's files can damage the node or spy on other Pods. Many clusters forbid `hostPath` for this reason.

> **Warning:** do not use `hostPath` for application data. It exists for a few system tools that must read files of the node.

## Side by side

| Where the file is | After a container restart | After the Pod is deleted |
| --- | --- | --- |
| Container's own filesystem | Lost | Lost |
| `emptyDir` | Kept | Lost |
| `hostPath` | Kept | Kept, but only on that one node |

> **Analogy:** a Pod is a hotel room. Notes left on the desk are thrown away at every cleaning (a container restart). The safe in the room keeps things during your stay, and is emptied when you check out (the Pod is deleted).

None of the three gives you what a database needs: storage that exists **on its own**, outside every Pod, and that Kubernetes attaches to whichever Pod needs it. The rest of this level is about that.

Press **play** on the right, then prove the first two lines of the table in the lab below.

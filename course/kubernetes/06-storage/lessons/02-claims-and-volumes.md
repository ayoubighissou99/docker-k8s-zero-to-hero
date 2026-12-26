---
title: Claims, volumes and storage classes
scene:
  title: From a claim to a volume
  grid: [24, 14]
  boxes:
    - {id: nodebox, label: Node agent-1, at: [15, 0], size: [9, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: claim, kind: volume, label: notes claim, sub: Pending, at: [7, 1], size: [6, 3], hidden: true}
    - {id: sc, kind: config, label: local-path, sub: StorageClass, at: [7, 10], size: [6, 3]}
    - {id: pod, kind: pod, label: writer, sub: Pod, at: [16.5, 1.5], size: [6, 3], hidden: true}
    - {id: pv, kind: db, label: volume, sub: 100Mi folder, at: [16.5, 9.5], size: [6, 3], hidden: true}
  links:
    - {from: claim, to: sc, dashed: true}
    - {from: pod, to: claim}
    - {from: claim, to: pv}
  steps:
    - say: "You apply a claim: *I need 100Mi that I can read and write.* It names no StorageClass, so the default one, `local-path`, is in charge."
      do:
        - send: {from: you, to: claim, label: apply}
        - show: [claim]
        - set: {id: claim, state: pending}
    - say: "`local-path` works in the mode `WaitForFirstConsumer`: it creates nothing until a Pod uses the claim. The claim stays `Pending`. That is normal."
      do:
        - send: {from: claim, to: sc, label: "100Mi?"}
        - pulse: [sc]
    - say: "You create a Pod that mounts the claim. The scheduler picks a node for the Pod: here `agent-1`."
      do:
        - send: {from: you, to: pod, label: apply}
        - show: [pod]
        - set: {id: pod, state: pending}
    - say: "Now the provisioner knows where the data must be. It creates a folder on that node, and a **PersistentVolume** object that describes it."
      do:
        - send: {from: sc, to: pv, label: create}
        - show: [pv]
    - say: "Kubernetes **binds** the claim and the volume together: one claim, one volume. The status of the claim changes to `Bound`."
      do:
        - set: {id: claim, sub: Bound, state: ok}
        - send: {from: claim, to: pv, label: bound, tone: green}
        - pulse: [claim, pv]
    - say: "The Pod starts with the volume mounted at `/data`. The Pod only ever named the **claim**: it does not know, or care, which volume is behind it."
      do:
        - set: {id: pod, state: running}
        - send: {from: pod, to: pv, label: /data}
lab:
  intro: "You will ask for storage, see the claim wait, and then watch a Pod bring it to life."
  setup: |
    kubectl delete pod writer --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete deployment notes --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pvc notes spare --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "See which StorageClasses this cluster offers. `sc` is the short name."
      command: kubectl get storageclass
      expect:
        cmd: '^(kubectl|k) get (sc|storageclass(es)?)\b'
      note: "One class, `local-path`, marked `(default)`: claims that name no class use it. Note the last columns: `Delete` and `WaitForFirstConsumer`."
    - do: "Ask for 100Mi of storage with a claim named `notes`."
      file:
        path: notes-pvc.yaml
        content: |
          apiVersion: v1
          kind: PersistentVolumeClaim
          metadata:
            name: notes
          spec:
            accessModes:
              - ReadWriteOnce
            resources:
              requests:
                storage: 100Mi
      command: kubectl apply -f notes-pvc.yaml
      solution: |
        cat > notes-pvc.yaml <<'EOF'
        apiVersion: v1
        kind: PersistentVolumeClaim
        metadata:
          name: notes
        spec:
          accessModes:
            - ReadWriteOnce
          resources:
            requests:
              storage: 100Mi
        EOF
        kubectl apply -f notes-pvc.yaml
      expect:
        test: |
          [ "$(kubectl get pvc notes -o jsonpath='{.spec.resources.requests.storage}' 2>/dev/null)" = 100Mi ]
          [ "$(kubectl get pvc notes -o jsonpath='{.status.phase}')" = Pending ]
      note: "In the picture, the claim appears under **Configuration & storage**."
    - do: "Look at the claim. `pvc` is the short name of `persistentvolumeclaim`."
      command: kubectl get pvc notes
      expect:
        cmd: '^(kubectl|k) get (pvc|persistentvolumeclaims?)\b'
      note: "`STATUS` is `Pending` and the `VOLUME` column is empty: no volume exists yet."
    - do: "Ask Kubernetes why. The answer is in the `Events` at the bottom."
      command: kubectl describe pvc notes
      expect:
        cmd: '^(kubectl|k) describe (pvc|persistentvolumeclaims?)\b'
      note: "`WaitForFirstConsumer`: *waiting for first consumer to be created before binding*. Nothing is broken. The claim is waiting for a Pod."
    - do: "Give it a consumer: a Pod named `writer` that mounts the claim at `/data`."
      file:
        path: writer.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: writer
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                volumeMounts:
                  - name: notes
                    mountPath: /data
            volumes:
              - name: notes
                persistentVolumeClaim:
                  claimName: notes
      command: kubectl apply -f writer.yaml
      solution: |
        cat > writer.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: writer
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              volumeMounts:
                - name: notes
                  mountPath: /data
          volumes:
            - name: notes
              persistentVolumeClaim:
                claimName: notes
        EOF
        kubectl apply -f writer.yaml
      expect:
        test: |
          [ "$(kubectl get pod writer -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
          [ "$(kubectl get pvc notes -o jsonpath='{.status.phase}')" = Bound ]
      wait: 180
      note: "This start takes a little longer than usual: the volume is created first, then the Pod starts."
    - do: "Look at the claim again, together with the volumes of the cluster. `pv` is the short name of `persistentvolume`, and a comma lets you list two kinds of object at once."
      command: kubectl get pvc,pv
      expect:
        cmd: '^(kubectl|k) get (pvc|pv|persistentvolumeclaims?|persistentvolumes?),(pvc|pv|persistentvolumeclaims?|persistentvolumes?)\b'
      note: "The claim is `Bound`. Below it is a volume named `pvc-…` that you never created: the provisioner made it for you. Its `CLAIM` column says `default/notes`."
    - do: "Your turn. Write a manifest for a second claim named `spare` that asks for `50Mi` with the access mode `ReadWriteOnce`, and apply it. Do **not** use it in a Pod. Then check its status: what do you expect?"
      solution: |
        cat > spare-pvc.yaml <<'EOF'
        apiVersion: v1
        kind: PersistentVolumeClaim
        metadata:
          name: spare
        spec:
          accessModes:
            - ReadWriteOnce
          resources:
            requests:
              storage: 50Mi
        EOF
        kubectl apply -f spare-pvc.yaml
        kubectl get pvc spare
      expect:
        test: |
          [ "$(kubectl get pvc spare -o jsonpath='{.spec.resources.requests.storage}' 2>/dev/null)" = 50Mi ]
          kubectl get pvc spare -o jsonpath='{.spec.accessModes[*]}' | grep -qw ReadWriteOnce
      note: "`spare` is `Pending`, and it will stay `Pending` for as long as no Pod uses it. You will need it again in lesson 4."
---
You need a disk that outlives every Pod. But where does it come from? In one cluster it is a disk of a cloud provider, in another a network file server, in this lab a folder on a node. If your manifests named the exact disk, they would work in one cluster only.

Kubernetes solves this by splitting storage into three objects.

| Object | What it is | Who creates it |
| --- | --- | --- |
| **PersistentVolumeClaim** (PVC, "claim") | A request: "I need 100Mi that I can read and write" | You, next to your app |
| **PersistentVolume** (PV, "volume") | One real piece of storage that the cluster knows about | The cluster, to answer a claim |
| **StorageClass** | A recipe for making volumes on demand. It names a **provisioner**: the program that creates them | The cluster administrator |

> **Analogy:** renting a car. Your booking ("a small car for a week") is the claim. The car you get the keys for is the volume. The rental company, which decides which cars exist and prepares one for you, is the StorageClass. You never choose the exact car.

## What happens when you apply a claim

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: notes
spec:
  accessModes:
    - ReadWriteOnce        # how it may be mounted: see lesson 4
  resources:
    requests:
      storage: 100Mi       # how much you ask for
```

This claim names no StorageClass, so it gets the cluster's **default** one. The provisioner of that class creates a volume of the right size, and Kubernetes **binds** the claim and the volume together: one claim, one volume. This is **dynamic provisioning**. (An administrator can also create volumes by hand, in advance. Today that is rare.)

## The storage class of this lab

```text
$ kubectl get storageclass
NAME                   PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE      ALLOWVOLUMEEXPANSION   AGE
local-path (default)   rancher.io/local-path   Delete          WaitForFirstConsumer   false                  10m
```

`local-path` makes a volume by creating a folder on the disk of one node. Look at `VOLUMEBINDINGMODE`: **`WaitForFirstConsumer`** means "do not create the volume until a Pod wants to use the claim". The reason: the folder must be on the node where that Pod runs, and nobody knows the node before the Pod exists.

> **Common mistake:** you apply a claim, see `STATUS Pending`, and wait for it to become `Bound`. In this mode it never will by itself. `Pending` is normal for a claim that no Pod uses yet.

## Using a claim in a Pod

A claim is mounted like any other volume. Compare with the ConfigMap volumes of Level 5:

```yaml
spec:
  containers:
    - name: web
      image: nginx:1.27-alpine
      volumeMounts:
        - name: notes
          mountPath: /data
  volumes:
    - name: notes
      persistentVolumeClaim:
        claimName: notes     # the claim, never the volume
```

The Pod names the **claim**, never the volume. That keeps the same manifest valid in every cluster, whatever storage is behind it.

Press **play** on the right to follow a claim from `Pending` to `Bound`, then do it yourself.

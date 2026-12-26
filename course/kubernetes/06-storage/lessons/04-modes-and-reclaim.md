---
title: Access modes, reclaim policy, and deleting a claim
scene:
  title: What happens when you delete a claim
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: claim, kind: volume, label: notes claim, sub: Bound, at: [8, 1], size: [6, 3], state: ok}
    - {id: pod, kind: pod, label: notes, sub: Pod, at: [8, 10], size: [6, 3], state: running}
    - {id: pv, kind: db, label: volume, sub: note.txt, at: [17, 5.5], size: [6, 3]}
    - {id: pv2, kind: db, label: volume, sub: Released, at: [17, 5.5], size: [6, 3], hidden: true}
    - {id: rp, kind: note, label: "reclaim policy: Delete", at: [15, 9.5], size: [9, 1.5]}
  links:
    - {from: pod, to: claim}
    - {from: claim, to: pv}
  steps:
    - say: "A Pod uses the claim `notes`. The claim is bound to a volume that holds your file. The reclaim policy of the volume is `Delete`."
      do:
        - pulse: [rp]
    - say: "You run `kubectl delete pvc notes`. A Pod still uses the claim, so Kubernetes **protects** it: the claim is only marked `Terminating`. The Pod keeps reading and writing."
      do:
        - send: {from: you, to: claim, label: delete pvc, tone: red}
        - set: {id: claim, sub: Terminating, state: pending, tone: amber}
    - say: "You delete the Pod. Now nobody uses the claim any more."
      do:
        - send: {from: you, to: pod, label: delete, tone: red}
        - hide: [pod]
    - say: "The protection ends, and the claim is really removed."
      do:
        - hide: [claim]
    - say: "The volume has lost its claim, so its reclaim policy is applied. `Delete`: the volume and every file in it are destroyed. There is no undo."
      do:
        - set: {id: pv, sub: deleted, state: error, tone: red}
        - pulse: [pv, rp]
        - hide: [pv]
    - say: "With the policy `Retain`, the volume would stay, marked `Released`, with the data still inside, until an administrator rescues or removes it."
      do:
        - set: {id: rp, label: "reclaim policy: Retain"}
        - show: [pv2]
        - pulse: [pv2]
lab:
  intro: "You will delete a claim that nobody uses, then one that is in use, and see what is left of the data. The lab makes sure the claims `notes` and `spare` and the Deployment `notes` exist."
  setup: |
    kubectl delete pod writer --ignore-not-found >/dev/null 2>&1 || true
    [ -f notes-pvc.yaml ] || cat > notes-pvc.yaml <<'EOF'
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
    [ -f writer.yaml ] || cat > writer.yaml <<'EOF'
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
    kubectl get pvc notes >/dev/null 2>&1 || kubectl apply -f notes-pvc.yaml >/dev/null
    kubectl get pvc spare >/dev/null 2>&1 || kubectl apply -f - >/dev/null <<'EOF'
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
    kubectl get deployment notes >/dev/null 2>&1 || kubectl apply -f - >/dev/null <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: notes
    spec:
      replicas: 1
      selector:
        matchLabels:
          app: notes
      template:
        metadata:
          labels:
            app: notes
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
    kubectl rollout status deployment/notes --timeout=100s >/dev/null 2>&1 || true
    kubectl exec deploy/notes -- sh -c 'test -s /data/note.txt || echo remember me > /data/note.txt' >/dev/null 2>&1 || true
  steps:
    - do: "List the volumes of the cluster and find the one behind the claim `notes`."
      command: kubectl get pv
      expect:
        cmd: '^(kubectl|k) get (pv|persistentvolumes?)\b'
      note: "`ACCESS MODES` is `RWO`, `RECLAIM POLICY` is `Delete`, and `CLAIM` is `default/notes`. There is no volume for `spare`: no Pod ever used that claim."
    - do: "Delete the claim `spare`, which no Pod uses."
      command: kubectl delete pvc spare
      expect:
        test: |
          [ "$(kubectl get pvc spare --ignore-not-found -o name | wc -l)" -eq 0 ]
      wait: 30
      note: "Gone at once. Nobody was using it, and it never had a volume."
    - do: "Now delete the claim `notes`, which the Pod of the Deployment `notes` is using. `--wait=false` makes `kubectl` return at once instead of waiting until the claim is really gone."
      command: kubectl delete pvc notes --wait=false
      expect:
        test: |
          [ -n "$(kubectl get pvc notes -o jsonpath='{.metadata.deletionTimestamp}')" ]
          kubectl get pvc notes --no-headers | grep -q Terminating
          kubectl exec deploy/notes -- cat /data/note.txt | grep -q .
      wait: 20
      note: "`kubectl` says `deleted`. Do not believe it yet."
    - do: "Look at the claim."
      command: kubectl get pvc notes
      expect:
        cmd: '^(kubectl|k) get (pvc|persistentvolumeclaims?)\b'
      note: "Still there, with the status `Terminating`. It is protected while a Pod uses it. The Pod has noticed nothing: `kubectl exec deploy/notes -- cat /data/note.txt` still prints the note."
    - do: "Remove the last user of the claim: delete the Deployment (and with it, its Pod)."
      command: kubectl delete deployment notes
      expect:
        test: |
          [ "$(kubectl get pvc notes --ignore-not-found -o name | wc -l)" -eq 0 ]
          [ "$(kubectl get pv -o json | jq '[.items[] | select(.spec.claimRef.namespace=="default" and .spec.claimRef.name=="notes")] | length')" = 0 ]
      wait: 120
      note: "Watch **Configuration & storage** in the picture: a few seconds after the Pod is gone, the claim disappears, and then its volume."
    - do: "Check what is left."
      command: kubectl get pvc,pv
      expect:
        cmd: '^(kubectl|k) get (pvc|pv|persistentvolumeclaims?|persistentvolumes?),(pvc|pv|persistentvolumeclaims?|persistentvolumes?)\b'
      note: "No claim `notes`, and no volume for it. The reclaim policy `Delete` removed the volume together with the folder on the node."
    - do: "Your turn. Create the claim `notes` and the Pod `writer` again from the files `notes-pvc.yaml` and `writer.yaml` in your home folder. Then list `/data` in the Pod. Is `note.txt` back?"
      solution: |
        kubectl apply -f notes-pvc.yaml -f writer.yaml
        kubectl wait --for=condition=Ready pod/writer --timeout=120s
        kubectl exec writer -- ls /data
      expect:
        test: |
          [ "$(kubectl get pod writer -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
          [ "$(kubectl get pvc notes -o jsonpath='{.status.phase}')" = Bound ]
          [ -z "$(kubectl exec writer -- ls /data)" ]
      wait: 180
      note: "`/data` is empty. The new claim has the same name, but it is a new claim with a new, empty volume. The old note is gone for good."
---
`kubectl get pv` shows two columns that you have ignored so far. They answer two questions: *who may use this volume at the same time?* and *what happens to the data when the claim is deleted?* Here is its output, shortened to the columns that matter now:

```text
NAME        CAPACITY   ACCESS MODES   RECLAIM POLICY   STATUS   CLAIM
pvc-3f1c…   100Mi      RWO            Delete           Bound    default/notes
```

## Access modes

An **access mode** says how a volume may be mounted. You ask for one in the claim, under `accessModes:`.

| Mode | Short | The volume can be mounted… |
| --- | --- | --- |
| `ReadWriteOnce` | RWO | read-write, by **one node** |
| `ReadOnlyMany` | ROX | read-only, by many nodes |
| `ReadWriteMany` | RWX | read-write, by many nodes |
| `ReadWriteOncePod` | RWOP | read-write, by **one single Pod** |

> **Common mistake:** "Once" in `ReadWriteOnce` means one **node**, not one Pod. Several Pods on that node can all mount the volume and write to it.

Not every kind of storage can do every mode. Sharing between nodes (`ROX`, `RWX`) needs storage that several machines can reach, such as a network file server. Almost every database uses `ReadWriteOnce`.

## Reclaim policy

The **reclaim policy** of a volume says what happens to it when its claim is deleted.

| Policy | When the claim is deleted |
| --- | --- |
| `Delete` | The volume **and its data** are deleted. Usual for volumes made on demand |
| `Retain` | The volume and its data are kept, with the status `Released`. No other claim gets this volume: an administrator must rescue or remove the data |

A volume gets its policy from its StorageClass. In this lab that is `Delete`.

## Deleting a claim

Two rules:

1. **A claim in use is protected.** If a Pod still uses the claim, `kubectl delete pvc` only marks it: the claim shows `Terminating`, and the Pod keeps working. The claim really goes away when the last Pod that uses it is gone.
2. **Then the reclaim policy is applied.** With `Delete`, the volume and the files are destroyed. There is no undo.

> **Warning:** deleting a Pod or a Deployment never deletes data. Deleting a **claim** does. So does deleting the **namespace** of the claim, because that deletes every object in it.

One practical detail: `kubectl delete` normally waits until the object is really gone. For a protected claim that can be a long wait. The option `--wait=false` makes it return at once.

Press **play** on the right, then try both kinds of deletion in the lab.

---
title: Data that survives the Pod
scene:
  title: The Pod dies, the data stays
  grid: [24, 14]
  boxes:
    - {id: nodebox, label: Node agent-1, at: [7, 5.5], size: [17, 8.5]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: dep, kind: deployment, label: notes, sub: Deployment, at: [0, 10.5], size: [5.5, 3], hidden: true}
    - {id: claim, kind: volume, label: notes claim, sub: Bound, at: [16.5, 1], size: [6, 3], state: ok}
    - {id: pod1, kind: pod, label: writer, sub: Pod, at: [8.5, 7.5], size: [6, 3], state: running}
    - {id: pod2, kind: pod, label: notes-x7k2p, sub: new Pod, at: [8.5, 7.5], size: [6, 3], hidden: true}
    - {id: pv, kind: db, label: volume, sub: empty, at: [16.5, 7.5], size: [6, 3]}
  links:
    - {from: claim, to: pv}
    - {from: pod1, to: pv}
    - {from: pod2, to: pv}
    - {from: dep, to: pod2}
  steps:
    - say: "The Pod `writer` mounts the claim `notes` at `/data` and writes a file there. The file lands in the **volume**, not in the container."
      do:
        - send: {from: pod1, to: pv, label: note.txt}
        - set: {id: pv, sub: note.txt}
    - say: "The Pod is deleted. The claim and the volume belong to no Pod, so nothing happens to them: the claim is still `Bound`, the file is still there."
      do:
        - send: {from: you, to: pod1, label: delete, tone: red}
        - hide: [pod1]
        - pulse: [claim, pv]
    - say: "A Deployment creates a new Pod. Its template names the same claim."
      do:
        - show: [dep]
        - send: {from: dep, to: pod2, label: create}
        - show: [pod2]
        - set: {id: pod2, state: pending}
    - say: "The volume is a folder on node `agent-1`, so the scheduler places the new Pod on that node. It has no other choice: the data is nowhere else."
      do:
        - focus: [nodebox, pod2, pv]
        - pulse: [pv]
    - say: "The new Pod mounts the volume and reads the file that the old Pod wrote. A different Pod, the same data."
      do:
        - set: {id: pod2, state: running}
        - send: {from: pv, to: pod2, label: note.txt, tone: green}
lab:
  intro: "You will write a note through one Pod, delete that Pod, and read the note from a completely different one. The lab makes sure the claim `notes` and the Pod `writer` from the previous lesson exist."
  setup: |
    kubectl delete deployment notes --ignore-not-found >/dev/null 2>&1 || true
    kubectl get pvc notes >/dev/null 2>&1 || kubectl apply -f - >/dev/null <<'EOF'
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
    kubectl get pod writer >/dev/null 2>&1 || kubectl apply -f - >/dev/null <<'EOF'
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
    kubectl wait --for=condition=Ready pod/writer --timeout=100s >/dev/null 2>&1 || true
  steps:
    - do: "Write a note into the volume, through the Pod `writer`."
      command: "kubectl exec writer -- sh -c 'echo remember me > /data/note.txt'"
      expect:
        test: |
          kubectl exec writer -- cat /data/note.txt | grep -q 'remember me'
      wait: 30
    - do: "Before you delete the Pod, look where it runs. `-o wide` adds the `NODE` column."
      command: kubectl get pod writer -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Remember the name in the `NODE` column. You will meet this node again."
    - do: "Delete the Pod. It is a bare Pod, so nothing will bring it back."
      command: kubectl delete pod writer
      expect:
        test: |
          [ "$(kubectl get pod writer --ignore-not-found -o name | wc -l)" -eq 0 ]
          kubectl get pvc notes >/dev/null
      wait: 60
    - do: "Is the claim still there?"
      command: kubectl get pvc notes
      expect:
        cmd: '^(kubectl|k) get (pvc|persistentvolumeclaims?)\b'
      note: "Still `Bound`, to the same volume. No Pod is using it at the moment, and that changes nothing."
    - do: "Now use the claim the way real apps do: in the Pod template of a Deployment."
      file:
        path: notes-deploy.yaml
        content: |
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
      command: kubectl apply -f notes-deploy.yaml
      solution: |
        cat > notes-deploy.yaml <<'EOF'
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
        kubectl apply -f notes-deploy.yaml
      expect:
        test: |
          [ "$(kubectl get deploy notes -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 1 ]
          mkdir -p ~/.zero-to-hero/tmp
          kubectl get pods -l app=notes -o jsonpath='{.items[0].metadata.uid}' > ~/.zero-to-hero/tmp/k8s-06-notes-pod.uid
      wait: 120
    - do: "Read the note from the Deployment's Pod. `deploy/notes` means: any Pod of the Deployment `notes`."
      predict:
        question: "The Pod that wrote `note.txt` has been deleted and replaced by a new one. Will the new Pod find the file?"
        options:
          - text: "No: files die with their Pod"
          - text: "Yes: the file is on the claim's volume, not in the Pod"
            correct: true
      command: kubectl exec deploy/notes -- cat /data/note.txt
      expect:
        cmd: '^(kubectl|k) exec\b.*\bnotes\b.*\bcat\b'
      note: "`remember me`: written by a Pod that no longer exists, read by a Pod that did not exist then. The data never was in either of them."
    - do: "Your turn. Delete the Pod of the Deployment `notes` (find its name with `kubectl get pods`), wait for the replacement, and read the note again from the new Pod."
      solution: |
        kubectl delete pod -l app=notes
        kubectl rollout status deployment/notes
        kubectl exec deploy/notes -- cat /data/note.txt
      expect:
        test: |
          OLD=$(cat ~/.zero-to-hero/tmp/k8s-06-notes-pod.uid 2>/dev/null || echo none)
          [ "$(kubectl get deploy notes -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 1 ]
          ! kubectl get pods -l app=notes -o jsonpath='{.items[*].metadata.uid}' | grep -q "$OLD"
          kubectl exec deploy/notes -- cat /data/note.txt | grep -q 'remember me'
      wait: 120
      note: "Self-healing from Level 3, now with memory. Run `kubectl get pods -o wide`: the new Pod is on the same node as `writer` was. The volume lives there, so every Pod that uses the claim is placed there."
---
A claim and its volume are objects of their own. No Pod owns them. So when a Pod that uses a claim is deleted, **nothing happens to the claim, to the volume, or to the files**. The next Pod that names the same claim finds everything where the last one left it.

> **Key idea:** Pods are disposable. Claims are not. Your data lives exactly as long as the claim.

## From a bare Pod to a Deployment

A bare Pod does not come back when it dies (Level 3). In real life your Pods belong to a Deployment, and the claim goes into the Pod template in exactly the same way:

```yaml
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
```

Now the two halves work together: the Deployment replaces a dead Pod, and the claim hands the replacement the same data.

## Prove it by content

"The Pod is `Running` again" proves nothing about data. The only real proof is **content**: write something, delete the Pod, read it back from the replacement. Do this for every app that stores data, every time you deploy one.

```bash
kubectl exec deploy/notes -- cat /data/note.txt
```

`deploy/notes` in place of a Pod name means "any Pod of the Deployment `notes`". It saves you from copying a random Pod name.

> **Tip:** a Pod with a claim can take a few seconds longer to start. `kubectl wait --for=condition=Ready pod/writer --timeout=120s` pauses until the Pod `writer` is ready, or gives up after two minutes.

## The volume lives on one node

In this lab a volume is a folder on **one** node. The consequence is visible with `kubectl get pods -o wide`: every Pod that uses the claim runs on that same node. The scheduler has no choice, because the data is nowhere else.

| Kind of storage | If the Pod has to move to another node |
| --- | --- |
| Local to a node (this lab) | It cannot move. If that node is down, the Pod waits as `Pending` |
| Network disk (most clouds) | The disk is detached and attached to the new node |

> **Good to know:** this is why production clusters keep important data on network storage. For you, nothing changes: the claim and the Pod look the same. Only the StorageClass is different.

Press **play** on the right, then prove it in the lab.

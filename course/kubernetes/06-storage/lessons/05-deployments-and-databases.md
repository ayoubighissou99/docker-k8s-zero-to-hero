---
title: Why a Deployment is wrong for a database
scene:
  title: Three replicas, one disk
  grid: [24, 14]
  nodes:
    - {id: dep, kind: deployment, label: db, sub: Deployment, at: [0, 5], size: [5.5, 4]}
    - {id: p1, kind: pod, label: db-x2xkq, at: [9, 0.5], size: [6, 3], state: running}
    - {id: p2, kind: pod, label: db-m8pzt, at: [9, 5.5], size: [6, 3], hidden: true}
    - {id: p2b, kind: pod, label: db-k7rfc, sub: new name, at: [9, 5.5], size: [6, 3], hidden: true}
    - {id: p3, kind: pod, label: db-q4wvn, at: [9, 10.5], size: [6, 3], hidden: true}
    - {id: pv, kind: db, label: one volume, sub: data files, at: [18, 5.5], size: [6, 3]}
  links:
    - {from: dep, to: p1}
    - {from: dep, to: p2}
    - {from: dep, to: p2b}
    - {from: dep, to: p3}
    - {from: p1, to: pv}
    - {from: p2, to: pv}
    - {from: p2b, to: pv}
    - {from: p3, to: pv}
  steps:
    - say: "A database runs as a Deployment with one replica and one claim. So far, nothing looks wrong."
      do:
        - pulse: [p1, pv]
    - say: "You scale to 3. All Pods are made from the same template, and the template names one claim. So all three mount **the same volume**."
      do:
        - send: {from: dep, to: p2, label: create}
        - show: [p2]
        - set: {id: p2, state: running}
        - send: {from: dep, to: p3, label: create}
        - show: [p3]
        - set: {id: p3, state: running}
    - say: "Each database server believes that the data files are its own. Three servers write into the same files and destroy each other's work."
      do:
        - send: {from: p1, to: pv, label: write, tone: red}
        - send: {from: p2, to: pv, label: write, tone: red}
        - send: {from: p3, to: pv, label: write, tone: red}
        - set: {id: pv, sub: corrupted, state: error, tone: red}
    - say: "A Pod is replaced. The new one has a new random name and a new IP address. No program can say: *I want to talk to the first database server.*"
      do:
        - hide: [p2]
        - show: [p2b]
        - set: {id: p2b, state: running}
        - pulse: [p2b]
    - say: "A database needs the opposite: a fixed name and a private disk for every Pod. That is what a **StatefulSet** provides, in the next lesson."
      do:
        - focus: [p1, p2b, p3]
lab:
  intro: "You will run two copies of a tiny program that writes a diary, as a Deployment with one claim, and see them write into the same file."
  setup: |
    kubectl delete deployment diary --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pvc diary --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a claim named `diary` and a Deployment named `diary` with **2 replicas**. The program in each Pod is a small loop: every 2 seconds it adds one line with the time and the Pod's own name to `/data/diary.txt`."
      file:
        path: diary.yaml
        content: |
          apiVersion: v1
          kind: PersistentVolumeClaim
          metadata:
            name: diary
          spec:
            accessModes:
              - ReadWriteOnce
            resources:
              requests:
                storage: 50Mi
          ---
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: diary
          spec:
            replicas: 2
            selector:
              matchLabels:
                app: diary
            template:
              metadata:
                labels:
                  app: diary
              spec:
                containers:
                  - name: writer
                    image: busybox:1.36
                    command:
                      - sh
                      - -c
                      - trap exit TERM; while true; do echo "$(date +%T) $(hostname)" >> /data/diary.txt; sleep 2; done
                    volumeMounts:
                      - name: diary
                        mountPath: /data
                volumes:
                  - name: diary
                    persistentVolumeClaim:
                      claimName: diary
      command: kubectl apply -f diary.yaml
      solution: |
        cat > diary.yaml <<'EOF'
        apiVersion: v1
        kind: PersistentVolumeClaim
        metadata:
          name: diary
        spec:
          accessModes:
            - ReadWriteOnce
          resources:
            requests:
              storage: 50Mi
        ---
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: diary
        spec:
          replicas: 2
          selector:
            matchLabels:
              app: diary
          template:
            metadata:
              labels:
                app: diary
            spec:
              containers:
                - name: writer
                  image: busybox:1.36
                  command:
                    - sh
                    - -c
                    - trap exit TERM; while true; do echo "$(date +%T) $(hostname)" >> /data/diary.txt; sleep 2; done
                  volumeMounts:
                    - name: diary
                      mountPath: /data
              volumes:
                - name: diary
                  persistentVolumeClaim:
                    claimName: diary
        EOF
        kubectl apply -f diary.yaml
      expect:
        test: |
          [ "$(kubectl get deploy diary -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 2 ]
          [ "$(kubectl get pvc diary -o jsonpath='{.status.phase}')" = Bound ]
          [ "$(kubectl get pods -l app=diary -o jsonpath='{.items[*].spec.nodeName}' | tr ' ' '\n' | sort -u | wc -l)" -eq 1 ]
      wait: 180
      note: "Inside a container, `hostname` prints the name of its Pod. (`trap exit TERM` only makes the loop stop quickly when the Pod is deleted.)"
    - do: "List the two Pods with their nodes."
      command: kubectl get pods -l app=diary -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Two random names, and both Pods on the **same node**: the one where the volume lives. `ReadWriteOnce` allows that, because it limits nodes, not Pods."
    - do: "Read the last 6 lines of the diary (`tail -n 6`) through any Pod of the Deployment."
      command: kubectl exec deploy/diary -- tail -n 6 /data/diary.txt
      expect:
        cmd: '^(kubectl|k) exec\b.*\bdiary\b.*\btail\b'
      note: "Lines from **both** Pods, mixed in one file. For a diary that is harmless. Now imagine two database servers that each believe these files are theirs alone."
    - do: "Scale the Deployment to 3 replicas."
      command: kubectl scale deployment diary --replicas=3
      expect:
        test: |
          [ "$(kubectl get deploy diary -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 3 ]
      wait: 120
      note: "Run the `tail` command again: a third name writes into the same file. A Deployment has no way to give each replica its own disk."
    - do: "Your turn: clean up. Delete the Deployment `diary`, then its claim, and check with `kubectl get pv` that the volume is gone too."
      solution: |
        kubectl delete deployment diary
        kubectl delete pvc diary
        kubectl get pv
      expect:
        test: |
          [ "$(kubectl get deployment diary --ignore-not-found -o name | wc -l)" -eq 0 ]
          [ "$(kubectl get pvc diary --ignore-not-found -o name | wc -l)" -eq 0 ]
          [ "$(kubectl get pv -o json | jq '[.items[] | select(.spec.claimRef.namespace=="default" and .spec.claimRef.name=="diary")] | length')" = 0 ]
      wait: 120
      note: "The reclaim policy `Delete` at work again: no claim, no volume, no diary."
---
An app that must remember data between restarts is called **stateful**. An app that keeps nothing, like a simple web server, is **stateless**. You can now give a Deployment a claim, so is a database just "a Deployment with a claim"?

With one replica it seems to work. But a Deployment is made for Pods that are **interchangeable**, and a database is not.

## Problem 1: all replicas share one claim

All Pods of a Deployment are made from one template. The template names one claim, so **every replica mounts the same volume**. For Pods that only read files, that is fine. For a database it is a disaster: each database server believes that the data files belong to it alone, and two servers writing the same files destroy them.

## Problem 2: random names

The Pods of a Deployment are called something like `db-7c9f6d5b8-x2xkq`. A replacement gets a new random name and a new IP address. But databases that run as several members must know **who is who**: which member accepts writes, and which ones are copies. They need to find "member 0" under a name that never changes.

## Problem 3: no order

A Deployment creates and removes Pods in any order, several at a time. During a rolling update it even starts the new Pod **before** it stops the old one. For a moment two Pods use the same data, even with `replicas: 1`. A database needs the opposite: one member at a time, in a known order.

## What a database needs instead

| A Deployment gives | A database needs |
| --- | --- |
| One claim, shared by all replicas | One claim **per Pod** |
| Random Pod names | Stable names: `db-0`, `db-1` |
| Any order, several at once | A fixed order, one at a time |

> **Analogy:** the Pods of a Deployment are like taxis waiting in a line: all the same, you take any one. The Pods of a database are like the houses of a street: each has its own number and its own contents, and you cannot swap two of them.

Kubernetes has a controller made for the second kind: the **StatefulSet**. Before you meet it, see the sharing problem with your own eyes. Press **play** on the right, then do the lab.

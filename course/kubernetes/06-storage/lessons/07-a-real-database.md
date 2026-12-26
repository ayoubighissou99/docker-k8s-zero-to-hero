---
title: Run a real database
scene:
  title: The database Pod dies, the data does not
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: sts, kind: statefulset, label: db, sub: StatefulSet, at: [8, 0.5], size: [6, 3]}
    - {id: sec, kind: secret, label: db-secret, sub: password, at: [17, 0.5], size: [6.5, 3]}
    - {id: pod, kind: pod, label: db-0, sub: PostgreSQL, at: [8, 8.5], size: [6, 3], state: running}
    - {id: claim, kind: volume, label: data-db-0, sub: no rows yet, at: [17, 8.5], size: [6.5, 3], state: ok}
  links:
    - {from: sts, to: pod}
    - {from: sec, to: pod, dashed: true}
    - {from: pod, to: claim}
  steps:
    - say: "The StatefulSet `db` runs one Pod, `db-0`, with its own claim, `data-db-0`. The password of the database comes from a Secret."
      do:
        - send: {from: sec, to: pod, label: password}
        - pulse: [pod]
    - say: "PostgreSQL keeps its files in `/var/lib/postgresql/data`. The claim is mounted exactly there, so everything the database stores lands in the volume."
      do:
        - send: {from: pod, to: claim, label: files}
        - pulse: [claim]
    - say: "You insert a row with `psql`. PostgreSQL writes it to its files: into the volume."
      do:
        - send: {from: you, to: pod, label: INSERT}
        - send: {from: pod, to: claim, label: 1 row}
        - set: {id: claim, sub: 1 row}
    - say: "The Pod is deleted: by a crash, by maintenance on the node, or by you."
      do:
        - set: {id: pod, state: error}
        - hide: [pod]
    - say: "The StatefulSet creates a new `db-0`: the same name and the same claim."
      do:
        - send: {from: sts, to: pod, label: create}
        - show: [pod]
        - set: {id: pod, state: pending}
        - pulse: [claim]
    - say: "PostgreSQL starts, finds its files, and answers your `SELECT` with the row you wrote. That is persistence, proven by content."
      do:
        - set: {id: pod, state: running}
        - send: {from: claim, to: pod, label: 1 row}
        - send: {from: pod, to: you, label: 1 row, tone: green}
lab:
  intro: "You will run PostgreSQL in a StatefulSet, store a row, and make sure that neither a deleted Pod nor a deleted StatefulSet can take it away."
  setup: |
    kubectl delete statefulset db --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete service db --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pvc data-db-0 --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete secret db-secret --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Put the database password into a Secret named `db-secret`, under the key `password`."
      command: kubectl create secret generic db-secret --from-literal=password=lab-only-pw
      expect:
        test: |
          [ -n "$(kubectl get secret db-secret -o jsonpath='{.data.password}' 2>/dev/null)" ]
    - do: "Create a headless Service named `db` and a StatefulSet named `db`: one PostgreSQL Pod, its password taken from the Secret, and a 200Mi claim mounted on PostgreSQL's data folder."
      file:
        path: db.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: db
          spec:
            clusterIP: None
            selector:
              app: db
            ports:
              - port: 5432
          ---
          apiVersion: apps/v1
          kind: StatefulSet
          metadata:
            name: db
          spec:
            serviceName: db
            replicas: 1
            selector:
              matchLabels:
                app: db
            template:
              metadata:
                labels:
                  app: db
              spec:
                containers:
                  - name: postgres
                    image: postgres:16-alpine
                    env:
                      - name: POSTGRES_PASSWORD
                        valueFrom:
                          secretKeyRef:
                            name: db-secret
                            key: password
                    volumeMounts:
                      - name: data
                        mountPath: /var/lib/postgresql/data
            volumeClaimTemplates:
              - metadata:
                  name: data
                spec:
                  accessModes: ["ReadWriteOnce"]
                  resources:
                    requests:
                      storage: 200Mi
      command: kubectl apply -f db.yaml
      solution: |
        cat > db.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: db
        spec:
          clusterIP: None
          selector:
            app: db
          ports:
            - port: 5432
        ---
        apiVersion: apps/v1
        kind: StatefulSet
        metadata:
          name: db
        spec:
          serviceName: db
          replicas: 1
          selector:
            matchLabels:
              app: db
          template:
            metadata:
              labels:
                app: db
            spec:
              containers:
                - name: postgres
                  image: postgres:16-alpine
                  env:
                    - name: POSTGRES_PASSWORD
                      valueFrom:
                        secretKeyRef:
                          name: db-secret
                          key: password
                  volumeMounts:
                    - name: data
                      mountPath: /var/lib/postgresql/data
          volumeClaimTemplates:
            - metadata:
                name: data
              spec:
                accessModes: ["ReadWriteOnce"]
                resources:
                  requests:
                    storage: 200Mi
        EOF
        kubectl apply -f db.yaml
      expect:
        test: |
          [ "$(kubectl get statefulset db -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 1 ]
          kubectl exec db-0 -- pg_isready -h 127.0.0.1 >/dev/null
      wait: 240
      note: "The first start is the slowest: the image is downloaded, the volume is created, and PostgreSQL builds its files. The step is ticked only when the database really accepts connections."
    - do: "Create a table and store one row. `psql` is PostgreSQL's client; `-U postgres` connects as the default user, and each `-c` runs one SQL statement."
      command: "kubectl exec db-0 -- psql -U postgres -c \"CREATE TABLE notes (body text)\" -c \"INSERT INTO notes VALUES ('written before the crash')\""
      expect:
        test: |
          kubectl exec db-0 -- psql -U postgres -tAc 'SELECT body FROM notes' | grep -q 'written before the crash'
          mkdir -p ~/.zero-to-hero/tmp
          kubectl get pod db-0 -o jsonpath='{.metadata.uid}' > ~/.zero-to-hero/tmp/k8s-06-db-0.uid
      wait: 20
      note: "`CREATE TABLE` and `INSERT 0 1`: the table exists and one row is stored."
    - do: "Delete the database Pod."
      command: kubectl delete pod db-0
      expect:
        test: |
          OLD=$(cat ~/.zero-to-hero/tmp/k8s-06-db-0.uid 2>/dev/null || echo none)
          [ "$(kubectl get pod db-0 -o jsonpath='{.metadata.uid}' 2>/dev/null)" != "$OLD" ]
          kubectl exec db-0 -- pg_isready -h 127.0.0.1 >/dev/null
      wait: 150
      note: "The StatefulSet created a new `db-0` at once. It mounted the claim `data-db-0` again and PostgreSQL started on its existing files."
    - do: "Ask the new Pod for the row."
      command: "kubectl exec db-0 -- psql -U postgres -c \"SELECT * FROM notes\""
      expect:
        cmd: '^(kubectl|k) exec\b.*\bdb-0\b.*\bpsql\b.*[Ss][Ee][Ll][Ee][Cc][Tt]'
      note: "`written before the crash`, `(1 row)`. The Pod that stored this row no longer exists. The row does."
    - do: "Go one step further and delete the whole StatefulSet."
      command: kubectl delete statefulset db
      expect:
        test: |
          [ "$(kubectl get statefulset db --ignore-not-found -o name | wc -l)" -eq 0 ]
          [ "$(kubectl get pod db-0 --ignore-not-found -o name | wc -l)" -eq 0 ]
          kubectl get pvc data-db-0 >/dev/null
      wait: 60
      note: "Run `kubectl get pods,pvc`: the Pod `db-0` is gone, but the claim `data-db-0` is still `Bound`. A StatefulSet never deletes its claims by itself."
    - do: "Your turn. Bring the database back from `db.yaml`, and prove that the row is still there."
      solution: |
        kubectl apply -f db.yaml
        kubectl rollout status statefulset/db
        # wait until PostgreSQL accepts connections, then ask for the row
        until kubectl exec db-0 -- pg_isready; do sleep 2; done
        kubectl exec db-0 -- psql -U postgres -c "SELECT * FROM notes"
      expect:
        test: |
          [ "$(kubectl get statefulset db -o jsonpath='{.status.readyReplicas}' 2>/dev/null)" = 1 ]
          kubectl exec db-0 -- psql -U postgres -tAc 'SELECT body FROM notes' | grep -q 'written before the crash'
      wait: 180
      note: "A new StatefulSet, a new Pod, the old claim, the old row. To really throw this database away you would have to delete the claim `data-db-0` yourself."
---
Time to put the whole level together and run PostgreSQL, a full database server, the way it is done for real: a StatefulSet with one Pod, a claim for its files, and its password in a Secret.

## Four things to get right

**1. The password comes from a Secret** (Level 5). The `postgres` image refuses to start without the variable `POSTGRES_PASSWORD`. Do not write the password into the manifest:

```yaml
          env:
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-secret
                  key: password
```

**2. The volume is mounted where the program really writes.** PostgreSQL keeps its files in `/var/lib/postgresql/data`. The claim must be mounted exactly there.

> **Common mistake:** mounting the volume at the wrong path. Nothing complains. The database starts, works, and writes into the container's own filesystem. You find out after the first restart, when everything is gone. Look up the data folder in the documentation of the image, and always prove persistence by content.

**3. A headless Service** named `db`. It gives the Pod the stable name `db-0.db`, which other Pods use to connect.

**4. Patience.** A database is not ready the moment its container starts. On its first start PostgreSQL builds its files, which takes several seconds. The image contains a small tool, `pg_isready`, that tells you whether the server accepts connections yet.

## What is safe to delete?

| You delete… | The Pod | The data |
| --- | --- | --- |
| the Pod `db-0` | is created again, with the same name | kept |
| the StatefulSet `db` | is removed | kept |
| the claim `data-db-0` | keeps running; the claim waits as `Terminating` | **destroyed** once the Pod is gone |
| the namespace | is removed | **destroyed** |

## What a StatefulSet does not do

It keeps a Pod running under the same name with the same disk. It makes no **backups**, and it does not copy data to a second server. If the disk is lost, the data is lost. In production, teams add regular backups, and often an **operator** (a program in the cluster that does the work of a database administrator: copies, backups, upgrades), or they use a database run by their cloud provider. Those are topics of their own; for now, know that the words exist.

Press **play** on the right, then do the lab.

## Tidy up

When the lab is complete, you can remove what this level left in the `default` namespace. The cluster has little memory, so this leaves more room for the next levels. `--all` means every object of that kind in the current namespace. If something in the list no longer exists, `kubectl` just reports `not found`.

```bash
kubectl delete statefulset kv db
kubectl delete service kv db
kubectl delete pod scratch writer
kubectl delete pvc --all       # this is the line that destroys the data
```

Then take the **exam** to unlock Level 7.

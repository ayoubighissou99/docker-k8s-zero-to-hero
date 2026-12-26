---
title: "Secrets: passwords and keys"
scene:
  title: What base64 does, and what it does not
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod, at: [16, 6], size: [8, 8], hidden: true}
  nodes:
    - {id: you, kind: terminal, label: kubectl, sub: you type, at: [0, 1], size: [6, 4]}
    - {id: dec, kind: process, label: base64 -d, sub: decodes, at: [0, 9], size: [6, 4], hidden: true}
    - {id: api, kind: apiserver, label: API server, at: [9, 5], size: [6, 4]}
    - {id: sec, kind: secret, label: shop-db, sub: dHIwdWI0ZG9y, at: [17, 0], size: [7, 4], hidden: true}
    - {id: ctr, kind: container, label: container, sub: gets tr0ub4dor, at: [17, 8], size: [6, 4], hidden: true}
  links:
    - {from: you, to: api}
    - {from: api, to: sec}
    - {from: sec, to: ctr}
  steps:
    - say: "You create a Secret: `kubectl create secret generic shop-db --from-literal=DB_PASSWORD=tr0ub4dor`. kubectl sends the password to the API server."
      do:
        - send: {from: you, to: api, label: tr0ub4dor}
        - pulse: [api]
    - say: "The API server stores a Secret object. Inside it, the value is written in **base64**: `dHIwdWI0ZG9y`."
      do:
        - show: [sec]
        - pulse: [sec]
    - say: "`kubectl get secret shop-db -o yaml` returns that base64 text. It looks scrambled."
      do:
        - send: {from: sec, to: you, label: dHIwdWI0ZG9y}
    - say: "But `base64 -d` turns it straight back into `tr0ub4dor`. No key and no password are needed: base64 is an **encoding**, not encryption."
      do:
        - show: [dec]
        - send: {from: you, to: dec, label: dHIwdWI0ZG9y}
        - set: {id: dec, sub: tr0ub4dor}
        - pulse: [dec]
    - say: "A Pod uses a Secret the way it uses a ConfigMap: as environment variables or as files. The container receives the real, decoded value."
      do:
        - show: [podbox, ctr]
        - send: {from: sec, to: ctr, label: tr0ub4dor}
        - set: {id: ctr, state: running}
    - say: "So base64 hides nothing. What protects a Secret is **who is allowed to read it**. Level 10 shows how to restrict that."
      do:
        - focus: [sec]
        - pulse: [sec]
lab:
  intro: "You will create a Secret, see how little base64 protects it, and hand it to a Pod."
  setup: |
    mkdir -p ~/config
    kubectl delete pod shop-db-client shop-mailer --ignore-not-found --grace-period=0 --force >/dev/null 2>&1 || true
    kubectl delete secret shop-db shop-api --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a Secret named `shop-db` with a user name and a password. `generic` is the ordinary kind of Secret; `--from-literal` works as it does for ConfigMaps."
      command: kubectl create secret generic shop-db --from-literal=DB_USER=shop --from-literal=DB_PASSWORD=tr0ub4dor
      expect:
        test: |
          [ "$(kubectl get secret shop-db -o jsonpath='{.data.DB_PASSWORD}' | base64 -d)" = tr0ub4dor ]
          [ "$(kubectl get secret shop-db -o jsonpath='{.data.DB_USER}' | base64 -d)" = shop ]
      note: "The Cluster view lists the Secret and the names of its keys. It never shows the values."
    - do: "Describe it, as you did with the ConfigMap."
      command: kubectl describe secret shop-db
      expect:
        cmd: '^(kubectl|k) describe secrets?[ /]shop-db\b'
      note: "Only the **size** of each value is printed (`DB_PASSWORD: 9 bytes`). `describe` does not reveal Secret values."
    - do: "Now ask for the stored object as YAML."
      command: kubectl get secret shop-db -o yaml
      expect:
        cmd: '^(kubectl|k) get secrets?[ /]shop-db\b.*(-o ?yaml|--output[= ]yaml)'
      note: "Under `data` the values are base64 text: `DB_PASSWORD: dHIwdWI0ZG9y`. Unreadable at first sight, but…"
    - do: "…decode it. `-o jsonpath='{.data.DB_PASSWORD}'` prints only that one field of the object, and `| base64 -d` passes it to the decoder."
      command: kubectl get secret shop-db -o jsonpath='{.data.DB_PASSWORD}' | base64 -d
      expect:
        cmd: '^(kubectl|k) get secrets?[ /]shop-db\b.*jsonpath.*\| ?base64 (-d|-D|--decode)\b'
      note: "`tr0ub4dor`, and nobody asked you for a password. (There is no line break after it, so your prompt follows directly.)"
    - do: "A Secret as a manifest. With `stringData` you write the value as plain text and the API server encodes it for you."
      file:
        path: config/shop-api.yaml
        content: |
          apiVersion: v1
          kind: Secret
          metadata:
            name: shop-api
          type: Opaque
          stringData:
            API_TOKEN: tok-12345
      command: kubectl apply -f ~/config/shop-api.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/shop-api.yaml <<'EOF'
        apiVersion: v1
        kind: Secret
        metadata:
          name: shop-api
        type: Opaque
        stringData:
          API_TOKEN: tok-12345
        EOF
        kubectl apply -f ~/config/shop-api.yaml
      expect:
        test: |
          [ "$(kubectl get secret shop-api -o jsonpath='{.data.API_TOKEN}' | base64 -d)" = tok-12345 ]
      note: "Run `kubectl get secret shop-api -o yaml` if you are curious: the value is stored under `data`, in base64, like the others."
    - do: "Give the Secret `shop-db` to a Pod in both ways: the password as an environment variable, and all keys as files in `/etc/shop-db`."
      file:
        path: config/pod-db-client.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-db-client
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "3600"]
                env:
                  - name: DB_PASSWORD
                    valueFrom:
                      secretKeyRef:
                        name: shop-db
                        key: DB_PASSWORD
                volumeMounts:
                  - name: db
                    mountPath: /etc/shop-db
            volumes:
              - name: db
                secret:
                  secretName: shop-db
      command: kubectl apply -f ~/config/pod-db-client.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-db-client.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-db-client
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              env:
                - name: DB_PASSWORD
                  valueFrom:
                    secretKeyRef:
                      name: shop-db
                      key: DB_PASSWORD
              volumeMounts:
                - name: db
                  mountPath: /etc/shop-db
          volumes:
            - name: db
              secret:
                secretName: shop-db
        EOF
        kubectl apply -f ~/config/pod-db-client.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-db-client -- printenv DB_PASSWORD 2>/dev/null)" = tr0ub4dor ]
          [ "$(kubectl exec shop-db-client -- cat /etc/shop-db/DB_USER 2>/dev/null)" = shop ]
      wait: 90
      note: "The container gets the **decoded** values. Check both ways: `kubectl exec shop-db-client -- printenv DB_PASSWORD` and `kubectl exec shop-db-client -- cat /etc/shop-db/DB_USER`."
    - do: "Your turn. Start a Pod named `shop-mailer` (image `busybox:1.36`, command `sleep 3600`) that receives **every** key of the Secret `shop-api` as an environment variable. The table in the lesson tells you which word replaces `configMapRef`."
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-mailer.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-mailer
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              envFrom:
                - secretRef:
                    name: shop-api
        EOF
        kubectl apply -f ~/config/pod-mailer.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-mailer -- printenv API_TOKEN 2>/dev/null)" = tok-12345 ]
          ! kubectl get pod shop-mailer -o jsonpath='{.spec.containers[*].env[*].value}' | grep -q 'tok-12345'
      wait: 90
      note: "`API_TOKEN` is in the container's environment, and the Pod manifest does not contain the token."
---
Some configuration must not be seen by everyone: a database password, an API token, the private key of a certificate. For these, Kubernetes has a second object, the **Secret**. It works almost exactly like a ConfigMap, but Kubernetes handles it with more care.

## Creating one

```bash
kubectl create secret generic shop-db --from-literal=DB_USER=shop --from-literal=DB_PASSWORD=tr0ub4dor
```

`generic` is the ordinary kind of Secret: any keys, any values. `--from-literal` and `--from-file` work as they do for ConfigMaps.

## base64 is not encryption

Ask for the Secret as YAML and the values look scrambled:

```yaml
data:
  DB_PASSWORD: dHIwdWI0ZG9y
  DB_USER: c2hvcA==
```

This is **base64**, a way to write any data using only letters, digits and a few signs. It is there so that a Secret can also hold data that is not text, such as certificates. It is an **encoding** (another spelling, which anyone can reverse), not **encryption** (which can only be reversed with a key):

```bash
kubectl get secret shop-db -o jsonpath='{.data.DB_PASSWORD}' | base64 -d
```

`-o jsonpath='{.data.DB_PASSWORD}'` prints one single field of the object, and `base64 -d` decodes it. Out comes `tr0ub4dor`.

> **Warning:** whoever may read Secrets in a namespace can decode every value in them. A Secret manifest with real values must never be stored in Git.

So what is better about a Secret? `kubectl describe` and the Cluster view do not print its values. Access to Secrets can be restricted separately from everything else (Level 10). Its files are kept in the node's memory, never written to the node's disk. And a cluster can be set up to encrypt Secrets in its database.

## A Secret manifest: `stringData`

Under `data`, a manifest must give base64 values. Under **`stringData`** you write plain text, and the API server encodes it for you:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: shop-api
type: Opaque
stringData:
  API_TOKEN: tok-12345
```

`type: Opaque` is what `generic` creates: no fixed structure. Other types expect certain keys, for example `kubernetes.io/tls` (a certificate and its key, used in Level 7) and `kubernetes.io/dockerconfigjson` (the login for a private image registry).

## Using a Secret

Exactly like a ConfigMap, with three words changed:

| | ConfigMap | Secret |
| --- | --- | --- |
| One variable | `configMapKeyRef` | `secretKeyRef` |
| All keys as variables | `configMapRef` | `secretRef` |
| Volume source | `configMap:` + `name:` | `secret:` + `secretName:` |

The container receives the **decoded**, real value. For secrets, files are the more careful choice: environment variables are easily printed by accident, in logs and error reports.

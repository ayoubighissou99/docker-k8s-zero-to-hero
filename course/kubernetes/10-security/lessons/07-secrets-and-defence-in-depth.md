---
title: Protecting Secrets, and defence in depth
scene:
  title: An intruder meets one wall after another
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod web, at: [0, 3.5], size: [8, 7]}
  nodes:
    - {id: bad, kind: warning, label: Intruder, sub: inside the app, at: [1, 5.5], size: [6, 3], tone: red}
    - {id: node, kind: kernel, label: The node, sub: root on it, at: [17, 0], size: [7, 2.6]}
    - {id: api, kind: apiserver, label: API server, sub: all the Secrets, at: [17, 3.8], size: [7, 2.6]}
    - {id: db, kind: db, label: Database Pod, sub: customer data, at: [17, 7.6], size: [7, 2.6]}
    - {id: cpu, kind: cpu, label: CPU and memory, sub: of neighbours, at: [17, 11.4], size: [7, 2.6]}
    - {id: w1, kind: lock, label: securityContext, at: [9, 0.3], size: [7, 2], hidden: true}
    - {id: w2, kind: lock, label: RBAC, at: [9, 4.1], size: [7, 2], hidden: true}
    - {id: w3, kind: lock, label: NetworkPolicy, at: [9, 7.9], size: [7, 2], hidden: true}
    - {id: w4, kind: lock, label: Limits, at: [9, 11.7], size: [7, 2], hidden: true}
  steps:
    - say: "Suppose the worst: a bug in the `web` application lets an intruder run commands inside its container. What can they reach from there?"
      do:
        - pulse: [bad]
    - say: "They try to take over the node. The container runs as an ordinary user, with no capabilities and a read-only filesystem, in a `restricted` namespace: there is very little to work with."
      do:
        - show: [w1]
        - send: {from: bad, to: w1, label: become root, tone: red}
        - set: {id: node, state: ok}
    - say: "They look for the ServiceAccount token to read Secrets through the API. The Pod has no token mounted. And had it one, its account could only do its small job."
      do:
        - show: [w2]
        - send: {from: bad, to: w2, label: list secrets, tone: red}
        - set: {id: api, state: ok}
    - say: "They try to connect straight to the database Pod. A NetworkPolicy (Level 7) only lets the `api` Pods in."
      do:
        - show: [w3]
        - send: {from: bad, to: w3, label: connect, tone: red}
        - set: {id: db, state: ok}
    - say: "They try to use up the CPU and memory of the node. Limits and a quota (Level 8) keep the damage inside this one Pod."
      do:
        - show: [w4]
        - send: {from: bad, to: w4, label: use everything, tone: red}
        - set: {id: cpu, state: ok}
    - say: "No wall is perfect, and each one can be forgotten on some Pod. **Defence in depth** means building them all, so that one mistake is not enough."
      do:
        - pulse: [w1, w2, w3, w4]
lab:
  intro: "You will see how easily a Secret is read by anyone who has the right, then grant access to exactly one Secret, and take it away again."
  setup: |
    kubectl create namespace payments >/dev/null 2>&1 || true
    kubectl create serviceaccount watcher -n payments >/dev/null 2>&1 || true
    kubectl create serviceaccount auditor -n payments >/dev/null 2>&1 || true
    kubectl create rolebinding auditor-view --clusterrole=view --serviceaccount=payments:auditor -n payments >/dev/null 2>&1 || true
  steps:
    - do: "Create a Secret that holds a database password."
      command: kubectl create secret generic db-pass --from-literal=password=S3cr3t -n payments
      expect:
        test: |
          kubectl get secret db-pass -n payments
    - do: "Read it back. The value is stored in base64, which `base64 -d` turns back into text."
      command: kubectl get secret db-pass -n payments -o jsonpath='{.data.password}' | base64 -d
      expect:
        cmd: '^(kubectl|k) (?=.*\bdb-pass\b).*\bget secrets?\b.*base64 (-d|--decode)'
      note: "`S3cr3t`. One command, no key needed. The only question that matters is: **who is allowed to run it?**"
    - do: "The `auditor` account has the built-in role `view` in `payments` (Lesson 3). May it read Secrets?"
      command: kubectl auth can-i get secrets -n payments --as=system:serviceaccount:payments:auditor
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:auditor\b).*\bauth can-i (get|list) secrets?\b'
        anyExit: true
      note: "`no`. That is the reason `view` is safe to hand out widely."
    - do: "The `watcher` tool needs this one password, and no other. `--resource-name` limits a Role to objects with that name."
      command: kubectl create role db-pass-reader --verb=get --resource=secrets --resource-name=db-pass -n payments
      expect:
        test: |
          [ "$(kubectl get role db-pass-reader -n payments -o jsonpath='{.rules[0].resourceNames[0]}')" = db-pass ]
    - do: "Bind the Role to `watcher`."
      command: kubectl create rolebinding watcher-db-pass --role=db-pass-reader --serviceaccount=payments:watcher -n payments
      expect:
        test: |
          kubectl auth can-i get secret/db-pass -n payments --as=system:serviceaccount:payments:watcher
    - do: "`watcher` may now get `db-pass`. May it list all the Secrets of the namespace?"
      command: kubectl auth can-i list secrets -n payments --as=system:serviceaccount:payments:watcher
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:watcher\b).*\bauth can-i list secrets?\b'
        anyExit: true
      note: "`no`. It can fetch that one Secret by name, and cannot even see which others exist."
    - do: "Your turn: the tool was changed and no longer needs the password. Take the access away from `watcher`, but keep the Role `db-pass-reader` for later."
      solution: |
        kubectl delete rolebinding watcher-db-pass -n payments
      expect:
        test: |
          ! kubectl auth can-i get secret/db-pass -n payments --as=system:serviceaccount:payments:watcher
          kubectl get role db-pass-reader -n payments
      note: "Deleting the **binding** removes the access at once. The Role is still there, granting nothing to anybody. You have finished the lessons of this level: take the **exam** to unlock Level 11."
---
A Secret holds what an attacker wants most: passwords, keys, tokens. A reminder from Level 5: the values in a Secret are **base64-encoded, not encrypted**. Anyone who can read the object can read the password. So protecting Secrets means controlling every way of reading them.

## Who can read a Secret?

- **Anyone with `get`, `list` or `watch` on secrets.** `list` returns the full objects, values included. The built-in `view` role leaves Secrets out; `edit` and `admin` include them.
- **Anyone who can create Pods in the namespace.** A Pod may mount any Secret of its own namespace, and its program can then print it or send it away. Being able to run Pods in a namespace is, in practice, being able to read its Secrets.
- **Anyone who can read etcd**, where all objects are stored: its disk or a backup of it.

What you can do about each:

- Grant the right to read Secrets rarely, and when possible for **one named Secret** (`resourceNames` in the Role, `--resource-name` on the command line).
- Put applications that must not see each other's Secrets in **different namespaces**.
- Ask for **encryption at rest**: the API server can encrypt Secrets before it writes them to etcd. The cluster administrator switches this on in the API server's configuration, and managed clusters usually offer it as an option. You cannot change it from inside the lab.

And the habits from Level 5 still hold: no Secrets in Git, none in images.

## Defence in depth

No single protection is enough, because each one can fail or be forgotten. **Defence in depth** means stacking several independent layers, so that an attacker who passes one meets the next.

| Layer | What it stops | Taught in |
| --- | --- | --- |
| RBAC, least privilege | A stolen identity doing more than its small job | Lessons 2 and 3 |
| No token in Pods that do not need one | The identity being stolen at all | Lesson 4 |
| `securityContext` and Pod Security Standards | A break-in turning into control of the node | Lessons 5 and 6 |
| NetworkPolicy | A broken-into Pod reaching the others | Level 7 |
| Limits and quotas | One Pod starving its neighbours | Level 8 |

> **Analogy:** a castle has a moat, a wall, a gate and a guard. None of them is enough alone. Together, they make an attack slow, noisy and likely to fail.

Press **play** to follow an intruder through the layers. Then finish the lab and take the **exam**.

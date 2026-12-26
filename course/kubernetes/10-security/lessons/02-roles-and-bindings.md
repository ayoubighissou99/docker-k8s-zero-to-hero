---
title: Roles and RoleBindings
scene:
  title: A Role says what, a RoleBinding says who
  grid: [24, 14]
  nodes:
    - {id: sa, kind: user, label: watcher, sub: ServiceAccount, at: [0, 6], size: [6, 3]}
    - {id: api, kind: apiserver, label: API server, sub: checks the rules, at: [9, 6], size: [6, 3]}
    - {id: pods, kind: pod, label: Pods, sub: in payments, at: [18, 6], size: [6, 3]}
    - {id: rb, kind: policy, label: RoleBinding, sub: grants it to watcher, at: [0, 0.5], size: [8, 3], hidden: true}
    - {id: role, kind: key, label: pod-reader, sub: "Role: get, list, watch pods", at: [13, 0.5], size: [9, 3], hidden: true}
    - {id: ans, kind: note, label: "Answer: ?", at: [5, 11], size: [14, 2]}
  links:
    - {from: sa, to: api}
    - {from: api, to: pods, dashed: true}
    - {from: rb, to: role, label: grants}
    - {from: rb, to: sa, label: to}
  steps:
    - say: "The ServiceAccount `watcher` asks to list the Pods of `payments`. No rule mentions it, and RBAC **forbids everything that no rule allows**."
      do:
        - send: {from: sa, to: api, label: list pods}
        - set: {id: ans, label: "Answer: 403 Forbidden", tone: red}
    - say: "A **Role** is a list of permissions inside one namespace: **verbs** (actions) on **resources** (kinds of object). `pod-reader` allows get, list and watch on pods."
      do:
        - show: [role]
        - pulse: [role]
    - say: "A Role alone changes nothing, because it names nobody. The same request is still refused."
      do:
        - send: {from: sa, to: api, label: list pods}
        - pulse: [ans]
    - say: "A **RoleBinding** grants a Role to **subjects**: users, groups or ServiceAccounts. This one gives `pod-reader` to `watcher`."
      do:
        - show: [rb]
        - pulse: [rb, sa]
    - say: "Now the API server finds a binding for `watcher`, and its Role allows `list` on `pods`. The request passes."
      do:
        - send: {from: sa, to: api, label: list pods}
        - send: {from: api, to: pods, tone: green}
        - set: {id: ans, label: "Answer: the list of Pods", tone: green}
    - say: "Delete a Pod? No rule allows `delete`, so the answer is no. RBAC has no *deny* rules: permissions only add up, and what is not granted stays forbidden."
      do:
        - send: {from: sa, to: api, label: delete pod, tone: red}
        - set: {id: ans, label: "Answer: 403 Forbidden", tone: red}
lab:
  intro: "A monitoring tool will run in `payments` as its own ServiceAccount, `watcher`. You will give it the right to read Pods, and nothing more."
  setup: |
    kubectl create namespace payments >/dev/null 2>&1 || true
    kubectl get pod web -n payments >/dev/null 2>&1 || kubectl run web --image=nginx:1.27-alpine -n payments >/dev/null 2>&1 || true
  steps:
    - do: "Create the ServiceAccount. (The lab has put a Pod named `web` in `payments`, so that there is something to read.)"
      command: kubectl create serviceaccount watcher -n payments
      expect:
        test: |
          kubectl get serviceaccount watcher -n payments
      note: "It appears under **Access control** in the Cluster view on the right."
    - do: "Create a Role that allows reading Pods. `--verb` lists the allowed actions, `--resource` the kind of object."
      command: kubectl create role pod-reader --verb=get,list,watch --resource=pods -n payments
      expect:
        test: |
          kubectl get role pod-reader -n payments -o jsonpath='{.rules[*].verbs}' | grep -q list
    - do: "The Role exists. Is `watcher` allowed to list Pods now?"
      command: kubectl auth can-i list pods -n payments --as=system:serviceaccount:payments:watcher
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:watcher\b).*\bauth can-i list (pods?|po)\b'
        anyExit: true
      note: "Still `no`. A Role is a key lying in a drawer: nobody holds it yet."
    - do: "Hand the Role to the ServiceAccount with a RoleBinding. `--serviceaccount` takes `namespace:name`."
      command: kubectl create rolebinding watcher-reads-pods --role=pod-reader --serviceaccount=payments:watcher -n payments
      expect:
        test: |
          kubectl get rolebinding watcher-reads-pods -n payments
          kubectl auth can-i list pods -n payments --as=system:serviceaccount:payments:watcher
      note: "In the Cluster view, the binding card shows the Role and the account it connects."
    - do: "Use the new right: list the Pods **as** `watcher`."
      command: kubectl get pods -n payments --as=system:serviceaccount:payments:watcher
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:watcher\b).*\bget (pods?|po)\b'
      note: "The same command that failed for the `default` account in Lesson 1 now works for `watcher`."
    - do: "Reading is all it may do. Try to delete the Pod as `watcher`."
      command: kubectl delete pod web -n payments --as=system:serviceaccount:payments:watcher
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:watcher\b).*\bdelete (pods?|po)\b'
        anyExit: true
      note: "`Forbidden`: the Role has no `delete` verb. The Pod is still there."
    - do: "Your turn: `watcher` must also read ConfigMaps in `payments`. Create a Role named `config-reader` that allows `get` and `list` on `configmaps`, and a RoleBinding named `watcher-reads-config` that grants it to `watcher`."
      solution: |
        kubectl create role config-reader --verb=get,list --resource=configmaps -n payments
        kubectl create rolebinding watcher-reads-config --role=config-reader --serviceaccount=payments:watcher -n payments
      expect:
        test: |
          kubectl get role config-reader -n payments
          kubectl get rolebinding watcher-reads-config -n payments
          kubectl auth can-i list configmaps -n payments --as=system:serviceaccount:payments:watcher
          kubectl auth can-i get configmaps -n payments --as=system:serviceaccount:payments:watcher
          ! kubectl auth can-i delete configmaps -n payments --as=system:serviceaccount:payments:watcher
      note: "One account, two Roles: its rights are the sum of both. Check with `kubectl auth can-i --list -n payments --as=system:serviceaccount:payments:watcher`."
---
In the last lab, the `default` ServiceAccount could not even list Pods. That is the starting point of RBAC (role-based access control), the authorisation system of Kubernetes: **everything is forbidden until a rule allows it**. You allow things with two objects.

## Role: what may be done

A **Role** is a list of rules that belongs to one namespace. Each rule allows some **verbs** (actions) on some **resources** (kinds of object).

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
  namespace: payments
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list", "watch"]
```

- **Verbs:** `get` (read one object), `list` (read all of them), `watch` (follow changes), `create`, `update`, `patch` and `delete`.
- **`apiGroups`:** the group a resource belongs to, which is the first part of the `apiVersion` you write in its manifest. Deployments use `apps/v1`, so their group is `"apps"`. Pods, Services, ConfigMaps and Secrets use plain `v1`: their group is the empty name `""`.

## RoleBinding: who receives it

A Role names nobody. A **RoleBinding** grants it to **subjects**: users, groups or ServiceAccounts.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: watcher-reads-pods
  namespace: payments
subjects:
  - kind: ServiceAccount
    name: watcher
    namespace: payments
roleRef:
  kind: Role
  name: pod-reader
  apiGroup: rbac.authorization.k8s.io
```

> **Analogy:** a Role is a key cut for certain doors. A RoleBinding hands a copy of that key to someone. A key in a drawer opens nothing.

## The quick way

Both objects can be created without a file:

```bash
kubectl create role pod-reader --verb=get,list,watch --resource=pods -n payments
kubectl create rolebinding watcher-reads-pods --role=pod-reader \
  --serviceaccount=payments:watcher -n payments
```

For people, `kubectl create rolebinding` has `--user=NAME` and `--group=NAME` instead of `--serviceaccount`.

## Three facts to remember

- There are no "deny" rules. Permissions from all the bindings of an identity **add up**.
- The `roleRef` of a binding cannot be changed later. To point a binding at another Role, delete it and create it again. The subjects can be edited.
- To see what a binding really says, use `kubectl describe rolebinding NAME -n NAMESPACE`.

> **Common mistake:** a binding to a subject that does not exist is accepted without any warning. If the name or the **namespace** of a ServiceAccount is wrong in `subjects`, the binding simply gives rights to nobody you know, and the real account keeps getting `Forbidden`.

Press **play** on the right to watch a request being refused, then allowed. During the lab, the **Access control** section of the Cluster view shows each account, Role and binding as you create it.

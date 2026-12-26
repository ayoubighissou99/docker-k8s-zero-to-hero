---
title: ClusterRoles, built-in roles and least privilege
scene:
  title: One ClusterRole, two ways to grant it
  grid: [24, 14]
  nodes:
    - {id: sa, kind: user, label: auditor, sub: ServiceAccount, at: [0, 6], size: [6, 3]}
    - {id: cr, kind: key, label: view, sub: ClusterRole, at: [12, 0], size: [6, 3]}
    - {id: rb, kind: policy, label: RoleBinding, sub: in payments, at: [0, 0], size: [8, 3], hidden: true}
    - {id: crb, kind: policy, label: ClusterRoleBinding, sub: no namespace, at: [0, 0], size: [8, 3], hidden: true}
    - {id: n1, kind: namespace, label: payments, at: [8, 6], size: [5, 3]}
    - {id: n2, kind: namespace, label: shop, at: [13.5, 6], size: [5, 3]}
    - {id: n3, kind: namespace, label: default, at: [19, 6], size: [5, 3]}
    - {id: tip, kind: note, label: "Small grants: a stolen account can do little", at: [3, 11], size: [18, 2], hidden: true}
  links:
    - {from: rb, to: cr}
    - {from: crb, to: cr}
  steps:
    - say: "A **ClusterRole** is a Role that belongs to no namespace. `view` is built in: it allows reading most kinds of object. By itself it grants nothing to anybody."
      do:
        - pulse: [cr]
    - say: "Grant it with a **RoleBinding** in `payments`, and `auditor` may read there, and only there."
      do:
        - show: [rb]
        - send: {from: sa, to: n1, label: list pods, tone: green}
        - set: {id: n1, tone: green, state: ok}
    - say: "The same question in `shop` or `default` gets `Forbidden`. A RoleBinding never reaches outside its own namespace."
      do:
        - send: {from: sa, to: n2, label: list pods, tone: red}
        - set: {id: n2, tone: red}
        - set: {id: n3, tone: red}
    - say: "Grant the same ClusterRole with a **ClusterRoleBinding**, and it counts in every namespace, including the ones that will be created next year."
      do:
        - hide: [rb]
        - show: [crb]
        - set: {id: n2, tone: green, state: ok}
        - set: {id: n3, tone: green, state: ok}
        - pulse: [n1, n2, n3]
    - say: "**Least privilege**: choose the smallest grant that does the job. A RoleBinding in one namespace is almost always enough."
      do:
        - hide: [crb]
        - show: [rb]
        - set: {id: n2, tone: slate, state: off}
        - set: {id: n3, tone: slate, state: off}
        - show: [tip]
lab:
  intro: "An auditor needs to look at everything in `payments` (but not at the passwords), and at the list of nodes."
  setup: |
    kubectl create namespace payments >/dev/null 2>&1 || true
  steps:
    - do: "Create a ServiceAccount for the auditor."
      command: kubectl create serviceaccount auditor -n payments
      expect:
        test: |
          kubectl get serviceaccount auditor -n payments
    - do: "Grant it the built-in ClusterRole `view`, **inside `payments` only**. This time, write the binding as a manifest. Look at `roleRef`: its kind is `ClusterRole`, but the binding itself is a namespaced RoleBinding."
      file:
        path: auditor-view.yaml
        content: |
          apiVersion: rbac.authorization.k8s.io/v1
          kind: RoleBinding
          metadata:
            name: auditor-view
            namespace: payments
          subjects:
            - kind: ServiceAccount
              name: auditor
              namespace: payments
          roleRef:
            kind: ClusterRole
            name: view
            apiGroup: rbac.authorization.k8s.io
      command: kubectl apply -f auditor-view.yaml
      solution: |
        cat > auditor-view.yaml <<'EOF'
        apiVersion: rbac.authorization.k8s.io/v1
        kind: RoleBinding
        metadata:
          name: auditor-view
          namespace: payments
        subjects:
          - kind: ServiceAccount
            name: auditor
            namespace: payments
        roleRef:
          kind: ClusterRole
          name: view
          apiGroup: rbac.authorization.k8s.io
        EOF
        kubectl apply -f auditor-view.yaml
      expect:
        test: |
          [ "$(kubectl get rolebinding auditor-view -n payments -o jsonpath='{.roleRef.kind}/{.roleRef.name}')" = ClusterRole/view ]
          kubectl auth can-i list deployments -n payments --as=system:serviceaccount:payments:auditor
    - do: "`can-i --list` prints everything an identity may do in a namespace. Look at what `view` gave the auditor."
      command: kubectl auth can-i --list -n payments --as=system:serviceaccount:payments:auditor
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:auditor\b)(?=.*--list\b).*\bauth can-i\b'
      note: "A long list. For the objects of the namespace (pods, deployments, services and so on) the verbs are only `get list watch`. Look for `secrets`: they are not there. `view` leaves Secrets out on purpose."
    - do: "The binding lives in `payments`. Does it count in the `default` namespace?"
      predict:
        question: "The account received the ClusterRole `view` through a RoleBinding in the namespace `payments`. May it list Pods in the namespace `default`?"
        options:
          - text: "Yes: a ClusterRole is valid in the whole cluster"
          - text: "No: a RoleBinding grants it only inside its own namespace"
            correct: true
      command: kubectl auth can-i list pods -n default --as=system:serviceaccount:payments:auditor
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:auditor\b)(?=.*(-n|--namespace)[= ]default\b).*\bauth can-i list (pods?|po)\b'
        anyExit: true
      note: "`no`. A RoleBinding grants a ClusterRole only inside its own namespace."
    - do: "Nodes are not in any namespace, so they need a ClusterRole. Create one that allows reading them. No `-n`: a ClusterRole is cluster-wide."
      command: kubectl create clusterrole node-reader --verb=get,list --resource=nodes
      expect:
        test: |
          kubectl get clusterrole node-reader -o jsonpath='{.rules[*].resources}' | grep -q nodes
    - do: "Grant it with a ClusterRoleBinding, the only kind of binding that works for cluster-wide resources."
      command: kubectl create clusterrolebinding auditor-reads-nodes --clusterrole=node-reader --serviceaccount=payments:auditor
      expect:
        test: |
          kubectl get clusterrolebinding auditor-reads-nodes
          kubectl auth can-i list nodes --as=system:serviceaccount:payments:auditor
      note: "Try it: `kubectl get nodes --as=system:serviceaccount:payments:auditor` now works."
    - do: "Your turn: a deployment tool will run in `payments` as a ServiceAccount named `deployer`. Create the account, and give it the built-in role `edit` **in `payments` only**, with a binding named `deployer-edit`."
      solution: |
        kubectl create serviceaccount deployer -n payments
        kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=payments:deployer -n payments
      expect:
        test: |
          kubectl get serviceaccount deployer -n payments
          [ "$(kubectl get rolebinding deployer-edit -n payments -o jsonpath='{.roleRef.kind}/{.roleRef.name}')" = ClusterRole/edit ]
          kubectl auth can-i create deployments -n payments --as=system:serviceaccount:payments:deployer
          ! kubectl auth can-i create deployments -n default --as=system:serviceaccount:payments:deployer
      note: "`kubectl create rolebinding` has `--clusterrole` as well as `--role`. `deployer` can now change workloads in `payments` and nowhere else."
---
A Role lives in one namespace. That leaves two needs open:

- Some resources are **not in any namespace**: nodes, namespaces themselves, PersistentVolumes. A Role cannot name them.
- The same permissions are often needed in **many namespaces**. Copying a Role into each one is tiresome.

## ClusterRole and ClusterRoleBinding

A **ClusterRole** has the same `rules` as a Role, but belongs to no namespace. A **ClusterRoleBinding** is the matching binding: it has no namespace either, and grants a ClusterRole across the whole cluster. But a ClusterRole can also be granted by an ordinary RoleBinding:

| Granted with | The permissions count |
| --- | --- |
| **ClusterRoleBinding** | In every namespace, and for cluster-wide resources |
| **RoleBinding** in a namespace | Only inside that namespace |

The second line is the useful trick: define a set of permissions once, then hand it out namespace by namespace. Press **play** on the right to see the difference.

## Built-in roles

You rarely write Roles for people. Kubernetes ships with ClusterRoles made for them:

| ClusterRole | What it allows |
| --- | --- |
| `view` | Read most objects. **Not Secrets**, and not Roles or bindings |
| `edit` | `view`, plus create, change and delete workloads, Services, ConfigMaps and **Secrets** |
| `admin` | `edit`, plus manage Roles and RoleBindings in the namespace |
| `cluster-admin` | Everything, everywhere. This is what you have in the lab |

The first three are meant to be granted with a **RoleBinding**, per namespace.

## Least privilege

**Least privilege** means giving each identity only the rights its job needs, only where it needs them. Then a mistake, or a stolen account, can do little harm.

- Prefer a RoleBinding to a ClusterRoleBinding.
- Name verbs and resources. Avoid the wildcard `"*"`, which means "all of them, including the ones added later".
- Give each application its own ServiceAccount, and leave `default` without rights.
- Keep `cluster-admin` for the few people who run the cluster.

A Role may hold several rules. This one lets a tool read Pods and update or restart Deployments, without being able to create or delete anything:

```yaml
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list", "watch"]
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "watch", "update", "patch"]
```

To review what an identity can do, ask for the whole list:

```bash
kubectl auth can-i --list -n payments --as=system:serviceaccount:payments:watcher
```

> **Remember:** Role + RoleBinding for one namespace. ClusterRole + RoleBinding for a reusable set of rights in one namespace. ClusterRole + ClusterRoleBinding only when the whole cluster is really meant.

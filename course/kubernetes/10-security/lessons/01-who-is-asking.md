---
title: Who is asking, and are they allowed?
scene:
  title: Three gates in front of every request
  grid: [24, 14]
  boxes:
    - {id: api, label: API server, at: [8, 0], size: [9, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: kubectl, at: [0, 1.5], size: [6, 3]}
    - {id: pod, kind: pod, label: A Pod, sub: its program, at: [0, 9.5], size: [6, 3]}
    - {id: authn, kind: key, label: Authentication, sub: who are you?, at: [9, 1.5], size: [7, 3]}
    - {id: authz, kind: policy, label: Authorisation, sub: may you do this?, at: [9, 5.5], size: [7, 3]}
    - {id: adm, kind: check, label: Admission, sub: is the object OK?, at: [9, 9.5], size: [7, 3]}
    - {id: etcd, kind: etcd, label: etcd, sub: stored, at: [19, 9.5], size: [5, 3]}
  links:
    - {from: authn, to: authz}
    - {from: authz, to: adm}
    - {from: adm, to: etcd}
  steps:
    - say: "Every request to the cluster, from a person or from a program, goes to the **API server**. Before anything happens, the request must pass three gates."
      do:
        - pulse: [authn, authz, adm]
    - say: "Gate 1, **authentication**: *who are you?* Your kubeconfig holds a certificate. The API server reads the name written in it: user `system:admin`, group `system:masters`."
      do:
        - send: {from: you, to: authn, label: delete pod web}
        - set: {id: authn, sub: "system:admin", state: ok}
    - say: "Gate 2, **authorisation**: *may this identity do this?* The cluster's rules give the group `system:masters` every right, so the answer is yes."
      do:
        - send: {from: authn, to: authz}
        - set: {id: authz, sub: "yes", state: ok}
    - say: "Gate 3, **admission**: *is the request itself acceptable?* Extra rules can still refuse an object (Lesson 6). Only then is the change stored in etcd."
      do:
        - send: {from: authz, to: adm}
        - set: {id: adm, state: ok}
        - send: {from: adm, to: etcd}
        - pulse: [etcd]
    - say: "A program in a **Pod** can call the API too. It shows a token that proves it is a **ServiceAccount**. Gate 1 lets it through: the cluster knows who this is."
      do:
        - set: {id: authz, sub: may you do this?, state: off}
        - set: {id: adm, state: off}
        - send: {from: pod, to: authn, label: list secrets}
        - set: {id: authn, sub: a ServiceAccount, state: ok}
    - say: "But nobody gave that ServiceAccount any rights. Gate 2 says no, and the answer is `403 Forbidden`. The request never reaches gate 3 or etcd."
      do:
        - send: {from: authn, to: authz}
        - set: {id: authz, sub: "no", state: error, tone: red}
        - send: {from: authz, to: pod, label: 403 Forbidden, tone: red}
lab:
  intro: "You will ask the cluster who you are, then look at it through the eyes of a ServiceAccount. Start the cluster first if it is not running."
  steps:
    - do: "Ask the API server who it thinks you are."
      command: kubectl auth whoami
      expect:
        cmd: '^(kubectl|k) auth whoami\b'
      note: "Your user name is `system:admin` and you belong to the group `system:masters`. Both were read from the certificate in your kubeconfig. That group may do everything: it is why every command has worked so far."
    - do: "`kubectl auth can-i` asks the authorisation gate a question without doing the action. May you delete nodes?"
      command: kubectl auth can-i delete nodes
      expect:
        cmd: '^(kubectl|k) auth can-i delete (nodes?|no)\b'
      note: "`yes`. An administrator can even remove the machines of the cluster."
    - do: "Create a namespace for a payments team. You will use it for the whole level."
      command: kubectl create namespace payments
      expect:
        test: |
          kubectl get namespace payments
    - do: "List the ServiceAccounts in the new namespace. `sa` is the short name."
      command: kubectl get serviceaccounts -n payments
      expect:
        cmd: '^(kubectl|k) (?=.*\bpayments\b).*\bget (serviceaccounts?|sa)\b'
      note: "You did not create it, but there is one: `default`. Kubernetes adds it to every namespace, and every Pod that does not ask for another account runs as this one."
    - do: "Now become that account for one question. `--as` makes kubectl **impersonate** (act as) another identity. May the `default` ServiceAccount of `payments` list Pods there?"
      command: kubectl auth can-i list pods -n payments --as=system:serviceaccount:payments:default
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:default\b).*\bauth can-i list (pods?|po)\b'
        anyExit: true
      note: "`no`. A new ServiceAccount has no rights on your objects, not even to look at its own namespace."
    - do: "Do not just ask: try it. Run a real command as that account."
      command: kubectl get pods -n payments --as=system:serviceaccount:payments:default
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:default\b).*\bget (pods?|po)\b'
        anyExit: true
      note: "Read the error slowly, because you will meet it often: *who* (`User \"system:serviceaccount:payments:default\"`) cannot do *what* (`list`) on *which resource* (`pods`) *where* (namespace `payments`). `Forbidden` means gate 1 recognised the caller and gate 2 said no."
    - do: "Your turn: ask whether that same account may **get Secrets** in `payments`."
      solution: |
        kubectl auth can-i get secrets -n payments --as=system:serviceaccount:payments:default
      expect:
        cmd: '^(kubectl|k) (?=.*--as[= ]system:serviceaccount:payments:default\b).*\bauth can-i (get|list) secrets?\b'
        anyExit: true
      note: "`no` again. In the next lesson you will hand out the first permission."
---
Until now you have been the administrator of your cluster: every command you typed was accepted. A real cluster is shared. Developers, operators, automatic tools and the applications themselves all talk to the same API server, and most of them should be able to do only a small part of what you can do.

This level answers two questions. **Who may do what** in the cluster? And **what may a container do** on the node it runs on?

## Three gates

Every request to the API server (the front door of the cluster) passes three gates, in this order:

1. **Authentication** (proving who you are). The request carries a proof of identity: a certificate or a token.
2. **Authorisation** (deciding whether that identity may do this action). Kubernetes uses **RBAC** (role-based access control), the subject of the next lesson.
3. **Admission control** (a last inspection of the object you sent). Lesson 6 uses it.

> **Analogy:** in an office building, your badge proves who you are at the entrance: authentication. Which doors that badge opens is a separate list: authorisation.

When gate 1 fails, the answer is `401 Unauthorized`: "I do not know you". When gate 2 fails, it is `403 Forbidden`: "I know you, and the answer is no".

## Three kinds of identity

| Identity | Who it is for | Where it comes from |
| --- | --- | --- |
| **User** | A person | Outside the cluster |
| **Group** | A set of users | Outside the cluster |
| **ServiceAccount** | A program in a Pod | An object in a namespace |

Kubernetes keeps **no list of people**: there is no `kubectl create user`. It trusts the user name and the groups written in a certificate that the cluster signed, or in a token from a login system the cluster was told to trust, usually the company's single sign-on. Your kubeconfig holds such a certificate.

A **ServiceAccount** is different: it is a normal object that you create with `kubectl`, and it lives in a namespace. **Every Pod runs as exactly one ServiceAccount** and receives a token to prove it (Lesson 4). To the API server, its full name is:

```text
system:serviceaccount:<namespace>:<name>
```

## Looking through someone else's eyes

An administrator may **impersonate** (act as) any identity with the option `--as`. Together with two small commands, this lets you test permissions without logging in as anybody:

```bash
kubectl auth whoami                      # who does the API server think I am?
kubectl auth can-i list pods             # may I do this? Answers yes or no
kubectl auth can-i list pods --as=NAME   # may NAME do this?
```

Press **play** on the right to follow two requests through the gates, then do the lab.

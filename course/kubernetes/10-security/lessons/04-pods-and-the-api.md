---
title: A Pod that talks to the API
scene:
  title: A token mounted into a Pod
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod api-client, at: [0, 1], size: [10, 12]}
  nodes:
    - {id: app, kind: container, label: curl, sub: the program, at: [1.5, 3], size: [7, 3]}
    - {id: tok, kind: key, label: token, sub: a mounted file, at: [1.5, 8.5], size: [7, 3], hidden: true}
    - {id: api, kind: apiserver, label: API server, sub: kubernetes.default.svc, at: [15, 3], size: [9, 3]}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [15, 8.5], size: [7, 3]}
  links:
    - {from: app, to: api}
  steps:
    - say: "The Pod `api-client` runs as the ServiceAccount `watcher`. When it starts, the kubelet fetches a **token** for that account and mounts it into the container as a file."
      do:
        - send: {from: api, to: kubelet, label: token for watcher}
        - send: {from: kubelet, to: tok, label: mount}
        - show: [tok]
    - say: "The program reads the file and sends the token with its request to `https://kubernetes.default.svc`, the address of the API server inside the cluster."
      do:
        - pulse: [tok]
        - send: {from: app, to: api, label: list pods + token}
    - say: "Authentication: the token is genuine and says *watcher of payments*. Authorisation: a RoleBinding lets that account list Pods. The list comes back."
      do:
        - set: {id: api, state: ok}
        - send: {from: api, to: app, label: 200 + the Pods, tone: green}
    - say: "The same program asks for the Secrets. Same token, same identity, but no rule allows it: `403 Forbidden`."
      do:
        - send: {from: app, to: api, label: list secrets + token}
        - send: {from: api, to: app, label: 403 Forbidden, tone: red}
    - say: "The danger: an intruder who gets into this container can read the file too, and then holds exactly the rights of `watcher`. Small rights mean small damage."
      do:
        - set: {id: tok, tone: red, sub: readable by an intruder}
        - pulse: [tok]
    - say: "Most applications never call the API. With `automountServiceAccountToken: false`, no token is mounted, so there is nothing to steal."
      do:
        - hide: [tok]
        - set: {id: api, state: off}
lab:
  intro: "You will call the Kubernetes API from inside a Pod, the way a monitoring tool does, and then start Pods that get no token at all."
  setup: |
    kubectl create namespace payments >/dev/null 2>&1 || true
    kubectl get pod web -n payments >/dev/null 2>&1 || kubectl run web --image=nginx:1.27-alpine -n payments >/dev/null 2>&1 || true
    kubectl create serviceaccount watcher -n payments >/dev/null 2>&1 || true
    kubectl create role pod-reader --verb=get,list,watch --resource=pods -n payments >/dev/null 2>&1 || true
    kubectl create rolebinding watcher-reads-pods --role=pod-reader --serviceaccount=payments:watcher -n payments >/dev/null 2>&1 || true
    kubectl get deployment ledger -n payments >/dev/null 2>&1 || kubectl create deployment ledger --image=nginx:1.27-alpine -n payments >/dev/null 2>&1 || true
  steps:
    - do: "Start a Pod that runs as `watcher`, the account you allowed to read Pods in Lesson 2. The image contains `curl`, a command-line HTTP client. `workingDir` makes the token folder the current folder, to keep the next commands short."
      file:
        path: api-client.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: api-client
            namespace: payments
          spec:
            serviceAccountName: watcher
            containers:
              - name: curl
                image: curlimages/curl:8.11.1
                command: ["sleep", "infinity"]
                workingDir: /var/run/secrets/kubernetes.io/serviceaccount
      command: kubectl apply -f api-client.yaml
      solution: |
        cat > api-client.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: api-client
          namespace: payments
        spec:
          serviceAccountName: watcher
          containers:
            - name: curl
              image: curlimages/curl:8.11.1
              command: ["sleep", "infinity"]
              workingDir: /var/run/secrets/kubernetes.io/serviceaccount
        EOF
        kubectl apply -f api-client.yaml
      expect:
        test: |
          [ "$(kubectl get pod api-client -n payments -o jsonpath='{.spec.serviceAccountName}')" = watcher ]
          [ "$(kubectl get pod api-client -n payments -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 180
    - do: "Look at the files that Kubernetes mounted into the container."
      command: kubectl exec -n payments api-client -- ls /var/run/secrets/kubernetes.io/serviceaccount
      expect:
        cmd: '^(kubectl|k) (?=.*\bapi-client\b).*\bexec\b.*\bls\b.*serviceaccount'
      note: "Three files: `ca.crt`, `namespace` and `token`. You did not ask for them. Every Pod gets them unless you say otherwise."
    - do: "Call the API from inside the Pod and ask for the Pods of `payments`. `--cacert` tells curl which authority to trust, and `-H` adds the token as a header. `-s` hides curl's progress display, and `head` keeps only the first lines of the long answer."
      command: >-
        kubectl exec -n payments api-client -- sh -c 'curl -s --cacert ca.crt -H "Authorization: Bearer $(cat token)" https://kubernetes.default.svc/api/v1/namespaces/payments/pods | head -n 20'
      expect:
        cmd: '^(kubectl|k) (?=.*\bapi-client\b).*\bexec\b.*\bcurl\b.*Bearer.*/namespaces/payments/pods\b'
      note: "`\"kind\": \"PodList\"`: this is the raw answer that `kubectl get pods` normally turns into a table. The Pod was let in because its token says `watcher`, and `watcher` may list Pods."
    - do: "Ask for the Secrets in the same way. Only the end of the address changes."
      command: >-
        kubectl exec -n payments api-client -- sh -c 'curl -s --cacert ca.crt -H "Authorization: Bearer $(cat token)" https://kubernetes.default.svc/api/v1/namespaces/payments/secrets'
      expect:
        cmd: '^(kubectl|k) (?=.*\bapi-client\b).*\bexec\b.*\bcurl\b.*Bearer.*/namespaces/payments/secrets\b'
      note: "`\"code\": 403`, and the message names the caller: `system:serviceaccount:payments:watcher`. A program inside a Pod is held to the same RBAC rules as a person."
    - do: "Now a Pod that does not need the API. `automountServiceAccountToken: false` tells Kubernetes not to mount the token."
      file:
        path: no-token.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: no-token
            namespace: payments
          spec:
            automountServiceAccountToken: false
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "infinity"]
      command: kubectl apply -f no-token.yaml
      solution: |
        cat > no-token.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: no-token
          namespace: payments
        spec:
          automountServiceAccountToken: false
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "infinity"]
        EOF
        kubectl apply -f no-token.yaml
      expect:
        test: |
          [ "$(kubectl get pod no-token -n payments -o jsonpath='{.spec.automountServiceAccountToken}')" = false ]
          [ "$(kubectl get pod no-token -n payments -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 120
    - do: "Look for the token folder in that Pod."
      command: kubectl exec -n payments no-token -- ls /var/run/secrets/kubernetes.io/serviceaccount
      expect:
        cmd: '^(kubectl|k) (?=.*\bno-token\b).*\bexec\b.*\bls\b.*serviceaccount'
        anyExit: true
      note: "`No such file or directory`. The Pod still runs as a ServiceAccount, but it holds no proof of it, so nobody inside can use the account."
    - do: "Your turn: the lab created a Deployment named `ledger` in `payments`. It is a plain web server that never calls the API. Change the Deployment so that its Pod starts **without** a token. (The setting goes in the Pod template: `spec.template.spec`. Use `kubectl edit deployment ledger -n payments`, or any way you like.)"
      solution: |
        kubectl patch deployment ledger -n payments -p '{"spec":{"template":{"spec":{"automountServiceAccountToken":false}}}}'
        kubectl rollout status deployment/ledger -n payments --timeout=180s
      expect:
        test: |
          [ "$(kubectl get deployment ledger -n payments -o jsonpath='{.spec.template.spec.automountServiceAccountToken}')" = false ]
          [ "$(kubectl get deployment ledger -n payments -o jsonpath='{.status.replicas}/{.status.updatedReplicas}/{.status.readyReplicas}')" = 1/1/1 ]
          [ -z "$(kubectl get pods -n payments -l app=ledger -o jsonpath='{.items[*].spec.volumes[*].projected.sources[*].serviceAccountToken.path}')" ]
      wait: 120
      note: "Changing the template started a rollout: the old Pod, which had a token, was replaced by a new one without. The setting of a running Pod cannot be changed."
---
Some programs need to talk to the Kubernetes API themselves: a monitoring tool lists Pods, a deployment tool updates Deployments, and Traefik, the Ingress controller of your lab, watches Ingress objects. They do not have a kubeconfig. They use the identity of their Pod.

## What every Pod receives

Unless you say otherwise, Kubernetes mounts three files into every container, in the folder `/var/run/secrets/kubernetes.io/serviceaccount/`:

| File | What it is |
| --- | --- |
| `token` | The proof of identity: a signed text that says which ServiceAccount this Pod runs as |
| `ca.crt` | The certificate of the cluster's authority, to check that the server really is the API server |
| `namespace` | The name of the Pod's namespace |

Inside the cluster, the API server is reached at `https://kubernetes.default.svc`: it is the Service named `kubernetes` in the namespace `default`. A request with the token looks like this:

```bash
curl --cacert ca.crt -H "Authorization: Bearer $(cat token)" \
  https://kubernetes.default.svc/api/v1/namespaces/payments/pods
```

The API server reads the token (authentication), then applies RBAC to the ServiceAccount named in it (authorisation), exactly as it does for you. Press **play** on the right to follow the token.

## Choosing the account

A Pod runs as the `default` ServiceAccount of its namespace unless its spec names another one:

```yaml
spec:
  serviceAccountName: watcher
```

In a Deployment, this line goes in the Pod template (`spec.template.spec`). The account cannot be changed on a running Pod.

> **Good to know:** the token is valid for about an hour and the kubelet replaces it in time. It is tied to its Pod: when the Pod is deleted, the token stops working.

## The risk, and the switch

Anyone who can run commands in the container can read that file. If an attacker breaks into the application, they get the token, and with it **all the rights of the Pod's ServiceAccount**. This is why least privilege matters so much for ServiceAccounts.

Most applications never call the API. For them, the safest token is no token:

```yaml
spec:
  automountServiceAccountToken: false
```

The same field exists on a ServiceAccount object. There it applies to every Pod that uses the account, unless the Pod's own spec says `true`.

> **Key idea:** a Pod has an identity, the rights of that identity are decided by RBAC, and a Pod that does not need the API should not carry a token.

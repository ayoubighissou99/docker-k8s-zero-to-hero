---
title: Other namespaces, outgoing traffic and DNS
scene:
  title: Why the name lookup fails
  grid: [24, 14]
  boxes:
    - {id: shopns, label: Namespace shop, at: [0, 5], size: [14.5, 9]}
    - {id: ks, label: kube-system, at: [16.5, 0], size: [7.5, 5.5]}
  nodes:
    - {id: pol, kind: policy, label: api-egress, sub: "to db :6379", at: [0.5, 0.5], size: [7, 3.5], hidden: true}
    - {id: fail, kind: cross, label: bad address, at: [8.5, 1], size: [6.5, 3], hidden: true}
    - {id: dns, kind: service, label: CoreDNS, sub: "port 53", at: [17.5, 1.5], size: [5.5, 3]}
    - {id: api, kind: pod, label: api, sub: role=api, at: [1.5, 7.5], size: [5.5, 3], state: running}
    - {id: db, kind: db, label: db, sub: role=db, at: [8, 10], size: [5.5, 3], state: running}
    - {id: net, kind: internet, label: Internet, at: [17.5, 7.5], size: [5.5, 3]}
  links:
    - {from: api, to: db}
    - {from: api, to: dns, dashed: true}
    - {from: pol, to: api, dashed: true}
  steps:
    - say: "To call `db`, the `api` Pod opens **two** outgoing connections: first a DNS question to CoreDNS in `kube-system`, then the real connection to the address it got back."
      do:
        - send: {from: api, to: dns, label: "db?"}
        - send: {from: dns, to: api, label: "10.43.0.25", tone: purple}
        - send: {from: api, to: db, label: ":6379"}
    - say: "You add an **egress** policy for `api`: outgoing connections may only go to `role=db` Pods, on port 6379. It looks complete."
      do:
        - show: [pol]
        - pulse: [api]
    - say: "But the DNS question is outgoing traffic too, and no rule allows it. The lookup fails with `bad address 'db'`. The connection to `db` is never even tried."
      do:
        - show: [fail]
        - send: {from: api, to: fail, label: "db?", tone: red}
    - say: "The fix is a second egress rule: to the `kube-system` namespace, port 53, over UDP and TCP. Names resolve again, and `api` reaches `db`."
      do:
        - hide: [fail]
        - set: {id: pol, sub: "to db :6379 + DNS :53"}
        - send: {from: api, to: dns, label: "db?"}
        - send: {from: dns, to: api, label: "10.43.0.25", tone: purple}
        - send: {from: api, to: db, label: ":6379", tone: green}
    - say: "Everything else stays closed. If somebody breaks into `api`, it cannot send your data to a server on the internet."
      do:
        - set: {id: fail, label: blocked}
        - show: [fail]
        - send: {from: api, to: fail, label: to the internet, tone: red}
        - pulse: [net]
    - say: "Both ends decide. A connection needs the caller's **egress** rules *and* the receiver's **ingress** rules to allow it."
      do:
        - hide: [fail]
        - focus: [api, db, pol]
        - pulse: [api, db]
lab:
  intro: "The shop is locked down from the previous lesson: default-deny, `web` may call `api`, `api` may call `db`. Two things are still wrong. You will fix both."
  setup: |
    kubectl create namespace shop >/dev/null 2>&1 || true
    kubectl delete networkpolicy web-allow-ingress api-egress db-no-egress -n shop --ignore-not-found >/dev/null 2>&1 || true
    kubectl apply -f - >/dev/null <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: web, namespace: shop}
    spec:
      replicas: 2
      selector: {matchLabels: {app: web}}
      template:
        metadata: {labels: {app: web, role: web}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: web, namespace: shop}
    spec: {selector: {app: web}, ports: [{port: 80, targetPort: 80}]}
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: api, namespace: shop}
    spec:
      replicas: 1
      selector: {matchLabels: {app: api}}
      template:
        metadata: {labels: {app: api, role: api}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: api, namespace: shop}
    spec: {selector: {app: api}, ports: [{port: 80, targetPort: 80}]}
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: db, namespace: shop}
    spec:
      replicas: 1
      selector: {matchLabels: {app: db}}
      template:
        metadata: {labels: {app: db, role: db}}
        spec:
          containers:
            - {name: redis, image: "redis:7-alpine", ports: [{containerPort: 6379}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: db, namespace: shop}
    spec: {selector: {app: db}, ports: [{port: 6379, targetPort: 6379}]}
    ---
    apiVersion: networking.k8s.io/v1
    kind: NetworkPolicy
    metadata: {name: default-deny, namespace: shop}
    spec:
      podSelector: {}
      policyTypes: [Ingress]
    ---
    apiVersion: networking.k8s.io/v1
    kind: NetworkPolicy
    metadata: {name: api-allow-web, namespace: shop}
    spec:
      podSelector: {matchLabels: {role: api}}
      policyTypes: [Ingress]
      ingress:
        - from:
            - podSelector: {matchLabels: {role: web}}
          ports:
            - {protocol: TCP, port: 80}
    ---
    apiVersion: networking.k8s.io/v1
    kind: NetworkPolicy
    metadata: {name: db-allow-api, namespace: shop}
    spec:
      podSelector: {matchLabels: {role: db}}
      policyTypes: [Ingress]
      ingress:
        - from:
            - podSelector: {matchLabels: {role: api}}
          ports:
            - {protocol: TCP, port: 6379}
    EOF
    kubectl get ingress shop -n shop >/dev/null 2>&1 || kubectl create ingress shop -n shop --class=traefik --rule="shop.example/*=web:80" >/dev/null 2>&1 || true
    kubectl rollout status deployment/db -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/api -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/web -n shop --timeout=120s >/dev/null 2>&1 || true
  steps:
    - do: "First problem: visit the shop through the front door. `-m 5` tells `curl` to give up after 5 seconds."
      command: "curl -m 5 -H 'Host: shop.example' http://localhost:8880/"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880)'
        anyExit: true
      note: "No page from the shop: you get a gateway error from Traefik, or nothing at all before the 5 seconds are over. Traefik found the rule, but its own connection to the `web` Pods is blocked: the Traefik Pod lives in `kube-system`, and no policy lets it in."
    - do: "A policy can allow a whole namespace, chosen by a label. Look at the labels of `kube-system`."
      command: kubectl get namespace kube-system --show-labels
      expect:
        cmd: '^(kubectl|k) (get (namespaces?|ns)\b.*--show-labels|describe (namespaces?|ns)\b.*kube-system)'
      note: "Kubernetes gives every namespace the label `kubernetes.io/metadata.name`, with the namespace's name as its value. It is always there, so policies can rely on it."
    - do: "Let Pods from the `kube-system` namespace reach the `web` Pods on port 80. Create the file and apply it."
      file:
        path: web-allow-ingress.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: NetworkPolicy
          metadata:
            name: web-allow-ingress
            namespace: shop
          spec:
            podSelector:
              matchLabels:
                role: web
            policyTypes:
              - Ingress
            ingress:
              - from:
                  - namespaceSelector:
                      matchLabels:
                        kubernetes.io/metadata.name: kube-system
                ports:
                  - protocol: TCP
                    port: 80
      command: kubectl apply -f web-allow-ingress.yaml
      solution: |
        cat > web-allow-ingress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: web-allow-ingress
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: web
          policyTypes:
            - Ingress
          ingress:
            - from:
                - namespaceSelector:
                    matchLabels:
                      kubernetes.io/metadata.name: kube-system
              ports:
                - protocol: TCP
                  port: 80
        EOF
        kubectl apply -f web-allow-ingress.yaml
      expect:
        test: |
          kubectl get networkpolicy web-allow-ingress -n shop >/dev/null
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/ | grep -q '^Hostname: web-'
      wait: 40
      note: "Run the `curl` from the first step again: the shop is back online. Visitors come in through the Ingress controller, and nothing else may call `web`."
    - do: "Second problem: `api` may still open connections to anything, anywhere. Add an **egress** policy that lets the `role=api` Pods connect only to the database."
      file:
        path: api-egress.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: NetworkPolicy
          metadata:
            name: api-egress
            namespace: shop
          spec:
            podSelector:
              matchLabels:
                role: api
            policyTypes:
              - Egress
            egress:
              - to:
                  - podSelector:
                      matchLabels:
                        role: db
                ports:
                  - protocol: TCP
                    port: 6379
      command: kubectl apply -f api-egress.yaml
      solution: |
        cat > api-egress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: api-egress
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: api
          policyTypes:
            - Egress
          egress:
            - to:
                - podSelector:
                    matchLabels:
                      role: db
              ports:
                - protocol: TCP
                  port: 6379
        EOF
        kubectl apply -f api-egress.yaml
      expect:
        test: |
          kubectl get networkpolicy api-egress -n shop -o jsonpath='{.spec.policyTypes}' | grep -q Egress
    - do: "Test the one connection that the policy allows: as `api`, knock on the database port. The test Pod first waits 5 seconds (`sleep 5`): a brand-new Pod is only covered by a policy a moment after it starts, so a test that connects in its very first instant would slip through."
      command: "kubectl run tmp-$RANDOM -n shop --labels=role=api --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'sleep 5; nc -zv -w 3 db 6379'"
      expect:
        cmd: '^(kubectl|k) run\b(?=.*role=api)(?=.*\bnc\b.*\bdb\b)'
        anyExit: true
        test: |
          ! kubectl run tmp-$RANDOM -n shop --labels=role=api --rm -i --restart=Never --image=busybox:1.36 --quiet -- timeout 14 sh -c 'sleep 5; nc -z -w 3 db 6379'
      wait: 40
      note: "`bad address 'db'`. The connection to the database was never tried: the Pod could not even look up the name `db`, because the DNS question is outgoing traffic too, and the policy does not allow it."
    - do: "Fix the policy with a second egress rule: DNS questions to the `kube-system` namespace, port 53, over UDP and TCP. Create this version of the file and apply it."
      file:
        path: api-egress.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: NetworkPolicy
          metadata:
            name: api-egress
            namespace: shop
          spec:
            podSelector:
              matchLabels:
                role: api
            policyTypes:
              - Egress
            egress:
              - to:
                  - podSelector:
                      matchLabels:
                        role: db
                ports:
                  - protocol: TCP
                    port: 6379
              - to:
                  - namespaceSelector:
                      matchLabels:
                        kubernetes.io/metadata.name: kube-system
                ports:
                  - protocol: UDP
                    port: 53
                  - protocol: TCP
                    port: 53
      command: kubectl apply -f api-egress.yaml
      solution: |
        cat > api-egress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: api-egress
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: api
          policyTypes:
            - Egress
          egress:
            - to:
                - podSelector:
                    matchLabels:
                      role: db
              ports:
                - protocol: TCP
                  port: 6379
            - to:
                - namespaceSelector:
                    matchLabels:
                      kubernetes.io/metadata.name: kube-system
              ports:
                - protocol: UDP
                  port: 53
                - protocol: TCP
                  port: 53
        EOF
        kubectl apply -f api-egress.yaml
      expect:
        test: |
          kubectl run tmp-$RANDOM -n shop --labels=role=api --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'sleep 5; nc -z -w 3 db 6379'
      wait: 40
      note: "Repeat the `nc` test from the previous step: `open`. The `api` Pods can look up names and reach the database, and nothing else."
    - do: "Your turn. A database answers; it never calls anybody. Create a policy named `db-no-egress` in the `shop` namespace that forbids **all** outgoing connections of the `role=db` Pods. Test it with a temporary Pod labelled `role=db` (remember the `sleep 5`)."
      solution: |
        cat > db-no-egress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: db-no-egress
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: db
          policyTypes:
            - Egress
        EOF
        kubectl apply -f db-no-egress.yaml
      expect:
        test: |
          kubectl get networkpolicy -n shop -o jsonpath='{range .items[*]}{.spec.podSelector.matchLabels.role}{" "}{.spec.policyTypes}{"\n"}{end}' | grep -q '^db .*Egress'
          ! kubectl run tmp-$RANDOM -n shop --labels=role=db --rm -i --restart=Never --image=busybox:1.36 --quiet -- timeout 14 sh -c 'sleep 5; nc -z -w 3 kube-dns.kube-system 53'
          kubectl run tmp-$RANDOM -n shop --labels=role=api --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'sleep 5; nc -z -w 3 db 6379'
      wait: 40
      note: "The same pattern as default-deny, in the other direction: a policy of type `Egress` with no `egress` rules allows nothing out. Incoming connections from `api` still work, because answers always pass."
---
The shop is locked down, and two things are still wrong:

- Visitors cannot reach it. The Ingress controller is a Pod in the `kube-system` namespace, and no policy lets it in.
- The `api` Pods may still **open** connections to anywhere. If one is broken into, it can send your data to any server on the internet.

## Allowing another namespace

A `podSelector` inside `from` only finds Pods in the policy's **own** namespace. To allow Pods of another namespace, use a `namespaceSelector`. It selects namespaces by label, and every namespace has the label `kubernetes.io/metadata.name`, set to its own name.

```yaml
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - protocol: TCP
          port: 80
```

> **Careful:** each `-` under `from` is a separate "or". Put a `podSelector` in the **same** item as the `namespaceSelector` (no second dash) and it means "Pods with this label **and** in that namespace". Give it its own dash and it means "that whole namespace, **or** Pods with this label here".

## Egress: connections going out

Until now your policies filtered **ingress**: who may connect *to* the selected Pods. **Egress** is the other direction: where the selected Pods may connect *to*.

```yaml
spec:
  podSelector:
    matchLabels:
      role: api
  policyTypes:
    - Egress
  egress:
    - to:
        - podSelector:
            matchLabels:
              role: db
      ports:
        - protocol: TCP
          port: 6379
```

The same three rules apply, per direction: once a policy of type `Egress` selects a Pod, that Pod may only open the connections that some policy allows.

A connection has two ends, and **both** must agree: the caller's egress rules and the receiver's ingress rules.

## Do not forget DNS

Before a Pod can connect to `db`, it asks the cluster's DNS server for the address (Level 4). That question is an outgoing connection too: to the CoreDNS Pods in `kube-system`, on port 53. Restrict egress without allowing it, and every name lookup fails:

```text
nc: bad address 'db'
```

So every egress policy needs a DNS rule:

```yaml
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
```

DNS normally uses UDP and switches to TCP for long answers, so allow both.

> **Key idea:** read the error. `bad address` means the **name lookup** failed: think DNS. A timeout or a refused connection means the name was found but the **connection** was blocked: think policy on one of the two ends.

Press **play** to watch the lookup fail and recover. Then finish the lab, and take the **exam** to unlock Level 8.

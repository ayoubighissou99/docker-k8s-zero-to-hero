---
title: "Network policies: locking the inside doors"
scene:
  title: From open house to locked doors
  grid: [24, 14]
  boxes:
    - {id: ns, label: Namespace shop, at: [0, 0], size: [24, 14]}
  nodes:
    - {id: deny, kind: policy, label: default-deny, sub: all Pods, at: [1, 1.5], size: [6.5, 3], hidden: true}
    - {id: polapi, kind: policy, label: api-allow-web, at: [8.75, 1.5], size: [6.5, 3], hidden: true}
    - {id: poldb, kind: policy, label: db-allow-api, at: [16.5, 1.5], size: [6.5, 3], hidden: true}
    - {id: web, kind: pod, label: web, sub: role=web, at: [1.5, 6.5], size: [5.5, 3], state: running}
    - {id: api, kind: pod, label: api, sub: role=api, at: [9.25, 6.5], size: [5.5, 3], state: running}
    - {id: db, kind: db, label: db, sub: role=db, at: [17, 6.5], size: [5.5, 3], state: running}
    - {id: blog, kind: pod, label: blog, sub: role=blog, at: [1.5, 10.5], size: [5.5, 2.5], state: running}
    - {id: drop, kind: cross, label: blocked, at: [9.25, 10.5], size: [5.5, 2.5], hidden: true}
  links:
    - {from: web, to: api}
    - {from: api, to: db}
    - {from: polapi, to: api, dashed: true}
    - {from: poldb, to: db, dashed: true}
  steps:
    - say: "With no NetworkPolicy, every Pod accepts connections from every other Pod. `web` calls `api`, and `api` calls `db`. That is what the shop needs."
      do:
        - send: {from: web, to: api}
        - send: {from: api, to: db}
    - say: "But `blog` can open the database too, and so can any Pod in any namespace. If one Pod is broken into, the attacker reaches everything."
      do:
        - send: {from: blog, to: db, label: also allowed, tone: red}
        - set: {id: db, tone: red}
        - pulse: [db]
    - say: "A **default-deny** policy selects every Pod in the namespace and allows nothing in. Every door is locked now, including the ones the shop needs."
      do:
        - show: [deny]
        - set: {id: web, tone: slate}
        - set: {id: api, tone: slate}
        - set: {id: db, tone: slate}
        - set: {id: blog, tone: slate}
    - say: "A second policy selects the `api` Pods and allows connections from Pods labelled `role=web`, on port 80. Policies add up: `api` is closed, except for `web`."
      do:
        - show: [polapi]
        - set: {id: api, tone: green}
        - send: {from: web, to: api, label: ":80", tone: green}
    - say: "`blog` is on no allow-list. Its packets never reach `api`. The caller gets no answer from the app: it sees a timeout or a refused connection."
      do:
        - show: [drop]
        - send: {from: blog, to: drop, label: to api, tone: red}
    - say: "The database gets its own policy: only `role=api` may connect, on port 6379. The paths that remain are exactly the ones the shop needs."
      do:
        - hide: [drop]
        - show: [poldb]
        - set: {id: db, tone: green}
        - send: {from: api, to: db, label: ":6379", tone: green}
lab:
  intro: "The `shop` namespace now has three tiers, `web`, `api` and a Redis database `db`, plus the `blog`. You will close every door and reopen only the ones the shop needs."
  setup: |
    kubectl create namespace shop >/dev/null 2>&1 || true
    kubectl delete networkpolicy --all -n shop >/dev/null 2>&1 || true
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
    metadata: {name: blog, namespace: shop}
    spec:
      replicas: 1
      selector: {matchLabels: {app: blog}}
      template:
        metadata: {labels: {app: blog, role: blog}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: blog, namespace: shop}
    spec: {selector: {app: blog}, ports: [{port: 80, targetPort: 80}]}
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
    EOF
    kubectl rollout status deployment/db -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/api -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/web -n shop --timeout=120s >/dev/null 2>&1 || true
  steps:
    - do: "Policies choose Pods by their labels. Look at the labels in the `shop` namespace."
      command: kubectl get pods -n shop --show-labels
      expect:
        cmd: '^(kubectl|k) (?=.*\bshop\b).*\bget (pods?|po)\b.*--show-labels'
      note: "Every Pod carries a `role` label: `web`, `api`, `db` or `blog`. The policies in this lab use it."
    - do: "Play the curious neighbour. Start a temporary Pod that wears the label `role=blog` and let it knock on the database port. `nc -zv -w 3 db 6379` tries to open a TCP connection to `db` on port 6379, reports the result, and gives up after 3 seconds."
      command: "kubectl run tmp-$RANDOM -n shop --labels=role=blog --rm -i --restart=Never --image=busybox:1.36 --quiet -- nc -zv -w 3 db 6379"
      expect:
        cmd: '^(kubectl|k) run\b(?=.*role=blog)(?=.*\bnc\b.*\bdb\b)'
      note: "`open`. The blog has no business in the shop's database, yet nothing stops it."
    - do: "Lock every door of the namespace. The empty `podSelector` selects all Pods, and because no `ingress` rule follows, nothing is allowed in."
      file:
        path: default-deny.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: NetworkPolicy
          metadata:
            name: default-deny
            namespace: shop
          spec:
            podSelector: {}
            policyTypes:
              - Ingress
      command: kubectl apply -f default-deny.yaml
      solution: |
        cat > default-deny.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: default-deny
          namespace: shop
        spec:
          podSelector: {}
          policyTypes:
            - Ingress
        EOF
        kubectl apply -f default-deny.yaml
      expect:
        test: |
          [ "$(kubectl get networkpolicy default-deny -n shop -o jsonpath='{.spec.policyTypes[0]}')" = Ingress ]
          [ -z "$(kubectl get networkpolicy default-deny -n shop -o jsonpath='{.spec.podSelector.matchLabels}{.spec.ingress}')" ]
      note: "The **Cluster** view lists the policy: it protects all Pods, with 0 ingress rules."
    - do: "Knock on the database again, as the blog. A new policy can take a few seconds to reach every node."
      command: "kubectl run tmp-$RANDOM -n shop --labels=role=blog --rm -i --restart=Never --image=busybox:1.36 --quiet -- nc -zv -w 3 db 6379"
      expect:
        cmd: '^(kubectl|k) run\b(?=.*role=blog)(?=.*\bnc\b.*\bdb\b)'
        anyExit: true
        test: |
          ! kubectl run tmp-$RANDOM -n shop --labels=role=blog --rm -i --restart=Never --image=busybox:1.36 --quiet -- nc -z -w 3 db 6379
      wait: 40
      note: "No more `open`: the connection fails, with a timeout or a refusal. The database never saw the packets. But the lock is too good: `web` cannot reach `api` any more, and `api` cannot reach `db`."
    - do: "Open the first door the shop needs. This policy protects the `role=api` Pods and lets Pods labelled `role=web` connect on TCP port 80."
      file:
        path: api-allow-web.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: NetworkPolicy
          metadata:
            name: api-allow-web
            namespace: shop
          spec:
            podSelector:
              matchLabels:
                role: api
            policyTypes:
              - Ingress
            ingress:
              - from:
                  - podSelector:
                      matchLabels:
                        role: web
                ports:
                  - protocol: TCP
                    port: 80
      command: kubectl apply -f api-allow-web.yaml
      solution: |
        cat > api-allow-web.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: api-allow-web
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: api
          policyTypes:
            - Ingress
          ingress:
            - from:
                - podSelector:
                    matchLabels:
                      role: web
              ports:
                - protocol: TCP
                  port: 80
        EOF
        kubectl apply -f api-allow-web.yaml
      expect:
        test: |
          kubectl run tmp-$RANDOM -n shop --labels=role=web --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://api | grep -q '^Hostname: api-'
      wait: 40
    - do: "Test it as `web`: a temporary Pod with the label `role=web` fetches a page from `api`. `-T 3` makes `wget` give up after 3 seconds."
      command: "kubectl run tmp-$RANDOM -n shop --labels=role=web --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://api"
      expect:
        cmd: '^(kubectl|k) run\b(?=.*role=web)(?=.*\bwget\b.*\bapi\b)'
      note: "`Hostname: api-…`: the door is open for `web`. Run the same line with `role=blog` and it fails. The policy looks only at labels, so your temporary Pod was treated exactly like a real `web` Pod."
    - do: "Your turn. Open the last door: Pods labelled `role=db` must accept connections from Pods labelled `role=api`, on TCP port 6379, and from nobody else. Name the policy `db-allow-api`, then test it with a temporary Pod labelled `role=api` and the `nc` command from above."
      solution: |
        cat > db-allow-api.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: NetworkPolicy
        metadata:
          name: db-allow-api
          namespace: shop
        spec:
          podSelector:
            matchLabels:
              role: db
          policyTypes:
            - Ingress
          ingress:
            - from:
                - podSelector:
                    matchLabels:
                      role: api
              ports:
                - protocol: TCP
                  port: 6379
        EOF
        kubectl apply -f db-allow-api.yaml
      expect:
        test: |
          kubectl run tmp-$RANDOM -n shop --labels=role=api --rm -i --restart=Never --image=busybox:1.36 --quiet -- nc -z -w 3 db 6379
          ! kubectl run tmp-$RANDOM -n shop --labels=role=web --rm -i --restart=Never --image=busybox:1.36 --quiet -- nc -z -w 3 db 6379
      wait: 40
      note: "`web` reaches `api`, `api` reaches `db`, and nothing else gets in. `kubectl describe networkpolicy db-allow-api -n shop` explains a policy in plain words. One door is still wrongly shut: the Ingress controller can no longer reach `web`. The next lesson fixes that."
---
The front door of the cluster is guarded now. Inside, every door stands open.

By default, any Pod can open a connection to any other Pod, in any namespace. The blog can talk to the shop's database. If an attacker takes over one Pod, they can reach everything from there.

## A NetworkPolicy is an allow-list

A **NetworkPolicy** is an object that says which connections are allowed for a group of Pods.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: api-allow-web
  namespace: shop
spec:
  podSelector:
    matchLabels:
      role: api            # 1. the Pods this policy protects
  policyTypes:
    - Ingress              # 2. the direction: connections coming in
  ingress:
    - from:
        - podSelector:
            matchLabels:
              role: web    # 3. who may connect
      ports:
        - protocol: TCP
          port: 80         # 4. on which port of the Pod
```

> **Careful:** here `Ingress` only means "incoming traffic". It has nothing to do with the Ingress objects of the earlier lessons.

Three rules explain everything else:

1. A Pod that **no** policy selects accepts all connections.
2. As soon as **one** policy selects a Pod, every incoming connection is refused, except what a policy allows.
3. Policies only **add** permissions. There is no "deny" rule, so two policies can never contradict each other.

## Default-deny

The usual way to work: lock everything, then open what is needed.

```yaml
spec:
  podSelector: {}          # empty = every Pod in this namespace
  policyTypes:
    - Ingress              # no ingress rules = nothing may come in
```

A few details matter:

- A policy belongs to a namespace and only selects Pods of that namespace.
- `port` is the port of the **Pod** (the Service's `targetPort`), because policies act on Pods, not on Services.
- Answers always pass. A policy decides who may **open** a connection.
- A blocked connection never reaches the app. Depending on the network plugin, the caller waits and then reports a timeout, or is refused at once.

> **Good to know:** policies are enforced by the cluster's network plugin. Some simple plugins ignore them, and then a policy silently does nothing. This lab's cluster enforces them.

## Testing with a temporary Pod

A policy looks at labels, so a throw-away Pod wearing the right label is treated like the real thing:

```bash
kubectl run tmp-$RANDOM -n shop --labels=role=web --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://api
```

You know `--rm -i --restart=Never` from Level 4. New here: `--labels` sets the Pod's labels, `$RANDOM` gives every Pod a fresh name, `--quiet` hides `kubectl`'s own messages, and `-T 3` stops waiting after 3 seconds.

Press **play** to see the doors close and reopen, then do the lab.

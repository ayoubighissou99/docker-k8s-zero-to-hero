---
title: Spreading Pods with affinity and anti-affinity
scene:
  title: Never two replicas on the same node
  grid: [24, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [7.5, 7]}
    - {id: n1, label: agent-0, at: [8.25, 7], size: [7.5, 7]}
    - {id: n2, label: agent-1, at: [16.5, 7], size: [7.5, 7]}
  nodes:
    - {id: dep, kind: deployment, label: spread, sub: replicas 3, at: [0, 1], size: [6, 4]}
    - {id: rule, kind: note, label: "", at: [7, 1], size: [10, 4]}
    - {id: extra, kind: pod, label: 4th Pod, sub: Pending, at: [18, 1], size: [5.5, 4], state: pending, hidden: true}
    - {id: a, kind: pod, label: spread, at: [9.25, 8.5], size: [5.5, 2], hidden: true}
    - {id: b, kind: pod, label: spread, at: [9.25, 11], size: [5.5, 2], hidden: true}
    - {id: c, kind: pod, label: spread, at: [17.5, 8.5], size: [5.5, 2], hidden: true}
    - {id: b2, kind: pod, label: spread, at: [1, 8.5], size: [5.5, 2], hidden: true}
  steps:
    - say: "Without any rule the scheduler only *prefers* to spread replicas. Here two of three ended up on `agent-0`. If that node fails, two thirds of the app are gone at once."
      do:
        - show: [a, b, c]
        - set: {id: a, state: running}
        - set: {id: b, state: running}
        - set: {id: c, state: running}
        - set: {id: n1, tone: red}
    - say: "Add a **required pod anti-affinity** to the Pod template: *never place me where a Pod labelled `app=spread` already runs*. The `topologyKey` says that a place is one node."
      do:
        - hide: [a, b, c]
        - set: {id: n1, tone: slate}
        - set: {id: rule, label: "rule: not where app=spread already runs"}
        - pulse: [dep]
    - say: "First replica: no node holds such a Pod yet, so all three pass the filter. It lands on `agent-0`."
      do:
        - send: {from: dep, to: a, tone: blue}
        - show: [a]
        - set: {id: a, state: running}
    - say: "Second replica: `agent-0` now holds an `app=spread` Pod, so the filter removes it. Third replica: two nodes are removed. One node is left each time."
      do:
        - send: {from: dep, to: c, tone: blue}
        - show: [c]
        - set: {id: c, state: running}
        - send: {from: dep, to: b2, tone: blue}
        - show: [b2]
        - set: {id: b2, state: running}
    - say: "One replica per node, guaranteed. A single node failure can now take away only one of them."
      do:
        - pulse: [a, b2, c]
    - say: "Scale to 4 and the rule shows its price: every node already holds one, so the filter removes all three. The fourth Pod stays `Pending`. With `preferred…` it would share a node."
      do:
        - set: {id: dep, sub: replicas 4}
        - show: [extra]
        - pulse: [extra]
lab:
  intro: "You will force three replicas onto three different nodes, see what the rule costs, then soften it."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete deployment spread soft --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "A Deployment whose Pods refuse to share a node with each other. Read the `affinity` block, create the file and apply it."
      file:
        path: sched/spread.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: spread
          spec:
            replicas: 3
            selector:
              matchLabels:
                app: spread
            template:
              metadata:
                labels:
                  app: spread
              spec:
                affinity:
                  podAntiAffinity:
                    requiredDuringSchedulingIgnoredDuringExecution:
                      - labelSelector:
                          matchLabels:
                            app: spread
                        topologyKey: kubernetes.io/hostname
                containers:
                  - name: web
                    image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/spread.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/spread.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: spread
        spec:
          replicas: 3
          selector:
            matchLabels:
              app: spread
          template:
            metadata:
              labels:
                app: spread
            spec:
              affinity:
                podAntiAffinity:
                  requiredDuringSchedulingIgnoredDuringExecution:
                    - labelSelector:
                        matchLabels:
                          app: spread
                      topologyKey: kubernetes.io/hostname
              containers:
                - name: web
                  image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/spread.yaml
      expect:
        test: |
          [ "$(kubectl get deploy spread -o jsonpath='{.status.readyReplicas}')" = 3 ]
          [ "$(kubectl get pods -l app=spread -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort -u | grep -c .)" = 3 ]
      wait: 120
      note: "Look at the Cluster tab: exactly one `spread` Pod in each node."
    - do: "Check it in the terminal: three Pods, three different names in the `NODE` column."
      command: kubectl get pods -l app=spread -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o[= ]?wide|--output[= ]wide)'
    - do: "Ask for a fourth replica. There are only three nodes."
      command: kubectl scale deployment spread --replicas=4
      expect:
        test: |
          [ "$(kubectl get pods -l app=spread --field-selector=status.phase=Pending --no-headers 2>/dev/null | wc -l)" -eq 1 ]
          [ "$(kubectl get pods -l app=spread --field-selector=status.phase=Running --no-headers 2>/dev/null | wc -l)" -eq 3 ]
      wait: 90
      note: "The fourth Pod waits in the tray. Three keep running: the rule never touches Pods that already run."
    - do: "Read why. This lists the scheduler's refusals in the namespace: `--field-selector` keeps only the events whose reason is `FailedScheduling`."
      command: kubectl get events --field-selector reason=FailedScheduling
      expect:
        cmd: '^(kubectl|k) get (events?|ev)\b.*FailedScheduling'
      note: "`0/3 nodes are available: 3 node(s) didn't match pod anti-affinity rules.` Every node already holds a Pod that the new one must avoid."
    - do: "The soft version: the same rule as a **preference**. Four replicas this time."
      file:
        path: sched/soft.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: soft
          spec:
            replicas: 4
            selector:
              matchLabels:
                app: soft
            template:
              metadata:
                labels:
                  app: soft
              spec:
                affinity:
                  podAntiAffinity:
                    preferredDuringSchedulingIgnoredDuringExecution:
                      - weight: 100
                        podAffinityTerm:
                          labelSelector:
                            matchLabels:
                              app: soft
                          topologyKey: kubernetes.io/hostname
                containers:
                  - name: web
                    image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/soft.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/soft.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: soft
        spec:
          replicas: 4
          selector:
            matchLabels:
              app: soft
          template:
            metadata:
              labels:
                app: soft
            spec:
              affinity:
                podAntiAffinity:
                  preferredDuringSchedulingIgnoredDuringExecution:
                    - weight: 100
                      podAffinityTerm:
                        labelSelector:
                          matchLabels:
                            app: soft
                        topologyKey: kubernetes.io/hostname
              containers:
                - name: web
                  image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/soft.yaml
      expect:
        test: |
          [ "$(kubectl get deploy soft -o jsonpath='{.status.readyReplicas}')" = 4 ]
          [ "$(kubectl get pods -l app=soft -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort -u | grep -c .)" = 3 ]
      wait: 120
      note: "All four run. Three nodes are used, and one of them holds two `soft` Pods: the scheduler spread them as far as it could, then gave way."
    - do: "Your turn. Scale `soft` to 6 replicas and look at how they are divided over the nodes. Then clean up: delete both Deployments, `soft` and `spread`."
      solution: |
        kubectl scale deployment soft --replicas=6
        kubectl rollout status deployment soft --timeout=120s
        kubectl get pods -l app=soft -o wide
        kubectl delete deployment soft spread
      expect:
        cmd: '^(kubectl|k) scale\b.*\bsoft\b'
        test: |
          ! kubectl get deployment soft >/dev/null 2>&1
          ! kubectl get deployment spread >/dev/null 2>&1
      wait: 90
      note: "With six replicas you saw two on each node: the preference spreads the Pods as evenly as it can. The fourth `spread` Pod would have waited forever."
---
Three replicas protect you only if they do not die together. If all three run on one node and that node fails, your app is down, replicas or not. The scheduler's default scoring already tries to spread the Pods of one app, but that is only a preference. Sometimes you want a guarantee. Sometimes you want the opposite: two Pods close together.

## Rules about other Pods

Node affinity (lesson 2) looks at the labels of **nodes**. The next two rules look at the labels of the **Pods that already run** on a node:

- **Pod affinity:** "place me where a Pod with this label runs". Example: a cache on the same node as the app that uses it.
- **Pod anti-affinity:** "do not place me where a Pod with this label runs". Example: the replicas of one app on different nodes.

```yaml
spec:
  affinity:
    podAntiAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels:
              app: spread
          topologyKey: kubernetes.io/hostname
```

Read it aloud: "never schedule me in a place that already holds a Pod labelled `app=spread`". Put this in a Deployment whose own Pods carry that label, and no two replicas can share a place.

**`topologyKey`** defines what "a place" is. It is the name of a node label: nodes with the same value for it count as one place. `kubernetes.io/hostname` is different on every node, so a place is one node. In a cloud, `topology.kubernetes.io/zone` makes a place a whole zone (a data centre).

Both rules exist in the two strengths you know: `required…` (a filter) and `preferred…` (a score with a `weight`). For pod **affinity**, write `podAffinity` instead of `podAntiAffinity`; the rest is the same.

> **Analogy:** seating at a wedding. Anti-affinity: "not at the same table as my ex". Affinity: "at the table of my best friend". The `topologyKey` decides whether "same place" means the same table or the same room.

> **Careful:** a *required* anti-affinity with as many replicas as nodes leaves no free node. A fourth replica stays `Pending`. So does the extra Pod that a rolling update starts first (Level 3), which blocks the update. Use `preferred`, or keep fewer replicas than nodes.

## Topology spread constraints

Anti-affinity says "at most one per place". To say "spread evenly, whatever the number", there is a more direct field:

```yaml
spec:
  topologySpreadConstraints:
    - maxSkew: 1
      topologyKey: kubernetes.io/hostname
      whenUnsatisfiable: DoNotSchedule     # or ScheduleAnyway
      labelSelector:
        matchLabels:
          app: web
```

**`maxSkew`** is the largest allowed difference between the fullest and the emptiest place. With `maxSkew: 1`, five replicas on three nodes become 2, 2 and 1. `DoNotSchedule` makes it a filter; `ScheduleAnyway` makes it a preference.

---
title: "Node maintenance: cordon, drain and disruption budgets"
scene:
  title: Emptying a node without hurting the app
  grid: [24, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [7.5, 7]}
    - {id: n1, label: agent-0, at: [8.25, 7], size: [7.5, 7]}
    - {id: n2, label: agent-1, at: [16.5, 7], size: [7.5, 7]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 1], size: [5.5, 4]}
    - {id: dep, kind: deployment, label: shop, sub: replicas 3, at: [8.5, 1], size: [6, 4]}
    - {id: pdb, kind: policy, label: Budget, sub: 2 must stay, at: [17.5, 1], size: [6.5, 4], hidden: true}
    - {id: s0, kind: pod, label: shop, at: [1, 8.5], size: [5.5, 2], state: running}
    - {id: s1, kind: pod, label: shop, at: [9.25, 8.5], size: [5.5, 2], state: running}
    - {id: s2, kind: pod, label: shop, at: [17.5, 8.5], size: [5.5, 2], state: running}
    - {id: s3, kind: pod, label: shop, at: [9.25, 11], size: [5.5, 2], hidden: true}
  steps:
    - say: "Three replicas of `shop`, one on each node. `agent-1` needs a system update and must be restarted."
      do:
        - pulse: [s2]
    - say: "`kubectl cordon k3d-lab-agent-1` marks the node **unschedulable**. The filter now removes it for every new Pod. The Pod that runs there is not touched."
      do:
        - send: {from: you, to: s2, label: cordon, tone: amber}
        - set: {id: n2, label: agent-1 · cordoned, tone: amber}
    - say: "`kubectl drain` goes further: it **evicts** the Pods of the node. Each one gets its normal graceful shutdown."
      do:
        - send: {from: you, to: s2, label: evict, tone: red}
        - set: {id: s2, state: stopped}
    - say: "The Deployment sees 2 Pods instead of 3 and creates a replacement. The scheduler places it on a node that is still open."
      do:
        - hide: [s2]
        - send: {from: dep, to: s3, tone: blue}
        - show: [s3]
        - set: {id: s3, state: running}
    - say: "A **PodDisruptionBudget** makes this safe for bigger apps: it says how many Pods must stay available. An eviction that would break the budget is refused, and `drain` waits and tries again."
      do:
        - show: [pdb]
        - pulse: [pdb]
    - say: "The update is done: `kubectl uncordon k3d-lab-agent-1`. The node accepts Pods again. Nothing moves back by itself: the scheduler only places **new** Pods."
      do:
        - send: {from: you, to: n2, label: uncordon, tone: green}
        - set: {id: n2, label: agent-1, tone: slate}
lab:
  intro: "You will take `agent-1` out of service and bring it back, then see a disruption budget stop a drain of `agent-0`."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete poddisruptionbudget shop --ignore-not-found >/dev/null 2>&1
    kubectl delete deployment shop --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "The app to protect: three replicas of `shop`. The soft anti-affinity from lesson 3 puts one on each node, so every node has something to lose."
      file:
        path: sched/shop.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: shop
          spec:
            replicas: 3
            selector:
              matchLabels:
                app: shop
            template:
              metadata:
                labels:
                  app: shop
              spec:
                affinity:
                  podAntiAffinity:
                    preferredDuringSchedulingIgnoredDuringExecution:
                      - weight: 100
                        podAffinityTerm:
                          labelSelector:
                            matchLabels:
                              app: shop
                          topologyKey: kubernetes.io/hostname
                containers:
                  - name: web
                    image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/shop.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/shop.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: shop
        spec:
          replicas: 3
          selector:
            matchLabels:
              app: shop
          template:
            metadata:
              labels:
                app: shop
            spec:
              affinity:
                podAntiAffinity:
                  preferredDuringSchedulingIgnoredDuringExecution:
                    - weight: 100
                      podAffinityTerm:
                        labelSelector:
                          matchLabels:
                            app: shop
                        topologyKey: kubernetes.io/hostname
              containers:
                - name: web
                  image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/shop.yaml
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 120
    - do: "Close `k3d-lab-agent-1` for new Pods."
      command: kubectl cordon k3d-lab-agent-1
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-1 -o jsonpath='{.spec.unschedulable}')" = true ]
      note: "The node card says **cordoned**, and `kubectl get nodes` shows `Ready,SchedulingDisabled`. The `shop` Pod on it is still running: cordon moves nothing. The card also shows a new taint, `node.kubernetes.io/unschedulable:NoSchedule`: that is how cordon works inside."
    - do: "Empty the node. `--ignore-daemonsets` leaves the DaemonSet Pods where they are, `--delete-emptydir-data` accepts that evicted Pods lose their `emptyDir` scratch data. If drain complains about Pods that *declare no controller*, those are bare Pods left from earlier lessons: add `--force` to delete them too."
      command: kubectl drain k3d-lab-agent-1 --ignore-daemonsets --delete-emptydir-data
      solution: |
        kubectl drain k3d-lab-agent-1 --ignore-daemonsets --delete-emptydir-data --force
      expect:
        test: |
          [ -z "$(kubectl get pods -l app=shop --field-selector spec.nodeName=k3d-lab-agent-1 -o name)" ]
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 180
      note: "Read the output: one `evicting pod …` line per Pod. In the Cluster tab `agent-1` is empty, and `shop` has three Pods again, on the two other nodes."
    - do: "The maintenance is over. Open the node again."
      command: kubectl uncordon k3d-lab-agent-1
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-1 -o jsonpath='{.spec.unschedulable}')" != true ]
      note: "The node is open but stays empty. The scheduler never moves running Pods; only new Pods can land here."
    - do: "Now a budget, on purpose too strict: all 3 of the 3 `shop` Pods must stay available."
      file:
        path: sched/shop-pdb.yaml
        content: |
          apiVersion: policy/v1
          kind: PodDisruptionBudget
          metadata:
            name: shop
          spec:
            minAvailable: 3
            selector:
              matchLabels:
                app: shop
      command: kubectl apply -f ~/sched/shop-pdb.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/shop-pdb.yaml <<'EOF'
        apiVersion: policy/v1
        kind: PodDisruptionBudget
        metadata:
          name: shop
        spec:
          minAvailable: 3
          selector:
            matchLabels:
              app: shop
        EOF
        kubectl apply -f ~/sched/shop-pdb.yaml
      expect:
        test: |
          [ "$(kubectl get pdb shop -o jsonpath='{.spec.minAvailable}')" = 3 ]
          [ "$(kubectl get pdb shop -o jsonpath='{.status.disruptionsAllowed}')" = 0 ]
      wait: 60
      note: "`kubectl get pdb shop` shows `ALLOWED DISRUPTIONS 0`: not a single `shop` Pod may be evicted."
    - do: "Try to drain `k3d-lab-agent-0`. `--timeout=20s` makes drain give up after 20 seconds instead of trying forever."
      command: kubectl drain k3d-lab-agent-0 --ignore-daemonsets --delete-emptydir-data --timeout=20s
      solution: |
        kubectl drain k3d-lab-agent-0 --ignore-daemonsets --delete-emptydir-data --force --timeout=20s || true
      expect:
        cmd: '^(kubectl|k) drain\b.*\bk3d-lab-agent-0\b'
        anyExit: true
        test: |
          [ "$(kubectl get node k3d-lab-agent-0 -o jsonpath='{.spec.unschedulable}')" = true ]
          [ -n "$(kubectl get pods -l app=shop --field-selector spec.nodeName=k3d-lab-agent-0 -o name)" ]
      note: "`Cannot evict pod as it would violate the pod's disruption budget.` Drain retried every 5 seconds, then gave up. The node is cordoned, but its `shop` Pod is still there."
    - do: "Your turn. Make the drain possible, without deleting the budget: either lower `minAvailable` to 2 in `~/sched/shop-pdb.yaml` (use the **Files** button) and apply the file again, or scale `shop` to 4 replicas. Then drain `k3d-lab-agent-0` again until it succeeds, and uncordon the node. Finally clean up: delete the Deployment `shop` and its budget."
      solution: |
        sed -i 's/minAvailable: 3/minAvailable: 2/' ~/sched/shop-pdb.yaml
        kubectl apply -f ~/sched/shop-pdb.yaml
        kubectl get pdb shop
        kubectl drain k3d-lab-agent-0 --ignore-daemonsets --delete-emptydir-data --force --timeout=180s
        kubectl uncordon k3d-lab-agent-0
        kubectl delete -f ~/sched/shop.yaml -f ~/sched/shop-pdb.yaml
      expect:
        cmd: '^(kubectl|k) drain\b.*\bk3d-lab-agent-0\b'
        test: |
          [ "$(kubectl get node k3d-lab-agent-0 -o jsonpath='{.spec.unschedulable}')" != true ]
          ! kubectl get deployment shop >/dev/null 2>&1
          ! kubectl get poddisruptionbudget shop >/dev/null 2>&1
      wait: 90
      note: "With room for one disruption, drain could evict the Pod, and the app never had fewer ready Pods than the budget asks for. All three nodes are open again."
---
Nodes need care: a system update, a new Kubernetes version, a failing disk. You could simply switch a node off. The Deployments would recreate their Pods elsewhere, but every Pod on the node would die at the same moment, without warning. Kubernetes has a polite procedure instead.

## cordon, drain, uncordon

```bash
kubectl cordon k3d-lab-agent-1       # 1. no new Pods here
kubectl drain k3d-lab-agent-1 --ignore-daemonsets --delete-emptydir-data   # 2. move the Pods away
# … do the maintenance …
kubectl uncordon k3d-lab-agent-1     # 3. open the node again
```

- **`cordon`** marks the node unschedulable: the filter removes it for every new Pod. Running Pods are not touched. `kubectl get nodes` shows `Ready,SchedulingDisabled`.
- **`drain`** cordons the node, then **evicts** its Pods. Each Pod gets its normal graceful shutdown (Level 8), its controller creates a replacement, and the scheduler places that one on another node.
- **`uncordon`** opens the node again.

> **Analogy:** a shop at closing time. Cordon: lock the entrance, the customers inside go on shopping. Drain: also ask everyone inside to leave.

`drain` stops before it destroys something silently, and names the option that accepts the loss:

| Option | You accept that… |
| --- | --- |
| `--ignore-daemonsets` | DaemonSet Pods stay on the node (they would be recreated there at once) |
| `--delete-emptydir-data` | evicted Pods lose their `emptyDir` scratch data (Level 6) |
| `--force` | bare Pods are deleted for good: no controller recreates them |

Drain one node at a time, and always finish with `uncordon`.

## PodDisruptionBudget

A drain is a *voluntary* disruption: you chose it. So an app may set a limit. A **PodDisruptionBudget** (PDB) says how many Pods of an app must stay available:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: shop
spec:
  minAvailable: 2          # or: maxUnavailable: 1
  selector:
    matchLabels:
      app: shop
```

`drain` does not delete Pods; it asks the API server to **evict** them. An eviction that would break a budget is refused, and `drain` tries again every 5 seconds, until the replacement of the previous Pod is ready. The node empties slowly instead of taking the app down.

> **Careful:** a budget that allows nothing, such as `minAvailable: 3` for three replicas, blocks every drain forever. `kubectl get pdb` shows it as `ALLOWED DISRUPTIONS 0`.

> **Remember:** a budget limits evictions only. It cannot stop a node from crashing, and `kubectl delete pod` ignores it.

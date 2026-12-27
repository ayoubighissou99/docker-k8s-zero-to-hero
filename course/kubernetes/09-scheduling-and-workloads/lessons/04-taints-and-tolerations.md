---
title: Taints and tolerations
scene:
  title: A node that refuses Pods
  grid: [24, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [7.5, 7]}
    - {id: n1, label: agent-0, at: [8.25, 7], size: [7.5, 7]}
    - {id: n2, label: agent-1, at: [16.5, 7], size: [7.5, 7]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 1], size: [5.5, 4]}
    - {id: plain, kind: pod, label: plain Pod, sub: no toleration, at: [8, 1], size: [6.5, 4], hidden: true}
    - {id: batch, kind: pod, label: batch Pod, sub: has a toleration, tone: purple, at: [16.5, 1], size: [7, 4], hidden: true}
    - {id: taint, kind: lock, label: dedicated, sub: NoSchedule, at: [17.5, 8.5], size: [5.5, 2], hidden: true}
    - {id: p0, kind: pod, label: plain, at: [1, 8.5], size: [5.5, 2], hidden: true}
    - {id: b1, kind: pod, label: batch, tone: purple, at: [9.25, 8.5], size: [5.5, 2], hidden: true}
    - {id: b2, kind: pod, label: batch, tone: purple, at: [17.5, 11], size: [5.5, 2], hidden: true}
  steps:
    - say: "`agent-1` is an expensive machine that you want to keep for batch work. Put a **taint** on it: `kubectl taint nodes k3d-lab-agent-1 dedicated=batch:NoSchedule`."
      do:
        - send: {from: you, to: taint, label: taint, tone: red}
        - show: [taint]
        - set: {id: n2, tone: red}
    - say: "An ordinary Pod arrives. It has no toleration, so the filter removes `agent-1`. The Pod lands on one of the other nodes."
      do:
        - show: [plain]
        - send: {from: plain, to: taint, label: refused, tone: red}
        - send: {from: plain, to: p0, tone: blue}
        - show: [p0]
        - set: {id: p0, state: running}
    - say: "A Pod with a matching **toleration** passes the taint. But a toleration is only a pass, not a destination: the scheduler may still pick another node, as it does here."
      do:
        - show: [batch]
        - send: {from: batch, to: b1, tone: purple}
        - show: [b1]
        - set: {id: b1, state: running}
    - say: "To really reserve the node, also **label** it and give the batch Pods a `nodeSelector` for that label. Now `agent-1` is the only node that passes their filter."
      do:
        - hide: [b1]
        - send: {from: batch, to: b2, label: toleration + nodeSelector, tone: purple}
        - show: [b2]
        - set: {id: b2, state: running}
    - say: "Taint keeps the others out; label and selector keep yours in. Together they make a **dedicated node**."
      do:
        - focus: [n2, taint, b2, batch]
    - say: "`NoSchedule` only stops new Pods. The effect `NoExecute` is stronger: it also **evicts** Pods that already run on the node and do not tolerate the taint."
      do:
        - set: {id: taint, sub: NoExecute}
        - pulse: [taint]
lab:
  intro: "You will reserve `agent-1` for batch work, then empty `agent-0` with a stronger taint. The **Cluster** tab shows every taint on its node."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete deployment plain batch --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "Taint `k3d-lab-agent-1`. The taint has the key `dedicated`, the value `batch` and the effect `NoSchedule`."
      predict:
        question: "Pods are already running on this node. What does a `NoSchedule` taint do to them?"
        options:
          - text: "They are evicted at once"
          - text: "Nothing: the taint only keeps new Pods away"
            correct: true
      command: kubectl taint nodes k3d-lab-agent-1 dedicated=batch:NoSchedule
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-1 -o jsonpath='{.spec.taints[?(@.key=="dedicated")].effect}')" = NoSchedule ]
      note: "The node card shows `taint dedicated=batch:NoSchedule`. Pods that were already on the node are still there: `NoSchedule` only concerns new Pods."
    - do: "Create an ordinary Deployment with four replicas and see where they go."
      command: kubectl create deployment plain --image=nginx:1.27-alpine --replicas=4
      expect:
        test: |
          [ "$(kubectl get deploy plain -o jsonpath='{.status.readyReplicas}')" = 4 ]
          [ -z "$(kubectl get pods -l app=plain --field-selector spec.nodeName=k3d-lab-agent-1 -o name)" ]
      wait: 120
      note: "Four Pods, none of them on `agent-1`. They have no toleration, so the filter removed that node."
    - do: "Half of a dedicated node is done: others stay out. For the other half, label the node so that batch Pods can ask for it."
      command: kubectl label node k3d-lab-agent-1 dedicated=batch
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-1 -o jsonpath='{.metadata.labels.dedicated}')" = batch ]
      note: "The taint and the label use the same words here, which is a common habit, but they are two separate things."
    - do: "The batch Deployment: a **toleration** to get past the taint, and a **nodeSelector** to go nowhere else."
      file:
        path: sched/batch.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: batch
          spec:
            replicas: 2
            selector:
              matchLabels:
                app: batch
            template:
              metadata:
                labels:
                  app: batch
              spec:
                nodeSelector:
                  dedicated: batch
                tolerations:
                  - key: dedicated
                    operator: Equal
                    value: batch
                    effect: NoSchedule
                containers:
                  - name: worker
                    image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/batch.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/batch.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: batch
        spec:
          replicas: 2
          selector:
            matchLabels:
              app: batch
          template:
            metadata:
              labels:
                app: batch
            spec:
              nodeSelector:
                dedicated: batch
              tolerations:
                - key: dedicated
                  operator: Equal
                  value: batch
                  effect: NoSchedule
              containers:
                - name: worker
                  image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/batch.yaml
      expect:
        test: |
          [ "$(kubectl get deploy batch -o jsonpath='{.status.readyReplicas}')" = 2 ]
          [ "$(kubectl get pods -l app=batch --field-selector spec.nodeName=k3d-lab-agent-1 --no-headers | wc -l)" -eq 2 ]
      wait: 120
      note: "Both `batch` Pods are on `agent-1`, and nothing else of yours is. That is a dedicated node."
    - do: "Now the strongest effect. Taint `k3d-lab-agent-0` with `NoExecute` and watch its Pods in the Cluster tab."
      command: kubectl taint nodes k3d-lab-agent-0 maintenance=true:NoExecute
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-0 -o jsonpath='{.spec.taints[?(@.key=="maintenance")].effect}')" = NoExecute ]
          [ -z "$(kubectl get pods -l app=plain --field-selector spec.nodeName=k3d-lab-agent-0 -o name)" ]
          [ "$(kubectl get deploy plain -o jsonpath='{.status.readyReplicas}')" = 4 ]
      wait: 120
      note: "Every Pod without a toleration was evicted from `agent-0` at once. The Deployment replaced its Pods, and the only node still open to them is `server-0`."
    - do: "Your turn. Put the cluster back in order: remove the taint `maintenance` from `k3d-lab-agent-0`, remove the taint `dedicated` and the label `dedicated` from `k3d-lab-agent-1`, and delete the Deployments `plain` and `batch`."
      solution: |
        kubectl taint nodes k3d-lab-agent-0 maintenance-
        kubectl taint nodes k3d-lab-agent-1 dedicated-
        kubectl label node k3d-lab-agent-1 dedicated-
        kubectl delete deployment plain batch
      expect:
        test: |
          [ "$(kubectl get nodes -o json | jq '[.items[].spec.taints[]? | select(.key == "maintenance" or .key == "dedicated")] | length')" = 0 ]
          [ -z "$(kubectl get nodes -l dedicated -o name)" ]
          ! kubectl get deployment plain >/dev/null 2>&1
          ! kubectl get deployment batch >/dev/null 2>&1
      wait: 90
      note: "No taints left on the node cards. A forgotten taint is a classic cause of `Pending` Pods weeks later, so always remove the ones you add for a test."
---
Labels and affinity let a Pod **choose** its nodes. Sometimes you need the reverse: a node that **refuses** Pods. A node with expensive graphics cards should not fill up with ordinary web servers. A node with a problem should receive nothing new. The mark that keeps Pods away is a **taint**. The pass that lets a Pod in anyway is a **toleration**.

## A taint pushes Pods away

A **taint** is a mark on a node that keeps Pods out. It has a key, a value and an **effect**:

```bash
kubectl taint nodes k3d-lab-agent-1 dedicated=batch:NoSchedule   # add
kubectl describe node k3d-lab-agent-1 | grep Taints              # look
kubectl taint nodes k3d-lab-agent-1 dedicated-                   # remove: the key, then a minus sign
```

| Effect | New Pods | Pods already running there |
| --- | --- | --- |
| `NoSchedule` | Refused (a filter) | Stay |
| `PreferNoSchedule` | Avoided when another node is possible (a score) | Stay |
| `NoExecute` | Refused | **Evicted**: shut down and removed from the node |

## A toleration is a pass

A Pod gets past a taint only if it carries a matching **toleration**:

```yaml
spec:
  tolerations:
    - key: dedicated
      operator: Equal      # or Exists: any value of this key
      value: batch
      effect: NoSchedule
```

> **Analogy:** a taint is a "staff only" sign on a door. A toleration is a staff badge. The badge lets you through the door. It does not make you walk through it.

That last sentence is the classic mistake. A toleration only **allows** a node. A Pod with the badge can still be placed on any other node.

## Dedicating a node

To reserve a node for one kind of Pod you therefore need two pairs:

1. a **taint** on the node and a **toleration** in your Pods: this keeps everyone else out;
2. a **label** on the node and a **`nodeSelector`** in your Pods: this keeps your Pods in.

Press **play** on the right to see why one pair is not enough.

> **Good to know:** Kubernetes uses taints itself. A node that stops answering gets the taint `node.kubernetes.io/unreachable:NoExecute`. Every Pod automatically carries a toleration for it that lasts 300 seconds (`tolerationSeconds`), which is why Pods on a dead node are replaced after about five minutes. Many clusters also taint their control-plane node so that only system Pods run there. This lab does not: your Pods run on `server-0` too.

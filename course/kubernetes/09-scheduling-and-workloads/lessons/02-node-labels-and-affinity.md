---
title: Node labels, nodeSelector and node affinity
scene:
  title: A label on the node, a rule in the Pod
  grid: [24, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [7.5, 7]}
    - {id: n1, label: agent-0, at: [8.25, 7], size: [7.5, 7]}
    - {id: n2, label: agent-1, at: [16.5, 7], size: [7.5, 7]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 1], size: [5.5, 4]}
    - {id: fast, kind: pod, label: fast, sub: must have disk=ssd, at: [9, 1], size: [6, 4], hidden: true}
    - {id: picky, kind: pod, label: picky, sub: must have disk=nvme, at: [17, 1], size: [6.5, 4], hidden: true}
    - {id: l1, kind: box, tone: teal, label: disk=ssd, at: [9.25, 8.5], size: [5.5, 2], hidden: true}
    - {id: l2, kind: box, tone: teal, label: disk=nvme, at: [17.5, 8.5], size: [5.5, 2], hidden: true}
    - {id: p1, kind: pod, label: fast, at: [9.25, 11], size: [5.5, 2], hidden: true}
    - {id: p2, kind: pod, label: picky, at: [17.5, 11], size: [5.5, 2], hidden: true}
  steps:
    - say: "Three nodes. To the scheduler they look alike, so a Pod may land on any of them. But you know that `agent-0` has a fast SSD disk."
    - say: "Tell the cluster what you know: `kubectl label node k3d-lab-agent-0 disk=ssd`. A **label** is only a sticker. By itself it changes nothing."
      do:
        - send: {from: you, to: l1, label: disk=ssd, tone: teal}
        - show: [l1]
    - say: "A Pod arrives with `nodeSelector: {disk: ssd}`. The filter removes every node without that label. Only `agent-0` is left, so the Pod is bound there."
      do:
        - show: [fast]
        - send: {from: fast, to: l1, label: match, tone: green}
        - show: [p1]
        - set: {id: p1, state: running}
        - set: {id: fast, state: running}
    - say: "A second Pod **requires** `disk=nvme`. No node has that label: all three are filtered out. The Pod stays `Pending`."
      do:
        - show: [picky]
        - set: {id: picky, state: pending}
        - pulse: [picky]
    - say: "The scheduler keeps trying. Label `agent-1` with `disk=nvme`, and a moment later the waiting Pod is bound to it. You did not touch the Pod."
      do:
        - send: {from: you, to: l2, label: disk=nvme, tone: teal}
        - show: [l2]
        - send: {from: picky, to: l2, label: match, tone: green}
        - show: [p2]
        - set: {id: p2, state: running}
        - set: {id: picky, state: running}
    - say: "Remove a label later and nothing happens to Pods that already run: the rule is checked only at scheduling time. That is the meaning of `IgnoredDuringExecution`."
      do:
        - hide: [l1]
        - pulse: [p1]
lab:
  intro: "You will label two nodes and steer three Pods with them. Keep the **Cluster** tab open: it shows the labels you add on each node."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete pod fast picky easy --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "Put the label `disk=ssd` on the node `k3d-lab-agent-0`."
      command: kubectl label node k3d-lab-agent-0 disk=ssd
      expect:
        test: |
          [ "$(kubectl get node k3d-lab-agent-0 -o jsonpath='{.metadata.labels.disk}')" = ssd ]
      note: "The node card in the Cluster tab now carries `disk=ssd`. In the terminal, `kubectl get nodes -L disk` shows the label as a column."
    - do: "A Pod that may only run on a node labelled `disk=ssd`. Create the file, then apply it."
      file:
        path: sched/fast.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: fast
          spec:
            nodeSelector:
              disk: ssd
            containers:
              - name: app
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/fast.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/fast.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: fast
        spec:
          nodeSelector:
            disk: ssd
          containers:
            - name: app
              image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/fast.yaml
      expect:
        test: |
          [ "$(kubectl get pod fast -o jsonpath='{.spec.nodeName}')" = k3d-lab-agent-0 ]
          [ "$(kubectl get pod fast -o jsonpath='{.status.phase}')" = Running ]
      wait: 120
      note: "`fast` is on `agent-0`. It had no other choice: the filter removed the two nodes without the label."
    - do: "Now the long form. This Pod **requires** a node whose `disk` label is `nvme`. No node has it yet."
      file:
        path: sched/picky.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: picky
          spec:
            affinity:
              nodeAffinity:
                requiredDuringSchedulingIgnoredDuringExecution:
                  nodeSelectorTerms:
                    - matchExpressions:
                        - key: disk
                          operator: In
                          values: [nvme]
            containers:
              - name: app
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/picky.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/picky.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: picky
        spec:
          affinity:
            nodeAffinity:
              requiredDuringSchedulingIgnoredDuringExecution:
                nodeSelectorTerms:
                  - matchExpressions:
                      - key: disk
                        operator: In
                        values: [nvme]
          containers:
            - name: app
              image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/picky.yaml
      expect:
        test: |
          [ "$(kubectl get pod picky -o jsonpath='{.status.conditions[?(@.type=="PodScheduled")].reason}')" = Unschedulable ]
      wait: 60
      note: "`picky` sits in the **Waiting for a node** tray."
    - do: "Ask the scheduler why."
      command: kubectl describe pod picky
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)\b.*\bpicky\b'
      note: "`0/3 nodes are available: 3 node(s) didn't match Pod's node affinity/selector.` The same sentence appears for `nodeSelector` and for required node affinity: both are the same filter."
    - do: "The same wish, but only as a **preference**: `preferred…` with a `weight`."
      file:
        path: sched/easy.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: easy
          spec:
            affinity:
              nodeAffinity:
                preferredDuringSchedulingIgnoredDuringExecution:
                  - weight: 100
                    preference:
                      matchExpressions:
                        - key: disk
                          operator: In
                          values: [nvme]
            containers:
              - name: app
                image: nginx:1.27-alpine
      command: kubectl apply -f ~/sched/easy.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/easy.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: easy
        spec:
          affinity:
            nodeAffinity:
              preferredDuringSchedulingIgnoredDuringExecution:
                - weight: 100
                  preference:
                    matchExpressions:
                      - key: disk
                        operator: In
                        values: [nvme]
          containers:
            - name: app
              image: nginx:1.27-alpine
        EOF
        kubectl apply -f ~/sched/easy.yaml
      expect:
        test: |
          [ "$(kubectl get pod easy -o jsonpath='{.status.phase}')" = Running ]
      wait: 120
      note: "`easy` runs, although no node is labelled `disk=nvme`. A preference only adds points; when no node can earn them, the Pod simply runs elsewhere."
    - do: "Give `picky` what it requires: label `k3d-lab-agent-1` with `disk=nvme`. Watch the tray while you do it."
      command: kubectl label node k3d-lab-agent-1 disk=nvme
      expect:
        test: |
          [ "$(kubectl get pod picky -o jsonpath='{.spec.nodeName}')" = k3d-lab-agent-1 ]
          [ "$(kubectl get pod picky -o jsonpath='{.status.phase}')" = Running ]
      wait: 120
      note: "You did not touch the Pod. The scheduler tried again as soon as a node changed, and this time one node passed the filter."
    - do: "Your turn. Remove the label `disk` from both agent nodes and look at the Pods: do `fast` and `picky` keep running? Then delete the three Pods `fast`, `picky` and `easy`."
      solution: |
        kubectl label node k3d-lab-agent-0 disk-
        kubectl label node k3d-lab-agent-1 disk-
        kubectl get pods fast picky easy -o wide
        kubectl delete pod fast picky easy
      expect:
        test: |
          [ -z "$(kubectl get nodes -l disk -o name)" ]
          ! kubectl get pod fast >/dev/null 2>&1
          ! kubectl get pod picky >/dev/null 2>&1
          ! kubectl get pod easy >/dev/null 2>&1
      wait: 90
      note: "Both Pods kept running after their label was gone: `IgnoredDuringExecution`. The rule is checked once, when the Pod is scheduled."
---
The scheduler chooses well as long as all nodes are the same. Often they are not: one has a fast SSD disk, one has a graphics card, one stands in another building. You need a way to say "this Pod belongs on *that kind* of node".

## Label the node, select it in the Pod

Nodes are objects in the API, so they have **labels** (`key=value` pairs, like the Pod labels of Level 2). Kubernetes sets a few itself, such as `kubernetes.io/hostname`. You add your own:

```bash
kubectl label node k3d-lab-agent-0 disk=ssd    # add a label
kubectl get nodes -L disk                      # show it as a column
kubectl label node k3d-lab-agent-0 disk-       # remove it: the key, then a minus sign
```

The simplest rule a Pod can carry is **`nodeSelector`**: a list of labels that the node must have.

```yaml
spec:
  nodeSelector:
    disk: ssd
```

It is a filter. Nodes without `disk=ssd` are removed. If no node has the label, the Pod stays `Pending`.

> **Analogy:** a label is a sign on a meeting room door: "has a projector". A `nodeSelector` is a booking that says "only a room with a projector".

## Node affinity: the same idea, more precise

`nodeSelector` can only say "must have exactly these labels". **Node affinity** says more, and comes in two strengths:

| Field | What it is | If no node matches |
| --- | --- | --- |
| `requiredDuringScheduling…` | A filter: the node **must** match | The Pod stays `Pending` |
| `preferredDuringScheduling…` | A score: a matching node gets extra points | The Pod runs elsewhere |

```yaml
spec:
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - key: disk
                operator: In        # also NotIn, Exists, DoesNotExist
                values: [ssd, nvme]
```

A preference has the same `matchExpressions`, plus a **`weight`** from 1 to 100: the higher the weight, the more points a matching node earns. You will write one in the lab.

Both long names end in **`IgnoredDuringExecution`**. The rule is checked when the Pod is scheduled, and never again. Remove the label later, and a Pod that already runs stays where it is.

> **Common mistake:** a selector with a label that no node has, often a typing error (`disk=sdd`). The Pod is accepted and then waits forever. `kubectl get nodes -L disk` shows at once whether any node qualifies.

Use `nodeSelector` for simple cases. Use affinity for "one of several values", "must not have", or a wish instead of a rule.

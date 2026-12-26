---
title: "DaemonSets: one Pod on every node"
scene:
  title: A Deployment counts Pods, a DaemonSet counts nodes
  grid: [30, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [6.75, 7]}
    - {id: n1, label: agent-0, at: [7.75, 7], size: [6.75, 7]}
    - {id: n2, label: agent-1, at: [15.5, 7], size: [6.75, 7]}
    - {id: n3, label: new node, at: [23.25, 7], size: [6.75, 7], tone: green, hidden: true}
  nodes:
    - {id: dep, kind: deployment, label: Deployment, sub: replicas 3, at: [1, 1], size: [8, 4]}
    - {id: ds, kind: daemonset, label: DaemonSet, sub: one per node, at: [11, 1], size: [8, 4], hidden: true}
    - {id: lock, kind: lock, label: taint, at: [21, 1], size: [8, 4], hidden: true}
    - {id: w1, kind: pod, label: web, at: [1, 8.5], size: [4.75, 2], hidden: true}
    - {id: w2, kind: pod, label: web, at: [8.75, 8.5], size: [4.75, 2], hidden: true}
    - {id: w3, kind: pod, label: web, at: [8.75, 11], size: [4.75, 2], hidden: true}
    - {id: a0, kind: pod, label: agent, tone: teal, at: [1, 11], size: [4.75, 2], hidden: true}
    - {id: a1, kind: pod, label: agent, tone: teal, at: [8.75, 8.5], size: [4.75, 2], hidden: true}
    - {id: a2, kind: pod, label: agent, tone: teal, at: [16.5, 8.5], size: [4.75, 2], hidden: true}
    - {id: a3, kind: pod, label: agent, tone: teal, at: [24.25, 8.5], size: [4.75, 2], hidden: true}
  steps:
    - say: "A **Deployment** promises a number of Pods. Where they run is the scheduler's business: here `agent-0` got two and `agent-1` got none. Fine for a web app, useless for a program that must watch *every* node."
      do:
        - show: [w1, w2, w3]
        - set: {id: w1, state: running}
        - set: {id: w2, state: running}
        - set: {id: w3, state: running}
    - say: "A **DaemonSet** has no `replicas` field. Its controller looks at the list of nodes and creates exactly one Pod for each of them."
      do:
        - hide: [w1, w2, w3, dep]
        - show: [ds]
        - send: {from: ds, to: a0, tone: teal}
        - send: {from: ds, to: a1, tone: teal}
        - send: {from: ds, to: a2, tone: teal}
        - show: [a0, a1, a2]
        - set: {id: a0, state: running}
        - set: {id: a1, state: running}
        - set: {id: a2, state: running}
    - say: "Delete one of the Pods and the controller creates a new one **on the same node**: that node is the one that is missing its copy."
      do:
        - hide: [a1]
        - send: {from: ds, to: a1, label: replace, tone: teal}
        - show: [a1]
        - set: {id: a1, state: running}
    - say: "A new node joins the cluster. Nobody edits the DaemonSet: the controller sees a node without a copy and adds one."
      do:
        - show: [n3]
        - send: {from: ds, to: a3, label: one more, tone: teal}
        - show: [a3]
        - set: {id: a3, state: running}
    - say: "The scheduling rules still apply. Put a `NoExecute` **taint** on `agent-1`: its copy is evicted and not replaced, unless the Pod template has a toleration. A `nodeSelector` in the template limits the copies in the same way."
      do:
        - show: [lock]
        - set: {id: n2, tone: red}
        - send: {from: lock, to: a2, label: taint, tone: red}
        - hide: [a2]
lab:
  intro: "You will run a small agent on every node, then limit it to the nodes that carry a label."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete daemonset node-agent --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "A DaemonSet that runs a tiny agent. Compare it with a Deployment: another `kind`, and no `replicas`. The agent learns the name of its node through the Downward API (Level 5)."
      file:
        path: sched/node-agent.yaml
        content: |
          apiVersion: apps/v1
          kind: DaemonSet
          metadata:
            name: node-agent
          spec:
            selector:
              matchLabels:
                app: node-agent
            template:
              metadata:
                labels:
                  app: node-agent
              spec:
                terminationGracePeriodSeconds: 2
                containers:
                  - name: agent
                    image: busybox:1.36
                    command: ["sh", "-c", "echo watching node $NODE_NAME; sleep 3600"]
                    env:
                      - name: NODE_NAME
                        valueFrom:
                          fieldRef:
                            fieldPath: spec.nodeName
      command: kubectl apply -f ~/sched/node-agent.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/node-agent.yaml <<'EOF'
        apiVersion: apps/v1
        kind: DaemonSet
        metadata:
          name: node-agent
        spec:
          selector:
            matchLabels:
              app: node-agent
          template:
            metadata:
              labels:
                app: node-agent
            spec:
              terminationGracePeriodSeconds: 2
              containers:
                - name: agent
                  image: busybox:1.36
                  command: ["sh", "-c", "echo watching node $NODE_NAME; sleep 3600"]
                  env:
                    - name: NODE_NAME
                      valueFrom:
                        fieldRef:
                          fieldPath: spec.nodeName
        EOF
        kubectl apply -f ~/sched/node-agent.yaml
      expect:
        test: |
          [ "$(kubectl get ds node-agent -o jsonpath='{.status.desiredNumberScheduled}')" = 3 ]
          [ "$(kubectl get ds node-agent -o jsonpath='{.status.numberReady}')" = 3 ]
      wait: 120
      note: "The Cluster tab shows a `node-agent` Pod in each of the three nodes, and a DaemonSet card with `3/3`."
    - do: "Look at the DaemonSet. `ds` is the short name."
      command: kubectl get ds node-agent
      expect:
        cmd: '^(kubectl|k) get (ds|daemonsets?)(\.apps)?\b'
      note: "`DESIRED 3`: you never wrote that number. It is the number of nodes that should run a copy."
    - do: "Each copy knows where it is. Read the logs of all three at once: `-l` selects the Pods by label and `--prefix` puts the Pod name in front of every line."
      command: kubectl logs -l app=node-agent --prefix
      expect:
        cmd: '^(kubectl|k) logs\b.*(-l ?|--selector[= ])app=node-agent'
      note: "Three lines, three different nodes."
    - do: "Delete the copy that runs on `k3d-lab-agent-0`. The field selector picks the Pod by its node."
      command: kubectl delete pod -l app=node-agent --field-selector spec.nodeName=k3d-lab-agent-0
      expect:
        cmd: '^(kubectl|k) delete (pods?|po)\b'
        test: |
          [ "$(kubectl get ds node-agent -o jsonpath='{.status.numberReady}')" = 3 ]
          [ "$(kubectl get pods -l app=node-agent --field-selector spec.nodeName=k3d-lab-agent-0,status.phase=Running --no-headers | wc -l)" -eq 1 ]
      wait: 90
      note: "A new Pod appeared on the very same node. The DaemonSet controller does not ask the scheduler to choose: it knows which node is missing its copy."
    - do: "Now limit the agent to nodes with an SSD. This is the same file with a `nodeSelector` added to the Pod template. Create it again and apply."
      file:
        path: sched/node-agent.yaml
        content: |
          apiVersion: apps/v1
          kind: DaemonSet
          metadata:
            name: node-agent
          spec:
            selector:
              matchLabels:
                app: node-agent
            template:
              metadata:
                labels:
                  app: node-agent
              spec:
                nodeSelector:
                  disk: ssd
                terminationGracePeriodSeconds: 2
                containers:
                  - name: agent
                    image: busybox:1.36
                    command: ["sh", "-c", "echo watching node $NODE_NAME; sleep 3600"]
                    env:
                      - name: NODE_NAME
                        valueFrom:
                          fieldRef:
                            fieldPath: spec.nodeName
      command: kubectl apply -f ~/sched/node-agent.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/node-agent.yaml <<'EOF'
        apiVersion: apps/v1
        kind: DaemonSet
        metadata:
          name: node-agent
        spec:
          selector:
            matchLabels:
              app: node-agent
          template:
            metadata:
              labels:
                app: node-agent
            spec:
              nodeSelector:
                disk: ssd
              terminationGracePeriodSeconds: 2
              containers:
                - name: agent
                  image: busybox:1.36
                  command: ["sh", "-c", "echo watching node $NODE_NAME; sleep 3600"]
                  env:
                    - name: NODE_NAME
                      valueFrom:
                        fieldRef:
                          fieldPath: spec.nodeName
        EOF
        kubectl apply -f ~/sched/node-agent.yaml
      expect:
        test: |
          [ "$(kubectl get ds node-agent -o jsonpath='{.spec.template.spec.nodeSelector.disk}')" = ssd ]
          [ "$(kubectl get ds node-agent -o jsonpath='{.status.desiredNumberScheduled}')" = 0 ]
          [ -z "$(kubectl get pods -l app=node-agent -o name)" ]
      wait: 90
      note: "All three copies are gone and `DESIRED` is 0: no node carries the label `disk=ssd`, so no node should run the agent."
    - do: "Give one node the label and watch the Cluster tab."
      command: kubectl label node k3d-lab-agent-0 disk=ssd
      expect:
        test: |
          [ "$(kubectl get pods -l app=node-agent --field-selector spec.nodeName=k3d-lab-agent-0,status.phase=Running --no-headers | wc -l)" -eq 1 ]
          [ "$(kubectl get ds node-agent -o jsonpath='{.status.desiredNumberScheduled}')" = 1 ]
      wait: 90
      note: "A copy started on `agent-0` within seconds. This is exactly what happens when a new node joins a real cluster."
    - do: "Your turn. Clean up: delete the DaemonSet `node-agent` and remove the label `disk` from the node."
      solution: |
        kubectl delete daemonset node-agent
        kubectl label node k3d-lab-agent-0 disk-
      expect:
        test: |
          ! kubectl get daemonset node-agent >/dev/null 2>&1
          [ -z "$(kubectl get nodes -l disk -o name)" ]
      wait: 90
      note: "Deleting a DaemonSet deletes its Pods on every node, like deleting a Deployment."
---
Some programs do not serve your users. They serve the **nodes**. A log collector must read the log files of every node. A monitoring agent must measure every node. A network plugin must set up networking on every node. For these you want exactly **one Pod on each node**, and one more as soon as a node joins the cluster.

A Deployment cannot promise that. It promises a *number* of Pods; where they run is the scheduler's choice.

## One Pod per node

A **DaemonSet** is a controller that keeps one copy of a Pod on every node. ("Daemon" is the Unix word for a program that runs in the background.)

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-agent
spec:
  selector:
    matchLabels:
      app: node-agent
  template:
    metadata:
      labels:
        app: node-agent
    spec:
      containers:
        - name: agent
          image: busybox:1.36
          command: ["sh", "-c", "echo watching this node; sleep 3600"]
```

It reads like a Deployment (Level 3), with two differences: the `kind`, and **no `replicas`**. The number of Pods is the number of nodes, as `kubectl get daemonset node-agent` shows (the short name is `ds`):

```text
NAME         DESIRED   CURRENT   READY   UP-TO-DATE   AVAILABLE   NODE SELECTOR   AGE
node-agent   3         3         3       3            3           <none>          20s
```

> **Analogy:** a Deployment is "hire three guards for the building". A DaemonSet is "one guard at every door". Add a door, and a guard appears there.

## Which nodes?

All of them, unless the rules of the last lessons say otherwise:

- a **`nodeSelector`** (or node affinity) in the Pod template limits the DaemonSet to the matching nodes. Label another node later and it gets its copy within seconds;
- a **taint** keeps the copy away, as for any Pod, unless the template has a toleration. Real node agents often tolerate everything: `tolerations: [{operator: Exists}]`.

One rule does not apply: DaemonSet Pods are placed even on a node that is closed for new Pods during maintenance (lesson 6). An agent belongs on its node.

What you know from Deployments still works: changing the template starts a rolling update, node after node, and `kubectl rollout status ds/node-agent` follows it. `kubectl scale` does not work: there is nothing to scale.

> **Good to know:** there is no `kubectl create daemonset`. Write the manifest, or generate a Deployment with `kubectl create deployment … --dry-run=client -o yaml` (Level 2), change the `kind`, and delete `replicas` and `strategy`.

Your cluster already runs DaemonSets of its own. See them with `kubectl get ds -A`.

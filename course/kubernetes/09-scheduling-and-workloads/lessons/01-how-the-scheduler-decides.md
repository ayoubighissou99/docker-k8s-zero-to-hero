---
title: How the scheduler picks a node
scene:
  title: One new Pod, three nodes, one decision
  grid: [24, 14]
  boxes:
    - {id: n0, label: server-0, at: [0, 7], size: [7.5, 7]}
    - {id: n1, label: agent-0, at: [8.25, 7], size: [7.5, 7]}
    - {id: n2, label: agent-1, at: [16.5, 7], size: [7.5, 7]}
  nodes:
    - {id: pod, kind: pod, label: new Pod, sub: no node yet, at: [0, 1], size: [6, 4], state: pending}
    - {id: sched, kind: scheduler, label: Scheduler, sub: control plane, at: [9, 1], size: [6, 4]}
    - {id: verdict, kind: note, label: "", at: [16, 1], size: [8, 4]}
    - {id: f0, kind: cpu, label: 0.2 CPU free, at: [1, 8.5], size: [5.5, 2]}
    - {id: f1, kind: cpu, label: 1 CPU free, at: [9.25, 8.5], size: [5.5, 2]}
    - {id: f2, kind: cpu, label: 3 CPU free, at: [17.5, 8.5], size: [5.5, 2]}
    - {id: placed, kind: pod, label: new Pod, at: [17.5, 11], size: [5.5, 2], hidden: true}
  links:
    - {from: pod, to: sched}
  steps:
    - say: "A Deployment has just created a Pod that requests half a CPU. It exists in the API server, but its `nodeName` is empty, so no kubelet starts it. Its status is `Pending`."
      do:
        - pulse: [pod]
    - say: "The **scheduler** watches for Pods without a node. It takes them one at a time."
      do:
        - send: {from: pod, to: sched, label: needs 0.5 CPU}
        - pulse: [sched]
    - say: "**Filter:** every node that *cannot* run the Pod is removed. `server-0` has only 0.2 CPU free, less than the request. It is out."
      do:
        - set: {id: n0, tone: red}
        - set: {id: f0, tone: red, state: off}
        - set: {id: verdict, label: "filter: 2 of 3 nodes can run it"}
    - say: "**Score:** the nodes that are left get points, for example for free room and for having few Pods of the same app. `agent-1` gets the most."
      do:
        - set: {id: f1, sub: 54 points}
        - set: {id: f2, sub: 81 points, tone: green}
        - pulse: [f2]
        - set: {id: verdict, label: "score: agent-1 wins"}
    - say: "**Bind:** the scheduler writes `agent-1` into the Pod's `nodeName`. Its work is done. The kubelet on `agent-1` sees its new Pod and starts the containers."
      do:
        - send: {from: sched, to: placed, label: nodeName = agent-1, tone: green}
        - show: [placed]
        - set: {id: placed, state: running}
        - set: {id: pod, sub: node agent-1, state: running}
    - say: "If the filter removes **every** node, nothing is bound. The Pod stays `Pending`, an event says which filter refused, and the scheduler tries again when the cluster changes."
      do:
        - set: {id: verdict, label: "0 of 3 nodes: stays Pending"}
        - pulse: [verdict]
lab:
  intro: "You will see where the scheduler put some Pods, then give it a Pod that fits nowhere and read its explanation."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete deployment spot --ignore-not-found >/dev/null 2>&1
    kubectl delete pod hungry --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "Create a Deployment with three replicas. You do not say where they must run: the scheduler decides."
      command: kubectl create deployment spot --image=nginx:1.27-alpine --replicas=3
      expect:
        test: |
          [ "$(kubectl get deploy spot -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 120
      note: "Open the **Cluster** tab on the right: each Pod is drawn inside the node the scheduler chose."
    - do: "Ask kubectl for the same information. `-o wide` adds a `NODE` column."
      command: kubectl get pods -l app=spot -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o[= ]?wide|--output[= ]wide)'
      note: "Nobody told these Pods where to go. The scheduler filtered, scored and bound each one, and by default it scores a node lower when it already runs a Pod of the same app."
    - do: "Now a Pod that cannot fit: it **requests** 1000 CPUs (requests: Level 8). Create the file, then apply it."
      file:
        path: sched/hungry.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: hungry
          spec:
            containers:
              - name: app
                image: nginx:1.27-alpine
                resources:
                  requests:
                    cpu: "1000"
      command: kubectl apply -f ~/sched/hungry.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/hungry.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: hungry
        spec:
          containers:
            - name: app
              image: nginx:1.27-alpine
              resources:
                requests:
                  cpu: "1000"
        EOF
        kubectl apply -f ~/sched/hungry.yaml
      expect:
        test: |
          [ "$(kubectl get pod hungry -o jsonpath='{.status.conditions[?(@.type=="PodScheduled")].reason}')" = Unschedulable ]
      wait: 60
      note: "The Cluster tab shows `hungry` in a new tray, **Waiting for a node**: it belongs to no node."
    - do: "Read the scheduler's explanation. It is in the **Events** at the bottom of the description."
      command: kubectl describe pod hungry
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)\b.*\bhungry\b'
      note: "`0/3 nodes are available: 3 Insufficient cpu.` Zero of three nodes passed the filter, and for all three the reason is the CPU request. Also look at the top: `Node: <none>`."
    - do: "Your turn. No node will ever have 1000 CPUs, so this Pod would wait forever. Delete the Pod `hungry`, and delete the Deployment `spot` too."
      solution: |
        kubectl delete pod hungry
        kubectl delete deployment spot
      expect:
        test: |
          ! kubectl get pod hungry >/dev/null 2>&1
          ! kubectl get deployment spot >/dev/null 2>&1
      wait: 60
      note: "The tray disappears with the Pod. A Pod that waits for a node costs nothing, but it also never starts by itself: something in the cluster, or in the Pod, has to change."
---
In Level 3 you asked for three replicas, and three Pods appeared on the nodes. Somebody chose a node for each of them. That somebody is the **scheduler**, one of the programs of the control plane (Level 1). In this level you learn to influence its choice. First, see how it chooses.

## Filter, score, bind

A new Pod has no node: its `nodeName` field is empty. The scheduler watches for such Pods and, for each one, does three things:

1. **Filter.** Remove every node that *cannot* run the Pod: too little free room for the Pod's requests (Level 8), a node closed for maintenance, a rule in the Pod that the node does not satisfy.
2. **Score.** Give points to the nodes that are left. A node gets more points when it has more free room, or fewer Pods of the same app.
3. **Bind.** Write the name of the best node into the Pod. The kubelet of that node then starts the containers.

"Free room" is counted on paper: the node's capacity minus the **requests** of the Pods already placed there. How busy the node really is at that moment does not matter.

Press **play** on the right to watch one Pod go through the three steps.

> **Analogy:** a waiter seating guests. He rules out the tables that are too small or reserved (filter), picks the nicest of the others (score) and leads the guests there (bind). The scheduler differs in one way: it never moves guests afterwards. A running Pod stays on its node until it is deleted.

The result is the `NODE` column of:

```bash
kubectl get pods -o wide
```

## When no node passes the filter

The Pod stays `Pending`, with `<none>` in the `NODE` column. Nothing crashed: the scheduler tries again each time the cluster changes. It also tells you why, in an event (a short message attached to the Pod, Level 2):

```bash
kubectl describe pod hungry
```

```text
Warning  FailedScheduling  default-scheduler  0/3 nodes are available: 3 Insufficient cpu. ...
```

Read it like this: **0 of 3** nodes passed the filter, and for **3** of them the reason is "not enough free CPU". When nodes fail for different reasons, each reason is listed with its own count.

| In the message | The filter that said no |
| --- | --- |
| `Insufficient cpu`, `Insufficient memory` | The requests do not fit in the node's free room |
| `didn't match Pod's node affinity/selector` | The Pod wants a node label that the node lacks (lesson 2) |
| `didn't match pod anti-affinity rules` | A Pod it must avoid is already there (lesson 3) |
| `had untolerated taint` | The node keeps Pods like this one out (lesson 4) |
| `were unschedulable` | The node is closed for maintenance (lesson 6) |

> **Key idea:** a Pod that is `Pending` without a node is not fixed by waiting, or by creating it again. Read its `FailedScheduling` event: it names the filter that refused.

> **Good to know:** a Pod can also be `Pending` *with* a node, for a few seconds, while its image downloads. `kubectl get pods` then shows `ContainerCreating`. Only a Pod without a node is waiting for the scheduler.

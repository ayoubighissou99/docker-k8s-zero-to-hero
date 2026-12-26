---
title: "Rules for a namespace: LimitRange and ResourceQuota"
scene:
  title: Two guards at the door of a namespace
  grid: [24, 14]
  boxes:
    - {id: ns, label: Namespace team-a, at: [13, 0], size: [11, 14]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 5], size: [5, 4]}
    - {id: api, kind: apiserver, label: API server, at: [6.5, 5], size: [5, 4]}
    - {id: lr, kind: policy, label: LimitRange, sub: "default: 50m CPU", at: [14.5, 1.5], size: [8, 3]}
    - {id: rq, kind: chart, label: ResourceQuota, sub: "CPU: 250m of 300m", at: [14.5, 5.5], size: [8, 3]}
    - {id: pod, kind: pod, label: Pod web, sub: "request: 50m", at: [14.5, 9.5], size: [8, 3], hidden: true}
  links:
    - {from: you, to: api}
    - {from: api, to: lr, dashed: true}
    - {from: api, to: rq, dashed: true}
  steps:
    - say: "You create a Pod in the namespace `team-a`. Its container has no requests and no limits."
      do:
        - send: {from: you, to: api, label: Pod web}
        - pulse: [api]
    - say: "Before saving the Pod, the API server applies the namespace's **LimitRange**: a container without numbers receives the default ones."
      do:
        - send: {from: api, to: lr, label: "defaults?"}
        - pulse: [lr]
    - say: "Next comes the **ResourceQuota**, the budget of the whole namespace. 250m of 300m are in use, and this Pod asks for 50m more. It still fits."
      do:
        - send: {from: api, to: rq, label: "+50m?"}
        - set: {id: rq, sub: "CPU: 300m of 300m", tone: amber}
    - say: "The Pod is saved, with the default numbers filled in, and the scheduler can place it."
      do:
        - show: [pod]
        - set: {id: pod, state: running}
    - say: "One more Pod would bring the total to 350m. The API server refuses it at once with `exceeded quota`. Nothing is created."
      do:
        - send: {from: you, to: api, label: Pod web2}
        - send: {from: api, to: rq, label: "+50m?"}
        - set: {id: rq, tone: red}
        - send: {from: api, to: you, label: Forbidden, tone: red}
    - say: "Without the LimitRange, even the first Pod would have been refused: when a quota counts CPU or memory, every Pod must state its own numbers."
      do:
        - focus: [lr, rq, ns]
lab:
  intro: "You will give a namespace a budget, hit it, and add defaults so that Pods without numbers are accepted."
  setup: |
    kubectl delete namespace team-a team-b --ignore-not-found >/dev/null 2>&1 || true
    rm -f ~/team-a.yaml ~/team-a-defaults.yaml
  steps:
    - do: "Create a namespace `team-a` with a budget: at most 4 Pods, which together may request 300m of CPU and 256Mi of memory."
      file:
        path: team-a.yaml
        content: |
          apiVersion: v1
          kind: Namespace
          metadata:
            name: team-a
          ---
          apiVersion: v1
          kind: ResourceQuota
          metadata:
            name: team-quota
            namespace: team-a
          spec:
            hard:
              pods: "4"
              requests.cpu: 300m
              requests.memory: 256Mi
      command: kubectl apply -f team-a.yaml
      solution: |
        cat > ~/team-a.yaml <<'EOF'
        apiVersion: v1
        kind: Namespace
        metadata:
          name: team-a
        ---
        apiVersion: v1
        kind: ResourceQuota
        metadata:
          name: team-quota
          namespace: team-a
        spec:
          hard:
            pods: "4"
            requests.cpu: 300m
            requests.memory: 256Mi
        EOF
        kubectl apply -f ~/team-a.yaml
      expect:
        test: |
          [ "$(kubectl get quota team-quota -n team-a -o jsonpath='{.status.hard.pods}')" = 4 ]
      wait: 30
      note: "A new card appeared in the **Cluster** view: the quota, with *used / allowed* for each line."
    - do: "Start a plain Pod in the namespace, as you have done many times."
      command: kubectl run web -n team-a --image=nginx:1.27-alpine
      expect:
        cmd: '^(kubectl|k) run web\b.*(-n|--namespace)[ =]?team-a\b'
        anyExit: true
      note: "Refused: `failed quota: team-quota: must specify requests.cpu for: web; requests.memory for: web`. A quota that counts CPU and memory cannot count a Pod that does not say what it wants."
    - do: "Give the namespace default numbers with a LimitRange. Every container that states nothing gets these."
      file:
        path: team-a-defaults.yaml
        content: |
          apiVersion: v1
          kind: LimitRange
          metadata:
            name: team-defaults
            namespace: team-a
          spec:
            limits:
              - type: Container
                defaultRequest:
                  cpu: 50m
                  memory: 32Mi
                default:
                  cpu: 200m
                  memory: 64Mi
      command: kubectl apply -f team-a-defaults.yaml
      solution: |
        cat > ~/team-a-defaults.yaml <<'EOF'
        apiVersion: v1
        kind: LimitRange
        metadata:
          name: team-defaults
          namespace: team-a
        spec:
          limits:
            - type: Container
              defaultRequest:
                cpu: 50m
                memory: 32Mi
              default:
                cpu: 200m
                memory: 64Mi
        EOF
        kubectl apply -f ~/team-a-defaults.yaml
      expect:
        test: |
          kubectl get limitrange team-defaults -n team-a >/dev/null 2>&1
    - do: "Try the same Pod again."
      command: kubectl run web -n team-a --image=nginx:1.27-alpine
      expect:
        test: |
          [ "$(kubectl get pod web -n team-a -o jsonpath='{.spec.containers[0].resources.requests.cpu}')" = 50m ]
      note: "Accepted. You did not write any numbers, but `kubectl describe pod web -n team-a` shows `Requests: cpu 50m, memory 32Mi` and `Limits: cpu 200m, memory 64Mi`: the LimitRange filled them in."
    - do: "Now ask for more Pods than the budget allows: a Deployment with 5 replicas."
      command: kubectl create deployment api -n team-a --image=nginx:1.27-alpine --replicas=5
      expect:
        test: |
          [ "$(kubectl get deploy api -n team-a -o jsonpath='{.spec.replicas}')" = 5 ]
          [ "$(kubectl get quota team-quota -n team-a -o jsonpath='{.status.used.pods}')" = 4 ]
      wait: 60
      note: "No error this time! The Deployment itself is allowed. But `kubectl get deploy api -n team-a` shows only `3/5`: with `web`, that makes 4 Pods, and the budget is used up."
    - do: "Look at the budget."
      command: kubectl describe quota team-quota -n team-a
      expect:
        cmd: '^(kubectl|k) describe (resourcequotas?|quota)[ /]team-quota\b'
      note: "`pods 4 4`: used 4 of 4. The two refused Pods left a trace where they were asked for, on the ReplicaSet: `kubectl describe rs -n team-a` ends with `Error creating: pods … is forbidden: exceeded quota`."
    - do: "Your turn. Create a second namespace named `team-b`, and in it a ResourceQuota named `team-quota` that allows at most **2** Pods and **200m** of CPU requests in total."
      solution: |
        kubectl create namespace team-b
        kubectl create quota team-quota -n team-b --hard=pods=2,requests.cpu=200m
      expect:
        test: |
          [ "$(kubectl get quota team-quota -n team-b -o jsonpath='{.spec.hard.pods}')" = 2 ]
          [ "$(kubectl get quota team-quota -n team-b -o jsonpath='{.spec.hard.requests\.cpu}')" = 200m ]
      note: "Two teams, two budgets. Whatever happens in `team-a` can no longer use up the room of `team-b`."
---
Requests and limits only help if people set them. On a cluster shared by several teams, one forgotten number or one oversized Deployment can take the room of everybody else. Two kinds of object let you set rules **per namespace**.

| Object | It controls | Example rule |
| --- | --- | --- |
| **LimitRange** | each single container | "If you give no numbers, you get 50m and 32Mi" |
| **ResourceQuota** | the namespace as a whole | "All Pods together may request 300m of CPU" |

Both do their work at the door: the API server checks them when a Pod is **created**. Pods that already exist are not touched.

## LimitRange: defaults and bounds

```yaml
apiVersion: v1
kind: LimitRange
metadata:
  name: team-defaults
  namespace: team-a
spec:
  limits:
    - type: Container
      defaultRequest:      # request for containers that state none
        cpu: 50m
        memory: 32Mi
      default:             # limit for containers that state none
        cpu: 200m
        memory: 64Mi
      max:                 # no container may ask for a higher limit
        memory: 256Mi
```

The names are a little confusing: `default` means the default **limit**. A Pod that breaks `min` or `max` is refused.

## ResourceQuota: a budget

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: team-quota
  namespace: team-a
spec:
  hard:
    pods: "4"
    requests.cpu: 300m
    requests.memory: 256Mi
    limits.memory: 512Mi
```

`hard` lists the totals that the namespace may never pass. The quick way is `kubectl create quota team-quota -n team-a --hard=pods=4,requests.cpu=300m`, and `kubectl describe quota -n team-a` shows *used* next to *hard*.

Two behaviours surprise almost everyone:

- **A quota on CPU or memory makes the numbers compulsory.** A Pod that does not state a value the quota counts is refused with `must specify requests.cpu`. That is why a quota usually comes with a LimitRange: the defaults fill the gap.
- **A Deployment fails silently.** The Deployment itself is accepted; it is the ReplicaSet that is refused when it tries to create Pods. You see `0/3` and no error. The reason is in `kubectl describe rs` or `kubectl get events`.

> **Analogy:** the LimitRange is the rule "one suitcase per passenger, 23 kg at most". The ResourceQuota is the total weight the plane may carry.

Press **play** on the right to follow one Pod past both guards.

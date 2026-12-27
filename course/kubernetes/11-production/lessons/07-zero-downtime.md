---
title: The zero-downtime checklist
scene:
  title: A rolling update that loses no request
  grid: [24, 15]
  nodes:
    - {id: users, kind: user, label: Users, at: [0, 5.5], size: [5, 4]}
    - {id: svc, kind: service, label: Service, sub: ready Pods only, at: [7.5, 5.5], size: [7, 4]}
    - {id: p1, kind: pod, label: Pod A, sub: v1 · ready, state: running, at: [17, 0], size: [7, 3]}
    - {id: p2, kind: pod, label: Pod B, sub: v1 · ready, state: running, at: [17, 4], size: [7, 3]}
    - {id: p3, kind: pod, label: Pod C, sub: v1 · ready, state: running, at: [17, 8], size: [7, 3]}
    - {id: p4, kind: pod, label: Pod D, sub: v2 · starting, state: pending, tone: green, at: [17, 12], size: [7, 3], hidden: true}
  links:
    - {from: users, to: svc}
  steps:
    - say: "Three ready Pods share the traffic. With **several replicas**, losing one Pod never means losing the service."
      do:
        - send: {from: users, to: svc}
        - send: {from: svc, to: p1}
        - send: {from: svc, to: p2}
        - send: {from: svc, to: p3}
    - say: "A new version is rolled out. `maxUnavailable: 0` forbids removing an old Pod first, so the Deployment starts **one extra** Pod."
      do:
        - show: [p4]
        - pulse: [p4]
    - say: "The Service ignores the new Pod until its **readiness probe** passes. No user is sent to a program that is still starting."
      do:
        - set: {id: p4, state: running, sub: v2 · ready}
        - send: {from: svc, to: p4, tone: green}
    - say: "Only now is one old Pod told to stop. It leaves the Service's list, and its `preStop` pause lets it answer the last requests that are still on their way."
      do:
        - set: {id: p1, state: stopped, sub: v1 · finishing}
        - send: {from: svc, to: p2}
        - send: {from: svc, to: p3}
        - send: {from: svc, to: p4, tone: green}
    - say: "After the pause the program receives SIGTERM, finishes its work and exits. Then the next old Pod is replaced in the same way, one by one."
      do:
        - hide: [p1]
    - say: "The other danger is a node being drained. A **PodDisruptionBudget** makes the drain wait whenever it would leave fewer ready Pods than `minAvailable`."
      do:
        - pulse: [p2, p3, p4]
lab:
  intro: "You will deploy a web app that follows the checklist, release a new version, and count how many requests failed during the release."
  setup: |
    kubectl delete namespace zero --ignore-not-found >/dev/null 2>&1
    rm -rf ~/zero
  steps:
    - do: "One manifest with the whole checklist. Read the comments: each number is one point of the checklist in this lesson. Then apply it."
      file:
        path: zero/web.yaml
        content: |
          apiVersion: v1
          kind: Namespace
          metadata:
            name: zero
          ---
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: web
            namespace: zero
          spec:
            replicas: 3                       # 1. several replicas
            strategy:
              rollingUpdate:
                maxUnavailable: 0             # 3. never fewer than 3 ready Pods
                maxSurge: 1
            selector:
              matchLabels:
                app: web
            template:
              metadata:
                labels:
                  app: web
              spec:
                affinity:                     # 7. prefer a different node for each Pod
                  podAntiAffinity:
                    preferredDuringSchedulingIgnoredDuringExecution:
                      - weight: 100
                        podAffinityTerm:
                          topologyKey: kubernetes.io/hostname
                          labelSelector:
                            matchLabels:
                              app: web
                terminationGracePeriodSeconds: 30
                containers:
                  - name: web
                    image: nginx:1.27-alpine
                    ports:
                      - containerPort: 80
                    resources:                # 6. requests set
                      requests:
                        cpu: 50m
                        memory: 32Mi
                    readinessProbe:           # 2. traffic only when ready
                      httpGet:
                        path: /
                        port: 80
                      periodSeconds: 2
                    lifecycle:                # 4. graceful shutdown
                      preStop:
                        exec:
                          command: ["sleep", "5"]
          ---
          apiVersion: v1
          kind: Service
          metadata:
            name: web
            namespace: zero
          spec:
            selector:
              app: web
            ports:
              - port: 80
                targetPort: 80
      command: kubectl apply -f ~/zero/web.yaml
      solution: |
        mkdir -p ~/zero
        cat > ~/zero/web.yaml <<'EOF'
        apiVersion: v1
        kind: Namespace
        metadata:
          name: zero
        ---
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: web
          namespace: zero
        spec:
          replicas: 3                       # 1. several replicas
          strategy:
            rollingUpdate:
              maxUnavailable: 0             # 3. never fewer than 3 ready Pods
              maxSurge: 1
          selector:
            matchLabels:
              app: web
          template:
            metadata:
              labels:
                app: web
            spec:
              affinity:                     # 7. prefer a different node for each Pod
                podAntiAffinity:
                  preferredDuringSchedulingIgnoredDuringExecution:
                    - weight: 100
                      podAffinityTerm:
                        topologyKey: kubernetes.io/hostname
                        labelSelector:
                          matchLabels:
                            app: web
              terminationGracePeriodSeconds: 30
              containers:
                - name: web
                  image: nginx:1.27-alpine
                  ports:
                    - containerPort: 80
                  resources:                # 6. requests set
                    requests:
                      cpu: 50m
                      memory: 32Mi
                  readinessProbe:           # 2. traffic only when ready
                    httpGet:
                      path: /
                      port: 80
                    periodSeconds: 2
                  lifecycle:                # 4. graceful shutdown
                    preStop:
                      exec:
                        command: ["sleep", "5"]
        ---
        apiVersion: v1
        kind: Service
        metadata:
          name: web
          namespace: zero
        spec:
          selector:
            app: web
          ports:
            - port: 80
              targetPort: 80
        EOF
        kubectl apply -f ~/zero/web.yaml
      wait: 120
      expect:
        test: |
          [ "$(kubectl get deploy web -n zero -o jsonpath='{.status.readyReplicas}')" = 3 ]
          kubectl get service web -n zero >/dev/null 2>&1
    - do: "Check point 7: where did the three Pods land?"
      command: kubectl get pods -n zero -o wide
      expect:
        cmd: '^(kubectl|k) (?=.*\bzero\b).*\bget (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Look at the `NODE` column: one Pod on each of the three nodes. If a node fails, two Pods keep serving. The rule is only *preferred*: during an update a fourth Pod must be allowed to share a node."
    - do: "Start a witness: a Pod that asks the Service five times a second, for as long as it lives, and prints `ok` or `FAIL` for each request."
      command: kubectl run watcher -n zero --image=busybox:1.36 --restart=Never -- sh -c 'while true; do wget -qO- -T 2 http://web >/dev/null 2>&1 && echo ok || echo FAIL; sleep 0.2; done'
      wait: 60
      expect:
        test: |
          [ "$(kubectl get pod watcher -n zero -o jsonpath='{.status.phase}')" = Running ]
    - do: "Release a new version while the witness keeps asking."
      command: kubectl set image deployment/web -n zero web=nginx:1.28-alpine
      expect:
        test: |
          [ "$(kubectl get deploy web -n zero -o jsonpath='{.spec.template.spec.containers[0].image}')" = nginx:1.28-alpine ]
    - do: "Wait until the rollout is complete. Watch the lines: a new Pod must be ready before an old one is stopped."
      command: kubectl rollout status deployment/web -n zero
      wait: 120
      expect:
        cmd: '^(kubectl|k) (?=.*\bzero\b).*\brollout status\b'
        test: |
          [ "$(kubectl get deploy web -n zero -o jsonpath='{.status.updatedReplicas}')" = 3 ]
          [ "$(kubectl get deploy web -n zero -o jsonpath='{.status.readyReplicas}')" = 3 ]
    - do: "Ask the witness: how many requests succeeded, how many failed?"
      command: kubectl logs watcher -n zero | sort | uniq -c
      expect:
        cmd: '^(kubectl|k) (?=.*\bzero\b).*\blogs\b.*\bwatcher\b'
      note: "You should see one line only: some hundred `ok`, and no `FAIL`. All three Pods were replaced, and no request was lost."
    - do: "Your turn. One point of the checklist is still missing: point 5. Create a PodDisruptionBudget named `web` in the namespace `zero` that keeps at least **2** Pods with the label `app=web` available (Level 9)."
      solution: |
        kubectl create poddisruptionbudget web -n zero --selector=app=web --min-available=2
      wait: 60
      expect:
        test: |
          [ "$(kubectl get pdb web -n zero -o jsonpath='{.spec.minAvailable}')" = 2 ]
          [ "$(kubectl get pdb web -n zero -o jsonpath='{.status.disruptionsAllowed}')" = 1 ]
      note: "`kubectl get pdb -n zero` shows `ALLOWED DISRUPTIONS: 1`: a drain may take one Pod at a time, never two. The checklist is complete. Clean up with `kubectl delete namespace zero`."
---
Users do not care why a request failed. A release, a full node, a node being repaired: for them, the shop was down. Each point of this checklist removes one way of losing requests. You have met every one of them in an earlier level. The skill of a professional is to apply them **together**.

## The checklist

| # | Setting | What it protects against |
| --- | --- | --- |
| 1 | Several replicas | One Pod dying takes the whole app down |
| 2 | A readiness probe | Traffic reaches a Pod that cannot answer yet |
| 3 | `maxUnavailable: 0` | An update removes old Pods before new ones are ready |
| 4 | Graceful shutdown | A stopping Pod drops the requests it is working on |
| 5 | A PodDisruptionBudget | A node drain takes too many Pods at once |
| 6 | Resource requests | Pods land on a node without room, and are evicted first |
| 7 | Anti-affinity | All replicas sit on one node, and that node fails |

Point 1 is the base of everything else: with a single Pod, every restart is an interruption.

## The three that work together in a release

During a rolling update, the readiness probe, `maxUnavailable: 0` and graceful shutdown form a chain. Press **play** on the right to watch it.

- With `maxUnavailable: 0` and `maxSurge: 1`, the Deployment first **adds** a new Pod.
- The Service sends traffic to the new Pod only when its **readiness probe** passes. Without a probe, a Pod counts as ready the moment its container starts.
- Only then is an old Pod told to stop. Two things happen at the same time: the Pod is removed from the Service's endpoints, and its shutdown begins. Removing it everywhere takes a moment, so for a short time requests can still arrive.

That last moment is what **graceful shutdown** (Level 8) is for:

```yaml
lifecycle:
  preStop:
    exec:
      command: ["sleep", "5"]     # keep serving while the endpoints are updated
```

After the pause the program receives SIGTERM and finishes its work. The pause and the shutdown together must fit into `terminationGracePeriodSeconds` (30 seconds by default): when that time is over, the container is killed.

## The three that protect against node trouble

- **Requests** (Level 8) let the scheduler pick a node that really has room.
- **Anti-affinity** (Level 9) spreads the replicas over different nodes. Use the *preferred* form: during an update, an extra Pod must fit somewhere.
- A **PodDisruptionBudget** (Level 9) limits planned disruptions such as `kubectl drain`:

```bash
kubectl create poddisruptionbudget web --selector=app=web --min-available=2
```

> **Key idea:** zero downtime is not one feature. It is seven small settings that work together.

> **Remember:** a PodDisruptionBudget does not protect against crashes or a node that loses power. It only makes *planned* actions wait. Against the unplanned ones you have replicas on several nodes.

In the lab you prove it: you replace every Pod of an app while a witness counts failed requests.

That was the last lesson of the course. Finish the lab, then take the **final exam**. Its hands-on tasks give you something broken and little else. You know the method.

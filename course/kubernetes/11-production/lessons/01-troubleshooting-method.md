---
title: A method for troubleshooting
scene:
  title: From the symptom to the cause
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, sub: kubectl, at: [0, 4], size: [5, 5]}
    - {id: dep, kind: deployment, label: hello, sub: Deployment, at: [10, 0], size: [8, 3]}
    - {id: p1, kind: pod, label: Pod 1, at: [8, 5], size: [6, 3]}
    - {id: p2, kind: pod, label: Pod 2, at: [16, 5], size: [6, 3]}
    - {id: book, kind: file, label: What you know, sub: nothing yet, at: [8, 10], size: [15, 3]}
  links:
    - {from: dep, to: p1}
    - {from: dep, to: p2}
  steps:
    - say: "Users report that `hello` does not answer. Start from that **symptom**, not from a guess. `kubectl get` gives the overview: the Deployment has 0 of 2 Pods ready."
      do:
        - send: {from: you, to: dep, label: get}
        - set: {id: dep, sub: 0 of 2 ready, state: error}
        - set: {id: book, sub: 0 of 2 Pods are ready}
    - say: "Go one level down. `kubectl get pods` shows the STATUS of each Pod: `CrashLoopBackOff`, and the RESTARTS number keeps growing."
      do:
        - send: {from: you, to: p1, label: get pods}
        - set: {id: p1, state: error, sub: restarting}
        - set: {id: p2, state: error, sub: restarting}
        - set: {id: book, sub: "STATUS: CrashLoopBackOff"}
    - say: "`kubectl describe pod` tells you why **Kubernetes** is unhappy: the last run of the container ended with exit code 1, and the Events say `Back-off restarting failed container`."
      do:
        - send: {from: you, to: p1, label: describe}
        - pulse: [p1]
        - set: {id: book, sub: "Last State: Error, exit code 1"}
    - say: "The container did start, so the **program** has something to say. `kubectl logs --previous` prints the output of the run that crashed."
      do:
        - send: {from: p1, to: you, label: "FATAL: GREETING is not set", tone: red}
        - set: {id: book, sub: "Cause: GREETING is not set"}
    - say: "Not clear yet? `kubectl events` lists everything that happened in the namespace, and `kubectl exec` or `kubectl debug` lets you look from the inside."
      do:
        - pulse: [you]
    - say: "Now you can say the cause in one sentence. Fix that one thing, then run `get` again to prove that it worked."
      do:
        - send: {from: you, to: dep, label: fix, tone: green}
        - set: {id: p1, state: running, sub: ready}
        - set: {id: p2, state: running, sub: ready}
        - set: {id: dep, sub: 2 of 2 ready, state: ok}
        - set: {id: book, sub: fixed and proven}
lab:
  intro: "The lab has put a small web app named `hello` into the namespace `clinic`. It is broken. You will find out why with the method, in order, before you touch anything."
  setup: |
    kubectl create namespace clinic >/dev/null 2>&1 || true
    kubectl delete deployment hello -n clinic --ignore-not-found >/dev/null 2>&1
    kubectl apply -f - >/dev/null <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      name: hello
      namespace: clinic
    spec:
      replicas: 2
      selector:
        matchLabels:
          app: hello
      template:
        metadata:
          labels:
            app: hello
        spec:
          terminationGracePeriodSeconds: 5
          containers:
            - name: hello
              image: busybox:1.36
              command:
                - sh
                - -c
                - |
                  echo "hello: starting"
                  if [ -z "$GREETING" ]; then echo "FATAL: the environment variable GREETING is not set"; exit 1; fi
                  mkdir -p /www
                  echo "$GREETING" > /www/index.html
                  echo "hello: serving on port 8080"
                  exec httpd -f -p 8080 -h /www
              ports:
                - containerPort: 8080
    ---
    apiVersion: v1
    kind: Service
    metadata:
      name: hello
      namespace: clinic
    spec:
      selector:
        app: hello
      ports:
        - port: 80
          targetPort: 8080
    EOF
    for i in $(seq 1 40); do c=$(kubectl get pods -n clinic -l app=hello -o jsonpath='{range .items[*]}{.status.containerStatuses[0].restartCount}{"\n"}{end}' 2>/dev/null); [ "$(echo "$c" | grep -c .)" -ge 2 ] && ! echo "$c" | grep -qx 0 && break; sleep 2; done
  steps:
    - do: "Step 1 of the method: **get**. Ask for the overview of the namespace before anything else."
      command: kubectl get pods -n clinic
      expect:
        cmd: '^(kubectl|k) (?=.*\bclinic\b).*\bget (pods?|po|all)\b'
      note: "Both Pods show `CrashLoopBackOff` (or `Error` for a moment), and the `RESTARTS` number grows. The Pods exist and have a node, so the trouble is inside the container."
    - do: "Step 2: **describe**. The Pod names are random, so select the Pods by their label with `-l app=hello`."
      command: kubectl describe pod -n clinic -l app=hello
      expect:
        cmd: '^(kubectl|k) (?=.*\bclinic\b).*\bdescribe (pods?|po)\b'
      note: "Find `Last State: Terminated`, `Reason: Error`, `Exit Code: 1`: the program ended by itself, with an error. The Events at the bottom end with `Back-off restarting failed container`. Kubernetes is doing its job. The program is not."
    - do: "Step 3: **logs**. The container that is waiting now has printed nothing yet, so ask for the run before it with `--previous`. `deployment/hello` lets kubectl pick one Pod of the Deployment for you."
      command: kubectl logs deployment/hello -n clinic --previous
      expect:
        cmd: '^(kubectl|k) (?=.*\bclinic\b).*\blogs\b.*(--previous|-p)\b'
      note: "There is the cause, in the program's own words: `FATAL: the environment variable GREETING is not set`. `describe` told you *that* the program fails. Only the logs say *why*."
    - do: "Step 4: **events**. Check that nothing else is wrong in the namespace. `--types=Warning` hides the normal events."
      command: kubectl events -n clinic --types=Warning
      expect:
        cmd: '^(kubectl|k) (?=.*\bclinic\b).*\b(events|get (events?|ev))\b'
      note: "Only `BackOff` warnings for the two Pods. No scheduling problem, no image problem: one cause, and you know it."
    - do: "Now, and only now, change something. `kubectl set env` adds an environment variable to the Pod template of a Deployment. The template changes, so the Deployment rolls out new Pods."
      command: kubectl set env deployment/hello -n clinic GREETING=hello
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy hello -n clinic -o jsonpath='{.status.readyReplicas}')" = 2 ]
          [ "$(kubectl get deploy hello -n clinic -o jsonpath='{.status.updatedReplicas}')" = 2 ]
      note: "Run `kubectl get pods -n clinic` again: two new Pods, `Running`, `1/1`, no restarts."
    - do: "Your turn. `Running` is not the same as *working*. Prove that the app answers: from a temporary Pod in the namespace `clinic`, fetch `http://hello` (you did this in Level 4)."
      solution: |
        kubectl run check -n clinic --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 5 http://hello
      wait: 60
      expect:
        cmd: '^(kubectl|k) (?=.*\bclinic\b).*\b(run|exec|debug|port-forward)\b'
        test: |
          [ "$(kubectl get deploy hello -n clinic -o jsonpath='{.status.readyReplicas}')" = 2 ]
      note: "The answer is the greeting you set. Symptom, cause, fix, proof: that is a finished investigation."
---
When something breaks in a cluster, it is tempting to guess: delete the Pod, apply the file again, restart everything. Sometimes that helps. More often it destroys the evidence, and the problem comes back later.

A professional does the opposite: **ask the cluster, in a fixed order, and change nothing until the cause is known.** Kubernetes records why every object is in the state it is in. You only need to know where to look.

## Start from the symptom

A **symptom** is what somebody notices: "the shop does not answer". Follow the chain you already know, from the outside to the inside: Ingress → Service → Pods → containers. The first link that looks wrong is where you dig.

## Five steps, always in this order

| Step | Command | The question it answers |
| --- | --- | --- |
| 1 | `kubectl get` | **What** is unhealthy? |
| 2 | `kubectl describe` | **Why** does Kubernetes say so? |
| 3 | `kubectl logs` | What did the **program** say? |
| 4 | `kubectl events` | What else happened around it? |
| 5 | `kubectl exec`, `kubectl debug` | What does it look like **from inside**? |

A few details make each step faster:

- **get**: read `READY`, `STATUS` and `RESTARTS`. Add `-o wide` to see the node and the IP address.
- **describe**: read the container's `State` and `Last State` (with `Reason` and `Exit Code`), then the **Events** at the bottom.
- **logs**: after a crash, the new container may have printed nothing yet. `--previous` shows the output of the run before it.
- **events**: `kubectl events -n NAMESPACE` lists the events of a whole namespace, oldest first. `--types=Warning` keeps only the problems. You may also meet the older form, `kubectl get events --sort-by=.lastTimestamp`.
- **exec** needs a running container that has a shell. When there is none, `kubectl debug` helps: that is Lesson 3.

> **Good to know:** events are deleted after about one hour. Look at them soon after the problem appears.

## Change one thing, then prove it

> **Key idea:** do not change anything until you can say in one sentence what is wrong. Then change that one thing, and check again with the command that showed the problem.

> **Analogy:** a doctor does not operate because a patient "feels bad". The doctor looks, asks, measures, and only then treats. And afterwards measures again.

Press **play** on the right to follow one investigation from the symptom to the cause. Then do the same in the lab: a broken app is waiting for you.

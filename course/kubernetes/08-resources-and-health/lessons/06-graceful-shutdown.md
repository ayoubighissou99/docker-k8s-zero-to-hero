---
title: Graceful shutdown
scene:
  title: What happens when a Pod is deleted
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 5.5], size: [5, 3]}
    - {id: api, kind: apiserver, label: API server, at: [7, 5.5], size: [5, 3]}
    - {id: svc, kind: service, label: Service, sub: sends traffic, at: [16, 0.5], size: [7, 3]}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [16, 5.5], size: [7, 3]}
    - {id: app, kind: container, label: app, sub: running, state: running, at: [16, 10.5], size: [7, 3]}
    - {id: timer, kind: note, label: "grace period: not started", at: [5, 11], size: [9, 2]}
  links:
    - {from: you, to: api}
    - {from: api, to: svc, dashed: true}
    - {from: api, to: kubelet}
    - {from: kubelet, to: app}
  steps:
    - say: "Something asks for a Pod to be removed: `kubectl delete pod`, a rolling update, a scale-down. The Pod is marked `Terminating` and a countdown starts: the **grace period**, 30 seconds by default."
      do:
        - send: {from: you, to: api, label: delete pod}
        - set: {id: app, sub: Terminating, state: pending}
        - set: {id: timer, label: "grace period: 30 s left", tone: amber}
    - say: "Two things now happen at the same time. One: the Pod is taken out of its Services, so that no new requests are sent to it."
      do:
        - send: {from: api, to: svc, label: remove Pod}
        - pulse: [svc]
    - say: "Two: the kubelet runs the container's `preStop` hook, if there is one. A few seconds of `sleep` here let the app keep serving while the network catches up."
      do:
        - send: {from: api, to: kubelet, label: stop it}
        - send: {from: kubelet, to: app, label: preStop}
        - set: {id: timer, label: "grace period: 25 s left"}
    - say: "Then the kubelet sends the signal **SIGTERM** to the container's main process. It means \"please finish\". A well-behaved app completes the requests it is working on and exits by itself."
      do:
        - send: {from: kubelet, to: app, label: SIGTERM}
        - set: {id: app, sub: exited by itself, state: stopped}
    - say: "An app that ignores SIGTERM keeps running. When the grace period is over, the kubelet sends **SIGKILL**, which no program can refuse. The process dies at once, with exit code 137."
      do:
        - set: {id: app, sub: ignores SIGTERM, state: running}
        - set: {id: timer, label: "grace period: 0 s left", tone: red}
        - send: {from: kubelet, to: app, label: SIGKILL, tone: red}
        - set: {id: app, sub: killed · 137, state: error}
    - say: "Either way the Pod is then removed. The difference is what its users saw: a clean goodbye, or requests cut off in the middle."
      do:
        - hide: [app]
lab:
  intro: "You will delete a Pod that shuts down politely and one that does not, and measure the difference."
  setup: |
    kubectl delete pod polite stubborn quick --ignore-not-found --grace-period=1 >/dev/null 2>&1 || true
    rm -f ~/shutdown.yaml ~/quick.yaml
  steps:
    - do: "Create two Pods. `polite` runs a small script that reacts to SIGTERM (`trap … TERM`) and has a `preStop` hook. `stubborn` just runs `sleep`, which does nothing special when asked to stop."
      file:
        path: shutdown.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: polite
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command:
                  - sh
                  - -c
                  - |
                    trap 'echo "got SIGTERM: finishing my work"; sleep 2; echo "done, goodbye"; exit 0' TERM
                    echo "started"
                    while true; do sleep 1; done
                lifecycle:
                  preStop:
                    exec:
                      command: ["sh", "-c", "echo 'preStop hook runs first' > /proc/1/fd/1; sleep 2"]
          ---
          apiVersion: v1
          kind: Pod
          metadata:
            name: stubborn
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "3600"]
      command: kubectl apply -f shutdown.yaml
      solution: |
        cat > ~/shutdown.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: polite
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command:
                - sh
                - -c
                - |
                  trap 'echo "got SIGTERM: finishing my work"; sleep 2; echo "done, goodbye"; exit 0' TERM
                  echo "started"
                  while true; do sleep 1; done
              lifecycle:
                preStop:
                  exec:
                    command: ["sh", "-c", "echo 'preStop hook runs first' > /proc/1/fd/1; sleep 2"]
        ---
        apiVersion: v1
        kind: Pod
        metadata:
          name: stubborn
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
        EOF
        kubectl apply -f ~/shutdown.yaml
      expect:
        test: |
          [ "$(kubectl get pod polite -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          [ "$(kubectl get pod stubborn -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 180
    - do: "Delete `polite` and read its last words. `--wait=false` gives your prompt back at once instead of waiting for the Pod to be gone; `logs -f` then follows the output until the container ends."
      command: kubectl delete pod polite --wait=false && kubectl logs -f polite
      expect:
        cmd: '^(kubectl|k) delete (pods?|po)[ /]polite\b'
        anyExit: true
        test: |
          ! kubectl get pod polite >/dev/null 2>&1
      wait: 60
      note: "Read the order: first the `preStop` hook, then `got SIGTERM`, then the app finished its work and left by itself. The whole thing took about 5 seconds, far less than the 30 allowed."
    - do: "Now delete `stubborn`, and measure the time with `time`."
      command: time kubectl delete pod stubborn
      expect:
        cmd: '^(time )?(kubectl|k) delete (pods?|po)[ /]stubborn\b'
        test: |
          ! kubectl get pod stubborn >/dev/null 2>&1
      wait: 60
      note: "`real 0m3…s`: a full half minute. `sleep` did not react to SIGTERM, so Kubernetes waited for the whole grace period and then used SIGKILL. Imagine that delay for every Pod of every rollout."
    - do: "Your turn. Create a Pod named `quick` that also runs `sleep 3600` in `busybox:1.36`, but give it a grace period of only 5 seconds."
      solution: |
        cat > ~/quick.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: quick
        spec:
          terminationGracePeriodSeconds: 5
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
        EOF
        kubectl apply -f ~/quick.yaml
      expect:
        test: |
          [ "$(kubectl get pod quick -o jsonpath='{.spec.terminationGracePeriodSeconds}')" = 5 ]
          [ "$(kubectl get pod quick -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
      wait: 90
      note: "`terminationGracePeriodSeconds` sits directly under `spec`, next to `containers`: it belongs to the whole Pod."
    - do: "Delete `quick` and measure again."
      command: time kubectl delete pod quick
      expect:
        cmd: '^(time )?(kubectl|k) delete (pods?|po)[ /]quick\b'
        test: |
          ! kubectl get pod quick >/dev/null 2>&1
      wait: 60
      note: "About 5 seconds this time. A shorter grace period makes a deaf program die sooner. The real cure is a program that listens to SIGTERM, like `polite`."
---
Pods are stopped all the time, and not only when something is wrong: every rolling update, every scale-down and every node repair removes Pods on purpose. If a Pod is cut off in the middle of a request, a user sees an error. A **graceful shutdown** means the app gets the time to finish what it is doing first.

## What Kubernetes does when a Pod must go

1. The Pod is marked `Terminating`, and it is **removed from its Services**, so no new requests are sent to it.
2. At the same time the kubelet runs the container's **`preStop` hook**, if you defined one: a command to run before the stop signal.
3. The kubelet sends **SIGTERM** to the container's main process. A **signal** is a short message from the operating system to a program; SIGTERM means "please finish".
4. Kubernetes waits. The total time allowed, counted from step 1, is `terminationGracePeriodSeconds`: **30 seconds** unless you change it.
5. If the process is still there when the time is up, it gets **SIGKILL**: an immediate end that no program can catch (exit code 137).

Press **play** on the right to see the steps in order. Kubernetes stops a container in this polite way every time, not only when a Pod is deleted: after a failed liveness probe too.

> **Analogy:** a shop at closing time. First the door is locked (no new customers), the customers inside are served, then the lights go off. SIGKILL is switching the lights off while people are still at the till.

## Your part

```yaml
spec:
  terminationGracePeriodSeconds: 45
  containers:
    - name: web
      image: nginx:1.27-alpine
      lifecycle:
        preStop:
          exec:
            command: ["sleep", "5"]
```

- **The app must react to SIGTERM**: stop taking new work, finish the current requests, exit. Most web servers and frameworks do this already. If it ignores the signal, every stop takes the full grace period and ends with a kill.
- **Give it enough time.** If finishing a request can take 40 seconds, 30 is too short: raise `terminationGracePeriodSeconds`.
- **A short `preStop` sleep helps.** The Pod leaves its Services while its shutdown has already begun, so for a moment requests can still arrive at a Pod that is stopping. Sleeping a few seconds before SIGTERM lets the Services catch up. The hook's time counts inside the grace period.

> **Common mistake:** starting the app through a shell script that does not pass signals on. The shell is then the main process, the app never hears SIGTERM, and every shutdown takes 30 seconds. Start the app directly (the *exec form* of `CMD` from the Docker track).

For one deletion you can override the time: `kubectl delete pod NAME --grace-period=5`.

In the lab you will delete a polite Pod and a deaf one, and time both.

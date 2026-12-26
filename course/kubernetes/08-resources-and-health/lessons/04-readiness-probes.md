---
title: "Readiness probes: ready for traffic?"
scene:
  title: A readiness probe takes a sick Pod out of the Service
  grid: [24, 14]
  nodes:
    - {id: user, kind: user, label: Clients, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: Service, sub: shop, at: [7.5, 5], size: [5, 4]}
    - {id: p1, kind: pod, label: Pod 1, sub: ready, state: running, at: [16, 0.5], size: [7, 3]}
    - {id: p2, kind: pod, label: Pod 2, sub: ready, state: running, at: [16, 5.5], size: [7, 3]}
    - {id: p3, kind: pod, label: Pod 3, sub: ready, state: running, at: [16, 10.5], size: [7, 3]}
    - {id: p3x, kind: pod, label: Pod 3, sub: not ready, state: error, at: [16, 10.5], size: [7, 3], hidden: true}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: runs the probe, at: [6, 10.5], size: [7, 3]}
  links:
    - {from: user, to: svc}
    - {from: svc, to: p1}
    - {from: svc, to: p2}
    - {from: svc, to: p3}
  steps:
    - say: "Three Pods sit behind the Service `shop`. Every few seconds the **kubelet** on each node runs the readiness probe: here, a request for `/` on port 80."
      do:
        - send: {from: kubelet, to: p3, label: "GET /"}
        - send: {from: p3, to: kubelet, label: 200 OK, tone: green}
    - say: "All three answer, so all three are **ready**, and the Service spreads the clients' requests over them."
      do:
        - send: {from: user, to: svc}
        - send: {from: svc, to: p1}
        - send: {from: svc, to: p2}
        - send: {from: svc, to: p3}
    - say: "Pod 3 gets into trouble. Its container is still running, but it answers the probe with an error."
      do:
        - send: {from: kubelet, to: p3, label: "GET /"}
        - send: {from: p3, to: kubelet, label: error, tone: red}
        - set: {id: p3, sub: failing, state: pending}
    - say: "After a few failures in a row the kubelet marks the Pod **not ready**, and Kubernetes takes it out of the Service. The container is *not* restarted."
      do:
        - hide: [p3]
        - show: [p3x]
        - pulse: [p3x]
    - say: "Requests now go to Pods 1 and 2 only. The clients notice nothing."
      do:
        - send: {from: user, to: svc}
        - send: {from: svc, to: p1}
        - send: {from: svc, to: p2}
    - say: "The probe never stops. As soon as Pod 3 answers correctly again, it is put back behind the Service."
      do:
        - send: {from: kubelet, to: p3x, label: "GET /"}
        - send: {from: p3x, to: kubelet, label: 200 OK, tone: green}
        - hide: [p3x]
        - show: [p3]
        - set: {id: p3, sub: ready, state: running}
lab:
  intro: "You will run three Pods behind a Service, make one of them fail its readiness probe, and see the Service route around it."
  setup: |
    kubectl delete deployment shop --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete service shop --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pod shopper --ignore-not-found --grace-period=1 >/dev/null 2>&1 || true
    rm -f ~/shop.yaml
  steps:
    - do: "Create three things: a Deployment of three nginx Pods with a readiness probe, a Service in front of them, and a helper Pod named `shopper` to send requests from. Each nginx Pod first writes its own name into the page it serves, so you can tell who answers."
      file:
        path: shop.yaml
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
                containers:
                  - name: web
                    image: nginx:1.27-alpine
                    command: ["sh", "-c", "hostname > /usr/share/nginx/html/index.html && exec nginx -g 'daemon off;'"]
                    ports:
                      - containerPort: 80
                    readinessProbe:
                      httpGet:
                        path: /
                        port: 80
                      periodSeconds: 5
          ---
          apiVersion: v1
          kind: Service
          metadata:
            name: shop
          spec:
            selector:
              app: shop
            ports:
              - port: 80
                targetPort: 80
          ---
          apiVersion: v1
          kind: Pod
          metadata:
            name: shopper
          spec:
            containers:
              - name: shell
                image: busybox:1.36
                command: ["sleep", "86400"]
      command: kubectl apply -f shop.yaml
      solution: |
        cat > ~/shop.yaml <<'EOF'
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
              containers:
                - name: web
                  image: nginx:1.27-alpine
                  command: ["sh", "-c", "hostname > /usr/share/nginx/html/index.html && exec nginx -g 'daemon off;'"]
                  ports:
                    - containerPort: 80
                  readinessProbe:
                    httpGet:
                      path: /
                      port: 80
                    periodSeconds: 5
        ---
        apiVersion: v1
        kind: Service
        metadata:
          name: shop
        spec:
          selector:
            app: shop
          ports:
            - port: 80
              targetPort: 80
        ---
        apiVersion: v1
        kind: Pod
        metadata:
          name: shopper
        spec:
          containers:
            - name: shell
              image: busybox:1.36
              command: ["sleep", "86400"]
        EOF
        kubectl apply -f ~/shop.yaml
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 3 ]
          [ "$(kubectl get pod shopper -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]
          kubectl get svc shop >/dev/null 2>&1
      wait: 180
      note: "In the **Cluster** view on the right, the Service `shop` shows **→ 3 pods**."
    - do: "From the helper Pod, call the Service ten times. Every answer is the name of the Pod that served the request."
      command: kubectl exec shopper -- sh -c "for i in 1 2 3 4 5 6 7 8 9 10; do wget -q -O- http://shop; done"
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshopper\b.*\bwget\b.*\bshop\b'
      note: "The names change from line to line: the Service spreads the requests over the three Pods. (With only ten requests, one Pod can be missing from the list by chance.)"
    - do: "Make one Pod \"sick\". `deploy/shop` lets `kubectl exec` choose one Pod of the Deployment for you. Deleting the page makes nginx answer `/` with the error 403."
      command: kubectl exec deploy/shop -- rm /usr/share/nginx/html/index.html
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 2 ]
      wait: 90
      note: "After three failed probes (about 15 seconds) the Pod was marked not ready, and the Service in the Cluster view now shows **→ 2 pods**."
    - do: "List the Pods of the Deployment."
      predict:
        question: "One Pod now fails its readiness probe. What does Kubernetes do with it?"
        options:
          - text: "It restarts the container"
          - text: "It deletes the Pod and creates a new one"
          - text: "It leaves the Pod running but stops sending it traffic"
            correct: true
      command: kubectl get pods -l app=shop
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-l|--selector)[ =]?app=shop\b'
      note: "One Pod shows `0/1` under `READY`, but its status is still `Running` and `RESTARTS` is `0`. A failing readiness probe never restarts anything."
    - do: "Call the Service ten times again."
      command: kubectl exec shopper -- sh -c "for i in 1 2 3 4 5 6 7 8 9 10; do wget -q -O- http://shop; done"
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshopper\b.*\bwget\b.*\bshop\b'
        anyExit: true
      note: "Only two names are left, and not a single error: the sick Pod gets no requests, so its clients never see the 403."
    - do: "See the reason. Every failed probe is recorded as an event with the reason `Unhealthy`."
      command: kubectl get events --field-selector reason=Unhealthy
      expect:
        cmd: '^(kubectl|k) get (events?|ev)\b.*reason=Unhealthy'
      note: "`Readiness probe failed: HTTP probe failed with statuscode: 403`. `kubectl describe pod` shows the same line under **Events**."
    - do: "Your turn. Heal the sick Pod **without deleting it**: find its name, then use `kubectl exec` to write a new `/usr/share/nginx/html/index.html` into it. Watch it come back to `1/1`."
      solution: |
        sick=$(kubectl get pods -l app=shop --no-headers | awk '$2 == "0/1" {print $1}' | head -n 1)
        kubectl exec "$sick" -- sh -c 'hostname > /usr/share/nginx/html/index.html'
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 90
      note: "The next probe succeeded, the Pod became ready, and the Service took it back: **→ 3 pods** again. Nobody had to restart anything."
---
Until now, Kubernetes knew one thing about your container: whether its main process is running. That is not the same as being able to serve. An app can be running and still be loading its data, waiting for its database, or drowning in work.

Without more information, a Service sends requests to a Pod from the instant its container starts. Requests that arrive before the app is ready fail.

## Probes

A **probe** is a small check that the **kubelet** (the agent on each node that runs the containers) performs on a container, again and again. You describe the check in the Pod spec. Kubernetes has three probes, each for a different question; this lesson covers the first.

A **readiness probe** asks: *can this Pod take traffic right now?*

- While it **fails**, the Pod is marked not ready (`0/1` in `kubectl get pods`) and is **removed from every Service** it belongs to. The container keeps running. Nothing is restarted.
- As soon as it **passes** again, the Pod is put back.

> **Analogy:** a supermarket till with a "closed" sign. The cashier is still there, but customers are sent to the other tills until the sign is taken away.

## Three ways to check

| Check | The kubelet… | Passes when |
| --- | --- | --- |
| `httpGet` | sends an HTTP request to a path and port | the status code is 200 to 399 |
| `tcpSocket` | opens a connection to a port | the port accepts it |
| `exec` | runs a command inside the container | the command exits with 0 |

```yaml
containers:
  - name: web
    image: nginx:1.27-alpine
    readinessProbe:
      httpGet:
        path: /
        port: 80
      periodSeconds: 5
```

`periodSeconds: 5` runs the check every 5 seconds. The other two kinds look like this:

```yaml
readinessProbe:
  tcpSocket:
    port: 5432
```

```yaml
readinessProbe:
  exec:
    command: ["cat", "/tmp/ready"]
```

Use `httpGet` for anything that speaks HTTP, `tcpSocket` for servers such as databases, and `exec` when only a command can tell.

## Why it matters for updates

A rolling update (Level 3) waits for each new Pod to be **ready** before it removes an old one. With a readiness probe, "ready" means "really answers". A new version that cannot serve never replaces the working one: the rollout stops, and your users stay on the old Pods.

> **Key idea:** a failing readiness probe takes a Pod out of its Services. It does not restart it.

Press **play** on the right, then try it in the lab.

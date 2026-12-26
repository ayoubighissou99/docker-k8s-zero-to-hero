---
title: How a Service finds its Pods
scene:
  title: From a label to a list of addresses
  grid: [24, 16]
  nodes:
    - {id: client, kind: pod, label: client, tone: slate, at: [0, 6], size: [5, 4]}
    - {id: kp, kind: process, label: kube-proxy, sub: on every node, tone: purple, at: [8, 0.5], size: [6, 3.5], hidden: true}
    - {id: svc, kind: service, label: whoami, sub: app=whoami, at: [8, 6], size: [6, 4]}
    - {id: slice, kind: file, label: EndpointSlice, sub: empty, tone: teal, at: [7.5, 12], size: [7, 3.5], hidden: true}
    - {id: p1, kind: pod, label: whoami-t5w1c, sub: app=whoami, state: running, at: [17, 0], size: [7, 3]}
    - {id: p2, kind: pod, label: whoami-b9d4m, sub: app=whoami, state: running, at: [17, 4.3], size: [7, 3]}
    - {id: p3, kind: pod, label: cache-5d8f7, sub: app=cache, tone: slate, state: running, at: [17, 8.6], size: [7, 3]}
    - {id: p4, kind: pod, label: whoami-q3n8v, sub: app=whoami, state: pending, at: [17, 12.9], size: [7, 3], hidden: true}
  links:
    - {from: client, to: svc}
    - {from: svc, to: slice, dashed: true}
  steps:
    - say: "A Service never stores Pod names. All it has is a **selector**: here, the label `app=whoami`."
      do:
        - pulse: [svc]
    - say: "A controller in the control plane keeps looking for Pods that carry this label. Two Pods match. The Pod labelled `app=cache` does not."
      do:
        - pulse: [p1, p2]
        - focus: [svc, p1, p2]
    - say: "It writes the IP addresses of the matching Pods into an **EndpointSlice**: the list of real addresses behind the Service."
      do:
        - show: [slice]
        - send: {from: p1, to: slice, label: 10.42.1.12, tone: teal}
        - send: {from: p2, to: slice, label: 10.42.2.5, tone: teal}
        - set: {id: slice, sub: 2 addresses}
    - say: "A new Pod with the label appears: its address is added by itself, and it gets traffic as soon as it is Ready. When a Pod dies, its address is removed. Nobody edits the Service."
      do:
        - show: [p4]
        - set: {id: p4, state: running}
        - send: {from: p4, to: slice, label: 10.42.0.9, tone: teal}
        - set: {id: slice, sub: 3 addresses}
    - say: "On every node, **kube-proxy** reads the Services and their EndpointSlices, and writes forwarding rules into the node's network settings."
      do:
        - show: [kp]
        - send: {from: slice, to: kp, label: 3 addresses, tone: purple}
        - pulse: [kp]
    - say: "So when a client connects to the Service's IP, the node itself redirects the connection to one of the listed Pods. No program sits in the middle."
      do:
        - send: {from: client, to: svc, label: 10.43.12.34, tone: green}
        - send: {from: svc, to: p4, tone: green}
lab:
  intro: "You will follow the chain from the Service to its Pods, then change the Pods and watch the list follow."
  setup: |
    kubectl get deployment whoami >/dev/null 2>&1 || kubectl create deployment whoami --image=traefik/whoami >/dev/null 2>&1
    kubectl scale deployment whoami --replicas=3 >/dev/null 2>&1
    kubectl get service whoami >/dev/null 2>&1 || kubectl expose deployment whoami --port=80 >/dev/null 2>&1
    kubectl delete pod -l app=quarantine --ignore-not-found --wait=false >/dev/null 2>&1
    kubectl rollout status deployment whoami --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Start at the Service. With `-o wide`, `kubectl get service` adds a `SELECTOR` column."
      command: kubectl get service whoami -o wide
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b.*(-o ?wide|--output[= ]wide)'
      note: "`SELECTOR` is `app=whoami`: the Service sends traffic to Pods with that label."
    - do: "List the Pods that carry this label, with their IP addresses."
      command: kubectl get pods -l app=whoami -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Three Pods. Keep their `IP` column in view for the next step."
    - do: "Now look at the list that Kubernetes built from them: the EndpointSlices of this namespace."
      command: kubectl get endpointslices
      expect:
        cmd: '^(kubectl|k) get endpointslices?\b'
      note: "The slice named `whoami-…` holds exactly the three Pod IPs you just saw, with port 80. (The slice `kubernetes` belongs to the built-in Service of the API server.)"
    - do: "Remove one Pod by scaling the Deployment down to 2 replicas (Level 3)."
      command: kubectl scale deployment whoami --replicas=2
      expect:
        test: |
          [ "$(kubectl get pods -l app=whoami --no-headers | wc -l)" -eq 2 ]
          [ "$(kubectl get endpointslices -l kubernetes.io/service-name=whoami -o jsonpath='{.items[*].endpoints[*].addresses[*]}' | wc -w)" -eq 2 ]
      wait: 90
    - do: "Look at the EndpointSlices again."
      command: kubectl get endpointslices
      expect:
        cmd: '^(kubectl|k) get endpointslices?\b'
      note: "Two addresses are left. You did not touch the Service: the list followed the Pods by itself, so no client is ever sent to the Pod that is gone."
    - do: "`kubectl describe service` shows the whole chain in one place."
      command: kubectl describe service whoami
      expect:
        cmd: '^(kubectl|k) describe (services?|svc)[ /]whoami\b'
      note: "Find `Selector:`, `IP:` (the ClusterIP), `Port:`, `TargetPort:` and `Endpoints:`. The endpoints are the Pod addresses, each with the target port."
    - do: "Your turn: take one `whoami` Pod **out of the Service without deleting it**. Change its `app` label to `quarantine` with `kubectl label pod NAME app=quarantine --overwrite` (Level 2). Then list the Pods with `--show-labels` and the EndpointSlices, and see what happened."
      solution: |
        kubectl label $(kubectl get pods -l app=whoami -o name | head -n 1) app=quarantine --overwrite
        kubectl get pods --show-labels
        kubectl get endpointslices
      expect:
        test: |
          [ "$(kubectl get pods -l app=quarantine --field-selector=status.phase=Running --no-headers | wc -l)" -ge 1 ]
          [ "$(kubectl get deployment whoami -o jsonpath='{.status.readyReplicas}')" = 2 ]
      wait: 90
      note: "The relabelled Pod still runs, but its address left the EndpointSlice: no label, no traffic. The Deployment also lost sight of it and started a replacement, which joined the Service at once. This is a real trick for studying a misbehaving Pod in peace. Clean up with `kubectl delete pod -l app=quarantine`."
---
A Service never stores the names of its Pods. So how does traffic reach a Pod that was created five seconds ago?

## From selector to EndpointSlice

1. The Service has a **selector**, for example `app=whoami`.
2. A controller in the control plane constantly looks for Pods **in the Service's namespace** that carry this label.
3. It writes their IP addresses into an **EndpointSlice**: an object that lists the *endpoints*, the real addresses behind a Service. For each address it also notes whether the Pod is **Ready** (able to accept traffic; Level 8 shows how Kubernetes decides that). Only Ready Pods get traffic.

```bash
kubectl get endpointslices
```

```text
NAME           ADDRESSTYPE   PORTS   ENDPOINTS                         AGE
kubernetes     IPv4          6443    172.18.0.3                        2h
whoami-8tk6x   IPv4          80      10.42.0.9,10.42.1.12,10.42.2.5    5m
```

Three Pods, three addresses. Scale the Deployment up and the list grows. Delete a Pod and its address leaves the list. You never update it yourself.

> **Key idea:** the only link between a Service and its Pods is **the label**. A Pod matches when it carries every label of the selector; extra labels on the Pod do not matter, and neither does who created it. A Pod without the label gets no traffic.

> **Good to know:** older tutorials show an object called `Endpoints` for the same job. That older API is deprecated: EndpointSlices have replaced it. Use `kubectl get endpointslices`.

## Who moves the traffic: kube-proxy

A ClusterIP is *virtual*: no Pod and no network card owns it. So who answers when you call it?

On every node runs **kube-proxy** (you met it in Level 1). It watches all Services and EndpointSlices and turns them into forwarding rules in the node's Linux kernel: *"a connection to `10.43.12.34` port 80 goes to one of these three Pod addresses, picked at random"*. When an EndpointSlice changes, kube-proxy rewrites the rules within moments.

That means traffic does not flow *through* kube-proxy, or through any central program. The kernel of the node where the client runs redirects each new connection straight to a Pod.

> **Analogy:** kube-proxy is the person who keeps the signposts at every crossroads up to date. The travellers (your requests) never meet that person; they only follow the signs.

Press **play** on the right to watch the list being built, then follow the same chain in the lab.

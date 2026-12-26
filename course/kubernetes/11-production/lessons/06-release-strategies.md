---
title: Blue/green and canary releases
scene:
  title: Who gets the traffic?
  grid: [24, 14]
  nodes:
    - {id: users, kind: user, label: Users, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: Service shop, sub: "version: blue", at: [7.5, 5], size: [7, 4]}
    - {id: blue, kind: deployment, label: shop-blue, sub: 3 Pods · v1, tone: blue, state: running, at: [17, 0.5], size: [7, 4]}
    - {id: green, kind: deployment, label: shop-green, sub: 3 Pods · v2, tone: green, at: [17, 9.5], size: [7, 4], hidden: true}
  links:
    - {from: users, to: svc}
  steps:
    - say: "Today all traffic goes to **blue**, version 1. The Service selects the Pods with `app: shop` **and** `version: blue`."
      do:
        - send: {from: users, to: svc}
        - send: {from: svc, to: blue, tone: blue}
    - say: "**Blue/green:** start the new version, **green**, completely beside the old one. No user reaches it yet, so you can test it without any risk."
      do:
        - show: [green]
        - set: {id: green, state: running}
    - say: "When green is good, change one line: the selector of the Service becomes `version: green`. All traffic moves at once."
      do:
        - set: {id: svc, sub: "version: green"}
        - send: {from: users, to: svc}
        - send: {from: svc, to: green, tone: green}
    - say: "A problem? Change the selector back. Blue is still running, so going back takes a second. The price: twice the Pods for a while."
      do:
        - set: {id: svc, sub: "version: blue"}
        - send: {from: svc, to: blue, tone: blue}
    - say: "**Canary:** let the Service select only `app: shop`, a label that both groups carry. It now spreads the requests over *all* their Pods."
      do:
        - set: {id: svc, sub: "app: shop"}
        - send: {from: svc, to: blue, tone: blue}
        - send: {from: svc, to: green, tone: green}
    - say: "With 3 blue Pods and 1 green Pod, about one request in four tests the new version. If it behaves well, give green more Pods and blue fewer."
      do:
        - set: {id: green, sub: 1 Pod · v2}
        - send: {from: svc, to: blue, tone: blue}
        - send: {from: svc, to: blue, tone: blue}
        - send: {from: svc, to: green, tone: green}
lab:
  intro: "Two versions of a shop, blue and green, in the namespace `releases`. They run `traefik/whoami`, which answers with its own name, so you can see who served each request."
  setup: |
    kubectl create namespace releases >/dev/null 2>&1 || true
    kubectl delete deployment shop-blue shop-green -n releases --ignore-not-found >/dev/null 2>&1
    kubectl delete service shop -n releases --ignore-not-found >/dev/null 2>&1
    kubectl delete pod sample -n releases --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "Start with the version that is live today: the Deployment `shop-blue` and the Service `shop`. Look at the labels: the Pods carry `app: shop` and `version: blue`, and the Service selects both."
      file:
        path: releases/blue.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: shop-blue
            namespace: releases
          spec:
            replicas: 3
            selector:
              matchLabels:
                app: shop
                version: blue
            template:
              metadata:
                labels:
                  app: shop
                  version: blue
              spec:
                containers:
                  - name: shop
                    image: traefik/whoami
                    args: ["--name=blue"]
                    ports:
                      - containerPort: 80
          ---
          apiVersion: v1
          kind: Service
          metadata:
            name: shop
            namespace: releases
          spec:
            selector:
              app: shop
              version: blue
            ports:
              - port: 80
                targetPort: 80
      command: kubectl apply -f ~/releases/blue.yaml
      solution: |
        mkdir -p ~/releases
        cat > ~/releases/blue.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: shop-blue
          namespace: releases
        spec:
          replicas: 3
          selector:
            matchLabels:
              app: shop
              version: blue
          template:
            metadata:
              labels:
                app: shop
                version: blue
            spec:
              containers:
                - name: shop
                  image: traefik/whoami
                  args: ["--name=blue"]
                  ports:
                    - containerPort: 80
        ---
        apiVersion: v1
        kind: Service
        metadata:
          name: shop
          namespace: releases
        spec:
          selector:
            app: shop
            version: blue
          ports:
            - port: 80
              targetPort: 80
        EOF
        kubectl apply -f ~/releases/blue.yaml
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy shop-blue -n releases -o jsonpath='{.status.readyReplicas}')" = 3 ]
          kubectl get service shop -n releases >/dev/null 2>&1
    - do: "Now the new version, green. Same `app` label, another `version` label. It starts beside blue."
      file:
        path: releases/green.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: shop-green
            namespace: releases
          spec:
            replicas: 3
            selector:
              matchLabels:
                app: shop
                version: green
            template:
              metadata:
                labels:
                  app: shop
                  version: green
              spec:
                containers:
                  - name: shop
                    image: traefik/whoami
                    args: ["--name=green"]
                    ports:
                      - containerPort: 80
      command: kubectl apply -f ~/releases/green.yaml
      solution: |
        cat > ~/releases/green.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: shop-green
          namespace: releases
        spec:
          replicas: 3
          selector:
            matchLabels:
              app: shop
              version: green
          template:
            metadata:
              labels:
                app: shop
                version: green
            spec:
              containers:
                - name: shop
                  image: traefik/whoami
                  args: ["--name=green"]
                  ports:
                    - containerPort: 80
        EOF
        kubectl apply -f ~/releases/green.yaml
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy shop-green -n releases -o jsonpath='{.status.readyReplicas}')" = 3 ]
    - do: "Six Pods are running. Who answers? A temporary Pod sends 10 requests to the Service and keeps the `Name` line of each answer; `sort | uniq -c` counts them."
      command: kubectl run sample -n releases --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'for i in $(seq 1 10); do wget -qO- http://shop | grep Name; done' | sort | uniq -c
      expect:
        cmd: '^(kubectl|k) (?=.*\breleases\b).*\brun\b.*\bwget\b'
      note: "`10 Name: blue`. Green is running and ready, but the selector of the Service asks for `version: blue`, so no user sees it."
    - do: "The blue/green switch: `kubectl set selector` replaces the selector of a Service. From now on it matches the green Pods only."
      command: kubectl set selector service shop -n releases 'app=shop,version=green'
      expect:
        test: |
          [ "$(kubectl get service shop -n releases -o jsonpath='{.spec.selector.version}')" = green ]
      note: "One small change, and all traffic has moved. Blue is still running, untouched: the way back is the same command with `version=blue`."
    - do: "Ask again who answers."
      command: kubectl run sample -n releases --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'for i in $(seq 1 10); do wget -qO- http://shop | grep Name; done' | sort | uniq -c
      expect:
        cmd: '^(kubectl|k) (?=.*\breleases\b).*\brun\b.*\bwget\b'
        test: |
          [ "$(kubectl get service shop -n releases -o jsonpath='{.spec.selector.version}')" = green ]
      note: "`10 Name: green`. Not a single request went to blue."
    - do: "Now the same two versions as a **canary** release. Let the Service select only the label that both versions share."
      command: kubectl set selector service shop -n releases 'app=shop'
      expect:
        test: |
          [ "$(kubectl get service shop -n releases -o jsonpath='{.spec.selector.app}')" = shop ]
          [ -z "$(kubectl get service shop -n releases -o jsonpath='{.spec.selector.version}')" ]
      note: "The Service now has six endpoints: three blue, three green. Half of the requests reach each version."
    - do: "Your turn. Half of the users is too many for a first test of a new version. Make green a small canary: keep 3 blue Pods and run only **1** green Pod. Then send 20 requests and count the answers."
      solution: |
        kubectl scale deployment shop-green -n releases --replicas=1
        kubectl rollout status deployment/shop-green -n releases --timeout=60s
        kubectl run sample -n releases --rm -i --restart=Never --image=busybox:1.36 --quiet -- sh -c 'for i in $(seq 1 20); do wget -qO- http://shop | grep Name; done' | sort | uniq -c
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy shop-green -n releases -o jsonpath='{.status.readyReplicas}')" = 1 ]
          [ "$(kubectl get deploy shop-green -n releases -o jsonpath='{.status.replicas}')" = 1 ]
          [ "$(kubectl get deploy shop-blue -n releases -o jsonpath='{.status.readyReplicas}')" = 3 ]
          [ -z "$(kubectl get service shop -n releases -o jsonpath='{.spec.selector.version}')" ]
      note: "About 15 blue and 5 green: one Pod in four, so about one request in four. The numbers change a little each time, because every request is sent to a Pod chosen at random."
---
A rolling update (Level 3) replaces Pods a few at a time. It is the default, and it is good. But it has two limits: while it runs, users get a mix of both versions, and you cannot try the new version with real traffic *before* everybody gets it.

Two other strategies remove these limits. You can build both by hand, with things you already know: **labels**, a **Service selector**, and two Deployments.

## Blue/green: switch everything at once

Run the new version (**green**) completely beside the old one (**blue**). Each Deployment gives its Pods a `version` label. The Service selects one of them:

```yaml
selector:
  app: shop
  version: blue      # change to green: all traffic moves
```

Green starts, becomes ready, and you can test it while users still reach blue. Then you change the selector, for example with `kubectl set selector service shop 'app=shop,version=green'`. Going back is the same change in the other direction, and it is immediate, because blue is still running.

## Canary: a small share first

Let the Service select only the label that **both** Deployments share:

```yaml
selector:
  app: shop          # matches blue Pods and green Pods
```

A Service spreads requests evenly over all its ready Pods. So the share of each version follows the **number of Pods**: 3 blue and 1 green means about a quarter of the requests reach green. Watch the errors and the logs of the canary. If all is well, scale green up and blue down, step by step.

> **Analogy:** the name comes from coal mines. Miners took a small bird, a canary, underground. Bad air harmed the bird first, which warned the miners in time. A canary release lets a few requests meet the danger first.

## Which one?

| Strategy | Users see | Going back |
| --- | --- | --- |
| Rolling update | A mix, for a short time | A new rollout |
| Blue/green | Old, then new, all at once | Immediate: switch the selector back |
| Canary | Mostly old, a few new | Remove the canary Pods |

Blue/green needs twice the Pods while both versions run. The other two need only a few extra.

> **Good to know:** a canary built with Pod counts is coarse: with 4 Pods the smallest share is 25%. Exact shares, such as 1%, need a tool that splits traffic by **weight**: an Ingress controller, the Gateway API (Level 7) or a **service mesh** (an extra layer that manages the traffic between Pods). The idea stays the same.

Press **play** on the right, then do both releases in the lab.

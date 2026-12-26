---
title: "Two special Services: headless and ExternalName"
scene:
  title: What DNS answers for each kind of Service
  grid: [24, 14]
  nodes:
    - {id: dns, kind: server, label: CoreDNS, sub: the cluster's DNS, tone: purple, at: [8, 0], size: [6, 3]}
    - {id: client, kind: pod, label: client, tone: slate, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: whoami, sub: 10.43.12.34, at: [8, 5], size: [6, 4]}
    - {id: p1, kind: pod, label: whoami-t5w1c, sub: 10.42.1.12, state: running, at: [17, 0], size: [7, 3]}
    - {id: p2, kind: pod, label: whoami-b9d4m, sub: 10.42.2.5, state: running, at: [17, 5.5], size: [7, 3]}
    - {id: p3, kind: pod, label: whoami-q3n8v, sub: 10.42.0.9, state: running, at: [17, 11], size: [7, 3]}
    - {id: ext, kind: db, label: database, sub: db.example.com, tone: amber, at: [8, 10.5], size: [6, 3.5], hidden: true}
  links:
    - {from: client, to: dns, dashed: true}
    - {from: client, to: svc}
    - {from: svc, to: p1, dashed: true}
    - {from: svc, to: p2, dashed: true}
    - {from: svc, to: p3, dashed: true}
  steps:
    - say: "A normal Service: DNS answers with **one** address, the ClusterIP. The Service then picks a Pod for the client."
      do:
        - send: {from: client, to: dns, label: "whoami ?"}
        - send: {from: dns, to: client, label: 10.43.12.34, tone: green}
        - send: {from: client, to: svc, tone: green}
        - send: {from: svc, to: p2, tone: green}
    - say: "A **headless** Service is created with `clusterIP: None`. It has no virtual IP, and kube-proxy sets up nothing for it."
      do:
        - set: {id: svc, label: headless, sub: "clusterIP: None", tone: slate}
        - pulse: [svc]
    - say: "Ask DNS for a headless Service, and the answer is the list of addresses of **the Pods themselves**."
      do:
        - send: {from: client, to: dns, label: "headless ?"}
        - send: {from: dns, to: client, label: 3 Pod IPs, tone: green}
        - pulse: [p1, p2, p3]
    - say: "The client chooses one and connects to that Pod directly. This matters when the Pods are not interchangeable, as in a database with one main Pod."
      do:
        - send: {from: client, to: p1, label: 10.42.1.12, tone: green}
        - pulse: [p1]
    - say: "An **ExternalName** Service has no Pods at all. It is an alias. For the name `db`, DNS answers: *that is another name for `db.example.com`*."
      do:
        - hide: [p1, p2, p3]
        - set: {id: svc, label: db, sub: ExternalName, tone: amber}
        - show: [ext]
        - send: {from: client, to: dns, label: "db ?"}
        - send: {from: dns, to: client, label: "= db.example.com", tone: amber}
    - say: "The client connects to that other address. Apps keep calling the short name `db`; only the Service knows where the database really lives."
      do:
        - send: {from: client, to: ext, label: db.example.com, tone: amber}
        - pulse: [ext]
lab:
  intro: "You will create one Service of each special kind and see what DNS answers for it. The lab makes sure the `whoami` Pods and the `api` Service in the namespace `payments` exist."
  setup: |
    kubectl get deployment whoami >/dev/null 2>&1 || kubectl create deployment whoami --image=traefik/whoami >/dev/null 2>&1
    kubectl scale deployment whoami --replicas=3 >/dev/null 2>&1
    kubectl delete pod -l app=quarantine --ignore-not-found --wait=false >/dev/null 2>&1
    kubectl create namespace payments >/dev/null 2>&1
    kubectl get deployment api -n payments >/dev/null 2>&1 || kubectl create deployment api --image=traefik/whoami --replicas=2 -n payments >/dev/null 2>&1
    kubectl get service api -n payments >/dev/null 2>&1 || kubectl expose deployment api --port=80 -n payments >/dev/null 2>&1
    kubectl delete service whoami-headless payments-api --ignore-not-found >/dev/null 2>&1
    kubectl rollout status deployment api -n payments --timeout=90s >/dev/null 2>&1 || true
    kubectl rollout status deployment whoami --timeout=60s >/dev/null 2>&1 || true
  steps:
    - do: "Create a headless Service for the `whoami` Pods. The only new line is `clusterIP: None`."
      file:
        path: whoami-headless.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: whoami-headless
          spec:
            clusterIP: None
            selector:
              app: whoami
            ports:
              - port: 80
      command: kubectl apply -f whoami-headless.yaml
      solution: |
        cat > whoami-headless.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: whoami-headless
        spec:
          clusterIP: None
          selector:
            app: whoami
          ports:
            - port: 80
        EOF
        kubectl apply -f whoami-headless.yaml
      expect:
        test: |
          [ "$(kubectl get service whoami-headless -o jsonpath='{.spec.clusterIP}')" = None ]
          [ "$(kubectl get service whoami-headless -o jsonpath='{.spec.selector.app}')" = whoami ]
    - do: "Look at it."
      command: kubectl get service whoami-headless
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b'
      note: "`CLUSTER-IP` is `None`. In the Cluster view the card says *headless (no virtual IP)*, but it still shows `→ 3 pods`: the selector works as always."
    - do: "Ask DNS what belongs to that name."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- nslookup whoami-headless.default.svc.cluster.local
      expect:
        cmd: '^(kubectl|k) run\b.*\bnslookup\b.*\bwhoami-headless\b'
        anyExit: true
      note: "Three addresses instead of one, and they start with `10.42.`: these are Pod addresses, not a ClusterIP."
    - do: "Compare them with the Pods' own addresses."
      command: kubectl get pods -l app=whoami -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "The same three IPs. A client of a headless Service talks to a Pod directly; nothing balances the load for it."
    - do: "Now an ExternalName Service. In lesson 4, Pods in `default` had to call `api.payments`. Give that Service a short local name, `payments-api`. `kubectl create service externalname NAME --external-name TARGET` creates the alias."
      command: kubectl create service externalname payments-api --external-name api.payments.svc.cluster.local
      expect:
        test: |
          [ "$(kubectl get service payments-api -o jsonpath='{.spec.type}')" = ExternalName ]
          [ "$(kubectl get service payments-api -o jsonpath='{.spec.externalName}')" = api.payments.svc.cluster.local ]
    - do: "Look at the alias."
      command: kubectl get service payments-api
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b'
      note: "`TYPE` is `ExternalName`, there is no `CLUSTER-IP`, and `EXTERNAL-IP` shows the name it points to. No selector, no Pods, no EndpointSlice."
    - do: "Your turn: call `http://payments-api` from a temporary Pod in the namespace `default`."
      solution: |
        kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://payments-api
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://payments-api\b'
      note: "`Hostname: api-…`: a Pod of the namespace `payments` answered a short name used in `default`. DNS followed the alias to the real Service."
---
Every Service you have built so far works the same way: one virtual IP, and behind it a set of Pods. Two special kinds break that pattern. You will use them less often, but you need to recognise them when you meet them.

## Headless: no virtual IP

```yaml
spec:
  clusterIP: None
  selector:
    app: whoami
  ports:
    - port: 80
```

Writing `clusterIP: None` makes a **headless** Service. It gets no virtual IP, and kube-proxy sets up nothing for it. Only the DNS name is left, and DNS answers differently:

| Service | What DNS answers for its name |
| --- | --- |
| Normal | One address: the ClusterIP |
| Headless | The addresses of **all its Ready Pods** |

The client receives the list and connects to a Pod **directly**. Use this when clients must reach individual Pods instead of "any one of them". The typical case is a database, where one Pod accepts changes and the others are copies. Level 6 combines headless Services with StatefulSets for exactly that.

## ExternalName: an alias for something elsewhere

```yaml
spec:
  type: ExternalName
  externalName: db.example.com
```

An **ExternalName** Service has no selector, no Pods and no IP. It is a single entry in the cluster's DNS: *"this name is another name for `db.example.com`"*.

Why is that useful? Your apps call `db`, everywhere and always. Where the database really lives (outside the cluster today, perhaps in Pods tomorrow) is decided in one place: the Service.

The same trick gives a Service of another namespace a short local name. That is what you do in the lab.

> **Careful:** an ExternalName Service only changes the *name lookup*. It forwards nothing and cannot change ports. The far side still receives requests addressed to the short name, which web servers and HTTPS certificates that expect the real name may refuse.

## All kinds side by side

| Kind | Virtual IP | How it finds its targets |
| --- | --- | --- |
| ClusterIP, NodePort, LoadBalancer | Yes | Selector → EndpointSlice |
| Headless | No | Selector → DNS lists the Pods |
| ExternalName | No | An alias that you write yourself |

Press **play** on the right to compare the three DNS answers.

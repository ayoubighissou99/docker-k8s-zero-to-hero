---
title: "DNS: calling Services by name"
scene:
  title: Who turns a name into an address?
  grid: [24, 14]
  boxes:
    - {id: nsd, label: namespace default, at: [0, 4.5], size: [15, 9.5]}
    - {id: nsp, label: namespace payments, at: [16, 4.5], size: [8, 9.5]}
  nodes:
    - {id: dns, kind: server, label: CoreDNS, sub: the cluster's DNS, tone: purple, at: [8, 0], size: [6, 3]}
    - {id: client, kind: pod, label: client, tone: slate, at: [1, 7], size: [5, 4]}
    - {id: svc, kind: service, label: whoami, sub: 10.43.12.34, at: [8, 7], size: [6, 4]}
    - {id: api, kind: service, label: api, sub: 10.43.77.21, at: [17, 7], size: [6, 4]}
  links:
    - {from: client, to: dns, dashed: true}
    - {from: client, to: svc}
  steps:
    - say: "Every Service gets a DNS name. A DNS server called **CoreDNS** runs inside the cluster and knows them all."
      do:
        - pulse: [dns]
    - say: "A Pod wants to call `http://whoami`. First it asks CoreDNS: *which address belongs to `whoami`?*"
      do:
        - send: {from: client, to: dns, label: "whoami ?"}
    - say: "The Pod lives in the namespace `default`, so the short name means `whoami.default.svc.cluster.local`. CoreDNS answers with the Service's ClusterIP."
      do:
        - send: {from: dns, to: client, label: 10.43.12.34, tone: green}
    - say: "Now the Pod connects to that IP. From here on, the Service does its usual work."
      do:
        - send: {from: client, to: svc, label: 10.43.12.34, tone: green}
        - pulse: [svc]
    - say: "Next the Pod asks for `api`. That Service lives in **another namespace**, `payments`. A short name is only looked up in the Pod's own namespace: not found."
      do:
        - send: {from: client, to: dns, label: "api ?"}
        - send: {from: dns, to: client, label: not found, tone: red}
    - say: "Add the namespace to the name: `api.payments`. Now CoreDNS finds the Service, and the call crosses the namespace border."
      do:
        - send: {from: client, to: dns, label: "api.payments ?"}
        - send: {from: dns, to: client, label: 10.43.77.21, tone: green}
        - send: {from: client, to: api, label: 10.43.77.21, tone: green}
        - pulse: [api]
lab:
  intro: "The lab has prepared a second app for you: a Deployment and a Service named `api`, in a new namespace called `payments`. You will call Services by name, inside one namespace and across two."
  setup: |
    kubectl get deployment whoami >/dev/null 2>&1 || kubectl create deployment whoami --image=traefik/whoami >/dev/null 2>&1
    kubectl scale deployment whoami --replicas=3 >/dev/null 2>&1
    kubectl delete pod -l app=quarantine --ignore-not-found --wait=false >/dev/null 2>&1
    kubectl get service whoami >/dev/null 2>&1 || kubectl expose deployment whoami --port=80 >/dev/null 2>&1
    kubectl create namespace payments >/dev/null 2>&1
    kubectl get deployment api -n payments >/dev/null 2>&1 || kubectl create deployment api --image=traefik/whoami --replicas=2 -n payments >/dev/null 2>&1
    kubectl get service api -n payments >/dev/null 2>&1 || kubectl expose deployment api --port=80 -n payments >/dev/null 2>&1
    kubectl rollout status deployment api -n payments --timeout=90s >/dev/null 2>&1 || true
    kubectl rollout status deployment whoami --timeout=60s >/dev/null 2>&1 || true
  steps:
    - do: "Ask the cluster's DNS for the full name of your Service. `nslookup` prints the address that belongs to a name."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- nslookup whoami.default.svc.cluster.local
      expect:
        cmd: '^(kubectl|k) run\b.*\bnslookup\b.*\bwhoami\b'
        anyExit: true
      note: "`Server:` is CoreDNS, the DNS server that every Pod asks. The `Address:` printed under `Name:` belongs to the Service: it is the same as the `CLUSTER-IP` that `kubectl get service whoami` shows."
    - do: "See how a Pod is told to use CoreDNS: print the DNS settings that Kubernetes puts into every Pod."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- cat /etc/resolv.conf
      expect:
        cmd: '^(kubectl|k) run\b.*\bresolv\.conf\b'
      note: "`nameserver` is the address of CoreDNS. The `search` line begins with `default.svc.cluster.local`, because this Pod runs in `default`: that ending is added to short names such as `whoami`."
    - do: "Look at the Service that waits in the other namespace."
      command: kubectl get service -n payments
      expect:
        cmd: '^(kubectl|k)\b(?=.*(payments|-A\b|--all-namespaces)).*\bget (services?|svc)\b'
      note: "A Service named `api`, with its own ClusterIP, in the namespace `payments`."
    - do: "Try to call it by its short name from a Pod in `default`. Expect an error."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://api
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://api(?![\w.-])'
        anyExit: true
      note: "`bad address 'api'`: the name was looked up as `api.default.svc.cluster.local`, and there is no Service `api` in `default`."
    - do: "Call it again, with the namespace added to the name."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://api.payments
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://api\.payments\b'
      note: "`Hostname: api-…`: a Pod of the other namespace answered. `<service>.<namespace>` works from everywhere in the cluster."
    - do: "Your turn, in the other direction: start the temporary Pod **in the namespace `payments`** (add `-n payments` to `kubectl run`) and call the `whoami` Service of the namespace `default` from there."
      solution: |
        kubectl run tmp-$RANDOM -n payments --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://whoami.default
      expect:
        cmd: '^(kubectl|k)\b(?=.*(-n|--namespace)[ =]?payments\b).*\brun\b.*\bwget\b.*http://whoami\.default\b'
      note: "From `payments`, plain `http://whoami` would fail for the same reason as before. The full name `whoami.default.svc.cluster.local` works too."
---
In the last lessons you called `http://whoami` and it simply worked. Something turned the name `whoami` into an IP address. That something is **DNS** (the Domain Name System: the service that translates names into addresses, on the internet and inside a cluster).

## CoreDNS: the cluster's phone book

Every Kubernetes cluster runs its own DNS server. It is called **CoreDNS**, and it runs as a Pod in the `kube-system` namespace. Each time a Service is created, CoreDNS learns its name and its ClusterIP.

Every Pod is set up to ask CoreDNS. The proof is the file `/etc/resolv.conf` inside any Pod:

```text
search default.svc.cluster.local svc.cluster.local cluster.local
nameserver 10.43.0.10
options ndots:5
```

- `nameserver` is the address of CoreDNS (it sits behind a Service too).
- `search` lists endings that are tried when a name is short. This Pod lives in the namespace `default`, so `whoami` is first tried as `whoami.default.svc.cluster.local`.

## Three ways to write the same name

| Name | Works from |
| --- | --- |
| `whoami` | Pods in the **same namespace** as the Service |
| `whoami.default` | Every namespace |
| `whoami.default.svc.cluster.local` | Every namespace (the full name) |

The pattern of the full name is always `<service>.<namespace>.svc.cluster.local`.

> **Common mistake:** calling a Service in another namespace by its short name. `http://api` only finds a Service named `api` in the **caller's own** namespace. To reach the Service `api` of the namespace `payments`, call `http://api.payments`.

This rule is a feature. Two teams can each have a Service called `api` in their own namespace, and neither disturbs the other.

> **Remember:** always call a Service by name, never by its ClusterIP. If someone deletes and re-creates the Service, the IP changes; the name does not.

Press **play** on the right to follow two lookups, then try them in the lab.

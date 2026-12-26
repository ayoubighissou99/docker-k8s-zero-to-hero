---
title: From NodePort to Ingress
scene:
  title: One front door for every app
  grid: [24, 14]
  boxes:
    - {id: cluster, label: Cluster, at: [7, 0], size: [17, 14]}
  nodes:
    - {id: visitor, kind: browser, label: Visitor, at: [0, 5.5], size: [5, 4]}
    - {id: rules, kind: file, label: Ingress rules, sub: host → Service, at: [8.5, 1], size: [7, 3], hidden: true}
    - {id: ctl, kind: ingress, label: Ingress controller, sub: Traefik, at: [8.5, 5.5], size: [7, 4], hidden: true}
    - {id: shop, kind: service, label: shop, sub: NodePort 30080, at: [17, 2], size: [6, 3]}
    - {id: blog, kind: service, label: blog, sub: NodePort 31007, at: [17, 10], size: [6, 3]}
  links:
    - {id: direct1, from: visitor, to: shop}
    - {id: direct2, from: visitor, to: blog}
    - {from: visitor, to: ctl}
    - {from: rules, to: ctl, dashed: true}
    - {from: ctl, to: shop}
    - {from: ctl, to: blog}
  steps:
    - say: "The Level 4 way: each app has its own **NodePort** Service. A visitor must know the address of a node *and* an odd port number for every app."
      do:
        - send: {from: visitor, to: shop, label: ":30080"}
        - send: {from: visitor, to: blog, label: ":31007"}
    - say: "Ten apps mean ten ports to remember and to open in the firewall. Nothing here can say *`shop.example` belongs to this app*, and HTTPS must be set up in every app."
      do:
        - set: {id: shop, tone: amber}
        - set: {id: blog, tone: amber}
        - pulse: [shop, blog]
    - say: "An **Ingress controller** is one HTTP proxy for the whole cluster, on the normal web ports 80 and 443. This lab uses **Traefik**. The Services can be plain ClusterIP again."
      do:
        - hide: [direct1, direct2]
        - show: [ctl]
        - set: {id: shop, sub: ClusterIP, tone: green}
        - set: {id: blog, sub: ClusterIP, tone: green}
    - say: "The proxy starts with no rules. You add them by creating **Ingress** objects, such as *host `shop.example` goes to Service `shop`*. The controller watches them and updates itself."
      do:
        - show: [rules]
        - send: {from: rules, to: ctl, label: rules, tone: purple}
        - pulse: [ctl]
    - say: "A request for `shop.example` arrives at the front door. The controller reads its `Host` header, finds the matching rule, and passes the request to Service `shop`."
      do:
        - send: {from: visitor, to: ctl, label: "Host: shop.example"}
        - send: {from: ctl, to: shop}
        - pulse: [shop]
    - say: "A request for `blog.example` comes through the same door, on the same port, and ends up at Service `blog`. One entry point, many apps."
      do:
        - send: {from: visitor, to: ctl, label: "Host: blog.example"}
        - send: {from: ctl, to: blog}
        - pulse: [blog]
lab:
  intro: "Your cluster already has an Ingress controller. Go and meet it before you give it any work."
  steps:
    - do: "List the **IngressClasses** of the cluster: the names under which Ingress controllers offer their service."
      command: kubectl get ingressclass
      expect:
        cmd: '^(kubectl|k) get ingressclass(es)?\b'
      note: "One class, called `traefik`. An Ingress that says `ingressClassName: traefik` is handled by this controller."
    - do: "The controller itself is an ordinary Pod. Find it among the system Pods (Level 1 showed you the `kube-system` namespace)."
      command: kubectl get pods -n kube-system
      expect:
        cmd: '^(kubectl|k) (?=.*(kube-system|\s-A\b|--all-namespaces)).*\bget (pods?|po)\b'
      note: "The Pod whose name starts with `traefik-` is the proxy. The `svclb-traefik-…` Pods next to it belong to the load balancer that opens its ports on every node."
    - do: "See how traffic reaches that Pod: through a Service, like any other app."
      command: kubectl get service traefik -n kube-system
      expect:
        cmd: '^(kubectl|k) (?=.*kube-system).*\bget (services?|svc)\b'
      note: "A `LoadBalancer` Service with ports **80** and **443**. This is the one front door. The lab connects `localhost:8880` in your terminal to its port 80, and `localhost:8843` to its port 443."
    - do: "Knock on the door. `-i` asks `curl` to print the status line and the headers of the answer too."
      predict:
        question: "The ingress controller is running, but no Ingress rule exists yet. What will it answer?"
        options:
          - text: "Nothing: the connection is refused"
          - text: "`404 Not Found`: it is listening, but knows no route"
            correct: true
          - text: "The page of one of your apps"
      command: curl -i http://localhost:8880/
      expect:
        cmd: '^curl\b.*localhost:8880'
      note: "`404 Not Found`, sent by Traefik. The door is open, but no Ingress rule exists yet, so the proxy does not know where to send you. Remember this answer: **`404 page not found` from the controller means that no rule matched the request**."
---
In Level 4 you opened an app to the outside world with a **NodePort** Service: a port between 30000 and 32767 that is open on every node. That is fine for one app. Now picture a company with ten web apps:

- ten odd port numbers that visitors must type, as in `http://203.0.113.7:31007`,
- no way to say "`shop.example` goes here and `blog.example` goes there",
- HTTPS certificates to install in every app, one by one.

A `LoadBalancer` Service per app gives clean port numbers, but in a cloud each load balancer costs money.

## The idea: one front door

Put **one** HTTP proxy at the edge of the cluster. All web traffic comes in through it, on the normal ports 80 and 443. For each request the proxy looks at the **host name** and the **path**, then passes the request to the right Service.

Kubernetes splits this job in two:

- An **Ingress** is an object that holds routing rules, for example "requests for host `shop.example` go to Service `shop`". It is only configuration. By itself it moves no traffic.
- An **Ingress controller** is the proxy that does the work. It runs as Pods in the cluster, reads every Ingress object, and routes requests the way the rules say.

> **Analogy:** an office building with one reception desk. The receptionist (the controller) sends each visitor to the right office, using the directory on the desk (the Ingress rules). The analogy stops here: this receptionist only understands HTTP and HTTPS. A database port still needs a Service of its own.

Kubernetes does not include an Ingress controller: each cluster installs one, such as NGINX, HAProxy or Traefik. This lab's cluster comes with **Traefik**. A cluster may run several controllers, so each one has an **IngressClass** (a name that an Ingress uses to choose its controller). Here the class is `traefik`.

## How the proxy tells sites apart

Many host names can point to the same IP address. To tell them apart, every HTTP request carries a `Host` header: the name the visitor typed in the address bar.

In the lab, the front door is at `http://localhost:8880` (and `https://localhost:8843` for HTTPS). No DNS server knows a name like `shop.example`, so you will write the header by hand with `curl -H`:

```bash
curl -H 'Host: shop.example' http://localhost:8880/
```

## Side by side

| | A NodePort or LoadBalancer per app | Ingress |
| --- | --- | --- |
| Entry points | One per app | One for all apps |
| Chooses the app by | Port number or IP address | Host name and path |
| HTTPS certificates | In every app | In one place, at the door |
| Works for | Any TCP or UDP traffic | HTTP and HTTPS only |

Press **play** on the right to watch the change. Then meet your cluster's controller in the lab below.

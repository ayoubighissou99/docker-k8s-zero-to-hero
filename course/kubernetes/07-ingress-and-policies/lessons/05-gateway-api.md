---
title: "What comes next: the Gateway API"
scene:
  title: Three objects, three roles
  grid: [24, 16]
  nodes:
    - {id: vendor, kind: user, label: Controller maker, at: [1, 0.5], size: [6, 3]}
    - {id: ops, kind: user, label: Cluster team, at: [9, 0.5], size: [6, 3]}
    - {id: dev, kind: user, label: App team, at: [17, 0.5], size: [6, 3]}
    - {id: gc, kind: config, label: GatewayClass, sub: the controller, at: [1, 5.5], size: [6, 3], hidden: true}
    - {id: gw, kind: ingress, label: Gateway, sub: the door, at: [9, 5.5], size: [6, 3], hidden: true}
    - {id: rt, kind: file, label: HTTPRoute, sub: the rules, at: [17, 5.5], size: [6, 3], hidden: true}
    - {id: visitor, kind: browser, label: Visitor, at: [1, 12], size: [5, 3], hidden: true}
    - {id: v1, kind: service, label: api v1, at: [11, 12], size: [5, 3], hidden: true}
    - {id: v2, kind: service, label: api v2, at: [18, 12], size: [5, 3], hidden: true}
  links:
    - {from: vendor, to: gc}
    - {from: ops, to: gw}
    - {from: dev, to: rt}
    - {from: gw, to: gc, dashed: true}
    - {from: rt, to: gw, dashed: true}
    - {from: visitor, to: gw}
    - {from: gw, to: v1}
    - {from: gw, to: v2}
  steps:
    - say: "An Ingress puts everything in one object. The **Gateway API** splits the same job into three kinds of object, each written by the people responsible for that part."
      do:
        - pulse: [vendor, ops, dev]
    - say: "A **GatewayClass** names a controller, like an IngressClass. It arrives with the controller you install."
      do:
        - show: [gc]
        - send: {from: vendor, to: gc, tone: purple}
    - say: "A **Gateway** is the door itself: which ports are open, which certificates are used, and which namespaces may attach routes. The cluster team owns it."
      do:
        - show: [gw]
        - send: {from: ops, to: gw, tone: purple}
        - send: {from: gw, to: gc, label: class}
    - say: "An **HTTPRoute** holds the routing rules of one app: hosts, paths, headers. The app team writes it in its own namespace and attaches it to a Gateway."
      do:
        - show: [rt]
        - send: {from: dev, to: rt, tone: purple}
        - send: {from: rt, to: gw, label: attach}
    - say: "Requests enter through the Gateway and follow the routes attached to it, down to a Service. So far, this is what an Ingress does."
      do:
        - show: [visitor, v1]
        - send: {from: visitor, to: gw}
        - send: {from: gw, to: v1}
    - say: "A route can do more, in a standard way. Each backend has a `weight`: here 90% of the requests go to version 1 and 10% try version 2. With Ingress, this needs controller-specific extras."
      do:
        - show: [v2]
        - send: {from: gw, to: v1, label: "90%"}
        - send: {from: gw, to: v2, label: "10%", tone: amber}
---
Ingress does its job, and you will meet it in almost every cluster. It also shows its age. This lesson is theory only: no lab, just a map of where things are going.

## Where Ingress falls short

- **It only knows host and path.** Sending 10% of the visitors to a new version, matching on a header, rewriting a path, routing plain TCP: none of this is in the Ingress standard.
- **Each controller filled the gaps in its own way**, mostly with **annotations** (the free-form notes in `metadata` from Level 2). A manifest full of NGINX annotations does nothing on Traefik. Your Ingress is no longer portable.
- **One object mixes two jobs.** The people who run the front door (ports, certificates) and the people who own an app (its paths) have to edit the same kind of object.

The Ingress API is **frozen**: it stays supported, but it gets no new features.

## The Gateway API

The **Gateway API** is the newer family of Kubernetes objects for the same job. It splits the work by role:

| Object | Written by | What it says |
| --- | --- | --- |
| `GatewayClass` | The maker of the controller | "Gateways of this class are handled by me" (like an IngressClass) |
| `Gateway` | The cluster team | The door: ports, protocols, certificates, and who may attach routes |
| `HTTPRoute` | An app team | The rules: hosts, paths, headers, and the Services behind them |

A route looks familiar:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: shop-api
spec:
  parentRefs:
    - name: main-gateway        # the Gateway this route attaches to
  hostnames:
    - shop.example
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /api
      backendRefs:
        - name: api
          port: 80
          weight: 90
        - name: api-v2
          port: 80
          weight: 10
```

Host, path and Service are all there. The new parts are `parentRefs`, which attaches the route to a Gateway, and `weight`, which splits traffic between two Services.

## Why it is replacing Ingress

- **More in the standard:** header matching, redirects, path rewriting and traffic splitting work the same way on every controller.
- **More protocols:** other route kinds exist next to `HTTPRoute`, for example `GRPCRoute`.
- **Clear ownership:** the cluster team controls the Gateway and decides which namespaces may attach routes. App teams only touch their own routes.

> **Analogy:** an Ingress is a single form on which the building manager and every tenant write. The Gateway API gives the manager one form for the door and each tenant a form for their own office.

## What this means for you

Learn Ingress first, as you just did: the ideas (one door, host and path rules, TLS at the door) carry over unchanged. New projects increasingly start with the Gateway API, and most controllers, Traefik included, support both.

> **Good to know:** your lab cluster already knows these kinds. `kubectl api-resources --api-group=gateway.networking.k8s.io` lists them. This course does not build on them further.

Press **play** to see who writes what. The next lesson moves from the front door to the doors inside the cluster.

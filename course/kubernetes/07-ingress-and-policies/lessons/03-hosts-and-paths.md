---
title: Routing by path
scene:
  title: One host, several Services
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: curl, at: [0, 5.5], size: [5, 3]}
    - {id: ctl, kind: ingress, label: Traefik, sub: shop.example, at: [7, 5], size: [6, 4]}
    - {id: web, kind: service, label: Service web, at: [17, 0.5], size: [7, 3]}
    - {id: api, kind: service, label: Service api, at: [17, 5.5], size: [7, 3]}
    - {id: blog, kind: service, label: Service blog, at: [17, 10.5], size: [7, 3], hidden: true}
  links:
    - {from: you, to: ctl}
    - {from: ctl, to: web, label: "/"}
    - {from: ctl, to: api, label: "/api"}
    - {from: ctl, to: blog, label: "/blog"}
  steps:
    - say: "One host, two rules. Paths that start with `/api` go to Service `api`. The rule `/` catches everything else and sends it to Service `web`."
      do:
        - pulse: [web, api]
    - say: "A request for `/cart`. Only the rule `/` matches, so `web` gets it."
      do:
        - send: {from: you, to: ctl, label: "/cart"}
        - send: {from: ctl, to: web}
        - pulse: [web]
    - say: "A request for `/api/orders` matches **both** rules. The longest matching path wins, so `api` gets it."
      do:
        - send: {from: you, to: ctl, label: "/api/orders"}
        - send: {from: ctl, to: api}
        - pulse: [api]
    - say: "The path is passed on unchanged. The `api` Pod receives `/api/orders`, not `/orders`, so the app must expect the prefix."
      do:
        - set: {id: api, sub: "GET /api/orders"}
        - pulse: [api]
    - say: "A third entry in the same list adds a third app. `/blog` and everything below it now go to Service `blog`."
      do:
        - set: {id: api, sub: ""}
        - show: [blog]
        - send: {from: you, to: ctl, label: "/blog/2024"}
        - send: {from: ctl, to: blog}
        - pulse: [blog]
    - say: "Visitors see one site, `shop.example`. Behind the door, three Services share the work, and each one only receives its own part of the address space."
      do:
        - pulse: [web, api, blog]
lab:
  intro: "The shop gets a second app: `api`. You will serve it under the same host name, on the path `/api`."
  setup: |
    kubectl create namespace shop >/dev/null 2>&1 || true
    kubectl delete networkpolicy --all -n shop >/dev/null 2>&1 || true
    kubectl apply -f - >/dev/null <<'EOF'
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: web, namespace: shop}
    spec:
      replicas: 2
      selector: {matchLabels: {app: web}}
      template:
        metadata: {labels: {app: web, role: web}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: web, namespace: shop}
    spec: {selector: {app: web}, ports: [{port: 80, targetPort: 80}]}
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: blog, namespace: shop}
    spec:
      replicas: 1
      selector: {matchLabels: {app: blog}}
      template:
        metadata: {labels: {app: blog, role: blog}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: blog, namespace: shop}
    spec: {selector: {app: blog}, ports: [{port: 80, targetPort: 80}]}
    ---
    apiVersion: apps/v1
    kind: Deployment
    metadata: {name: api, namespace: shop}
    spec:
      replicas: 1
      selector: {matchLabels: {app: api}}
      template:
        metadata: {labels: {app: api, role: api}}
        spec:
          containers:
            - {name: whoami, image: traefik/whoami, ports: [{containerPort: 80}]}
    ---
    apiVersion: v1
    kind: Service
    metadata: {name: api, namespace: shop}
    spec: {selector: {app: api}, ports: [{port: 80, targetPort: 80}]}
    ---
    apiVersion: networking.k8s.io/v1
    kind: Ingress
    metadata: {name: shop, namespace: shop}
    spec:
      ingressClassName: traefik
      rules:
        - host: shop.example
          http:
            paths:
              - path: /
                pathType: Prefix
                backend: {service: {name: web, port: {number: 80}}}
    EOF
    kubectl rollout status deployment/web -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/api -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/blog -n shop --timeout=120s >/dev/null 2>&1 || true
  steps:
    - do: "Ask the shop for `/api/orders` before changing anything. Which app answers?"
      command: "curl -H 'Host: shop.example' http://localhost:8880/api/orders"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880/api/orders)'
      note: "`Hostname: web-…`. The only rule is `/`, and every path starts with `/`, so `web` receives everything."
    - do: "Replace the manifest with this version, which has a second path, then apply it. `apply` updates the existing Ingress."
      file:
        path: shop-ingress.yaml
        content: |
          apiVersion: networking.k8s.io/v1
          kind: Ingress
          metadata:
            name: shop
            namespace: shop
          spec:
            ingressClassName: traefik
            rules:
              - host: shop.example
                http:
                  paths:
                    - path: /
                      pathType: Prefix
                      backend:
                        service:
                          name: web
                          port:
                            number: 80
                    - path: /api
                      pathType: Prefix
                      backend:
                        service:
                          name: api
                          port:
                            number: 80
      command: kubectl apply -f shop-ingress.yaml
      solution: |
        cat > shop-ingress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: Ingress
        metadata:
          name: shop
          namespace: shop
        spec:
          ingressClassName: traefik
          rules:
            - host: shop.example
              http:
                paths:
                  - path: /
                    pathType: Prefix
                    backend:
                      service:
                        name: web
                        port:
                          number: 80
                  - path: /api
                    pathType: Prefix
                    backend:
                      service:
                        name: api
                        port:
                          number: 80
        EOF
        kubectl apply -f shop-ingress.yaml
      expect:
        test: |
          kubectl get ingress shop -n shop -o jsonpath='{range .spec.rules[*].http.paths[*]}{.path}={.backend.service.name}{"\n"}{end}' | grep -qx '/api=api'
      note: "`ingress.networking.k8s.io/shop configured`: the same object, with one more path."
    - do: "Ask for `/api/orders` again."
      command: "curl -H 'Host: shop.example' http://localhost:8880/api/orders"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880/api/orders)'
        test: |
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/api/orders | grep -q '^Hostname: api-'
      wait: 30
      note: "`Hostname: api-…` this time. Look at the line `GET /api/orders HTTP/1.1` too: the app received the **full** path. The controller did not cut `/api` off."
    - do: "Check that the other pages still go to `web`."
      command: "curl -H 'Host: shop.example' http://localhost:8880/cart"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880/cart)'
      note: "`Hostname: web-…`. `/cart` matches only the rule `/`."
    - do: "Read the whole routing table of this Ingress in one place."
      command: kubectl describe ingress shop -n shop
      expect:
        cmd: '^(kubectl|k) .*\bdescribe (ingress(es)?|ing)\b.*\bshop\b'
      note: "Under `Rules`, each path is followed by its Service and, in brackets, the addresses of the Pods behind it. A Service with a typing mistake would show an error here instead of addresses."
    - do: "Your turn. Add a third path to the same Ingress: on `shop.example`, `/blog` and everything below it (for example `/blog/2024`) must go to Service `blog` (port 80). Edit `shop-ingress.yaml` with the **Files** button, then apply it and test it with `curl`."
      solution: |
        cat > shop-ingress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: Ingress
        metadata:
          name: shop
          namespace: shop
        spec:
          ingressClassName: traefik
          rules:
            - host: shop.example
              http:
                paths:
                  - path: /
                    pathType: Prefix
                    backend:
                      service:
                        name: web
                        port:
                          number: 80
                  - path: /api
                    pathType: Prefix
                    backend:
                      service:
                        name: api
                        port:
                          number: 80
                  - path: /blog
                    pathType: Prefix
                    backend:
                      service:
                        name: blog
                        port:
                          number: 80
        EOF
        kubectl apply -f shop-ingress.yaml
      expect:
        test: |
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/blog/2024 | grep -q '^Hostname: blog-'
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/cart | grep -q '^Hostname: web-'
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/api/orders | grep -q '^Hostname: api-'
      wait: 30
      note: "Three Services behind one host name, and the earlier routes still work. The blog is now reachable in two ways: as `blog.example`, and as `shop.example/blog`."
---
A real site is often several apps behind one name. The pages come from one app and the API from another, but visitors only know `shop.example`. An Ingress rule can split one host by **path**.

## Several paths in one rule

`paths` is a list. Add one entry per destination:

```yaml
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: web
                port:
                  number: 80
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api
                port:
                  number: 80
```

## How a path is matched

Every path needs a `pathType`:

| `pathType` | `path: /api` matches | It does not match |
| --- | --- | --- |
| `Prefix` | `/api`, `/api/`, `/api/orders` | `/apiary` |
| `Exact` | `/api` only | `/api/`, `/api/orders` |

- In the Ingress standard, `Prefix` compares whole **segments** (the parts between the slashes), not letters. That is why `/apiary` is not under `/api`.
- When several paths match a request, the **longest** one wins. The order in the file does not matter.
- `path: /` with `Prefix` matches everything. It is the catch-all for whatever no longer path claimed.

> **Careful:** controllers do not all follow the fine print in the same way. Some compare prefixes letter by letter, so that `/api` also catches `/apiary`. Choose paths that cannot be mistaken for each other, and test the ones that matter with `curl`.

## The path is not rewritten

The controller passes the request on as it came. For `/api/orders`, the `api` app receives `/api/orders`, not `/orders`. The app has to expect that prefix. Controllers can remove a prefix with their own extra settings, but that is outside the Ingress standard and differs from one controller to the next.

> **Good to know:** there are two kinds of 404. `404 page not found` from Traefik means no rule matched. A 404 page that looks like your app means the rule matched, and the app does not know that path, often because of the prefix.

## Several hosts

`rules` is a list too, so one Ingress can hold several hosts, each with its own paths. You can also create one Ingress per host, as you did with `shop` and `blog`. The controller merges all the rules of the cluster into one routing table. Separate objects are handy when different teams own different sites.

Paths are matched after the host. A request for `blog.example/api` never looks at the paths of `shop.example`.

Press **play** to see which rule wins, then do the lab.

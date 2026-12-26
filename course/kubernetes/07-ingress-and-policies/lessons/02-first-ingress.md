---
title: Your first Ingress
scene:
  title: The journey of one request
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: curl, at: [0, 5.5], size: [5, 3]}
    - {id: rules, kind: file, label: Ingress shop, sub: shop.example → web, at: [6.5, 0.5], size: [7, 3], hidden: true}
    - {id: ctl, kind: ingress, label: Traefik, sub: "port 8880", at: [7, 5], size: [6, 4]}
    - {id: none, kind: cross, label: "404", sub: no rule matched, at: [7, 10.5], size: [6, 3], hidden: true}
    - {id: svc, kind: service, label: Service web, at: [16, 0.5], size: [7, 3]}
    - {id: p1, kind: pod, label: web Pod, at: [18, 5], size: [5, 3], state: running}
    - {id: p2, kind: pod, label: web Pod, at: [18, 9.5], size: [5, 3], state: running}
  links:
    - {from: you, to: ctl}
    - {from: rules, to: ctl, dashed: true}
    - {from: ctl, to: svc, dashed: true}
    - {from: ctl, to: p1}
    - {from: ctl, to: p2}
  steps:
    - say: "You send a request to the front door. The `Host` header says which site you want."
      do:
        - send: {from: you, to: ctl, label: "Host: shop.example"}
        - pulse: [ctl]
    - say: "Traefik searches the Ingress rules it knows. No Ingress exists yet, so nothing matches and it answers `404 page not found`."
      do:
        - show: [none]
        - send: {from: ctl, to: you, label: "404", tone: red}
    - say: "You apply the Ingress `shop`. Traefik watches the API server, like every controller, and picks up the new rule within a second or two."
      do:
        - hide: [none]
        - show: [rules]
        - send: {from: rules, to: ctl, label: new rule, tone: purple}
        - pulse: [ctl]
    - say: "The same request again. Now the host matches the rule, and the rule names Service `web`. Traefik asks which Pods are behind that Service."
      do:
        - send: {from: you, to: ctl, label: "Host: shop.example"}
        - pulse: [rules]
        - send: {from: ctl, to: svc, label: "Pods of web?", tone: purple}
    - say: "It passes the request to one of those Pods, and the answer travels back through the door. The Pods run `traefik/whoami`, which replies with its own name."
      do:
        - send: {from: ctl, to: p1}
        - send: {from: p1, to: you, label: "Hostname: web-…", tone: green}
    - say: "A request for a host that no rule names still gets `404`. An Ingress opens exactly what its rules say, and nothing more."
      do:
        - send: {from: you, to: ctl, label: "Host: nobody.example"}
        - show: [none]
        - send: {from: ctl, to: you, label: "404", tone: red}
lab:
  intro: "The lab has prepared a namespace called `shop` with two small apps, `web` and `blog`. You will open `web` to the outside as `shop.example`."
  setup: |
    kubectl create namespace shop >/dev/null 2>&1 || true
    kubectl delete networkpolicy --all -n shop >/dev/null 2>&1 || true
    kubectl delete ingress shop blog -n shop --ignore-not-found >/dev/null 2>&1 || true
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
    EOF
    kubectl rollout status deployment/web -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/blog -n shop --timeout=120s >/dev/null 2>&1 || true
  steps:
    - do: "Look at what is waiting in the `shop` namespace."
      command: kubectl get deployments,services -n shop
      expect:
        cmd: '^(kubectl|k) (?=.*\bshop\b).*\bget\b.*\b(deploy|svc|service|all)'
      note: "Two Deployments, and one **ClusterIP** Service in front of each. Nothing here is reachable from outside the cluster yet."
    - do: "Ask the front door for `shop.example`. `-H` adds a header to the request: here, the name of the site you want."
      command: "curl -H 'Host: shop.example' http://localhost:8880/"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880)'
      note: "`404 page not found`: Traefik has no rule for this host."
    - do: "Create the Ingress manifest, then apply it. It says: requests for host `shop.example`, whatever the path, go to Service `web` on port 80."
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
        EOF
        kubectl apply -f shop-ingress.yaml
      expect:
        test: |
          [ "$(kubectl get ingress shop -n shop -o jsonpath='{.spec.rules[0].host}')" = shop.example ]
          [ "$(kubectl get ingress shop -n shop -o jsonpath='{.spec.rules[0].http.paths[0].backend.service.name}')" = web ]
      note: "The file names its own namespace (`namespace: shop`), so `apply` needs no `-n`. In the **Cluster** view on the right, the Ingress appears with its rule: host and path, then the Service."
    - do: "List the Ingresses of the namespace. `ing` is the short name."
      command: kubectl get ingress -n shop
      expect:
        cmd: '^(kubectl|k) .*\bget (ingress(es)?|ing)\b'
      note: "`CLASS` is the controller, `HOSTS` the names this Ingress answers for. `ADDRESS` fills in after a few seconds: it is where the controller listens (the nodes' IP addresses)."
    - do: "Send the same request as before."
      command: "curl -H 'Host: shop.example' http://localhost:8880/"
      expect:
        cmd: '^curl\b(?=.*shop\.example)(?=.*localhost:8880)'
        test: |
          curl -fsS -m 5 -H 'Host: shop.example' http://localhost:8880/ | grep -q '^Hostname: web-'
      wait: 30
      note: "`Hostname: web-…` is the Pod that answered. Run it a few times: the two `web` Pods take turns. Lower down, `X-Forwarded-Host` and `X-Forwarded-For` are headers that Traefik added to tell the app about the original request."
    - do: "Now ask for a host that no rule mentions. `-i` also prints the status line."
      command: "curl -i -H 'Host: nobody.example' http://localhost:8880/"
      expect:
        cmd: '^curl\b(?=.*nobody\.example)(?=.*localhost:8880)'
      note: "`404` again. Same door, same port, but no rule for that name."
    - do: "Your turn. Make the host `blog.example` reach the Service `blog` (port 80) in the `shop` namespace. Create a second Ingress, named `blog`, then test it with `curl`."
      solution: |
        kubectl create ingress blog -n shop --class=traefik --rule="blog.example/*=blog:80"
        curl -H 'Host: blog.example' http://localhost:8880/
      expect:
        test: |
          kubectl get ingress blog -n shop >/dev/null
          curl -fsS -m 5 -H 'Host: blog.example' http://localhost:8880/ | grep -q '^Hostname: blog-'
      wait: 30
      note: "Two Ingress objects, two hosts, one front door. Copying `shop-ingress.yaml` and changing three words works just as well as the one-line command."
---
The front door is open, but Traefik answers `404` to everybody. It needs a rule. You write rules as **Ingress** objects.

## The manifest

```yaml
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
```

Read `spec` from top to bottom:

- `ingressClassName: traefik` chooses the controller that will handle this Ingress.
- `rules` is a list. Each rule starts with a `host`: the name that must be in the request's `Host` header.
- `paths` says where requests for that host go. `path: /` with `pathType: Prefix` means "every path that starts with `/`", which is every path. The next lesson does more with paths.
- `backend.service` is the destination: a Service `name` and one of its `port` numbers.

Three facts save a lot of searching later:

- An Ingress points to a **Service**, never directly to Pods or Deployments.
- That Service must live in the **same namespace** as the Ingress.
- The port is the Service's own `port`, not the `targetPort` of the containers (Level 4).

The Service can stay a plain ClusterIP: only the controller needs to reach it, and the controller is inside the cluster.

> **Good to know:** `kubectl create ingress shop --class=traefik --rule="shop.example/*=web:80"` builds the same object in one line. With `--dry-run=client -o yaml` (Level 2) it prints a manifest for you to start from.

## Testing without DNS

On the internet, the name `shop.example` would point to your cluster's address in DNS. In the lab you play the visitor yourself and write the header by hand:

```bash
curl -H 'Host: shop.example' http://localhost:8880/
```

The `web` Pods run `traefik/whoami`, the small server from Level 4 that answers with its own Pod name and a copy of the request it received. That makes routing visible: the first line of the answer tells you which Pod you reached.

## Reading an Ingress

```bash
kubectl get ingress -n shop          # one line per Ingress: class, hosts, address
kubectl describe ingress shop -n shop   # every rule, and the Pods behind each Service
```

> **Key idea:** an Ingress is only a rule. The controller makes it real. If the answer is `404 page not found`, the controller found no rule for that host and path.

Press **play** to follow one request, then do the lab.

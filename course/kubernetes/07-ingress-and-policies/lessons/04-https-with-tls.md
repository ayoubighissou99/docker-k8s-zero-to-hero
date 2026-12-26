---
title: HTTPS at the front door
scene:
  title: Where the encryption ends
  grid: [24, 14]
  boxes:
    - {id: cluster, label: Cluster, at: [6.5, 0], size: [17.5, 14]}
  nodes:
    - {id: you, kind: browser, label: Visitor, at: [0, 5.5], size: [5, 3]}
    - {id: sec, kind: secret, label: Secret shop-tls, sub: tls.crt + tls.key, at: [8, 1], size: [7, 3], hidden: true}
    - {id: ctl, kind: ingress, label: Traefik, sub: "port 8843", at: [8.5, 5.5], size: [6, 4]}
    - {id: ing, kind: file, label: Ingress shop, sub: "tls: shop-tls", at: [8, 10.5], size: [7, 2.5], hidden: true}
    - {id: svc, kind: service, label: Service web, at: [17, 2], size: [6, 3]}
    - {id: pod, kind: pod, label: web Pod, sub: plain HTTP, at: [17, 7.5], size: [6, 3], state: running}
  links:
    - {from: you, to: ctl}
    - {from: sec, to: ctl, dashed: true}
    - {from: ing, to: ctl, dashed: true}
    - {from: ctl, to: pod}
    - {from: svc, to: pod, dashed: true}
  steps:
    - say: "HTTPS needs a **certificate** (a public proof of the site's name) and a **private key** that only the site holds. Without one of yours, Traefik answers with a stand-in certificate it made up."
      do:
        - send: {from: you, to: ctl, label: "https://shop.example"}
        - send: {from: ctl, to: you, label: "CN=TRAEFIK DEFAULT CERT", tone: amber}
    - say: "You store your certificate and key in a **Secret** of type `kubernetes.io/tls`, in the same namespace as the Ingress."
      do:
        - show: [sec]
        - pulse: [sec]
    - say: "A `tls` section in the Ingress says: for host `shop.example`, use the Secret `shop-tls`. The controller loads the pair from the Secret."
      do:
        - show: [ing]
        - send: {from: ing, to: ctl, label: "tls:", tone: purple}
        - send: {from: sec, to: ctl, label: cert + key, tone: red}
    - say: "The visitor starts a TLS connection and names the host it wants. Traefik now presents **your** certificate, and the connection is encrypted."
      do:
        - send: {from: you, to: ctl, label: "https://shop.example"}
        - send: {from: ctl, to: you, label: "CN=shop.example", tone: green}
    - say: "The encryption **ends at the controller**. Traefik decrypts the request and passes it to the Pod as plain HTTP. The app needs no certificate at all."
      do:
        - send: {from: ctl, to: pod, label: plain HTTP}
        - pulse: [pod]
    - say: "One place holds the certificates for every site behind the door. Renewing one means replacing one Secret, not rebuilding an app."
      do:
        - pulse: [sec, ctl]
lab:
  intro: "You will create a certificate for `shop.example`, hand it to the cluster as a Secret, and switch the Ingress to HTTPS."
  setup: |
    kubectl create namespace shop >/dev/null 2>&1 || true
    kubectl delete networkpolicy --all -n shop >/dev/null 2>&1 || true
    kubectl delete secret shop-tls blog-tls -n shop --ignore-not-found >/dev/null 2>&1 || true
    rm -f ~/shop.crt ~/shop.key ~/blog.crt ~/blog.key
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
              - path: /api
                pathType: Prefix
                backend: {service: {name: api, port: {number: 80}}}
    ---
    apiVersion: networking.k8s.io/v1
    kind: Ingress
    metadata: {name: blog, namespace: shop}
    spec:
      ingressClassName: traefik
      rules:
        - host: blog.example
          http:
            paths:
              - path: /
                pathType: Prefix
                backend: {service: {name: blog, port: {number: 80}}}
    EOF
    kubectl rollout status deployment/web -n shop --timeout=120s >/dev/null 2>&1 || true
    kubectl rollout status deployment/blog -n shop --timeout=120s >/dev/null 2>&1 || true
  steps:
    - do: "Look at the certificate that the HTTPS port shows for `shop.example` today. `--resolve` tells `curl` where the name lives, `-k` accepts a certificate that no authority signed, and `-v` prints the TLS conversation. The `grep` keeps only the line that names the certificate's owner."
      command: "curl -kv --resolve shop.example:8843:127.0.0.1 https://shop.example:8843/ 2>&1 | grep subject:"
      expect:
        cmd: '^curl\b(?=.*shop\.example:8843)(?=.*\s(-[a-zA-Z]*v[a-zA-Z]*|--verbose)\b)'
      note: "`CN=TRAEFIK DEFAULT CERT`. Traefik has no certificate for this host, so it shows one it generated for itself. A browser would warn the visitor."
    - do: "Create your own certificate and private key with `openssl`. `-x509` makes a self-signed certificate, `-nodes` leaves the key without a password, `-newkey rsa:2048` creates a new key, and `-subj` sets the name the certificate is for."
      command: 'openssl req -x509 -nodes -newkey rsa:2048 -days 365 -keyout shop.key -out shop.crt -subj "/CN=shop.example"'
      expect:
        test: |
          openssl x509 -in ~/shop.crt -noout -subject | grep -q 'shop\.example'
          [ -s ~/shop.key ]
      note: "Two new files in your home folder: `shop.crt` (the certificate, public) and `shop.key` (the private key, to be kept secret)."
    - do: "Store the pair in the cluster as a TLS Secret, in the namespace of the Ingress."
      command: kubectl create secret tls shop-tls --cert=shop.crt --key=shop.key -n shop
      expect:
        test: |
          [ "$(kubectl get secret shop-tls -n shop -o jsonpath='{.type}')" = kubernetes.io/tls ]
      note: "`kubectl get secret shop-tls -n shop` shows the type `kubernetes.io/tls` and two data entries: `tls.crt` and `tls.key`."
    - do: "Add a `tls` section to the Ingress: for the host `shop.example`, use the Secret `shop-tls`. Create this version of the file and apply it."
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
            tls:
              - hosts:
                  - shop.example
                secretName: shop-tls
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
          tls:
            - hosts:
                - shop.example
              secretName: shop-tls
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
          [ "$(kubectl get ingress shop -n shop -o jsonpath='{.spec.tls[0].secretName}')" = shop-tls ]
      note: "`kubectl get ingress -n shop` now lists `80, 443` in the `PORTS` column for `shop`."
    - do: "Visit the shop over HTTPS."
      command: "curl -k --resolve shop.example:8843:127.0.0.1 https://shop.example:8843/"
      expect:
        cmd: '^curl\b(?=.*shop\.example:8843)'
        test: |
          curl -fsSk -m 5 --resolve shop.example:8843:127.0.0.1 https://shop.example:8843/ | grep -q '^Hostname: web-'
      wait: 30
      note: "The `web` Pod answers. Find `X-Forwarded-Proto: https` in its reply: Traefik tells the app that the visitor came over HTTPS, although the Pod itself received plain HTTP."
    - do: "Check which certificate the door shows now, with the command from the first step."
      command: "curl -kv --resolve shop.example:8843:127.0.0.1 https://shop.example:8843/ 2>&1 | grep subject:"
      expect:
        cmd: '^curl\b(?=.*shop\.example:8843)(?=.*\s(-[a-zA-Z]*v[a-zA-Z]*|--verbose)\b)'
        test: |
          echo | openssl s_client -connect localhost:8843 -servername shop.example 2>/dev/null | openssl x509 -noout -subject | grep -q 'shop\.example'
      wait: 30
      note: "`subject: CN=shop.example`: your certificate. It is self-signed, so `curl` still needs `-k`. A certificate from a real authority would be stored and used in exactly the same way."
    - do: "Your turn. Give `blog.example` HTTPS as well: create a certificate and key for that name, store them in a TLS Secret called `blog-tls` in the `shop` namespace, and make the Ingress `blog` use it."
      solution: |
        openssl req -x509 -nodes -newkey rsa:2048 -days 365 -keyout blog.key -out blog.crt -subj "/CN=blog.example"
        kubectl create secret tls blog-tls --cert=blog.crt --key=blog.key -n shop
        cat > blog-ingress.yaml <<'EOF'
        apiVersion: networking.k8s.io/v1
        kind: Ingress
        metadata:
          name: blog
          namespace: shop
        spec:
          ingressClassName: traefik
          tls:
            - hosts:
                - blog.example
              secretName: blog-tls
          rules:
            - host: blog.example
              http:
                paths:
                  - path: /
                    pathType: Prefix
                    backend:
                      service:
                        name: blog
                        port:
                          number: 80
        EOF
        kubectl apply -f blog-ingress.yaml
      expect:
        test: |
          [ "$(kubectl get secret blog-tls -n shop -o jsonpath='{.type}')" = kubernetes.io/tls ]
          [ "$(kubectl get ingress blog -n shop -o jsonpath='{.spec.tls[0].secretName}')" = blog-tls ]
          echo | openssl s_client -connect localhost:8843 -servername blog.example 2>/dev/null | openssl x509 -noout -subject | grep -q 'blog\.example'
          curl -fsSk -m 5 --resolve blog.example:8843:127.0.0.1 https://blog.example:8843/ | grep -q '^Hostname: blog-'
      wait: 30
      note: "Two hosts, two certificates, one HTTPS port. Traefik picks the certificate by the host name that the visitor asks for at the start of the TLS connection."
---
So far the shop speaks plain HTTP: anyone on the network path can read the traffic. Visitors expect **HTTPS** (HTTP inside an encrypted **TLS** connection).

HTTPS needs two things from the site:

- a **certificate**: a public document that says "this is `shop.example`",
- a **private key**: the secret half that proves the site really owns that certificate.

Without an Ingress controller, every app would need its own pair and its own TLS code. With one, the front door does it for all of them.

## Three steps

**1. Get a certificate and a key.** Real sites get them from a certificate authority, which browsers trust. For practice you sign your own:

```bash
openssl req -x509 -nodes -newkey rsa:2048 -days 365 -keyout shop.key -out shop.crt -subj "/CN=shop.example"
```

A **self-signed** certificate encrypts just as well, but nobody vouches for it, so browsers show a warning and `curl` needs `-k` to accept it.

**2. Store the pair in a Secret.** Level 5 mentioned the Secret type `kubernetes.io/tls`. This is what it is for:

```bash
kubectl create secret tls shop-tls --cert=shop.crt --key=shop.key -n shop
```

The Secret holds two entries with fixed names, `tls.crt` and `tls.key`. It must be in the **same namespace** as the Ingress.

**3. Point the Ingress at the Secret.** Add a `tls` section next to `rules`:

```yaml
spec:
  ingressClassName: traefik
  tls:
    - hosts:
        - shop.example
      secretName: shop-tls
  rules:
    - host: shop.example
```

## What happens to a request

The visitor's TLS connection **ends at the controller**. Traefik decrypts the request and passes it on to the Pod as plain HTTP. This is called **TLS termination**. The app needs no certificate, and renewing one means replacing one Secret.

## Testing in the lab

HTTPS is on port 8843 here. The visitor names the host twice, in the TLS handshake and in the `Host` header, so the test uses the real URL and tells `curl` where that name lives:

```bash
curl -k --resolve shop.example:8843:127.0.0.1 https://shop.example:8843/
```

- `--resolve shop.example:8843:127.0.0.1` means: for this command, `shop.example` on port 8843 is at `127.0.0.1`. No DNS needed.
- `-k` accepts a certificate that no authority has signed.
- `-v` adds the details of the TLS conversation, including the certificate's `subject` (its owner).

> **Careful:** `-k` is for labs and self-signed certificates. On a real site it would hide exactly the problem that certificates exist to reveal.

Press **play** to see where the encryption ends, then do the lab.

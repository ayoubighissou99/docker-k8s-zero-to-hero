---
title: Customise with Kustomize
scene:
  title: One base, two overlays
  grid: [24, 14]
  nodes:
    - {id: base, kind: folder, label: base, sub: web · 1 replica, at: [0, 5], size: [6, 4]}
    - {id: dev, kind: file, label: overlay dev, sub: prefix dev-, at: [8.5, 0.5], size: [6.5, 4]}
    - {id: prod, kind: file, label: overlay prod, sub: 3 replicas · patch, at: [8.5, 9.5], size: [6.5, 4]}
    - {id: rdev, kind: deployment, label: dev-web, sub: shop-dev · 1 Pod, at: [17.5, 0.5], size: [6.5, 4], hidden: true}
    - {id: rprod, kind: deployment, label: prod-web, sub: shop-prod · 3 Pods, at: [17.5, 9.5], size: [6.5, 4], hidden: true}
  links:
    - {from: base, to: dev}
    - {from: base, to: prod}
  steps:
    - say: "The **base** is plain YAML that works on its own: a Deployment `web` with 1 replica, and its Service. No blanks, no template language."
      do:
        - pulse: [base]
    - say: "An **overlay** is a folder with one small file. It points to the base and lists only what is different: for dev, a namespace and a prefix for the names."
      do:
        - send: {from: base, to: dev, tone: purple}
        - pulse: [dev]
    - say: "`kubectl apply -k overlays/dev` reads the base, makes the changes in memory, and sends the result: `dev-web` in the namespace `shop-dev`. The base files are not touched."
      do:
        - send: {from: dev, to: rdev, label: apply -k}
        - show: [rdev]
        - set: {id: rdev, state: running}
    - say: "The prod overlay uses the **same** base with other changes: 3 replicas, a newer image tag, and a **patch** that adds resource limits."
      do:
        - send: {from: base, to: prod, tone: purple}
        - pulse: [prod]
    - say: "One base, two results. To change something everywhere, edit the base. To change one environment, edit its overlay."
      do:
        - send: {from: prod, to: rprod, label: apply -k}
        - show: [rprod]
        - set: {id: rprod, state: running}
lab:
  intro: "You will build a base and two overlays under `~/kustomize/`. Two empty namespaces are ready for them: `shop-dev` and `shop-prod`."
  setup: |
    kubectl create namespace shop-dev >/dev/null 2>&1 || true
    kubectl create namespace shop-prod >/dev/null 2>&1 || true
    kubectl delete deployment,service dev-web -n shop-dev --ignore-not-found >/dev/null 2>&1
    kubectl delete deployment,service prod-web -n shop-prod --ignore-not-found >/dev/null 2>&1
    rm -rf ~/kustomize
  steps:
    - do: "The base starts with an ordinary Deployment: one replica of `nginx:1.27-alpine`."
      file:
        path: kustomize/base/deployment.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: web
          spec:
            replicas: 1
            selector:
              matchLabels:
                app: web
            template:
              metadata:
                labels:
                  app: web
              spec:
                containers:
                  - name: web
                    image: nginx:1.27-alpine
                    ports:
                      - containerPort: 80
      solution: |
        mkdir -p ~/kustomize/base
        cat > ~/kustomize/base/deployment.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: web
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: web
          template:
            metadata:
              labels:
                app: web
            spec:
              containers:
                - name: web
                  image: nginx:1.27-alpine
                  ports:
                    - containerPort: 80
        EOF
      expect:
        test: |
          grep -q 'kind: Deployment' ~/kustomize/base/deployment.yaml
    - do: "And an ordinary Service for it."
      file:
        path: kustomize/base/service.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: web
          spec:
            selector:
              app: web
            ports:
              - port: 80
                targetPort: 80
      solution: |
        cat > ~/kustomize/base/service.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: web
        spec:
          selector:
            app: web
          ports:
            - port: 80
              targetPort: 80
        EOF
      expect:
        test: |
          grep -q 'kind: Service' ~/kustomize/base/service.yaml
    - do: "A folder becomes a Kustomize folder when it contains a `kustomization.yaml`. This one only lists the two manifests. Create it, then let `kubectl kustomize` build the folder: it prints the result and sends nothing."
      file:
        path: kustomize/base/kustomization.yaml
        content: |
          apiVersion: kustomize.config.k8s.io/v1beta1
          kind: Kustomization
          resources:
            - deployment.yaml
            - service.yaml
      command: kubectl kustomize ~/kustomize/base
      solution: |
        cat > ~/kustomize/base/kustomization.yaml <<'EOF'
        apiVersion: kustomize.config.k8s.io/v1beta1
        kind: Kustomization
        resources:
          - deployment.yaml
          - service.yaml
        EOF
        kubectl kustomize ~/kustomize/base
      expect:
        cmd: '^(kubectl|k) kustomize\b.*\bbase\b'
        test: |
          kubectl kustomize ~/kustomize/base | grep -q 'name: web'
      note: "Both manifests come out unchanged (Kustomize only sorts the fields). A base with no changes is just your YAML."
    - do: "The dev overlay: it points to the base (`../../base`) and asks for two changes. Build it and compare with the base."
      file:
        path: kustomize/overlays/dev/kustomization.yaml
        content: |
          apiVersion: kustomize.config.k8s.io/v1beta1
          kind: Kustomization
          resources:
            - ../../base
          namespace: shop-dev
          namePrefix: dev-
      command: kubectl kustomize ~/kustomize/overlays/dev
      solution: |
        mkdir -p ~/kustomize/overlays/dev
        cat > ~/kustomize/overlays/dev/kustomization.yaml <<'EOF'
        apiVersion: kustomize.config.k8s.io/v1beta1
        kind: Kustomization
        resources:
          - ../../base
        namespace: shop-dev
        namePrefix: dev-
        EOF
        kubectl kustomize ~/kustomize/overlays/dev
      expect:
        cmd: '^(kubectl|k) kustomize\b.*\bdev\b'
        test: |
          kubectl kustomize ~/kustomize/overlays/dev | grep -q 'name: dev-web'
      note: "Both objects are now named `dev-web` and carry `namespace: shop-dev`. The files in `base/` did not change: look at them."
    - do: "Apply the overlay. `-k` means: build this Kustomize folder, then apply the result."
      command: kubectl apply -k ~/kustomize/overlays/dev
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy dev-web -n shop-dev -o jsonpath='{.status.readyReplicas}')" = 1 ]
          kubectl get service dev-web -n shop-dev >/dev/null 2>&1
    - do: "The prod overlay changes more: 3 replicas, a newer image tag, and a **patch**. A patch is a piece of a manifest: enough to find the object (kind and name), plus the fields to add or change. Here it adds resource requests and a limit. Create the file and apply it."
      file:
        path: kustomize/overlays/prod/kustomization.yaml
        content: |
          apiVersion: kustomize.config.k8s.io/v1beta1
          kind: Kustomization
          resources:
            - ../../base
          namespace: shop-prod
          namePrefix: prod-
          replicas:
            - name: web
              count: 3
          images:
            - name: nginx
              newTag: 1.28-alpine
          patches:
            - patch: |-
                apiVersion: apps/v1
                kind: Deployment
                metadata:
                  name: web
                spec:
                  template:
                    spec:
                      containers:
                        - name: web
                          resources:
                            requests:
                              cpu: 50m
                              memory: 32Mi
                            limits:
                              memory: 64Mi
      command: kubectl apply -k ~/kustomize/overlays/prod
      solution: |
        mkdir -p ~/kustomize/overlays/prod
        cat > ~/kustomize/overlays/prod/kustomization.yaml <<'EOF'
        apiVersion: kustomize.config.k8s.io/v1beta1
        kind: Kustomization
        resources:
          - ../../base
        namespace: shop-prod
        namePrefix: prod-
        replicas:
          - name: web
            count: 3
        images:
          - name: nginx
            newTag: 1.28-alpine
        patches:
          - patch: |-
              apiVersion: apps/v1
              kind: Deployment
              metadata:
                name: web
              spec:
                template:
                  spec:
                    containers:
                      - name: web
                        resources:
                          requests:
                            cpu: 50m
                            memory: 32Mi
                          limits:
                            memory: 64Mi
        EOF
        kubectl apply -k ~/kustomize/overlays/prod
      wait: 120
      expect:
        test: |
          [ "$(kubectl get deploy prod-web -n shop-prod -o jsonpath='{.status.readyReplicas}')" = 3 ]
          [ "$(kubectl get deploy prod-web -n shop-prod -o jsonpath='{.spec.template.spec.containers[0].image}')" = nginx:1.28-alpine ]
          [ "$(kubectl get deploy prod-web -n shop-prod -o jsonpath='{.spec.template.spec.containers[0].resources.limits.memory}')" = 64Mi ]
      note: "`kubectl get deploy -A | grep web` shows the two results side by side: `dev-web` (1 replica, 1.27) and `prod-web` (3 replicas, 1.28, with limits). Same base, different overlays."
    - do: "Your turn. Dev needs **2** replicas. Do not use `kubectl scale`: add a `replicas` entry to `~/kustomize/overlays/dev/kustomization.yaml` (use the **Files** button, or any editor), the way the prod overlay does it. Then apply the dev overlay again."
      solution: |
        cat >> ~/kustomize/overlays/dev/kustomization.yaml <<'EOF'
        replicas:
          - name: web
            count: 2
        EOF
        kubectl apply -k ~/kustomize/overlays/dev
      wait: 90
      expect:
        test: |
          kubectl kustomize ~/kustomize/overlays/dev | grep -q 'replicas: 2'
          [ "$(kubectl get deploy dev-web -n shop-dev -o jsonpath='{.status.readyReplicas}')" = 2 ]
      note: "The change is written down in a file, so the next `apply -k` will not undo it, and a colleague can see it. Remove everything an overlay created with `kubectl delete -k ~/kustomize/overlays/dev`."
---
Helm solves "the same app, several times" with templates and values. **Kustomize** solves it in another way, and it is already built into `kubectl`.

The idea: keep your manifests as plain, valid YAML, the **base**. For each environment, write down only the **differences**, in a small folder called an **overlay**. Kustomize reads the base, applies the differences in memory, and gives you the finished manifests.

> **Analogy:** the base is a printed drawing. An overlay is a transparent sheet that you lay over it, with a few corrections drawn on it. The drawing underneath stays as it was, and each sheet gives a different final picture.

## The folders

```text
kustomize/
  base/
    kustomization.yaml     lists deployment.yaml and service.yaml
    deployment.yaml
    service.yaml
  overlays/
    dev/kustomization.yaml     points to ../../base + changes for dev
    prod/kustomization.yaml    points to ../../base + changes for prod
```

Every folder has a `kustomization.yaml`. In an overlay it can contain:

| Field | What it changes |
| --- | --- |
| `resources` | Where the manifests come from: files, or a base folder |
| `namespace` | Puts every object into this namespace |
| `namePrefix` | Adds a prefix to every name (`web` → `dev-web`) |
| `replicas` | Sets the replica count of a Deployment |
| `images` | Replaces an image name or tag |
| `patches` | Adds or changes any other field |

A **patch** is a piece of a manifest: the kind and the name, to find the object, and only the fields you want to add or change.

## Two commands

```bash
kubectl kustomize DIR      # build and print; nothing is sent
kubectl apply -k DIR       # build, then apply the result
```

`kubectl delete -k DIR` and `kubectl diff -k DIR` work the same way.

> **Good to know:** Kustomize can also *generate* ConfigMaps and Secrets. A `configMapGenerator` entry builds a ConfigMap from values or files and adds a hash of the content to its name, for example `web-settings-tmk75tcf47`. Change the content and the name changes, so the Deployment that uses it rolls out new Pods by itself. That solves a problem from Level 5, where Pods kept their old environment variables until you restarted them.

## Helm or Kustomize?

| | Helm | Kustomize |
| --- | --- | --- |
| How | Templates with blanks + values | Plain YAML + overlays |
| Keeps a history, can roll back | Yes (releases) | No: use Git for that |
| Good for | Packages that others install | Your own apps in several environments |

Many teams use both: Helm for software they install from others, Kustomize for their own manifests.

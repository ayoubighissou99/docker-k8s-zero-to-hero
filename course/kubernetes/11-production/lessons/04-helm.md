---
title: Package an application with Helm
scene:
  title: Chart + values = release
  grid: [24, 14]
  boxes:
    - {id: rel, label: Release shop, at: [16, 0], size: [8, 14]}
  nodes:
    - {id: chart, kind: chart, label: Chart, sub: templates with blanks, at: [0, 0.5], size: [6, 4]}
    - {id: vals, kind: config, label: Values, sub: "replicaCount: 2", at: [0, 8], size: [6, 4]}
    - {id: helm, kind: terminal, label: helm, at: [8.5, 4.5], size: [5, 4]}
    - {id: r1, kind: deployment, label: Revision 1, sub: 2 Pods, at: [17, 1.5], size: [6, 3], hidden: true}
    - {id: r2, kind: deployment, label: Revision 2, sub: 3 Pods, at: [17, 5.5], size: [6, 3], hidden: true}
    - {id: r3, kind: deployment, label: Revision 3, sub: 2 Pods again, at: [17, 9.5], size: [6, 3], hidden: true}
  links:
    - {from: chart, to: helm}
    - {from: vals, to: helm}
  steps:
    - say: "A **chart** is a folder: manifests with blanks in them (`templates/`), and a file of default **values** that fill the blanks."
      do:
        - pulse: [chart, vals]
    - say: "`helm template shop ~/shop` only fills the blanks and prints the finished YAML. Nothing is sent to the cluster. Use it to check a chart."
      do:
        - send: {from: chart, to: helm, tone: purple}
        - send: {from: vals, to: helm, tone: amber}
        - pulse: [helm]
    - say: "`helm install shop ~/shop` sends the finished manifests to the cluster and records the result as a **release** named `shop`, revision 1."
      do:
        - send: {from: helm, to: r1, label: install}
        - show: [r1]
        - set: {id: r1, state: running}
    - say: "`helm upgrade shop ~/shop --set replicaCount=3` renders the chart again with one value changed. The release moves to revision 2. Revision 1 stays in the history."
      do:
        - set: {id: vals, sub: "replicaCount: 3", tone: amber}
        - send: {from: helm, to: r2, label: upgrade}
        - show: [r2]
        - set: {id: r1, state: off}
        - set: {id: r2, state: running}
    - say: "Revision 2 is not what you wanted? `helm rollback shop 1` applies the manifests of revision 1 again, as a **new** revision 3. The history is never rewritten."
      do:
        - send: {from: helm, to: r3, label: rollback 1}
        - show: [r3]
        - set: {id: r2, state: off}
        - set: {id: r3, state: running}
    - say: "`helm uninstall shop` removes everything the release created, with one command."
      do:
        - hide: [r1, r2, r3]
        - pulse: [helm]
lab:
  intro: "You will write a complete chart by hand, four small files in the folder `~/shop`, then install it, upgrade it and roll it back. Everything happens in the `default` namespace."
  setup: |
    helm uninstall shop >/dev/null 2>&1 || true
    rm -rf ~/shop
  steps:
    - do: "A chart is a folder with a `Chart.yaml` in it: the name of the chart and its own version number. (`apiVersion: v2` is the current chart format.)"
      file:
        path: shop/Chart.yaml
        content: |
          apiVersion: v2
          name: shop
          description: A tiny web shop
          version: 0.1.0
      solution: |
        mkdir -p ~/shop
        cat > ~/shop/Chart.yaml <<'EOF'
        apiVersion: v2
        name: shop
        description: A tiny web shop
        version: 0.1.0
        EOF
      expect:
        test: |
          grep -q '^name: shop' ~/shop/Chart.yaml
    - do: "`values.yaml` holds the default settings: everything a user of the chart may want to change."
      file:
        path: shop/values.yaml
        content: |
          replicaCount: 2
          image:
            repository: nginx
            tag: 1.27-alpine
      solution: |
        cat > ~/shop/values.yaml <<'EOF'
        replicaCount: 2
        image:
          repository: nginx
          tag: 1.27-alpine
        EOF
      expect:
        test: |
          grep -q '^replicaCount: 2' ~/shop/values.yaml
    - do: "The first template: a Deployment with four blanks. Create it, then let Helm fill the blanks **without** sending anything to the cluster. The first `shop` is the release name, `~/shop` is the chart."
      file:
        path: shop/templates/deployment.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: {{ .Release.Name }}
          spec:
            replicas: {{ .Values.replicaCount }}
            selector:
              matchLabels:
                app: {{ .Release.Name }}
            template:
              metadata:
                labels:
                  app: {{ .Release.Name }}
              spec:
                containers:
                  - name: web
                    image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
                    ports:
                      - containerPort: 80
      command: helm template shop ~/shop
      solution: |
        mkdir -p ~/shop/templates
        cat > ~/shop/templates/deployment.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: {{ .Release.Name }}
        spec:
          replicas: {{ .Values.replicaCount }}
          selector:
            matchLabels:
              app: {{ .Release.Name }}
          template:
            metadata:
              labels:
                app: {{ .Release.Name }}
            spec:
              containers:
                - name: web
                  image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
                  ports:
                    - containerPort: 80
        EOF
        helm template shop ~/shop
      expect:
        cmd: '^helm template\b.*\bshop\b'
        test: |
          grep -q 'Values.replicaCount' ~/shop/templates/deployment.yaml
      note: "Plain YAML came out: `name: shop`, `replicas: 2`, `image: \"nginx:1.27-alpine\"`. Every blank was filled, from the release name or from `values.yaml`."
    - do: "Add a Service template, then install the chart. This creates a **release** named `shop`."
      file:
        path: shop/templates/service.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: {{ .Release.Name }}
          spec:
            selector:
              app: {{ .Release.Name }}
            ports:
              - port: 80
                targetPort: 80
      command: helm install shop ~/shop
      solution: |
        cat > ~/shop/templates/service.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: {{ .Release.Name }}
        spec:
          selector:
            app: {{ .Release.Name }}
          ports:
            - port: 80
              targetPort: 80
        EOF
        helm install shop ~/shop
      wait: 90
      expect:
        test: |
          helm status shop >/dev/null 2>&1
          kubectl get service shop >/dev/null 2>&1
          [ "$(kubectl get deploy shop -o jsonpath='{.status.readyReplicas}')" = 2 ]
      note: "`STATUS: deployed`, `REVISION: 1`. Check with `helm list` (the releases) and `kubectl get deploy,svc shop` (what the release created)."
    - do: "Change one value and upgrade the release. `--set` overrides a value from `values.yaml` for this command."
      command: helm upgrade shop ~/shop --set replicaCount=3
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.spec.replicas}')" = 3 ]
          [ "$(helm history shop -o json | jq 'length')" -ge 2 ]
      note: "`REVISION: 2`. Helm compared the new manifests with the old ones and changed only the Deployment."
    - do: "Look at the history of the release."
      command: helm history shop
      expect:
        cmd: '^helm (history|hist)\b.*\bshop\b'
      note: "Revision 1 is `superseded`, revision 2 is `deployed`. Helm keeps this history inside the cluster, as Secrets: `kubectl get secrets` shows `sh.helm.release.v1.shop.v1` and `…v2`."
    - do: "Your turn. Three replicas were a mistake. Bring the release back to revision 1 with Helm, then check that the Deployment has 2 replicas again."
      solution: |
        helm rollback shop 1
        kubectl get deploy shop
      wait: 90
      expect:
        test: |
          [ "$(kubectl get deploy shop -o jsonpath='{.spec.replicas}')" = 2 ]
          [ "$(helm history shop -o json | jq 'length')" -ge 3 ]
      note: "`helm history shop` now shows **three** revisions: the rollback is revision 3, a copy of revision 1. When you no longer need the release, `helm uninstall shop` removes the Deployment, the Service and the history."
---
A real application is more than one manifest: a Deployment, a Service, a ConfigMap, an Ingress. And you need it several times: for development, for testing, for production, each with a different number of replicas or another image tag. Copying YAML files and editing them by hand works for a short time. Then the copies slowly become different, and nobody knows which one is right.

**Helm** is the package manager of Kubernetes. It needs nothing inside the cluster: like `kubectl`, the `helm` command talks to the API server with your kubeconfig.

## Three words

- A **chart** is a package: a folder of manifests with blanks in them, plus default settings.
- **Values** are the settings that fill the blanks.
- A **release** is one installed copy of a chart in the cluster. It has a name and a numbered history of **revisions**.

> **Analogy:** a chart is to a release what an image is to a container. One chart, as many releases as you like, each with its own name and its own values.

## Inside a chart

```text
shop/
  Chart.yaml           name and version of the chart
  values.yaml          default values
  templates/           manifests with {{ blanks }}
    deployment.yaml
    service.yaml
```

A blank is written between double braces:

```yaml
replicas: {{ .Values.replicaCount }}
name: {{ .Release.Name }}
```

`.Values.replicaCount` is read from `values.yaml`. `.Release.Name` is the name you give at installation.

## The commands

| Command | What it does |
| --- | --- |
| `helm create NAME` | Writes a complete example chart to start from |
| `helm template NAME CHART` | Fills the blanks and prints the YAML; nothing is sent |
| `helm install NAME CHART` | Creates a release |
| `helm list` | Lists the releases of a namespace |
| `helm upgrade NAME CHART --set key=value` | Changes a release: a new revision |
| `helm history NAME` | Shows the revisions |
| `helm rollback NAME REVISION` | Returns to an earlier revision |
| `helm uninstall NAME` | Removes the release and all its objects |

`--set` changes one value. For many values, write them in a file and pass it with `-f my-values.yaml`. Helm commands accept `-n NAMESPACE`, like `kubectl`.

> **Common mistake:** expecting `--set` values to be remembered. An upgrade with new `--set` options starts again from `values.yaml`: values you set on the command line last time are forgotten, unless you repeat them or add `--reuse-values`. Keep your settings in a values file, not in your memory.

> **Good to know:** most charts are not written by you. Teams publish charts for databases, monitoring tools and more in **repositories** (servers that store charts), and you install them with your own values. `helm create` shows what such a chart looks like inside: much more than you need today.

In the lab you write the smallest useful chart yourself, so that you can read every line of it.

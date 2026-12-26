---
title: Settings as environment variables
scene:
  title: From a ConfigMap key to a variable in the container
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod, at: [16, 0], size: [8, 14]}
  nodes:
    - {id: cm, kind: config, label: shop-config, sub: APP_MODE=dev, at: [0, 1], size: [7, 4]}
    - {id: self, kind: pod, label: Pod data, sub: "name: shop-all", at: [0, 9], size: [7, 4], hidden: true}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [9, 5], size: [6, 4]}
    - {id: ctr, kind: container, label: container, at: [17, 2], size: [6, 3], state: pending}
    - {id: e1, kind: note, label: MODE=dev, at: [17, 6], size: [6, 1.5], hidden: true}
    - {id: e2, kind: note, label: APP_MODE=dev, at: [17, 7.5], size: [6, 1.5], hidden: true}
    - {id: e3, kind: note, label: GREETING=Hello, at: [17, 9], size: [6, 1.5], hidden: true}
    - {id: e4, kind: note, label: POD_NAME=shop-all, at: [17, 10.5], size: [6, 1.5], hidden: true}
  links:
    - {from: cm, to: kubelet}
    - {from: self, to: kubelet}
    - {from: kubelet, to: ctr}
  steps:
    - say: "The Pod spec says: the variable `MODE` comes from the key `APP_MODE` of the ConfigMap `shop-config`. The value itself is not written in the spec."
      do:
        - pulse: [cm]
    - say: "The **kubelet** (the agent on each node that starts containers) reads the ConfigMap just before it starts this one."
      do:
        - send: {from: cm, to: kubelet, label: APP_MODE=dev}
        - pulse: [kubelet]
    - say: "It starts the container with the value copied into its environment, under the name the spec asked for: `MODE=dev`."
      do:
        - send: {from: kubelet, to: ctr, label: MODE=dev}
        - set: {id: ctr, state: running}
        - show: [e1]
    - say: "`envFrom` copies **every** key at once. Each key becomes a variable with the same name as the key."
      do:
        - send: {from: cm, to: kubelet, label: all keys}
        - send: {from: kubelet, to: ctr}
        - show: [e2, e3]
    - say: "`fieldRef` takes a value from the Pod's own data instead, here its name. This is the **Downward API**."
      do:
        - show: [self]
        - send: {from: self, to: kubelet, label: metadata.name}
        - send: {from: kubelet, to: ctr}
        - show: [e4]
    - say: "Everything is copied **once**, at the moment the container starts. Keep that in mind for lesson 6."
      do:
        - focus: [podbox, ctr, e1, e2, e3, e4]
lab:
  intro: "You will start two Pods that read the ConfigMap `shop-config` from the previous lesson (the lab creates it if it is missing)."
  setup: |
    mkdir -p ~/config
    kubectl create configmap shop-config --from-literal=APP_MODE=dev --from-literal=GREETING=Hello --dry-run=client -o yaml | kubectl apply -f - >/dev/null 2>&1 || true
    kubectl delete pod shop-one shop-all shop-greeter --ignore-not-found --grace-period=0 --force >/dev/null 2>&1 || true
  steps:
    - do: "Create this Pod. It asks for **one** key: `APP_MODE`, delivered under the name `MODE`. The container only sleeps, so that you can look inside it."
      file:
        path: config/pod-one.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-one
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "3600"]
                env:
                  - name: MODE
                    valueFrom:
                      configMapKeyRef:
                        name: shop-config
                        key: APP_MODE
      command: kubectl apply -f ~/config/pod-one.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-one.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-one
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              env:
                - name: MODE
                  valueFrom:
                    configMapKeyRef:
                      name: shop-config
                      key: APP_MODE
        EOF
        kubectl apply -f ~/config/pod-one.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-one -- printenv MODE 2>/dev/null)" = dev ]
      wait: 90
    - do: "Ask the container for the value of `MODE`. `kubectl exec POD -- COMMAND` runs a command inside the Pod, and `printenv NAME` prints one environment variable."
      command: kubectl exec shop-one -- printenv MODE
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshop-one\b.*\bprintenv MODE\b'
      note: "`dev`: the value of the key `APP_MODE`, delivered under the name `MODE`."
    - do: "Create a second Pod. `envFrom` brings in **every** key of `shop-config`, and `fieldRef` adds the Pod's own name."
      file:
        path: config/pod-all.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-all
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "3600"]
                envFrom:
                  - configMapRef:
                      name: shop-config
                env:
                  - name: POD_NAME
                    valueFrom:
                      fieldRef:
                        fieldPath: metadata.name
      command: kubectl apply -f ~/config/pod-all.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-all.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-all
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              envFrom:
                - configMapRef:
                    name: shop-config
              env:
                - name: POD_NAME
                  valueFrom:
                    fieldRef:
                      fieldPath: metadata.name
        EOF
        kubectl apply -f ~/config/pod-all.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-all -- printenv GREETING 2>/dev/null)" = Hello ]
          [ "$(kubectl exec shop-all -- printenv POD_NAME 2>/dev/null)" = shop-all ]
      wait: 90
    - do: "List **all** environment variables of that container."
      command: kubectl exec shop-all -- env
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshop-all\b.*\b(env|printenv)\b'
      note: "Find `APP_MODE=dev`, `GREETING=Hello` and `POD_NAME=shop-all`. The `KUBERNETES_…` lines are added to every container by Kubernetes: they hold the address of the API server."
    - do: "Your turn. Write a manifest `config/pod-greeter.yaml` for a Pod named `shop-greeter` (image `busybox:1.36`, command `sleep 3600`) with an environment variable `MESSAGE` that takes its value from the key `GREETING` of `shop-config`. Then apply it. Tip: open `config/pod-one.yaml` with the **Files** button, save a copy under the new name, and change three lines."
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-greeter.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-greeter
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              env:
                - name: MESSAGE
                  valueFrom:
                    configMapKeyRef:
                      name: shop-config
                      key: GREETING
        EOF
        kubectl apply -f ~/config/pod-greeter.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-greeter -- printenv MESSAGE 2>/dev/null)" = Hello ]
          [ "$(kubectl get pod shop-greeter -o jsonpath='{.spec.containers[0].env[?(@.name=="MESSAGE")].valueFrom.configMapKeyRef.key}')" = GREETING ]
      wait: 90
      note: "`MESSAGE=Hello`. The Pod manifest contains no value at all, only the place to find it."
---
A ConfigMap that sits in the cluster changes nothing until a Pod asks for it. The simplest way to ask is through **environment variables** (named values that every program can read when it starts). In Level 2 you set them by hand, with `env` and `value`.

## One key at a time: `valueFrom`

```yaml
spec:
  containers:
    - name: app
      image: busybox:1.36
      command: ["sleep", "3600"]
      env:
        - name: MODE
          valueFrom:
            configMapKeyRef:
              name: shop-config
              key: APP_MODE
```

Instead of `value:` you write **`valueFrom:`**, which means "the value is not here, fetch it". `configMapKeyRef` (a *reference* to one key of a ConfigMap) says which ConfigMap and which key.

The variable in the container is called `MODE`. The key is called `APP_MODE`. The two names may differ, which helps when an app expects a name that you did not choose.

## Every key at once: `envFrom`

```yaml
      envFrom:
        - configMapRef:
            name: shop-config
```

`envFrom` turns **every** key of the ConfigMap into a variable with the same name as the key.

| | `env` + `valueFrom` | `envFrom` |
| --- | --- | --- |
| Brings in | One key | All keys |
| Variable name | You choose it | Same as the key |
| Good for | A few values | A ConfigMap made for this app |

## A Pod that reads about itself

`valueFrom` has another source: the Pod's own data.

```yaml
        - name: POD_NAME
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
```

`fieldRef` copies one **field** of the Pod into a variable: here its name. `metadata.namespace`, `spec.nodeName` and `status.podIP` work too. This feature is called the **Downward API**, because information flows *down* from Kubernetes into the container. An app uses it, for example, to write its Pod name in every log line.

## Checking the result

```bash
kubectl exec shop-one -- printenv MODE    # one variable
kubectl exec shop-all -- env              # all of them
```

> **Remember:** the values are copied into the container **once, when it starts**. Lesson 6 shows what that means when the ConfigMap changes later.

Press **play** to follow one value from the ConfigMap into the container, then do the lab.

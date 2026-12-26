---
title: When configuration changes
scene:
  title: One change, two different results
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod, at: [16, 0], size: [8, 14]}
  nodes:
    - {id: cm, kind: config, label: shop-live, sub: GREETING=Hello, at: [0, 1], size: [7, 4]}
    - {id: you, kind: terminal, label: kubectl, sub: you type, at: [0, 9], size: [6, 4]}
    - {id: lock, kind: lock, label: immutable, at: [9, 0], size: [6, 3], hidden: true}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [9, 5], size: [6, 4]}
    - {id: ctr, kind: container, label: container, at: [17, 2], size: [6, 3], state: running}
    - {id: envv, kind: box, label: "env: Hello", at: [17, 6], size: [6, 2.5]}
    - {id: filev, kind: file, label: "file: Hello", at: [17, 9.5], size: [6, 2.5]}
  links:
    - {from: you, to: cm}
    - {from: cm, to: kubelet}
    - {from: kubelet, to: ctr}
  steps:
    - say: "The Pod started while the ConfigMap said `GREETING=Hello`. The value was copied twice: into an environment variable, and into a mounted file."
      do:
        - pulse: [envv, filev]
    - say: "You change the ConfigMap: `GREETING` is now `Bonjour`."
      do:
        - send: {from: you, to: cm, label: Bonjour}
        - set: {id: cm, sub: GREETING=Bonjour}
        - pulse: [cm]
    - say: "The kubelet notices the change and rewrites the mounted file. This is not instant: it can take a minute or two."
      do:
        - send: {from: cm, to: kubelet, label: Bonjour}
        - send: {from: kubelet, to: filev, label: Bonjour}
        - set: {id: filev, label: "file: Bonjour", tone: green}
    - say: "The environment variable stays as it was. It was copied when the container started, and nobody can change the environment of a running program from outside."
      do:
        - set: {id: envv, tone: amber}
        - pulse: [envv]
    - say: "`kubectl rollout restart` replaces the Pod. The new container starts **now**, so it reads the current value."
      do:
        - set: {id: ctr, label: new container, state: pending}
        - send: {from: cm, to: kubelet, label: Bonjour}
        - send: {from: kubelet, to: envv, label: Bonjour}
        - set: {id: envv, label: "env: Bonjour", tone: green}
        - set: {id: ctr, state: running}
    - say: "With `immutable: true` the ConfigMap is locked: the API server refuses every later change to its data."
      do:
        - show: [lock]
        - send: {from: you, to: cm, label: another change, tone: red}
        - pulse: [lock]
lab:
  intro: "One small app reads the same setting in both ways, and prints what it sees every 5 seconds. You change the setting and watch."
  setup: |
    mkdir -p ~/config
    kubectl delete deployment shop-live --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete configmap shop-live --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a ConfigMap with one setting, from a manifest."
      file:
        path: config/shop-live-config.yaml
        content: |
          apiVersion: v1
          kind: ConfigMap
          metadata:
            name: shop-live
          data:
            GREETING: Hello
      command: kubectl apply -f ~/config/shop-live-config.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/shop-live-config.yaml <<'EOF'
        apiVersion: v1
        kind: ConfigMap
        metadata:
          name: shop-live
        data:
          GREETING: Hello
        EOF
        kubectl apply -f ~/config/shop-live-config.yaml
      expect:
        test: |
          [ "$(kubectl get configmap shop-live -o jsonpath='{.data.GREETING}')" = Hello ]
    - do: "Create a Deployment that uses the setting **twice**: as the environment variable `GREETING`, and as the file `/etc/shop/GREETING`. Its container runs a small loop that prints both, every 5 seconds."
      file:
        path: config/shop-live.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: shop-live
          spec:
            replicas: 1
            selector:
              matchLabels:
                app: shop-live
            template:
              metadata:
                labels:
                  app: shop-live
              spec:
                containers:
                  - name: app
                    image: busybox:1.36
                    command:
                      - sh
                      - -c
                      - |
                        trap exit TERM
                        while true; do
                          echo "env: $GREETING | file: $(cat /etc/shop/GREETING)"
                          sleep 5
                        done
                    env:
                      - name: GREETING
                        valueFrom:
                          configMapKeyRef:
                            name: shop-live
                            key: GREETING
                    volumeMounts:
                      - name: settings
                        mountPath: /etc/shop
                volumes:
                  - name: settings
                    configMap:
                      name: shop-live
      command: kubectl apply -f ~/config/shop-live.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/shop-live.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: shop-live
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: shop-live
          template:
            metadata:
              labels:
                app: shop-live
            spec:
              containers:
                - name: app
                  image: busybox:1.36
                  command:
                    - sh
                    - -c
                    - |
                      trap exit TERM
                      while true; do
                        echo "env: $GREETING | file: $(cat /etc/shop/GREETING)"
                        sleep 5
                      done
                  env:
                    - name: GREETING
                      valueFrom:
                        configMapKeyRef:
                          name: shop-live
                          key: GREETING
                  volumeMounts:
                    - name: settings
                      mountPath: /etc/shop
              volumes:
                - name: settings
                  configMap:
                    name: shop-live
        EOF
        kubectl apply -f ~/config/shop-live.yaml
      expect:
        test: |
          [ "$(kubectl get deployment shop-live -o jsonpath='{.status.readyReplicas}')" = 1 ]
      wait: 90
    - do: "Read the last lines the app printed. `deploy/shop-live` lets kubectl pick the Deployment's Pod for you, and `--tail=2` shows only the last 2 lines."
      command: kubectl logs deploy/shop-live --tail=2
      expect:
        cmd: '^(kubectl|k) logs\b.*\bshop-live\b'
      note: "`env: Hello | file: Hello`. Both ways deliver the same value."
    - do: "Change the setting. The button rewrites the same file with `Bonjour` in place of `Hello`; apply it again."
      file:
        path: config/shop-live-config.yaml
        content: |
          apiVersion: v1
          kind: ConfigMap
          metadata:
            name: shop-live
          data:
            GREETING: Bonjour
      command: kubectl apply -f ~/config/shop-live-config.yaml
      solution: |
        cat > ~/config/shop-live-config.yaml <<'EOF'
        apiVersion: v1
        kind: ConfigMap
        metadata:
          name: shop-live
        data:
          GREETING: Bonjour
        EOF
        kubectl apply -f ~/config/shop-live-config.yaml
      expect:
        test: |
          [ "$(kubectl get configmap shop-live -o jsonpath='{.data.GREETING}')" = Bonjour ]
      note: "`configmap/shop-live configured`. The ConfigMap has the new value. And the running Pod?"
    - do: "Read the log again. The file does not change at once: repeat the command every few seconds until the line shows `file: Bonjour`. It can take a minute or two."
      predict:
        question: "You changed the greeting in the ConfigMap. The running Pod reads it twice: as an environment variable and as a mounted file. Which one shows the new value, without a restart?"
        options:
          - text: "Both"
          - text: "Only the mounted file"
            correct: true
          - text: "Only the environment variable"
          - text: "Neither"
      command: kubectl logs deploy/shop-live --tail=2
      expect:
        cmd: '^(kubectl|k) logs\b.*\bshop-live\b'
        test: |
          kubectl logs deploy/shop-live --tail=2 | grep -q 'file: Bonjour'
      wait: 240
      note: "`env: Hello | file: Bonjour`. Same Pod, same ConfigMap: the file followed the change, the environment variable did not."
    - do: "Replace the Pod, so that the environment variable is read again."
      command: kubectl rollout restart deployment shop-live
      expect:
        test: |
          kubectl rollout status deployment/shop-live --timeout=5s
          kubectl logs deploy/shop-live --tail=1 | grep -q 'env: Bonjour'
      wait: 120
      note: "A new Pod replaced the old one and read the ConfigMap when it started. Run `kubectl logs deploy/shop-live --tail=2`: `env: Bonjour | file: Bonjour`."
    - do: "Your turn. Protect this ConfigMap against accidental changes: make `shop-live` **immutable**. Open `config/shop-live-config.yaml` with the **Files** button, add the line the lesson showed, and apply the file again."
      solution: |
        cat > ~/config/shop-live-config.yaml <<'EOF'
        apiVersion: v1
        kind: ConfigMap
        metadata:
          name: shop-live
        immutable: true
        data:
          GREETING: Bonjour
        EOF
        kubectl apply -f ~/config/shop-live-config.yaml
      expect:
        test: |
          [ "$(kubectl get configmap shop-live -o jsonpath='{.immutable}')" = true ]
      note: "Now try to break the rule: change `Bonjour` to `Hola` in the file and apply it. The API server refuses: ``Forbidden: field is immutable when `immutable` is set``. The only way to change this ConfigMap now is to delete it and create it again."
---
Settings change: a new greeting, a higher limit, a password that is replaced. You update the ConfigMap or the Secret, usually by changing its manifest and running `kubectl apply` again. (`kubectl edit configmap NAME` also works: it opens the object in a text editor and applies it when you save.)

What do the Pods that are already running see? That depends on **how** they use the value.

## Environment variables: fixed at start

The kubelet copies the values into the container's environment at the moment the container starts. After that, nobody can reach into a running program and change its environment.

> **Key idea:** a Pod keeps the environment variables it started with. A change in a ConfigMap or Secret reaches them only when the Pod is **replaced**.

For a Deployment you know the command from Level 3:

```bash
kubectl rollout restart deployment shop-live
```

It replaces the Pods one after another, like a rolling update. The new Pods read the current values.

## Mounted files: updated automatically

The kubelet keeps mounted ConfigMaps and Secrets up to date. After a change it rewrites the files in every Pod that mounts them. This is not instant: allow **a minute or two**.

| The Pod uses the value as | After the ConfigMap changes |
| --- | --- |
| Environment variable | Old value, until the Pod is replaced |
| Mounted file | New content, after a delay |

> **Careful:** a new file does not help if the program never looks at it again. Many programs, nginx among them, read their configuration only once, when they start. They still need a restart. And a volume mounted with `subPath` (an option that mounts one single file instead of a whole folder) is never updated at all.

For these reasons, many teams restart the Deployment after every configuration change. Every Pod then uses the same values, and the change is a visible rollout.

## Freezing a ConfigMap: `immutable`

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: shop-live
immutable: true
data:
  GREETING: Bonjour
```

With `immutable: true` the API server refuses every later change to the data:

```text
The ConfigMap "shop-live" is invalid: data: Forbidden: field is immutable when `immutable` is set
```

This protects against accidental edits. It also lightens the load on big clusters, because the kubelet no longer has to watch the object. The setting cannot be taken back: to change an immutable ConfigMap you delete it and create a new one. Secrets have the same field.

Press **play** to compare the two results, then prove them in the lab.

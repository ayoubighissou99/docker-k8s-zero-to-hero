---
title: Create a ConfigMap
scene:
  title: Three ways to create a ConfigMap
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: kubectl, sub: you type, at: [0, 1], size: [6, 4]}
    - {id: f1, kind: file, label: index.html, at: [0, 6], size: [6, 3], hidden: true}
    - {id: f2, kind: file, label: YAML file, sub: a manifest, at: [0, 10], size: [6, 3], hidden: true}
    - {id: api, kind: apiserver, label: API server, at: [9, 5], size: [6, 4]}
    - {id: cm1, kind: config, label: shop-config, sub: APP_MODE=dev, at: [17, 0], size: [7, 4], hidden: true}
    - {id: cm2, kind: config, label: shop-pages, sub: "key: index.html", at: [17, 5], size: [7, 4], hidden: true}
    - {id: cm3, kind: config, label: shop-settings, sub: from a manifest, at: [17, 10], size: [7, 4], hidden: true}
  links:
    - {from: you, to: api}
    - {from: api, to: cm1}
    - {from: api, to: cm2}
    - {from: api, to: cm3}
  steps:
    - say: "You type `kubectl create configmap shop-config --from-literal=APP_MODE=dev`. kubectl sends the request to the **API server**, which stores a new object."
      do:
        - send: {from: you, to: api, label: create configmap}
        - show: [cm1]
        - pulse: [cm1]
    - say: "A second `--from-literal` adds a second pair. A ConfigMap is a small table of **keys** and **values**."
      do:
        - set: {id: cm1, sub: "2 keys, 2 values"}
        - pulse: [cm1]
    - say: "`--from-file` reads a file from your disk. The **file name** becomes the key, and the **content** of the file becomes the value."
      do:
        - show: [f1]
        - send: {from: f1, to: api, label: index.html}
        - show: [cm2]
    - say: "A **manifest** works too: `kind: ConfigMap`, with the pairs under `data`, sent with `kubectl apply`."
      do:
        - show: [f2]
        - send: {from: f2, to: api, label: apply}
        - show: [cm3]
    - say: "All three are now stored in the cluster. They do nothing yet: a ConfigMap only holds data until a Pod uses it. That is the next lesson."
      do:
        - focus: [cm1, cm2, cm3]
lab:
  intro: "You will create one ConfigMap in each of the three ways. Keep an eye on the **Cluster** view on the right: it lists every ConfigMap with its keys."
  setup: |
    mkdir -p ~/config
    kubectl delete configmap shop-config shop-pages shop-settings shop-colors --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create a ConfigMap named `shop-config` with two settings. Each `--from-literal` adds one key and its value."
      command: kubectl create configmap shop-config --from-literal=APP_MODE=dev --from-literal=GREETING=Hello
      expect:
        test: |
          [ "$(kubectl get configmap shop-config -o jsonpath='{.data.APP_MODE}')" = dev ]
          [ "$(kubectl get configmap shop-config -o jsonpath='{.data.GREETING}')" = Hello ]
      note: "`configmap/shop-config created`. In the Cluster view, the ConfigMap appeared with its two keys."
    - do: "List the ConfigMaps of the current namespace. (`cm` is the short name.)"
      command: kubectl get configmaps
      expect:
        cmd: '^(kubectl|k) get (configmaps?|cm)\b'
      note: "The `DATA` column counts the keys: `2`. The other line, `kube-root-ca.crt`, was put there by Kubernetes itself."
    - do: "Read what is inside it."
      command: kubectl describe configmap shop-config
      expect:
        cmd: '^(kubectl|k) describe (configmaps?|cm)[ /]shop-config\b'
      note: "Under `Data` you see each key, a line of dashes, then its value. Nothing is hidden: a ConfigMap is plain text."
    - do: "Now a ConfigMap from a file. Create this small web page with the button, then load it into the cluster. The file name, `index.html`, becomes the key."
      file:
        path: config/index.html
        content: |
          <h1>Welcome to the shop</h1>
      command: kubectl create configmap shop-pages --from-file ~/config/index.html
      solution: |
        mkdir -p ~/config
        echo '<h1>Welcome to the shop</h1>' > ~/config/index.html
        kubectl create configmap shop-pages --from-file ~/config/index.html
      expect:
        test: |
          kubectl get configmap shop-pages -o jsonpath='{.data.index\.html}' | grep -q 'Welcome to the shop'
    - do: "Look at it as YAML, the way the API server stores it."
      command: kubectl get configmap shop-pages -o yaml
      expect:
        cmd: '^(kubectl|k) get (configmaps?|cm)[ /]shop-pages\b.*(-o ?yaml|--output[= ]yaml)'
      note: "Under `data` there is one key, `index.html`, and its value is the content of your file."
    - do: "The third way is a manifest. Create the file, then apply it, exactly as you do for Pods."
      file:
        path: config/shop-settings.yaml
        content: |
          apiVersion: v1
          kind: ConfigMap
          metadata:
            name: shop-settings
          data:
            LOG_LEVEL: info
            MAX_ITEMS: "50"
            banner.txt: |
              Summer sale!
              Free delivery this week.
      command: kubectl apply -f ~/config/shop-settings.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/shop-settings.yaml <<'EOF'
        apiVersion: v1
        kind: ConfigMap
        metadata:
          name: shop-settings
        data:
          LOG_LEVEL: info
          MAX_ITEMS: "50"
          banner.txt: |
            Summer sale!
            Free delivery this week.
        EOF
        kubectl apply -f ~/config/shop-settings.yaml
      expect:
        test: |
          [ "$(kubectl get configmap shop-settings -o jsonpath='{.data.MAX_ITEMS}')" = 50 ]
          kubectl get configmap shop-settings -o jsonpath='{.data.banner\.txt}' | grep -q 'Free delivery'
      note: "Three keys: two short values and one that is two lines long."
    - do: "Your turn. Create a ConfigMap named `shop-colors` with two keys: `BACKGROUND` with the value `white`, and `TEXT` with the value `black`. Use whichever of the three ways you like."
      solution: |
        kubectl create configmap shop-colors --from-literal=BACKGROUND=white --from-literal=TEXT=black
      expect:
        test: |
          [ "$(kubectl get configmap shop-colors -o jsonpath='{.data.BACKGROUND}')" = white ]
          [ "$(kubectl get configmap shop-colors -o jsonpath='{.data.TEXT}')" = black ]
      note: "Four ConfigMaps of your own now exist. No Pod uses them yet: that comes next."
---
A **ConfigMap** is a Kubernetes object that holds configuration as **key-value pairs** (each pair is a name, the *key*, and the text stored under it, the *value*). It lives in a namespace, like a Pod. By itself it does nothing: it waits for Pods to use it.

There are three ways to create one.

## 1. From values on the command line

```bash
kubectl create configmap shop-config --from-literal=APP_MODE=dev --from-literal=GREETING=Hello
```

`--from-literal=KEY=VALUE` adds one pair. *Literal* means "exactly the text written here". Repeat the option for more pairs.

## 2. From a file

```bash
kubectl create configmap shop-pages --from-file ~/config/index.html
```

`--from-file` reads a file. The **file name** becomes the key, and the **whole content** becomes the value. This is how a complete configuration file, or a web page, gets into the cluster. Give it a folder instead, and every file in the folder becomes one key.

## 3. From a manifest

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: shop-settings
data:
  LOG_LEVEL: info
  MAX_ITEMS: "50"
  banner.txt: |
    Summer sale!
    Free delivery this week.
```

A ConfigMap has no `spec`. Its content sits under **`data`**. Two details:

- Every value must be **text**. YAML reads a bare `50` as a number and the API server then refuses the manifest, so write `"50"`. The same goes for `true` and `false`.
- A `|` starts a block of several lines, which is handy for whole files.

As with Pods, the manifest is the form to keep: you can store it in Git and apply it again.

## Looking at ConfigMaps

```bash
kubectl get configmaps                      # short name: cm
kubectl describe configmap shop-config      # keys and values, easy to read
kubectl get configmap shop-config -o yaml   # the stored object
```

The `DATA` column of `kubectl get configmaps` counts the keys.

> **Good to know:** every namespace already contains a ConfigMap named `kube-root-ca.crt`. Kubernetes creates it (it holds the cluster's certificate, for Pods that talk to the API server). Leave it alone.

> **Remember:** a ConfigMap is for settings that are **not** secret. Whoever can read the namespace can read it. Passwords get their own object in lesson 5. A ConfigMap is also meant to be small: at most 1 MiB of data.

Press **play** to see the three ways, then try them in the lab.

---
title: Settings as files
scene:
  title: From a ConfigMap key to a file in the container
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod, at: [16, 0], size: [8, 14]}
  nodes:
    - {id: cm, kind: config, label: shop-pages, sub: "key: index.html", at: [0, 1], size: [7, 4]}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [9, 5], size: [6, 4]}
    - {id: ctr, kind: container, label: nginx, at: [17, 2], size: [6, 3], state: pending}
    - {id: vol, kind: volume, label: volume, sub: pages, at: [17, 6.5], size: [6, 3], hidden: true}
    - {id: page, kind: file, label: index.html, at: [17, 10.5], size: [6, 2.5], hidden: true}
  links:
    - {from: cm, to: kubelet}
    - {from: kubelet, to: vol}
    - {from: vol, to: ctr}
    - {from: vol, to: page, dashed: true}
  steps:
    - say: "The Pod spec declares a **volume** named `pages`. Its content will come from the ConfigMap `shop-pages`."
      do:
        - show: [vol]
        - pulse: [cm, vol]
    - say: "Before it starts the container, the kubelet reads the ConfigMap and writes each **key** as a **file** into the volume."
      do:
        - send: {from: cm, to: kubelet, label: index.html}
        - send: {from: kubelet, to: vol}
        - show: [page]
    - say: "`volumeMounts` attaches the volume inside the container at `/usr/share/nginx/html`. What the image had in that folder is now hidden behind the volume."
      do:
        - set: {id: vol, sub: at …/nginx/html}
        - send: {from: vol, to: ctr}
        - set: {id: ctr, state: running}
    - say: "nginx opens `index.html` like any other file and serves it. It does not know that Kubernetes exists."
      do:
        - send: {from: page, to: ctr, label: index.html}
        - pulse: [ctr]
    - say: "The files are read-only, and they follow the ConfigMap: change it, and the kubelet rewrites them a little later (lesson 6)."
      do:
        - pulse: [cm, page]
lab:
  intro: "You will make nginx serve the page stored in the ConfigMap `shop-pages` (the lab creates it if it is missing)."
  setup: |
    mkdir -p ~/config
    kubectl get configmap shop-pages >/dev/null 2>&1 || kubectl create configmap shop-pages --from-literal=index.html='<h1>Welcome to the shop</h1>' >/dev/null 2>&1 || true
    kubectl delete pod shop-web shop-reader --ignore-not-found --grace-period=0 --force >/dev/null 2>&1 || true
    kubectl delete configmap shop-hours --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create this Pod. `volumes` declares a volume named `pages` that is filled from the ConfigMap; `volumeMounts` makes it appear in the folder where nginx looks for web pages."
      file:
        path: config/pod-web.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-web
          spec:
            containers:
              - name: web
                image: nginx:1.27-alpine
                volumeMounts:
                  - name: pages
                    mountPath: /usr/share/nginx/html
            volumes:
              - name: pages
                configMap:
                  name: shop-pages
      command: kubectl apply -f ~/config/pod-web.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-web.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-web
        spec:
          containers:
            - name: web
              image: nginx:1.27-alpine
              volumeMounts:
                - name: pages
                  mountPath: /usr/share/nginx/html
          volumes:
            - name: pages
              configMap:
                name: shop-pages
        EOF
        kubectl apply -f ~/config/pod-web.yaml
      expect:
        test: |
          kubectl exec shop-web -- cat /usr/share/nginx/html/index.html 2>/dev/null | grep -q 'Welcome to the shop'
      wait: 90
    - do: "List the folder inside the container."
      command: kubectl exec shop-web -- ls /usr/share/nginx/html
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshop-web\b.*\bls\b.*/usr/share/nginx/html'
      note: "Only `index.html`: one key, one file. The pages that the nginx image brings along are hidden behind the volume."
    - do: "Ask nginx for its home page, from inside the Pod. `wget -qO-` downloads a page and prints it."
      command: kubectl exec shop-web -- wget -qO- http://localhost
      expect:
        cmd: '^(kubectl|k) exec\b.*\bshop-web\b.*\b(wget|curl)\b'
      note: "nginx answers with your page. It read an ordinary file; the file came from the ConfigMap."
    - do: "See how the Pod describes this. Look for the sections `Mounts:` and `Volumes:`."
      command: kubectl describe pod shop-web
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]shop-web\b'
      note: "Under `Volumes:` you find `pages`, of type `ConfigMap`, with the name `shop-pages`. Under `Mounts:` is the folder where the container sees it. This is where you look when a file is not where you expect it."
    - do: "Your turn. Create a ConfigMap named `shop-hours` with **two** keys: `today.txt` with the value `open` and `tomorrow.txt` with the value `closed`. Then start a Pod named `shop-reader` (image `busybox:1.36`, command `sleep 3600`) that mounts this ConfigMap at `/etc/shop`."
      solution: |
        kubectl create configmap shop-hours --from-literal=today.txt=open --from-literal=tomorrow.txt=closed
        mkdir -p ~/config
        cat > ~/config/pod-reader.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-reader
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              volumeMounts:
                - name: hours
                  mountPath: /etc/shop
          volumes:
            - name: hours
              configMap:
                name: shop-hours
        EOF
        kubectl apply -f ~/config/pod-reader.yaml
      expect:
        test: |
          [ "$(kubectl exec shop-reader -- cat /etc/shop/today.txt 2>/dev/null)" = open ]
          [ "$(kubectl exec shop-reader -- cat /etc/shop/tomorrow.txt 2>/dev/null)" = closed ]
          kubectl get pod shop-reader -o json | jq -e '.spec.volumes[] | select(.configMap.name == "shop-hours")' >/dev/null
      wait: 90
      note: "Two keys, two files. Check with `kubectl exec shop-reader -- ls /etc/shop`."
---
Many programs do not read environment variables. They read a **configuration file**. nginx, for example, reads its settings from files in `/etc/nginx/`, and serves the web pages it finds in `/usr/share/nginx/html`. A ConfigMap can deliver such files too.

## Two parts in the Pod spec

```yaml
spec:
  containers:
    - name: web
      image: nginx:1.27-alpine
      volumeMounts:
        - name: pages
          mountPath: /usr/share/nginx/html
  volumes:
    - name: pages
      configMap:
        name: shop-pages
```

1. **`volumes`**, at the level of the Pod, declares a volume named `pages` and says where its content comes from: the ConfigMap `shop-pages`. You met volumes in Level 2 with `emptyDir`. This one does not start empty: it is filled from a ConfigMap.
2. **`volumeMounts`**, inside the container, says where that volume appears in the container's file system: the `mountPath`.

The two parts are linked by the **name** `pages`.

> **Key idea:** in a mounted ConfigMap, every **key** becomes a **file** named after the key, and the value becomes the content of that file.

`shop-pages` has one key, `index.html`. So the container sees one file, `/usr/share/nginx/html/index.html`, and nginx serves it. nginx has no idea that Kubernetes is involved. It simply opens a file.

## Three things to know about these files

- **The volume covers the folder.** Whatever the image had in `/usr/share/nginx/html` is hidden behind it. Only the keys of the ConfigMap are visible. Mount onto a folder that you are happy to replace completely.
- **The files are read-only.** The container cannot change them.
- **They follow the ConfigMap.** When the ConfigMap changes, the files change too, after a short delay. Lesson 6 looks at this closely.

## Environment variables or files?

| | Environment variables | Files |
| --- | --- | --- |
| Good for | A few short values | Whole config files, web pages |
| The app reads them | from its environment | by opening a file |
| When the ConfigMap changes | they keep the old value | they are updated |

One Pod can use both ways at the same time, even with the same ConfigMap.

Press **play** to watch a key become a file, then do the lab.

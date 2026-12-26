---
title: Several containers in one Pod
scene:
  title: One Pod, three containers
  grid: [24, 14]
  boxes:
    - {id: podbox, label: "Pod: one IP address, one life", at: [0, 0], size: [24, 11.4]}
  nodes:
    - {id: ini, kind: container, label: prepare, sub: init container, at: [1, 1.6], size: [6, 4], tone: amber, state: "off"}
    - {id: web, kind: container, label: web, sub: nginx, at: [9, 1.6], size: [6, 4], state: "off"}
    - {id: writer, kind: container, label: writer, sub: the helper, at: [17, 1.6], size: [6, 4], state: "off"}
    - {id: vol, kind: volume, label: emptyDir, sub: shared folder, at: [9, 7], size: [6, 3.4], hidden: true}
    - {id: status, kind: note, label: "STATUS: Init:0/1", at: [2, 11.8], size: [20, 2]}
  links:
    - {from: ini, to: vol, dashed: true}
    - {from: writer, to: vol}
    - {from: vol, to: web}
  steps:
    - say: "This Pod has one **init container** and two app containers. The init container runs first, alone. The others wait, and `STATUS` shows `Init:0/1`."
      do:
        - set: {id: ini, state: running}
        - pulse: [ini]
    - say: "The init container prepares something, here a first page in a shared folder, and ends. Only when it has ended **successfully** do the app containers start."
      do:
        - show: [vol]
        - send: {from: ini, to: vol, label: first page, tone: amber}
        - set: {id: ini, state: ok, sub: finished}
        - set: {id: web, state: running}
        - set: {id: writer, state: running}
        - set: {id: status, label: "STATUS: Running   READY: 2/2", tone: green}
    - say: "The app containers share **one network**: one IP address and one `localhost`. The helper reaches the web server at `localhost:80` without any set-up."
      do:
        - send: {from: writer, to: web, label: "localhost:80", tone: blue}
        - pulse: [web]
    - say: "They can also share **volumes**. An `emptyDir` is an empty folder made for this Pod. Each container mounts it at a path of its own choice."
      do:
        - pulse: [vol]
        - focus: [vol, web, writer]
    - say: "This is the **sidecar** pattern: a helper next to the main container. Here the helper writes a fresh page every few seconds, and nginx serves it."
      do:
        - send: {from: writer, to: vol, label: new page, tone: purple}
        - send: {from: vol, to: web, label: served, tone: green}
    - say: "The containers live and die together. When the Pod is deleted, all of them stop, and the `emptyDir` is deleted with them."
      do:
        - set: {id: web, state: "off"}
        - set: {id: writer, state: "off"}
        - set: {id: ini, state: "off"}
        - hide: [vol]
        - set: {id: status, label: "Pod deleted: containers and emptyDir are gone", tone: slate}
lab:
  intro: "You will run a web server with a helper container that writes its page, then a Pod whose page is prepared by an init container."
  setup: |
    mkdir -p ~/pods
    cat > ~/pods/duo.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: duo
    spec:
      volumes:
        - name: pages
          emptyDir: {}
      containers:
        - name: web
          image: nginx:1.27-alpine
          volumeMounts:
            - name: pages
              mountPath: /usr/share/nginx/html
        - name: writer
          image: busybox:1.36
          command: ["sh", "-c", "while true; do date > /pages/index.html; echo page written; sleep 5; done"]
          volumeMounts:
            - name: pages
              mountPath: /pages
    EOF
    cat > ~/pods/prepared.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: prepared
    spec:
      volumes:
        - name: pages
          emptyDir: {}
      initContainers:
        - name: fetch
          image: busybox:1.36
          command: ["sh", "-c", "echo fetching the page; sleep 10; echo Prepared by the init container > /pages/index.html; echo page saved"]
          volumeMounts:
            - name: pages
              mountPath: /pages
      containers:
        - name: web
          image: nginx:1.27-alpine
          volumeMounts:
            - name: pages
              mountPath: /usr/share/nginx/html
    EOF
    kubectl delete pod duo prepared --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "A Pod with two containers. `volumes` declares a shared folder named `pages`, and each container mounts it with `volumeMounts`: nginx as its web folder, the helper as `/pages`. Create the file and apply it."
      file:
        path: pods/duo.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: duo
          spec:
            volumes:
              - name: pages
                emptyDir: {}
            containers:
              - name: web
                image: nginx:1.27-alpine
                volumeMounts:
                  - name: pages
                    mountPath: /usr/share/nginx/html
              - name: writer
                image: busybox:1.36
                command: ["sh", "-c", "while true; do date > /pages/index.html; echo page written; sleep 5; done"]
                volumeMounts:
                  - name: pages
                    mountPath: /pages
      command: kubectl apply -f ~/pods/duo.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bduo\.yaml\b'
        test: |
          [ "$(kubectl get pod duo -o jsonpath='{.status.containerStatuses[*].ready}' 2>/dev/null)" = "true true" ]
      wait: 180
      note: "`kubectl get pod duo` shows `READY 2/2`: two containers out of two are ready. Until now you always saw `1/1`."
    - do: "Read the web page file from inside the `web` container. `-c` chooses the container."
      command: kubectl exec duo -c web -- cat /usr/share/nginx/html/index.html
      expect:
        cmd: '^(kubectl|k) exec\b(?=.*\bduo\b)(?=.*(-c ?|-c=|--container[= ])web\b).* -- ?cat\b'
      note: "A date and time, a few seconds old at most. nginx did not write it: the `writer` container did, into the shared volume. Run the command again and the time has changed."
    - do: "Now the network. From inside the `writer` container, fetch the page from `localhost`. (`wget -qO-` downloads a page and prints it.)"
      command: kubectl exec duo -c writer -- wget -qO- localhost
      expect:
        cmd: '^(kubectl|k) exec\b(?=.*\bduo\b)(?=.*(-c ?|-c=|--container[= ])writer\b).*\bwget\b'
      note: "The `writer` container runs no web server, yet `localhost` answered: the request reached nginx in the container next to it. One Pod, one `localhost`."
    - do: "Each container has its own logs. Read those of the helper."
      command: kubectl logs duo -c writer
      expect:
        cmd: '^(kubectl|k) logs\b(?=.*\bduo\b)(?=.*(-c ?|-c=|--container[= ])writer\b)'
      note: "One `page written` line every five seconds. Without `-c`, `kubectl logs duo` would pick the first container, `web`, and tell you so."
    - do: "Now an init container. `fetch` needs ten seconds to prepare the page, and nginx may only start when it has finished. Create the file and apply it."
      file:
        path: pods/prepared.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: prepared
          spec:
            volumes:
              - name: pages
                emptyDir: {}
            initContainers:
              - name: fetch
                image: busybox:1.36
                command: ["sh", "-c", "echo fetching the page; sleep 10; echo Prepared by the init container > /pages/index.html; echo page saved"]
                volumeMounts:
                  - name: pages
                    mountPath: /pages
            containers:
              - name: web
                image: nginx:1.27-alpine
                volumeMounts:
                  - name: pages
                    mountPath: /usr/share/nginx/html
      command: kubectl apply -f ~/pods/prepared.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bprepared\.yaml\b'
        test: |
          kubectl get pod prepared >/dev/null 2>&1
      wait: 30
    - do: "Look at the Pod several times during the next fifteen seconds."
      command: kubectl get pod prepared
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b'
        test: |
          [ "$(kubectl get pod prepared -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
      wait: 180
      note: "`Init:0/1` while `fetch` works (0 of 1 init containers finished), then `PodInitializing`, then `Running`. nginx never saw an empty folder."
    - do: "**Your turn.** The init container has finished, but its output is not lost. Print the logs of the container `fetch` of the Pod `prepared`."
      solution: |
        kubectl logs prepared -c fetch
      expect:
        cmd: '^(kubectl|k) logs\b(?=.*\bprepared\b)(?=.*(-c ?|-c=|--container[= ])fetch\b)'
      note: "`fetching the page`, then `page saved`. When a Pod is stuck in `Init:…`, this is the command that tells you why: the logs of the init container, chosen with `-c`. Before you move on, you may tidy up: `kubectl get pods` lists the Pods of this level, and `kubectl delete pod` followed by their names removes them."
---
Until now, every Pod held one container. That is the normal case. But a Pod is a wrapper around **one or more** containers, and sometimes a program needs a helper that lives right beside it.

## What the containers of a Pod share

| Shared | Not shared |
| --- | --- |
| The **network**: one IP address, one `localhost` | The **files**: each container has its own image |
| Every **volume** that both mount | The **program**: each one starts, crashes and restarts on its own |
| The node, and the life of the Pod | |

Because they share `localhost`, two containers of one Pod cannot listen on the same port.

To share files, declare a volume in the Pod and mount it in each container. The simplest kind is `emptyDir`: an empty folder that is created with the Pod and deleted with it. (Level 6 covers storage that survives.)

```yaml
spec:
  volumes:
    - name: pages
      emptyDir: {}
  containers:
    - name: web
      image: nginx:1.27-alpine
      volumeMounts:
        - name: pages                       # which volume
          mountPath: /usr/share/nginx/html  # where it appears in this container
```

## The sidecar pattern

A **sidecar** is a helper container that runs next to the main one for the whole life of the Pod. It refreshes content, forwards logs, or handles network traffic.

> **Analogy:** a motorbike with a sidecar. The sidecar has no engine. It goes wherever the bike goes, and it stops when the bike stops.

## Init containers

Containers listed under `initContainers` run **before** the app containers, one after the other, and each must end successfully. Use them to prepare: fetch a file, wait for something, fill a folder. While they run, `STATUS` shows `Init:0/1`.

> **Good to know:** recent Kubernetes versions also let you declare a sidecar under `initContainers` with `restartPolicy: Always`. It starts before the app containers and then keeps running beside them.

## Choosing a container

When a Pod has several containers, `-c` tells `kubectl` which one you mean:

```bash
kubectl logs duo -c writer
kubectl exec duo -c web -- ls /usr/share/nginx/html
```

> **Common mistake:** putting a web app and its database into one Pod. The containers of a Pod are always moved, restarted and copied *together*. Keep one main program per Pod, and add a container only for a true helper.

Finish the lab, then take the **exam** to unlock Level 3. Several tasks hand you a broken Pod: remember `describe` and `logs`.

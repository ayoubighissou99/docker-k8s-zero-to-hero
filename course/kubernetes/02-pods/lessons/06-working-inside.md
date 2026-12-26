---
title: Working inside a Pod
scene:
  title: Three ways in, one road
  grid: [24, 14]
  boxes:
    - {id: node, label: A node, at: [16, 0], size: [8, 14]}
  nodes:
    - {id: you, kind: terminal, label: kubectl, at: [0, 1], size: [5.5, 4]}
    - {id: local, kind: browser, label: Port 8085, sub: on your machine, at: [0, 8.5], size: [5.5, 4.5], hidden: true}
    - {id: api, kind: apiserver, label: API server, at: [8, 1], size: [6, 4]}
    - {id: kubelet, kind: kubelet, label: kubelet, at: [17.2, 1.5], size: [5.6, 3]}
    - {id: pod, kind: pod, label: Pod site, sub: "nginx, port 80", at: [17.2, 7.5], size: [5.6, 4.5], state: running}
  links:
    - {from: you, to: api}
    - {from: api, to: kubelet}
    - {from: kubelet, to: pod}
    - {from: local, to: you, dashed: true}
  steps:
    - say: "The Pod runs on a node, inside the cluster's private network. Your terminal cannot reach its IP address. But `kubectl` can always talk to the API server."
      do:
        - pulse: [pod]
        - send: {from: you, to: api}
    - say: "`kubectl exec site -- ls /` goes to the API server, which passes it to the kubelet on the Pod's node. The kubelet runs the command **inside the container**."
      do:
        - send: {from: you, to: api, label: exec}
        - send: {from: api, to: kubelet}
        - send: {from: kubelet, to: pod, label: ls /}
    - say: "The output comes back the same way. With `-it` and a shell, the road stays open: what you type goes in, what the shell prints comes out."
      do:
        - send: {from: pod, to: kubelet, tone: green}
        - send: {from: kubelet, to: api, tone: green}
        - send: {from: api, to: you, label: output, tone: green}
    - say: "`kubectl port-forward pod/site 8085:80` makes `kubectl` listen on port 8085 of your own machine."
      do:
        - show: [local]
        - pulse: [local, you]
    - say: "Every connection to `localhost:8085` travels the same road, and ends on port 80 of the Pod. Nothing is opened to the outside world."
      do:
        - send: {from: local, to: you, label: GET /}
        - send: {from: you, to: api}
        - send: {from: api, to: kubelet}
        - send: {from: kubelet, to: pod, label: port 80}
    - say: "`kubectl cp` uses the road too: it packs the files, sends them through, and unpacks them on the other side."
      do:
        - send: {from: you, to: api, label: index.html, tone: purple}
        - send: {from: api, to: kubelet, tone: purple}
        - send: {from: kubelet, to: pod, tone: purple}
        - pulse: [pod]
lab:
  intro: "You will start a web server Pod with a setting, look inside it, replace its home page and visit it through a tunnel."
  setup: |
    mkdir -p ~/pods
    rm -f ~/pods/greeter.yaml
    cat > ~/pods/site.yaml <<'EOF'
    apiVersion: v1
    kind: Pod
    metadata:
      name: site
    spec:
      containers:
        - name: nginx
          image: nginx:1.27-alpine
          env:
            - name: SITE_COLOUR
              value: green
    EOF
    cat > ~/pods/index.html <<'EOF'
    <h1>Hello from my Pod</h1>
    <p>This page was copied in with kubectl cp.</p>
    EOF
    kubectl delete pod site greeter --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "A web server with one environment variable, set under `env`. Create the file and apply it."
      file:
        path: pods/site.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: site
          spec:
            containers:
              - name: nginx
                image: nginx:1.27-alpine
                env:
                  - name: SITE_COLOUR
                    value: green
      command: kubectl apply -f ~/pods/site.yaml
      expect:
        cmd: '^(kubectl|k) apply\b.*\bsite\.yaml\b'
        test: |
          [ "$(kubectl get pod site -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null)" = true ]
      wait: 180
    - do: "Run one command inside the container: `env` prints its environment variables. Everything after `--` is the command."
      command: kubectl exec site -- env
      expect:
        cmd: '^(kubectl|k) exec\b.*\bsite\b.* -- ?(env|printenv)\b'
      note: "`SITE_COLOUR=green` comes from your manifest. `HOSTNAME=site`: inside a Pod, the host name is the name of the Pod. The `KUBERNETES_…` variables are added to every container by Kubernetes."
    - do: "Open a shell in the container. `-i` keeps your keyboard connected, `-t` gives you a terminal. Inside, try `hostname` and `ls /usr/share/nginx/html`, then type `exit` to come back."
      command: kubectl exec -it site -- sh
      solution: |
        kubectl exec site -- sh -c 'hostname; ls /usr/share/nginx/html'
      expect:
        cmd: '^(kubectl|k) exec\b.*\bsite\b.* -- ?(/bin/)?a?sh\b'
        anyExit: true
      note: "The prompt changed to `/ #` while you were inside the container. Its world is small: only the files of the nginx image, and only its own processes."
    - do: "Replace the home page of the web server. Create this small page, then copy it into the Pod. The Pod side is written `pod:/path`."
      file:
        path: pods/index.html
        content: |
          <h1>Hello from my Pod</h1>
          <p>This page was copied in with kubectl cp.</p>
      command: kubectl cp ~/pods/index.html site:/usr/share/nginx/html/index.html
      expect:
        test: |
          kubectl exec site -- cat /usr/share/nginx/html/index.html | grep -q 'Hello from my Pod'
      wait: 30
      note: "No output means it worked. The file now sits in the container's own writable layer: it would be lost if the container were replaced."
    - do: "Open a tunnel from port 8085 of the lab to port 80 of the Pod. The command keeps running. While it runs, open the **Preview** tab on the right and enter port `8085`: you see your page. Then come back and press **Ctrl+C** to close the tunnel."
      command: kubectl port-forward pod/site 8085:80
      solution: |
        # The same thing without a keyboard: run the tunnel in the background (&),
        # fetch the page with curl, and stop the tunnel when the script ends.
        kubectl port-forward pod/site 8085:80 >/dev/null 2>&1 &
        trap "kill $!" EXIT
        curl -fsS --retry 15 --retry-connrefused --retry-delay 1 http://localhost:8085
      expect:
        cmd: '^(kubectl|k) port-forward\b.*\bsite\b.*\b8085:80\b'
        anyExit: true
      note: "`Forwarding from 127.0.0.1:8085 -> 80`, then one `Handling connection` line for each visit. The request went: Preview → port 8085 → `kubectl` → API server → kubelet → the Pod."
    - do: "**Your turn.** Write `~/pods/greeter.yaml` and apply it: a Pod named `greeter`, image `busybox:1.36`, with an environment variable `GREETING` whose value is `Bonjour`, which runs `sh -c` with the argument `echo $GREETING from $HOSTNAME; sleep 3600`. Then read its logs. (The lesson text shows a manifest that is very close.)"
      solution: |
        cat > ~/pods/greeter.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: greeter
        spec:
          containers:
            - name: greeter
              image: busybox:1.36
              command: ["sh", "-c"]
              args: ["echo $GREETING from $HOSTNAME; sleep 3600"]
              env:
                - name: GREETING
                  value: Bonjour
        EOF
        kubectl apply -f ~/pods/greeter.yaml
      expect:
        test: |
          [ "$(kubectl get pod greeter -o jsonpath='{.spec.containers[0].env[?(@.name=="GREETING")].value}' 2>/dev/null)" = Bonjour ]
          kubectl logs greeter 2>/dev/null | grep -q 'Bonjour from greeter'
      wait: 120
      note: "`Bonjour from greeter`: the shell inside the container replaced `$GREETING` with the value from `env`, and `$HOSTNAME` with the name of the Pod."
---
A Pod is closed to the outside in two ways. Its files and processes are fenced off, like those of any container. And its IP address only works inside the cluster. To look inside a Pod, or to test it, you need a way in. `kubectl` offers three, and all of them pass through the API server.

## `kubectl exec`: run a command inside

```bash
kubectl exec site -- ls /usr/share/nginx/html    # one command
kubectl exec -it site -- sh                      # a shell; type exit to leave
```

It works like `docker exec`. Everything after `--` is the command to run in the container. The `--` keeps its options apart from the options of `kubectl`.

## `kubectl port-forward`: a private tunnel

```bash
kubectl port-forward pod/site 8085:80
```

While this command runs, port 8085 of your machine leads to port 80 of the Pod: *local port first, Pod port second*. It is a tool for testing. It serves only you, and it ends when you press **Ctrl+C**. Real users will arrive through a Service (Level 4).

## `kubectl cp`: copy files in or out

```bash
kubectl cp ./index.html site:/usr/share/nginx/html/index.html   # into the Pod
kubectl cp site:/etc/nginx/nginx.conf ./nginx.conf              # out of the Pod
```

The Pod side is written `pod:/path`. (`cp` needs the `tar` program inside the container; most images have it.)

## Settings in the manifest: `command`, `args`, `env`

Changing a container by hand is for experiments. What a container should *always* run belongs in its manifest:

```yaml
containers:
  - name: greeter
    image: busybox:1.36
    command: ["sh", "-c"]
    args: ["echo $GREETING from $HOSTNAME; sleep 3600"]
    env:
      - name: GREETING
        value: Hello
```

| In the manifest | Replaces, from the image |
| --- | --- |
| `command` | `ENTRYPOINT`: the program |
| `args` | `CMD`: its arguments |

If you give only `args`, the image keeps its own program and receives new arguments. If you give neither, the image runs as it was built. `env` is a list of environment variables, like `-e` in `docker run`. Level 5 shows how to keep such settings outside the manifest.

> **Careful:** `exec` and `cp` change a living container, and nobody else can see what you did. Use them to investigate. The real fix goes into the manifest or the image.

Press **play** to follow the road that all three tools take, then use them in the lab.

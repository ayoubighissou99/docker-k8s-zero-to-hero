---
title: "Your first Service: ClusterIP"
scene:
  title: One call to http://whoami
  grid: [24, 14]
  nodes:
    - {id: client, kind: pod, label: client, sub: temporary Pod, tone: slate, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: whoami, sub: port 80, at: [8, 5], size: [6, 4], hidden: true}
    - {id: p1, kind: pod, label: whoami-t5w1c, sub: listens on 80, state: running, at: [17, 0], size: [7, 3]}
    - {id: p2, kind: pod, label: whoami-b9d4m, sub: listens on 80, state: running, at: [17, 5.5], size: [7, 3]}
    - {id: p3, kind: pod, label: whoami-q3n8v, sub: listens on 80, state: running, at: [17, 11], size: [7, 3]}
  links:
    - {from: client, to: svc}
    - {from: svc, to: p1, dashed: true}
    - {from: svc, to: p2, dashed: true}
    - {from: svc, to: p3, dashed: true}
  steps:
    - say: "`kubectl expose deployment whoami --port=80` creates a Service. It copies the Deployment's selector (`app=whoami`) and gets a **ClusterIP**: a virtual address that only works inside the cluster."
      do:
        - show: [svc]
        - pulse: [svc]
    - say: "A client Pod calls `http://whoami`. The request arrives on the Service's **port**: 80."
      do:
        - send: {from: client, to: svc, label: port 80}
    - say: "The Service forwards it to the **targetPort** of one matching Pod: the port the container listens on. The Pod answers with its own name."
      do:
        - send: {from: svc, to: p2, label: targetPort 80}
        - send: {from: p2, to: client, label: "Hostname: whoami-b9d4m", tone: green}
    - say: "Call again, and another Pod may answer. The Service picks a Pod at random for every new connection. That is **load balancing**."
      do:
        - send: {from: client, to: svc, label: port 80}
        - send: {from: svc, to: p3, label: targetPort 80}
        - send: {from: p3, to: client, label: "Hostname: whoami-q3n8v", tone: green}
    - say: "`port` and `targetPort` do not have to be equal. A second Service can listen on port **8080** and still forward to port 80 of the same Pods."
      do:
        - set: {id: svc, label: whoami-8080, sub: port 8080}
        - send: {from: client, to: svc, label: port 8080}
        - send: {from: svc, to: p1, label: targetPort 80}
        - send: {from: p1, to: client, label: "Hostname: whoami-t5w1c", tone: green}
lab:
  intro: "You will put a Service in front of the three `whoami` Pods and call it from inside the cluster. If the Deployment is missing, the lab creates it for you."
  setup: |
    kubectl get deployment whoami >/dev/null 2>&1 || kubectl create deployment whoami --image=traefik/whoami --replicas=3 >/dev/null 2>&1
    kubectl delete service whoami whoami-8080 --ignore-not-found >/dev/null 2>&1
    kubectl rollout status deployment whoami --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Create a Service for the Deployment. `--port=80` is the port the Service listens on."
      command: kubectl expose deployment whoami --port=80
      expect:
        test: |
          [ "$(kubectl get service whoami -o jsonpath='{.spec.ports[0].port}')" = 80 ]
          [ "$(kubectl get service whoami -o jsonpath='{.spec.selector.app}')" = whoami ]
      note: "`service/whoami exposed`. In the **Cluster** view on the right, a Service card appeared: `80 → 80` and `→ 3 pods`."
    - do: "Look at the new Service."
      command: kubectl get service whoami
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b'
      note: "`TYPE` is `ClusterIP` and `CLUSTER-IP` is the stable virtual address (it starts with `10.43.`). `EXTERNAL-IP` is `<none>`: this Service is for use inside the cluster only."
    - do: "Call the Service by its name from a temporary Pod. The first run takes a few seconds, because the small `busybox` image is downloaded."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://whoami
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://whoami\b'
      note: "The first line, `Hostname:`, is the name of the Pod that answered. You never told the client that name or its IP: the Service found a Pod for you."
    - do: "Run it a few more times (press the **up arrow**, then Enter). Adding `| grep Hostname` keeps only the line that names the Pod."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://whoami | grep Hostname
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://whoami\b'
      note: "Different runs, different Pods: the Service spreads the calls. The choice is random, so the same Pod can answer twice in a row."
    - do: "Now write a Service as a manifest. This one listens on port **8080** and forwards to port 80 of the same Pods. Create the file, then apply it."
      file:
        path: whoami-8080.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: whoami-8080
          spec:
            selector:
              app: whoami
            ports:
              - port: 8080
                targetPort: 80
      command: kubectl apply -f whoami-8080.yaml
      solution: |
        cat > whoami-8080.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: whoami-8080
        spec:
          selector:
            app: whoami
          ports:
            - port: 8080
              targetPort: 80
        EOF
        kubectl apply -f whoami-8080.yaml
      expect:
        test: |
          [ "$(kubectl get service whoami-8080 -o jsonpath='{.spec.ports[0].port}')" = 8080 ]
          [ "$(kubectl get service whoami-8080 -o jsonpath='{.spec.ports[0].targetPort}')" = 80 ]
          [ "$(kubectl get service whoami-8080 -o jsonpath='{.spec.selector.app}')" = whoami ]
      note: "Two Services now point at the same three Pods. That is allowed: a Service does not own its Pods, it only selects them."
    - do: "Your turn: call the new Service from a temporary Pod. Think about which name and which port the client must use."
      solution: |
        kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://whoami-8080:8080
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://whoami-8080:8080\b'
      note: "Clients use the Service's `port` (8080). They never need to know the `targetPort`. Without `:8080` the call would go to port 80 of the Service, where nothing listens."
---
You have three `whoami` Pods whose addresses change. Time to give them one address that does not.

## Create it: `kubectl expose`

```bash
kubectl expose deployment whoami --port=80
```

Read it as: *"make the Pods of the Deployment `whoami` reachable on port 80"*. Kubernetes creates a Service named `whoami` that:

- copies the Deployment's **selector** (`app=whoami`), so it knows which Pods are its own;
- gets a **ClusterIP**: a virtual IP address that is reachable **only from inside the cluster**. `ClusterIP` is also the name of this Service type. It is the default type.

```text
NAME     TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE
whoami   ClusterIP   10.43.12.34    <none>        80/TCP    5s
```

That is the output of `kubectl get service whoami`. The short name of `service` is `svc`.

## Call it from inside

Your terminal is outside the cluster's network, so you test with a **temporary Pod**:

```bash
kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://whoami
```

| Part | Meaning |
| --- | --- |
| `tmp-$RANDOM` | The Pod's name. Bash replaces `$RANDOM` with a random number, so every run gets a fresh name |
| `--rm -i` | Show me the output (`-i`) and delete the Pod when it has finished (`--rm`) |
| `--restart=Never` | A plain Pod that runs its command once |
| `--quiet` | Hide kubectl's own messages |
| `-- wget -qO- -T 3 URL` | The command to run in the Pod: fetch the URL, print the answer, give up after 3 seconds |

The answer starts with `Hostname: whoami-…`, the name of the Pod that served the request. Call again and another Pod may answer: the Service **load-balances** (it spreads the connections over its Pods).

## `port` and `targetPort`

The same Service, written as a manifest:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: whoami
spec:
  selector:
    app: whoami        # which Pods get the traffic
  ports:
    - port: 80         # the Service's port: what clients call
      targetPort: 80   # the port the container listens on
```

The two ports may differ: a Service can listen on 8080 and forward to container port 80. If you leave `targetPort` out, it is the same as `port`. With `kubectl expose`, the option is `--target-port`.

> **Common mistake:** trying the `CLUSTER-IP` from your own terminal or browser and concluding that the Service is broken. A ClusterIP only answers **inside** the cluster. Lesson 5 opens a door to the outside.

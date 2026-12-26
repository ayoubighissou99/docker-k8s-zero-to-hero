---
title: "Reaching a Service from outside: NodePort and LoadBalancer"
scene:
  title: Two doors into the cluster
  grid: [28, 14]
  boxes:
    - {id: cluster, label: Cluster, at: [6.5, 0], size: [21.5, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: outside, at: [0, 1], size: [5, 4]}
    - {id: lb, kind: server, label: Load balancer, sub: public IP, tone: amber, at: [0, 8], size: [5, 5], hidden: true}
    - {id: n1, kind: node, label: node 1, at: [8, 1.2], size: [6, 3.2]}
    - {id: n2, kind: node, label: node 2, at: [8, 5.4], size: [6, 3.2]}
    - {id: n3, kind: node, label: node 3, at: [8, 9.6], size: [6, 3.2]}
    - {id: svc, kind: service, label: whoami-np, sub: port 80, at: [16, 5], size: [6, 4]}
    - {id: p1, kind: pod, label: Pod, state: running, at: [23.5, 1.5], size: [3.5, 2.5]}
    - {id: p2, kind: pod, label: Pod, state: running, at: [23.5, 5.75], size: [3.5, 2.5]}
    - {id: p3, kind: pod, label: Pod, state: running, at: [23.5, 10], size: [3.5, 2.5]}
  links:
    - {from: n1, to: svc, dashed: true}
    - {from: n2, to: svc, dashed: true}
    - {from: n3, to: svc, dashed: true}
    - {from: svc, to: p1}
    - {from: svc, to: p2}
    - {from: svc, to: p3}
  steps:
    - say: "A ClusterIP only answers inside the cluster. You are outside: your call to the Service's IP goes nowhere."
      do:
        - send: {from: you, to: svc, label: "10.43.12.34 ?", tone: red}
    - say: "A **NodePort** Service opens one extra port, here `30080`, on **every node** of the cluster."
      do:
        - set: {id: n1, sub: "port 30080"}
        - set: {id: n2, sub: "port 30080"}
        - set: {id: n3, sub: "port 30080"}
        - pulse: [n1, n2, n3]
    - say: "You call the IP address of any node on that port. The node passes the connection to the Service, and the Service to a Pod."
      do:
        - send: {from: you, to: n1, label: "node-ip:30080", tone: green}
        - send: {from: n1, to: svc, tone: green}
        - send: {from: svc, to: p2, tone: green}
    - say: "Every node answers, even a node that runs none of the Pods. It simply forwards to a Pod on another node."
      do:
        - send: {from: you, to: n3, label: "node-ip:30080", tone: green}
        - send: {from: n3, to: svc, tone: green}
        - send: {from: svc, to: p1, tone: green}
    - say: "A **LoadBalancer** Service adds one more piece in front: a load balancer outside the cluster, with its own stable address. In a cloud, the provider creates it for you."
      do:
        - show: [lb]
        - set: {id: svc, label: whoami-lb, sub: port 8080}
        - pulse: [lb]
    - say: "Clients call the load balancer on a normal port; it passes the traffic to the nodes. Each type builds on the one before: LoadBalancer, NodePort, ClusterIP, Pods."
      do:
        - send: {from: you, to: lb, label: "public-ip:8080", tone: green}
        - send: {from: lb, to: n2, tone: green}
        - send: {from: n2, to: svc, tone: green}
        - send: {from: svc, to: p3, tone: green}
lab:
  intro: "You will open the `whoami` Pods to the world outside the cluster, first with a NodePort and then with a LoadBalancer. Here, \"outside\" is your lab terminal."
  setup: |
    kubectl get deployment whoami >/dev/null 2>&1 || kubectl create deployment whoami --image=traefik/whoami >/dev/null 2>&1
    kubectl scale deployment whoami --replicas=3 >/dev/null 2>&1
    kubectl delete pod -l app=quarantine --ignore-not-found --wait=false >/dev/null 2>&1
    kubectl delete service whoami-np whoami-lb --ignore-not-found >/dev/null 2>&1
    kubectl rollout status deployment whoami --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Create a NodePort Service from a manifest. `type: NodePort` is new, and so is `nodePort: 30080`: the port to open on every node."
      file:
        path: whoami-nodeport.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: whoami-np
          spec:
            type: NodePort
            selector:
              app: whoami
            ports:
              - port: 80
                targetPort: 80
                nodePort: 30080
      command: kubectl apply -f whoami-nodeport.yaml
      solution: |
        cat > whoami-nodeport.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: whoami-np
        spec:
          type: NodePort
          selector:
            app: whoami
          ports:
            - port: 80
              targetPort: 80
              nodePort: 30080
        EOF
        kubectl apply -f whoami-nodeport.yaml
      expect:
        test: |
          [ "$(kubectl get service whoami-np -o jsonpath='{.spec.type}')" = NodePort ]
          [ "$(kubectl get service whoami-np -o jsonpath='{.spec.ports[0].nodePort}')" = 30080 ]
      note: "The Service card in the Cluster view now carries a `node:30080` tag."
    - do: "Look at the Service."
      command: kubectl get service whoami-np
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b'
      note: "`PORT(S)` reads `80:30080/TCP`: Service port 80, node port 30080. It still has a `CLUSTER-IP`: a NodePort Service is a ClusterIP Service with an extra door."
    - do: "Find the IP addresses of the nodes. They are in the `INTERNAL-IP` column."
      command: kubectl get nodes -o wide
      expect:
        cmd: '^(kubectl|k) get (nodes?|no)\b.*(-o ?wide|--output[= ]wide)'
      note: "Three nodes, three addresses. Port 30080 is now open on each of them."
    - do: "Call the node port from your terminal, which is outside the cluster. `$( … )` runs the command inside the brackets first and puts its output in that place: here, the IP of the node `k3d-lab-agent-0`. `-o jsonpath=…` prints one single field of an object instead of a table."
      command: curl http://$(kubectl get node k3d-lab-agent-0 -o jsonpath='{.status.addresses[0].address}'):30080
      expect:
        cmd: '^curl\b.*:30080\b'
      note: "No temporary Pod this time, and a `whoami` Pod answered. You can also type an address from the previous step by hand, for example `curl http://172.18.0.3:30080`. Any of the three nodes works."
    - do: "Now a LoadBalancer Service, made with `kubectl expose`. `--type` chooses the type, `--name` gives the Service its own name, and `--target-port` is the container's port."
      command: kubectl expose deployment whoami --type=LoadBalancer --name=whoami-lb --port=8080 --target-port=80
      expect:
        test: |
          [ "$(kubectl get service whoami-lb -o jsonpath='{.spec.type}')" = LoadBalancer ]
          [ -n "$(kubectl get service whoami-lb -o jsonpath='{.status.loadBalancer.ingress[*].ip}')" ]
      wait: 90
    - do: "Look at it. If `EXTERNAL-IP` still says `<pending>`, wait a few seconds and run the command again."
      command: kubectl get service whoami-lb
      expect:
        cmd: '^(kubectl|k) get (services?|svc)\b'
      note: "`EXTERNAL-IP` lists the addresses where the load balancer answers. In a cloud you would see one public IP. In this lab you see the node IPs, because ServiceLB opens port 8080 on the nodes themselves."
    - do: "Your turn: call the LoadBalancer Service from your terminal with `curl`. Use one of its external addresses and the Service's own port."
      solution: |
        curl http://$(kubectl get node k3d-lab-agent-1 -o jsonpath='{.status.addresses[0].address}'):8080
      expect:
        cmd: '^curl\b.*:8080\b'
      note: "A normal port number, no `30080` to remember: that is what a load balancer gives you. Behind it, the path is the one you know: Service, EndpointSlice, Pod."
---
A ClusterIP is private on purpose. But some apps must be reachable from **outside** the cluster: by your browser, by customers, by another system. Two more Service types open that door.

## NodePort: a door on every node

```yaml
spec:
  type: NodePort
  selector:
    app: whoami
  ports:
    - port: 80
      targetPort: 80
      nodePort: 30080
```

A **NodePort** Service is a ClusterIP Service plus one thing: Kubernetes opens the same port, the **node port**, on **every node**. Whoever can reach a node can call `http://<node-ip>:30080` and lands on one of the Pods, whichever node they run on.

- A node port must be between **30000 and 32767**. Leave `nodePort` out and Kubernetes picks a free one.
- `kubectl get service` shows both ports: `80:30080/TCP` means Service port 80, node port 30080.

In this lab the nodes are containers with their own IP addresses, so you call a node's IP (`kubectl get nodes -o wide`), not `localhost`.

## LoadBalancer: one address in front

"Use port 30080 on one of our nodes" is not something you tell customers. A **LoadBalancer** Service asks the *environment* for a real load balancer with its own address. In a cloud (AWS, Google Cloud, Azure…), the provider creates one, and its public IP appears in the `EXTERNAL-IP` column. Traffic then flows: load balancer → node → Service → Pod.

Each type builds on the one before: a LoadBalancer Service normally gets a node port too, and both still have a ClusterIP for callers inside the cluster.

Where nobody can create a load balancer, `EXTERNAL-IP` stays `<pending>` forever. This lab's Kubernetes (k3s) includes a small stand-in called **ServiceLB**: it opens the Service's port directly on the nodes and reports the node IPs as the external address.

> **Warning:** in this lab, do not give a LoadBalancer Service port 80 or 443. The built-in web router (Traefik, Level 7) already holds them on every node, so your Service would stay `<pending>`.

## Which type when?

| Type | Reachable from | Typical use |
| --- | --- | --- |
| `ClusterIP` | Inside the cluster only | Most Services: databases, internal APIs |
| `NodePort` | Anyone who can reach a node | Quick tests, small private clusters |
| `LoadBalancer` | Outside, on a normal port | A public entry point, mostly in a cloud |

> **Good to know:** every LoadBalancer Service gets its own cloud load balancer, and each one costs money. To publish many websites behind a single address, you use an **Ingress**: that is Level 7.

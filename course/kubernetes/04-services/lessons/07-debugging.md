---
title: When a Service does not answer
scene:
  title: Find the broken link in the chain
  grid: [24, 14]
  nodes:
    - {id: client, kind: pod, label: client, tone: slate, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: tickets, sub: app=ticket, at: [8, 5], size: [6, 4]}
    - {id: eps, kind: note, label: "Endpoints: ?", at: [7.5, 9.6], size: [7, 2]}
    - {id: port, kind: note, label: "targetPort: 8080", at: [7.5, 11.6], size: [7, 2]}
    - {id: p1, kind: pod, label: tickets-7c9f4, sub: app=tickets, state: running, at: [17, 1.5], size: [7, 3.5]}
    - {id: p2, kind: pod, label: tickets-k2m8x, sub: app=tickets, state: running, at: [17, 9], size: [7, 3.5]}
  links:
    - {from: client, to: svc}
    - {id: l1, from: svc, to: p1, hidden: true}
    - {id: l2, from: svc, to: p2, hidden: true}
  steps:
    - say: "A client calls `http://tickets` and gets `Connection refused`. Two healthy Pods are running. Where is the chain broken?"
      do:
        - send: {from: client, to: svc, label: "http://tickets", tone: red}
        - set: {id: svc, state: error}
    - say: "First question: does the Service have endpoints? `kubectl describe service tickets` shows none. The Service has found no Pod at all."
      do:
        - set: {id: eps, label: "Endpoints: none", tone: red}
        - pulse: [svc]
    - say: "So compare the selector with the labels of the Pods. The Service selects `app=ticket`. The Pods carry `app=tickets`. One letter is missing."
      do:
        - focus: [svc, p1, p2]
        - pulse: [p1, p2]
    - say: "Correct the selector. The Pods join the EndpointSlice at once: the first link is repaired."
      do:
        - set: {id: svc, sub: app=tickets, state: pending}
        - show: [l1, l2]
        - set: {id: eps, label: "Endpoints: 2", tone: green}
    - say: "Call again: still refused! The cause is a different one now. The Service forwards to port `8080`, but the containers listen on port `80`."
      do:
        - send: {from: client, to: svc, label: "http://tickets", tone: red}
        - send: {from: svc, to: p1, label: port 8080, tone: red}
        - set: {id: p1, sub: listens on 80}
        - set: {id: p2, sub: listens on 80}
        - set: {id: port, tone: red}
    - say: "Set `targetPort` to 80. Name, selector, endpoints, port: every link holds, and a Pod answers."
      do:
        - set: {id: port, label: "targetPort: 80", tone: green}
        - set: {id: svc, state: ok}
        - send: {from: client, to: svc, label: "http://tickets", tone: green}
        - send: {from: svc, to: p2, label: port 80, tone: green}
        - send: {from: p2, to: client, label: "Hostname: tickets-k2m8x", tone: green}
lab:
  intro: "The lab has created a small app for you: a Deployment `tickets` with two healthy Pods, and a Service `tickets` in front of them. The Service contains **two mistakes**. Find them."
  setup: |
    kubectl delete service tickets --ignore-not-found >/dev/null 2>&1
    kubectl delete deployment tickets --ignore-not-found >/dev/null 2>&1
    kubectl create deployment tickets --image=traefik/whoami --replicas=2 >/dev/null 2>&1
    kubectl apply -f - >/dev/null 2>&1 <<'EOF'
    apiVersion: v1
    kind: Service
    metadata:
      name: tickets
    spec:
      selector:
        app: ticket
      ports:
        - port: 80
          targetPort: 8080
    EOF
    kubectl rollout status deployment tickets --timeout=90s >/dev/null 2>&1 || true
  steps:
    - do: "Call the Service from a temporary Pod, as a client would. Expect an error."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://tickets
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://tickets\b'
        anyExit: true
      note: "The call is refused. Look at the error: it names an IP address, so the name `tickets` was found. DNS and the Service itself exist. Something behind the Service is wrong."
    - do: "Start at the Service and read the whole chain."
      command: kubectl describe service tickets
      expect:
        cmd: '^(kubectl|k) describe (services?|svc)[ /]tickets\b'
      note: "The `Endpoints:` line shows no address: no Pod is behind this Service. The Cluster view says the same in red: **no Pods match**. Note the `Selector:` line: `app=ticket`."
    - do: "Now look at the labels that the Pods really carry."
      command: kubectl get pods --show-labels
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*--show-labels'
      note: "The `tickets-…` Pods are labelled `app=tickets`, with an **s**. The selector says `app=ticket`. One missing letter, and the Service finds nothing."
    - do: "Here is the Service's manifest with the selector corrected (the port is left as it was). Create the file and apply it: Kubernetes updates the running Service in place."
      file:
        path: tickets-svc.yaml
        content: |
          apiVersion: v1
          kind: Service
          metadata:
            name: tickets
          spec:
            selector:
              app: tickets
            ports:
              - port: 80
                targetPort: 8080
      command: kubectl apply -f tickets-svc.yaml
      solution: |
        cat > tickets-svc.yaml <<'EOF'
        apiVersion: v1
        kind: Service
        metadata:
          name: tickets
        spec:
          selector:
            app: tickets
          ports:
            - port: 80
              targetPort: 8080
        EOF
        kubectl apply -f tickets-svc.yaml
      expect:
        test: |
          [ "$(kubectl get service tickets -o jsonpath='{.spec.selector.app}')" = tickets ]
          [ "$(kubectl get endpointslices -l kubernetes.io/service-name=tickets -o jsonpath='{.items[*].endpoints[*].addresses[*]}' | wc -w)" -eq 2 ]
      wait: 60
      note: "`service/tickets configured`. The Cluster view now shows `→ 2 pods`. Hover over the Service card: its two Pods light up."
    - do: "Call the Service again."
      command: kubectl run tmp-$RANDOM --rm -i --restart=Never --image=busybox:1.36 --quiet -- wget -qO- -T 3 http://tickets
      expect:
        cmd: '^(kubectl|k) run\b.*\bwget\b.*http://tickets\b'
        anyExit: true
      note: "Refused again, but for another reason. The Service has endpoints now, so look at the port. Its tag in the Cluster view reads `80 → 8080`, and `kubectl get endpointslices` shows port `8080` too. The `whoami` container listens on port **80**."
    - do: "Your turn: repair the second mistake. Change `targetPort` in `tickets-svc.yaml` to the port the container really listens on (the **Files** button opens an editor) and apply the file again. Then call the Service once more, to see it answer."
      solution: |
        sed -i 's/targetPort: 8080/targetPort: 80/' tickets-svc.yaml
        kubectl apply -f tickets-svc.yaml
      expect:
        test: |
          [ "$(kubectl get service tickets -o jsonpath='{.spec.selector.app}')" = tickets ]
          [ "$(kubectl get service tickets -o jsonpath='{.spec.ports[0].targetPort}')" = 80 ]
      note: "Call `http://tickets` again and a `tickets` Pod answers: the chain is complete. The client saw the same kind of error twice, for two different causes. Only walking the chain told them apart."
    - do: "One more tool. `kubectl port-forward service/tickets 8080:80` connects port 8080 of your lab machine to port 80 of the Service. It keeps running: while it does, open the **Preview** tab on the right and enter port `8080`. Then come back and press **Ctrl+C**."
      command: kubectl port-forward service/tickets 8080:80
      solution: |
        timeout 5 kubectl port-forward service/tickets 8080:80 || true
      expect:
        cmd: '^(kubectl|k) port-forward\b.*\b(services?|svc)/tickets\b'
      note: "The Preview showed the answer of a `tickets` Pod, with no temporary Pod and no NodePort. Reload it as often as you like: the `Hostname` stays the same, because `port-forward` picks **one** Pod behind the Service and stays with it."
---
"The Service does not answer" is one of the most common problems in Kubernetes. The good news: a Service is a short chain, and you can test its links one by one.

## Walk the chain

| Link | Question | How to check |
| --- | --- | --- |
| Name | Does a Service with this name exist in the namespace you are calling? | `kubectl get service` |
| Endpoints | Does the Service have any Pod behind it? | `kubectl describe service NAME` |
| Selector | If not: which labels does it ask for, and which do the Pods carry? | `kubectl get pods --show-labels` |
| Port | If yes: is `targetPort` the port the container listens on? | `kubectl describe service NAME` |

Two causes explain most cases.

**No endpoints.** The Service exists, but its selector matches no Pod. Usually it is a typing mistake in a label. In the lab, the **Cluster** view marks such a Service in red: **no Pods match**.

**Endpoints, but the wrong port.** The selector is right, and the Cluster view shows `→ 2 pods`. But `targetPort` names a port on which the container does not listen, so the Pod itself refuses the connection.

Both look the same to the client: the call is refused at once. You cannot tell them apart from the error message, only by walking the chain.

> **Tip:** hover over a Service in the Cluster view. The Pods that receive its traffic light up.

## Repairing a Service

You can change a Service while it runs. Correct its manifest and `kubectl apply -f` it again: the selector and the ports are updated in place, and the ClusterIP stays the same. `kubectl edit service NAME` does the same in a text editor, without a file.

## A shortcut for testing: `port-forward`

```bash
kubectl port-forward service/tickets 8080:80
```

In Level 2 you used `port-forward` with a Pod. It also accepts `service/NAME`: it opens port 8080 on your lab machine and connects it to port 80 of the Service. More exactly, to **one** Pod behind it, so you will not see load balancing. The command keeps running until you press **Ctrl+C**.

It is a tool for testing. To publish an app for real, use a NodePort or LoadBalancer Service (lesson 5) or an Ingress (Level 7).

> **In short:** name → endpoints → selector and labels → port. Check them in this order and you will find the broken link.

That was the last lesson of this level. Finish the lab, then take the **exam** to unlock Level 5.

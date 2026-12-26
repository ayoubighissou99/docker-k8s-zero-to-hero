---
title: Why Pods need a Service
scene:
  title: Pods come and go. Who do you call?
  grid: [24, 14]
  nodes:
    - {id: client, kind: pod, label: client, sub: another Pod, tone: slate, at: [0, 5], size: [5, 4]}
    - {id: svc, kind: service, label: whoami, sub: one IP · one name, at: [8, 5], size: [6, 4], hidden: true}
    - {id: p1, kind: pod, label: whoami-x7k2p, sub: 10.42.1.7, state: running, at: [17, 0], size: [7, 3]}
    - {id: p2, kind: pod, label: whoami-b9d4m, sub: 10.42.2.5, state: running, at: [17, 5.5], size: [7, 3]}
    - {id: p3, kind: pod, label: whoami-q3n8v, sub: 10.42.0.9, state: running, at: [17, 11], size: [7, 3]}
    - {id: p4, kind: pod, label: whoami-t5w1c, sub: 10.42.1.12, state: pending, at: [17, 0], size: [7, 3], hidden: true}
  links:
    - {from: client, to: svc}
    - {from: svc, to: p4, dashed: true}
    - {from: svc, to: p2, dashed: true}
    - {from: svc, to: p3, dashed: true}
  steps:
    - say: "A Deployment keeps three Pods of the same app running. Every Pod has **its own IP address** inside the cluster."
      do:
        - pulse: [p1, p2, p3]
    - say: "Another Pod, the client, needs the app. It calls one Pod directly, by its IP: `10.42.1.7`. That works… for now."
      do:
        - send: {from: client, to: p1, label: "10.42.1.7", tone: green}
        - pulse: [p1]
    - say: "That Pod crashes. The client keeps calling `10.42.1.7`, but nobody lives at that address any more."
      do:
        - set: {id: p1, state: error, sub: crashed}
        - send: {from: client, to: p1, label: "10.42.1.7 ?", tone: red}
    - say: "The Deployment replaces the Pod within seconds. But the replacement has a **new name and a new IP**. The client has no way to know."
      do:
        - hide: [p1]
        - show: [p4]
        - set: {id: p4, state: running}
        - pulse: [p4]
    - say: "A **Service** solves this. It has one IP address and one name that never change, and a **selector**: the label that its Pods carry (`app=whoami`)."
      do:
        - show: [svc]
        - pulse: [svc]
    - say: "The client now calls the Service. The Service passes each request to one of the Pods that carry the label **right now**. Pods can come and go: the address stays."
      do:
        - send: {from: client, to: svc, label: "http://whoami", tone: green}
        - send: {from: svc, to: p3, tone: green}
        - send: {from: client, to: svc, label: "http://whoami", tone: green}
        - send: {from: svc, to: p4, tone: green}
lab:
  intro: "First, see the problem with your own eyes. Start the cluster if the page asks you to, then follow the steps."
  setup: |
    kubectl delete service whoami whoami-8080 whoami-np whoami-lb whoami-headless payments-api --ignore-not-found >/dev/null 2>&1
    kubectl delete deployment whoami --ignore-not-found >/dev/null 2>&1
    kubectl delete pod -l app=quarantine --ignore-not-found --wait=false >/dev/null 2>&1
    kubectl wait --for=delete pod -l app=whoami --timeout=60s >/dev/null 2>&1 || true
  steps:
    - do: "Create a Deployment with three Pods (Level 3). The image `traefik/whoami` is a tiny web server on port 80: it answers every request with the name of the Pod that served it. You will use it in this whole level."
      command: kubectl create deployment whoami --image=traefik/whoami --replicas=3
      expect:
        test: |
          [ "$(kubectl get deployment whoami -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 120
      note: "`kubectl create deployment` gave the Pods the label `app=whoami`. Remember that label: Services find Pods by their labels."
    - do: "List the Pods with their IP addresses. `-l app=whoami` keeps only the Pods with that label; `-o wide` adds the `IP` and `NODE` columns."
      command: kubectl get pods -l app=whoami -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Three Pods, three different addresses that start with `10.42.`. Write down one name and its IP, or just keep them on screen."
    - do: "Now make all three Pods die, the way a crash or a new version would. The Deployment replaces them at once."
      predict:
        question: "You are about to delete every Pod of the Deployment `whoami`. A minute later, how many `whoami` Pods will be running?"
        options:
          - text: "None"
          - text: "The same number as before: the Deployment replaces them"
            correct: true
          - text: "The same Pods as before: Pods of a Deployment cannot be deleted"
      command: kubectl delete pods -l app=whoami
      expect:
        cmd: '^(kubectl|k) delete (pods?|po)\b.*whoami'
        test: |
          [ "$(kubectl get deployment whoami -o jsonpath='{.status.readyReplicas}')" = 3 ]
      wait: 120
      note: "The command waits until the old Pods are really gone. Meanwhile the Deployment has already started three new ones."
    - do: "List the Pods again and compare with what you saw before."
      command: kubectl get pods -l app=whoami -o wide
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*(-o ?wide|--output[= ]wide)'
      note: "Same app, same number of Pods, but **every name and every IP is new**. Anything that remembered an old IP is now calling an empty address. The next lesson fixes that."
---
In Level 3 you let a **Deployment** keep several copies of an app running. When a Pod crashes, the Deployment replaces it. When you ship a new version, it replaces all of them, one after the other. That is exactly what you want.

It creates a new problem, though.

## Pods are not built to be called directly

Every Pod gets its own IP address inside the cluster. Any other Pod can reach it at that address. But:

- A replaced Pod gets a **new name and a new IP**. The old address simply stops answering.
- With three copies there are three addresses. Which one should a client call? What if you scale to ten?

A client that keeps a list of Pod IPs would have to update it every few minutes. Nobody wants to write that code.

## The answer: a Service

A **Service** is a Kubernetes object that gives a group of Pods **one stable address**. It is made of three things:

| Part | What it is |
| --- | --- |
| A **virtual IP** | One address that stays the same for as long as the Service exists |
| A **DNS name** | The Service's name, which Pods can use instead of the IP: `http://whoami` |
| A **label selector** | The rule that says which Pods belong to it, for example `app=whoami` |

Clients talk to the Service. The Service passes each connection on to one of the Pods that match the selector *at that moment*. Pods may crash, move or multiply: clients never notice.

> **Analogy:** a company has one public phone number. Employees join and leave, and their desk phones change, but callers always dial the same number and the switchboard connects them to someone who is in today. The Service is the switchboard number; the Pods are the desk phones.

The analogy stops being accurate in one place: there is no person in the middle. A Service is a set of forwarding rules, not a program that holds your call. Lesson 3 shows how that works.

> **Key idea:** never rely on a Pod's IP address. Give the Pods a Service, and call the Service.

Press **play** on the right to watch the problem and the fix. Then do the lab: you will create the app used in this whole level, and watch its Pod addresses change.

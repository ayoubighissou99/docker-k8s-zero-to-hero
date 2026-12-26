---
title: When a Pod cannot find its configuration
scene:
  title: A reference that points at nothing
  grid: [24, 14]
  boxes:
    - {id: podbox, label: Pod, at: [16, 0], size: [8, 8.5]}
  nodes:
    - {id: cm, kind: config, label: shop-report, sub: TITLE=Sales, at: [0, 1], size: [7, 4], hidden: true}
    - {id: gap, kind: note, label: "shop-report ?", at: [0, 2], size: [7, 2], hidden: true}
    - {id: you, kind: terminal, label: kubectl, sub: you type, at: [0, 9], size: [6, 4]}
    - {id: kubelet, kind: kubelet, label: kubelet, sub: on the node, at: [9, 5], size: [6, 4]}
    - {id: ctr, kind: container, label: container, sub: not created yet, at: [17, 2], size: [6, 4.5], state: pending}
    - {id: st, kind: warning, label: CreateContainerConfigError, at: [9, 10.5], size: [15, 3], hidden: true}
  links:
    - {from: you, to: cm}
    - {from: cm, to: kubelet}
    - {from: kubelet, to: ctr}
  steps:
    - say: "You create the Pod `shop-report`. Its spec refers to a ConfigMap named `shop-report`. Kubernetes accepts the Pod and hands it to a node. Nobody has checked that the ConfigMap exists."
      do:
        - send: {from: you, to: kubelet, label: Pod shop-report}
        - pulse: [kubelet]
    - say: "The kubelet has the image. Before it creates the container, it looks for the ConfigMap, to fetch the value of `TITLE`."
      do:
        - show: [gap]
        - send: {from: kubelet, to: gap, label: shop-report?}
    - say: "There is no such ConfigMap. The kubelet cannot put the container's configuration together, so it does not create the container: `CreateContainerConfigError`."
      do:
        - show: [st]
        - set: {id: ctr, state: error, sub: not created}
        - pulse: [st]
    - say: 'No container means no logs. The reason is in the Pod''s **Events**, which `kubectl describe pod` prints: `configmap "shop-report" not found`.'
      do:
        - send: {from: st, to: you, label: not found, tone: red}
        - pulse: [you]
    - say: "You create the missing ConfigMap. The kubelet tries again every few seconds, so there is nothing else to do."
      do:
        - hide: [gap]
        - show: [cm]
        - send: {from: you, to: cm, label: create}
    - say: "On its next try the kubelet finds the ConfigMap and creates the container. The Pod is `Running`."
      do:
        - send: {from: cm, to: kubelet, label: TITLE=Sales}
        - send: {from: kubelet, to: ctr}
        - set: {id: ctr, state: running, sub: TITLE=Sales}
        - set: {id: st, label: Running, kind: check, tone: green}
lab:
  intro: "You will create a Pod before its ConfigMap exists, read the error, and repair it in two rounds."
  setup: |
    mkdir -p ~/config
    kubectl delete pod shop-report --ignore-not-found --grace-period=0 --force >/dev/null 2>&1 || true
    kubectl delete configmap shop-report --ignore-not-found >/dev/null 2>&1 || true
  steps:
    - do: "Create this Pod. It wants the key `TITLE` of a ConfigMap named `shop-report`, which does not exist. Kubernetes accepts the Pod anyway."
      file:
        path: config/pod-report.yaml
        content: |
          apiVersion: v1
          kind: Pod
          metadata:
            name: shop-report
          spec:
            containers:
              - name: app
                image: busybox:1.36
                command: ["sleep", "3600"]
                env:
                  - name: TITLE
                    valueFrom:
                      configMapKeyRef:
                        name: shop-report
                        key: TITLE
      command: kubectl apply -f ~/config/pod-report.yaml
      solution: |
        mkdir -p ~/config
        cat > ~/config/pod-report.yaml <<'EOF'
        apiVersion: v1
        kind: Pod
        metadata:
          name: shop-report
        spec:
          containers:
            - name: app
              image: busybox:1.36
              command: ["sleep", "3600"]
              env:
                - name: TITLE
                  valueFrom:
                    configMapKeyRef:
                      name: shop-report
                      key: TITLE
        EOF
        kubectl apply -f ~/config/pod-report.yaml
      expect:
        test: |
          kubectl get pod shop-report >/dev/null 2>&1
      note: "`pod/shop-report created`. No complaint so far."
    - do: "Look at the Pod's status. If it still says `ContainerCreating`, repeat the command after a few seconds."
      command: kubectl get pod shop-report
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*\bshop-report\b'
        test: |
          [ "$(kubectl get pod shop-report -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}')" = CreateContainerConfigError ]
      wait: 90
      note: "`CreateContainerConfigError`, and `READY` is `0/1`. The container was never created."
    - do: "Find out why. The answer is in the Events, at the end of the description."
      command: kubectl describe pod shop-report
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]shop-report\b'
      note: 'The `Failed` event says `Error: configmap "shop-report" not found`. It names exactly what is missing.'
    - do: "A colleague creates the missing ConfigMap for you. Run their command exactly as it is written."
      command: kubectl create configmap shop-report --from-literal=HEADING=Sales
      expect:
        test: |
          kubectl get configmap shop-report >/dev/null 2>&1
      note: "The ConfigMap exists now. Is the Pod happy?"
    - do: "Describe the Pod again and read the **newest** event. Give the kubelet a few seconds to try again; repeat the command if the message has not changed."
      command: kubectl describe pod shop-report
      expect:
        cmd: '^(kubectl|k) describe (pods?|po)[ /]shop-report\b'
        test: |
          { kubectl get pod shop-report -o jsonpath='{.status.containerStatuses[0].state.waiting.message}'; kubectl get events --field-selector involvedObject.name=shop-report -o jsonpath='{.items[*].message}'; } | grep -q "key TITLE"
      wait: 120
      note: "A different message: `couldn't find key TITLE in ConfigMap default/shop-report`. The ConfigMap is found, but its key is `HEADING`, and the Pod asks for `TITLE`."
    - do: "Your turn. Make the Pod start: it must be `Running`, with `TITLE` set to `Sales`. Repair the ConfigMap; you do not need to touch the Pod."
      solution: |
        kubectl delete configmap shop-report
        kubectl create configmap shop-report --from-literal=TITLE=Sales
      expect:
        test: |
          [ "$(kubectl exec shop-report -- printenv TITLE 2>/dev/null)" = Sales ]
      wait: 180
      note: "The kubelet tried again, found the key, and started the container. You did not have to delete the Pod."
---
A Pod refers to its ConfigMaps and Secrets **by name**. Nothing checks those names when you create the Pod: the API server accepts a Pod that points at a ConfigMap that does not exist. The problem only shows later, when the kubelet tries to start the container.

## The symptom

```text
NAME          READY   STATUS                       RESTARTS   AGE
shop-report   0/1     CreateContainerConfigError   0          20s
```

**`CreateContainerConfigError`** means: the kubelet could not put together the *configuration* of the container, so it did not create the container at all. Almost always, the Pod refers to a ConfigMap, a Secret, or a key that does not exist.

No container was created, so `kubectl logs` has nothing to show. The reason is in the Events:

```bash
kubectl describe pod shop-report
```

```text
Warning  Failed  ...  Error: configmap "shop-report" not found
```

When the object exists but the key does not, the message changes:

```text
Warning  Failed  ...  Error: couldn't find key TITLE in ConfigMap default/shop-report
```

## The usual causes

- A **typing mistake** in the name or the key. Names are case-sensitive: `title` is not `TITLE`.
- The Pod was created **before** its ConfigMap.
- The ConfigMap is in **another namespace**. A Pod can only use the ConfigMaps and Secrets of its own namespace.

Compare what the Pod asks for with what exists: `kubectl get configmaps`, then `kubectl describe configmap NAME`.

## The fix

Either create the missing object or key, or correct the reference.

- If the ConfigMap was wrong, repair it. The kubelet keeps retrying, so the Pod starts by itself.
- If the Pod was wrong, correct the manifest. For a Deployment, `kubectl apply` rolls out corrected Pods. A bare Pod must be deleted and created again, because the `env` of an existing Pod cannot be changed.

> **Good to know:** a missing ConfigMap in a **volume** looks different. The Pod waits in `ContainerCreating`, and the Events show `FailedMount`. Same cause, same cure.

## Good habits

- **One ConfigMap per app**, named after it. One big shared ConfigMap makes every change risky for everybody.
- **No secrets in Git**, and never a password in a ConfigMap or in an image.
- **Least exposure:** give each Pod only the keys it needs, and prefer files to environment variables for secrets.
- **Restart on purpose** after a change, so that all Pods use the same values.

Finish the lab, then take the **exam** to unlock Level 6.

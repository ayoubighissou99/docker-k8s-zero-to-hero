---
title: Autoscaling with the HorizontalPodAutoscaler
scene:
  title: More load, more Pods
  grid: [24, 14]
  nodes:
    - {id: user, kind: user, label: Clients, at: [0, 2], size: [5, 4]}
    - {id: svc, kind: service, label: Service, at: [7, 2.5], size: [5, 3]}
    - {id: p1, kind: pod, label: Pod 1, sub: CPU 10%, state: running, at: [14, 0], size: [4.6, 3.6]}
    - {id: p2, kind: pod, label: Pod 2, sub: CPU 50%, state: running, at: [19.2, 0], size: [4.6, 3.6], hidden: true}
    - {id: p3, kind: pod, label: Pod 3, sub: CPU 50%, state: running, at: [14, 4.4], size: [4.6, 3.6], hidden: true}
    - {id: p4, kind: pod, label: Pod 4, sub: CPU 50%, state: running, at: [19.2, 4.4], size: [4.6, 3.6], hidden: true}
    - {id: ms, kind: chart, label: metrics server, sub: measures use, at: [14, 10.5], size: [9, 3]}
    - {id: hpa, kind: controller, label: Autoscaler, sub: "target: 50%", at: [2, 10.5], size: [8, 3]}
  links:
    - {from: user, to: svc}
    - {from: svc, to: p1}
    - {from: ms, to: hpa, dashed: true}
  steps:
    - say: "One Pod serves the site. The **metrics-server** measures how much CPU every Pod really uses. These are the numbers behind `kubectl top`."
      do:
        - send: {from: p1, to: ms, label: 10%}
        - pulse: [ms]
    - say: "Every 15 seconds the **HorizontalPodAutoscaler** compares the average with its target: 50% of the Pods' CPU *request*. 10% is below the target, so it does nothing."
      do:
        - send: {from: ms, to: hpa, label: 10%}
        - pulse: [hpa]
    - say: "Traffic grows. The single Pod now uses 200% of its request: four times the target."
      do:
        - send: {from: user, to: svc}
        - send: {from: svc, to: p1}
        - set: {id: p1, sub: CPU 200%, tone: red}
        - send: {from: ms, to: hpa, label: 200%, tone: red}
    - say: "The autoscaler calculates how many Pods would bring the average back to the target: 1 × 200 ÷ 50 = **4**. It changes `replicas` of the Deployment to 4."
      do:
        - set: {id: hpa, sub: "wants 4 Pods", tone: amber}
        - pulse: [hpa]
    - say: "The Deployment starts three more Pods and the Service spreads the requests over all four. The average falls back to 50%."
      do:
        - show: [p2, p3, p4]
        - set: {id: p1, sub: CPU 50%, tone: blue}
        - set: {id: hpa, sub: "target: 50%", tone: blue}
    - say: "When traffic drops, the autoscaler waits five minutes to be sure, then removes Pods again. It never goes below its minimum or above its maximum."
      do:
        - hide: [p2, p3, p4]
        - set: {id: p1, sub: CPU 10%}
lab:
  intro: "You will put an autoscaler on a small web app, send it traffic, and watch Pods appear and disappear. Some steps need a minute or two: the autoscaler works with measurements, and those take time."
  setup: |
    kubectl delete hpa site --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete pod load --ignore-not-found --grace-period=1 >/dev/null 2>&1 || true
    kubectl delete deployment site --ignore-not-found >/dev/null 2>&1 || true
    kubectl delete service site --ignore-not-found >/dev/null 2>&1 || true
    rm -f ~/site.yaml ~/site-hpa.yaml
  steps:
    - do: "Create a Deployment with **one** Pod and a Service. The program is a tiny web app that does a calculation for every request, so traffic costs CPU. Note the CPU request of `50m`: the autoscaler needs it."
      file:
        path: site.yaml
        content: |
          apiVersion: apps/v1
          kind: Deployment
          metadata:
            name: site
          spec:
            replicas: 1
            selector:
              matchLabels:
                app: site
            template:
              metadata:
                labels:
                  app: site
              spec:
                containers:
                  - name: web
                    image: python:3.12-alpine
                    command:
                      - python
                      - -c
                      - |
                        from http.server import BaseHTTPRequestHandler, HTTPServer

                        class Page(BaseHTTPRequestHandler):
                            def do_GET(self):
                                sum(n * n for n in range(100000))   # real work for every request
                                self.send_response(200)
                                self.end_headers()
                                self.wfile.write(b"done\n")

                            def log_message(self, *args):
                                pass

                        HTTPServer(("", 80), Page).serve_forever()
                    ports:
                      - containerPort: 80
                    resources:
                      requests:
                        cpu: 50m
                        memory: 32Mi
                      limits:
                        cpu: 100m
                        memory: 64Mi
          ---
          apiVersion: v1
          kind: Service
          metadata:
            name: site
          spec:
            selector:
              app: site
            ports:
              - port: 80
                targetPort: 80
      command: kubectl apply -f site.yaml
      solution: |
        cat > ~/site.yaml <<'EOF'
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: site
        spec:
          replicas: 1
          selector:
            matchLabels:
              app: site
          template:
            metadata:
              labels:
                app: site
            spec:
              containers:
                - name: web
                  image: python:3.12-alpine
                  command:
                    - python
                    - -c
                    - |
                      from http.server import BaseHTTPRequestHandler, HTTPServer

                      class Page(BaseHTTPRequestHandler):
                          def do_GET(self):
                              sum(n * n for n in range(100000))   # real work for every request
                              self.send_response(200)
                              self.end_headers()
                              self.wfile.write(b"done\n")

                          def log_message(self, *args):
                              pass

                      HTTPServer(("", 80), Page).serve_forever()
                  ports:
                    - containerPort: 80
                  resources:
                    requests:
                      cpu: 50m
                      memory: 32Mi
                    limits:
                      cpu: 100m
                      memory: 64Mi
        ---
        apiVersion: v1
        kind: Service
        metadata:
          name: site
        spec:
          selector:
            app: site
          ports:
            - port: 80
              targetPort: 80
        EOF
        kubectl apply -f ~/site.yaml
      expect:
        test: |
          [ "$(kubectl get deploy site -o jsonpath='{.status.readyReplicas}')" = 1 ]
          kubectl get svc site >/dev/null 2>&1
      wait: 180
    - do: "Create the autoscaler: between 1 and 4 Pods, aiming at 50% of the CPU request. Do not forget the `%` sign."
      command: kubectl autoscale deployment site --min=1 --max=4 --cpu=50%
      expect:
        test: |
          [ "$(kubectl get hpa site -o jsonpath='{.spec.maxReplicas}')" = 4 ]
          [ "$(kubectl get hpa site -o jsonpath='{.spec.scaleTargetRef.name}')" = site ]
          [ "$(kubectl get hpa site -o jsonpath='{.spec.metrics[0].resource.target.averageUtilization}')" = 50 ]
      note: "A new card appeared on the right: the autoscaler, with its range `1–4 pods` and its CPU target."
    - do: "Look at the autoscaler. `hpa` is the short name of `horizontalpodautoscaler`. This step is ticked once the first measurement has arrived, which can take a minute."
      command: kubectl get hpa site
      expect:
        cmd: '^(kubectl|k) get (hpa|horizontalpodautoscalers?)\b.*\bsite\b'
        test: |
          [ -n "$(kubectl get hpa site -o jsonpath='{.status.currentMetrics[0].resource.current.averageUtilization}')" ]
      wait: 240
      note: "At first `TARGETS` reads `cpu: <unknown>/50%`: no measurement yet. Run the command again after a while and it shows a small number such as `cpu: 2%/50%`: current use / target."
    - do: "Send traffic. This Pod runs an endless loop that requests the site's page through the Service about 15 times per second."
      command: kubectl run load --image=busybox:1.36 -- sh -c "while true; do wget -q -O- http://site >/dev/null; sleep 0.05; done"
      expect:
        test: |
          [ "$(kubectl get pod load -o jsonpath='{.status.phase}')" = Running ]
      wait: 120
    - do: "Watch the autoscaler react. `--watch` prints a new line at every change. Give it a minute or two, and press **Ctrl+C** when `REPLICAS` has gone up."
      command: kubectl get hpa site --watch
      solution: |
        timeout 20 kubectl get hpa site --watch || true
      expect:
        cmd: '^(kubectl|k) get (hpa|horizontalpodautoscalers?)\b.*\bsite\b'
        test: |
          [ "$(kubectl get deploy site -o jsonpath='{.spec.replicas}')" -ge 2 ]
      wait: 300
      note: "`TARGETS` climbed far above 50%, and `REPLICAS` followed. In the Cluster view, new `site` Pods appeared next to the first one. Nobody typed `kubectl scale`."
    - do: "Stop the traffic. `--now` shortens the grace period to one second (the loop would not react to SIGTERM anyway)."
      command: kubectl delete pod load --now
      expect:
        test: |
          ! kubectl get pod load >/dev/null 2>&1
      wait: 60
      note: "Within a minute `kubectl get hpa site` shows the CPU falling back to a few percent. But `REPLICAS` does not move: the autoscaler waits **5 minutes** before it removes Pods, in case the traffic comes back."
    - do: "Your turn. Five minutes is long for a lab. Delete the autoscaler and create it again from a manifest: write `site-hpa.yaml` like the example in the lesson (for `site`, 1 to 4 Pods, 50%), but with a scale-down window of **30** seconds, and apply it. Then watch the Deployment shrink to 1 Pod."
      solution: |
        cat > ~/site-hpa.yaml <<'EOF'
        apiVersion: autoscaling/v2
        kind: HorizontalPodAutoscaler
        metadata:
          name: site
        spec:
          scaleTargetRef:
            apiVersion: apps/v1
            kind: Deployment
            name: site
          minReplicas: 1
          maxReplicas: 4
          metrics:
            - type: Resource
              resource:
                name: cpu
                target:
                  type: Utilization
                  averageUtilization: 50
          behavior:
            scaleDown:
              stabilizationWindowSeconds: 30
        EOF
        kubectl delete hpa site --ignore-not-found
        kubectl apply -f ~/site-hpa.yaml
      expect:
        test: |
          [ "$(kubectl get hpa site -o jsonpath='{.spec.behavior.scaleDown.stabilizationWindowSeconds}')" = 30 ]
          [ "$(kubectl get hpa site -o jsonpath='{.spec.maxReplicas}')" = 4 ]
          [ "$(kubectl get deploy site -o jsonpath='{.spec.replicas}')" = 1 ]
      wait: 420
      note: "Out when it is busy, back when it is quiet: the Deployment is at one Pod again."
---
In Level 3 you scaled a Deployment by hand with `kubectl scale`. But traffic does not warn you before it grows, and it grows at night too. Kubernetes can do the scaling itself.

## Measuring: `kubectl top`

Scaling on load needs measurements. The **metrics-server**, a small add-on that runs in your lab's cluster, collects the CPU and memory use of every Pod and node. `kubectl top nodes` and `kubectl top pods` print them.

## The HorizontalPodAutoscaler

A **HorizontalPodAutoscaler** (HPA) is an object that watches a measurement and changes the `replicas` of a Deployment for you, between a minimum and a maximum. *Horizontal* means "more Pods", not "bigger Pods".

```bash
kubectl autoscale deployment site --min=1 --max=4 --cpu=50%
```

The same thing as a manifest:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: site
spec:
  scaleTargetRef:                # what to scale
    apiVersion: apps/v1
    kind: Deployment
    name: site
  minReplicas: 1
  maxReplicas: 4
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 50
  behavior:                      # optional
    scaleDown:
      stabilizationWindowSeconds: 300
```

## How it decides

The target is a percentage of the Pods' CPU **request**. With a request of `50m`, 50% means 25m per Pod on average. Every 15 seconds the autoscaler calculates:

```text
wanted Pods = current Pods × current use ÷ target      (rounded up)
```

One Pod at 200% with a target of 50% gives 1 × 200 ÷ 50 = 4 Pods. Press **play** on the right to see it.

- **Scaling out is quick**: as soon as the measurements show the load.
- **Scaling in is careful**: the load must stay low for 5 minutes first (`stabilizationWindowSeconds: 300`), so that Pods are not removed and re-created at every small dip.

> **Common mistake:** an autoscaler on Pods that have no CPU request. A percentage of nothing cannot be calculated: `kubectl get hpa` shows `<unknown>` and nothing ever scales.

> **Careful:** `--cpu=50%` and `--cpu=50` are not the same. Without the `%` sign the number is an amount of CPU: `50` means "50m per Pod", whatever the request is.

> **Good to know:** once an autoscaler manages a Deployment, leave `replicas` to it. A `kubectl scale` by hand is soon overruled.

This is the last lab of the level. Afterwards, take the **exam** to unlock Level 9.

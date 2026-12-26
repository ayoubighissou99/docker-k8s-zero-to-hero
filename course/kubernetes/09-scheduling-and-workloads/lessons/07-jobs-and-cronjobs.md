---
title: Jobs, CronJobs, and choosing a controller
scene:
  title: Work that finishes
  grid: [24, 14]
  nodes:
    - {id: cron, kind: clock, label: CronJob, sub: every night at 3, at: [0, 5], size: [6, 4], hidden: true}
    - {id: job, kind: job, label: Job, sub: 0 of 3 succeeded, at: [9, 5], size: [6.5, 4]}
    - {id: p1, kind: pod, label: Pod 1, at: [18, 0.5], size: [6, 3], hidden: true}
    - {id: p2, kind: pod, label: Pod 2, at: [18, 4], size: [6, 3], hidden: true}
    - {id: p3, kind: pod, label: Pod 3, at: [18, 7.5], size: [6, 3], hidden: true}
    - {id: p4, kind: pod, label: Pod 4, at: [18, 11], size: [6, 3], hidden: true}
  links:
    - {from: cron, to: job}
  steps:
    - say: "A **Job** with `completions: 3` and `parallelism: 2`: three Pods must end with success, and at most two may run at the same time."
      do:
        - pulse: [job]
    - say: "The Job starts two Pods. Their containers do the work and then **exit**. Nobody restarts them: for a Job, ending is the goal."
      do:
        - send: {from: job, to: p1, tone: blue}
        - send: {from: job, to: p2, tone: blue}
        - show: [p1, p2]
        - set: {id: p1, state: running}
        - set: {id: p2, state: running}
    - say: "Pod 1 exits with code 0: one success. A slot is free, so the Job starts the next Pod."
      do:
        - set: {id: p1, state: ok, sub: exit 0, tone: green}
        - set: {id: job, sub: 1 of 3 succeeded}
        - send: {from: job, to: p3, tone: blue}
        - show: [p3]
        - set: {id: p3, state: running}
    - say: "Pod 2 exits with code 1: a failure. It does not count. The Job waits a moment and starts a replacement. After more than `backoffLimit` failures it would give up and be marked `Failed`."
      do:
        - set: {id: p2, state: error, sub: exit 1}
        - send: {from: job, to: p4, label: retry, tone: amber}
        - show: [p4]
        - set: {id: p4, state: running}
    - say: "Three successes: the Job is `Complete` and starts nothing more. The finished Pods stay, so that you can read their logs, until the Job is deleted."
      do:
        - set: {id: p3, state: ok, sub: exit 0, tone: green}
        - set: {id: p4, state: ok, sub: exit 0, tone: green}
        - set: {id: job, sub: 3 of 3 succeeded, tone: green, state: ok}
    - say: "A **CronJob** sits one level above: at each time on its `schedule` it creates a fresh Job from a template, and that Job creates the Pods."
      do:
        - show: [cron]
        - send: {from: cron, to: job, label: new Job, tone: purple}
        - pulse: [cron]
lab:
  intro: "You will run a Job to completion, start a CronJob by hand, and repair a Job that cannot succeed. The **Cluster** tab has a card for each Job and CronJob."
  setup: |
    for n in k3d-lab-server-0 k3d-lab-agent-0 k3d-lab-agent-1; do
      kubectl uncordon $n
      kubectl label node $n disk- dedicated- exam-tier- exam-pool-
      for t in dedicated maintenance exam-dedicated; do kubectl taint node $n $t-; done
    done >/dev/null 2>&1
    kubectl delete cronjob tick --ignore-not-found >/dev/null 2>&1
    kubectl delete job report tick-now backup --ignore-not-found >/dev/null 2>&1
  steps:
    - do: "A Job that must succeed 4 times, 2 Pods at a time. Create the file and apply it, then watch its card in the Cluster tab count up."
      file:
        path: sched/report-job.yaml
        content: |
          apiVersion: batch/v1
          kind: Job
          metadata:
            name: report
          spec:
            completions: 4
            parallelism: 2
            backoffLimit: 3
            ttlSecondsAfterFinished: 600
            template:
              spec:
                restartPolicy: Never
                containers:
                  - name: report
                    image: busybox:1.36
                    command: ["sh", "-c", "echo building a report on $(hostname); sleep 2; echo done"]
      command: kubectl apply -f ~/sched/report-job.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/report-job.yaml <<'EOF'
        apiVersion: batch/v1
        kind: Job
        metadata:
          name: report
        spec:
          completions: 4
          parallelism: 2
          backoffLimit: 3
          ttlSecondsAfterFinished: 600
          template:
            spec:
              restartPolicy: Never
              containers:
                - name: report
                  image: busybox:1.36
                  command: ["sh", "-c", "echo building a report on $(hostname); sleep 2; echo done"]
        EOF
        kubectl apply -f ~/sched/report-job.yaml
      expect:
        test: |
          [ "$(kubectl get job report -o jsonpath='{.status.succeeded}')" = 4 ]
      wait: 180
      note: "`4/4 succeeded`, and the Job is complete. Ten minutes from now `ttlSecondsAfterFinished` will delete it together with its Pods."
    - do: "List the Pods the Job created. Every Pod of a Job carries the label `job-name`."
      command: kubectl get pods -l job-name=report
      expect:
        cmd: '^(kubectl|k) get (pods?|po)\b.*job-name=report'
      note: "Four Pods, `Completed`, `0/1` ready: their container has exited, and that is correct. `kubectl logs job/report` prints the output of one of them."
    - do: "A CronJob that runs every minute. `Forbid` means: never start a run while the previous one is still going."
      file:
        path: sched/tick.yaml
        content: |
          apiVersion: batch/v1
          kind: CronJob
          metadata:
            name: tick
          spec:
            schedule: "*/1 * * * *"
            concurrencyPolicy: Forbid
            successfulJobsHistoryLimit: 2
            failedJobsHistoryLimit: 1
            jobTemplate:
              spec:
                template:
                  spec:
                    restartPolicy: Never
                    containers:
                      - name: tick
                        image: busybox:1.36
                        command: ["sh", "-c", "date; echo tick"]
      command: kubectl apply -f ~/sched/tick.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/tick.yaml <<'EOF'
        apiVersion: batch/v1
        kind: CronJob
        metadata:
          name: tick
        spec:
          schedule: "*/1 * * * *"
          concurrencyPolicy: Forbid
          successfulJobsHistoryLimit: 2
          failedJobsHistoryLimit: 1
          jobTemplate:
            spec:
              template:
                spec:
                  restartPolicy: Never
                  containers:
                    - name: tick
                      image: busybox:1.36
                      command: ["sh", "-c", "date; echo tick"]
        EOF
        kubectl apply -f ~/sched/tick.yaml
      expect:
        test: |
          [ "$(kubectl get cronjob tick -o jsonpath='{.spec.schedule}')" = "*/1 * * * *" ]
      note: "Nothing runs yet. A CronJob only waits for the next time on its schedule: here, the start of the next minute."
    - do: "Do not wait for the clock. Create a Job from the CronJob's template right now."
      command: kubectl create job tick-now --from=cronjob/tick
      expect:
        test: |
          [ "$(kubectl get job tick-now -o jsonpath='{.status.succeeded}')" = 1 ]
      wait: 120
      note: "This is how you test a CronJob, or run tonight's backup now. Wait a minute and `kubectl get jobs` also shows runs that the schedule started, named `tick-` plus a number. Only the last 2 are kept."
    - do: "Now a Job that cannot succeed: its command contains a typing error. `backoffLimit: 2` lets it fail three times before it gives up, which takes about a minute."
      file:
        path: sched/backup.yaml
        content: |
          apiVersion: batch/v1
          kind: Job
          metadata:
            name: backup
          spec:
            backoffLimit: 2
            template:
              spec:
                restartPolicy: Never
                containers:
                  - name: backup
                    image: busybox:1.36
                    command: ["sh", "-c", "ech backup finished"]
      command: kubectl apply -f ~/sched/backup.yaml
      solution: |
        mkdir -p ~/sched
        cat > ~/sched/backup.yaml <<'EOF'
        apiVersion: batch/v1
        kind: Job
        metadata:
          name: backup
        spec:
          backoffLimit: 2
          template:
            spec:
              restartPolicy: Never
              containers:
                - name: backup
                  image: busybox:1.36
                  command: ["sh", "-c", "ech backup finished"]
        EOF
        kubectl apply -f ~/sched/backup.yaml
      expect:
        test: |
          [ "$(kubectl get job backup -o jsonpath='{.status.conditions[?(@.type=="Failed")].status}')" = True ]
      wait: 240
      note: "The Job card turns red: `failed`. Three Pods were tried, each one a little later than the one before."
    - do: "Find out why it fails. The logs of a Job's Pod tell you."
      command: kubectl logs job/backup
      expect:
        cmd: '^(kubectl|k) logs\b.*\b(jobs?(\.batch)?/backup|backup-)'
      note: "`sh: ech: not found`. The command should be `echo`."
    - do: "Your turn. Repair the Job: correct `ech` to `echo` in `~/sched/backup.yaml` (use the **Files** button), delete the failed Job, and apply the file again. Then delete the CronJob `tick`, so that it does not go on running every minute."
      solution: |
        sed -i 's/ech backup/echo backup/' ~/sched/backup.yaml
        kubectl delete job backup
        kubectl apply -f ~/sched/backup.yaml
        kubectl delete cronjob tick
      expect:
        test: |
          [ "$(kubectl get job backup -o jsonpath='{.status.succeeded}')" = 1 ]
          ! kubectl get cronjob tick >/dev/null 2>&1
      wait: 180
      note: "A Job's Pod template cannot be changed once the Job exists, which is why you had to delete it first. Deleting the CronJob also deleted the Jobs that its schedule had started."
---
Everything you have run so far is meant to run **forever**: when a container of a Deployment exits, it is started again. Some work is different. A database migration, a report, a backup: these should run **until they succeed, and then stop**.

## Job: run until it succeeds

A **Job** creates Pods and counts how many of them end with exit code 0.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: report
spec:
  completions: 4                 # Pods that must succeed (default 1)
  parallelism: 2                 # Pods running at the same time (default 1)
  backoffLimit: 3                # failures tolerated before giving up (default 6)
  ttlSecondsAfterFinished: 600   # delete the finished Job after 10 minutes
  template:
    spec:
      restartPolicy: Never       # or OnFailure. Always is not allowed in a Job
      containers:
        - name: report
          image: busybox:1.36
          command: ["sh", "-c", "echo building a report; sleep 2"]
```

When a Pod fails, the Job starts another one, waiting longer each time (10 seconds, 20, 40…). With more failures than `backoffLimit`, the Job is marked `Failed` and stops trying. Finished Pods are kept so that you can read their logs with `kubectl logs job/report`. Without `ttlSecondsAfterFinished` they stay until you delete the Job.

> **Analogy:** a Deployment is a shop that must stay open. A Job is a parcel to deliver: try again if nobody is home, stop when it is delivered, give up after too many attempts.

## CronJob: a Job on a timetable

A **CronJob** creates a new Job at each scheduled time.

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: tick
spec:
  schedule: "*/5 * * * *"          # minute, hour, day of month, month, day of week
  concurrencyPolicy: Forbid        # Allow (default), Forbid or Replace
  successfulJobsHistoryLimit: 3    # finished Jobs to keep (default 3)
  failedJobsHistoryLimit: 1        # failed Jobs to keep (default 1)
  jobTemplate:
    spec: {}                       # an ordinary Job spec goes here
```

`"*/5 * * * *"` is every five minutes; `"0 3 * * *"` is every day at 03:00. **`concurrencyPolicy`** decides what happens when the previous run has not finished: `Allow` starts the new run beside it, `Forbid` skips the new run, `Replace` stops the old run and starts the new one.

To test without waiting for the clock, create a Job from the CronJob's template by hand:

```bash
kubectl create job tick-now --from=cronjob/tick
```

## Choosing a controller

| Your workload | Use |
| --- | --- |
| Runs forever, every copy is the same (web site, API) | **Deployment** |
| Runs forever, each copy has its own name and disk (database) | **StatefulSet** (Level 6) |
| One copy on every node (log or monitoring agent) | **DaemonSet** |
| Runs once, until it succeeds (migration, report) | **Job** |
| Runs again and again on a timetable (backup, clean-up) | **CronJob** |

Finish the lab, then take the **exam** to unlock Level 10.

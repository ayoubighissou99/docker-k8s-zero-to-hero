# Syllabus

What each level teaches, in order. A level may rely on everything above it in
its own track, and must leave to later levels what is listed for them. The
Kubernetes track assumes the Docker track up to Level 4 (images, containers,
ports, building).

Each level has 5 to 7 lessons, hands-on labs, and an exam of 22 to 24 questions
that get harder. See [`AUTHORING.md`](AUTHORING.md) for how to write one.

## Docker

### docker-01 · Hello, Containers · Beginner
*What containers are, why everyone uses them, and your first ones running.*
The "works on my machine" problem; containers vs virtual machines; client and
engine; image vs container; `docker run`, `ps`, `ps -a`, `pull`, `images`,
`-d`, `--name`, `logs`, `stop`, `start`, `rm`, `rm -f`; container states and
exit codes; a container lives as long as its main program.

### docker-02 · Working with Containers · Beginner
*Go inside containers, give them ports and settings, and look at what they are doing.*
- Interactive containers: `docker run -it … sh`, what `-i` and `-t` do, leaving a shell, `--rm` for throw-away containers.
- Running a different command than the image's default; one-off commands (`docker run --rm alpine cat /etc/os-release`).
- `docker exec` (one command, or a shell) in a running container; how it differs from `run` and `attach`.
- Publishing ports: `-p host:container`, why a container is unreachable without it, `docker port`, the Preview tab, port conflicts.
- Environment variables: `-e`, `--env-file`, seeing them with `exec … env`.
- Looking closer: `docker inspect` and `--format`, `docker stats`, `docker top`, `docker logs -f/--tail/--since`, `docker cp`.
- Restart policies: `--restart no|on-failure|always|unless-stopped`, `docker update --restart`.
- Leave for later: volumes (05), networks beyond `-p` (06), resource limits (08).

### docker-03 · Images and Registries · Beginner
*Where images come from, how they are named, and what is inside them.*
- Anatomy of an image name: `registry/namespace/repository:tag`; defaults (`docker.io`, `library`, `latest`); official images.
- Tags are movable labels; `latest` is just a tag; **digests** (`@sha256:…`) pin exact content.
- Layers: `docker history`, `docker image inspect`; layers are shared between images and downloaded once; why sizes do not add up (`docker system df`).
- Choosing an image: tag variants (`-alpine`, `-slim`, version numbers), size and trust.
- Managing images: `docker tag`, `rmi`, dangling images, `docker image prune`, "image is being used by a container".
- Registries hands-on: run a private registry (`registry:2` on port 5000), `tag` → `push` → `rmi` → `pull`; what `docker login` is for (explain; no account needed in labs).
- Moving images without a registry: `docker save` / `docker load`.
- Leave for later: writing a Dockerfile (04).

### docker-04 · Building Your Own Images · Intermediate
*Write a Dockerfile, build it, and understand what each line turns into.*
- Why build; `docker commit` shown once as the wrong way.
- First Dockerfile for a static site (`FROM`, `COPY`), `docker build -t`, the build context and `.dockerignore`.
- Core instructions: `RUN`, `WORKDIR`, `ENV`, `EXPOSE` (documentation only), `CMD`.
- Each instruction is a layer; the build cache; ordering instructions so rebuilds are fast (copy dependency lists before source code).
- `CMD` vs `ENTRYPOINT`, exec form vs shell form, overriding at `docker run`.
- `ARG` vs `ENV`; build arguments; tagging versions (`app:1.0`, `app:1.1`).
- A small real app: a Python (or Node) web service with a dependency file, built, run with `-p`, changed and rebuilt.
- Leave for later: multi-stage builds, non-root users, HEALTHCHECK, image hardening (all 08).

### docker-05 · Data and Volumes · Intermediate
*Keep data when containers die, and share files with them.*
- The writable layer disappears with the container (prove it).
- Named volumes: `docker volume create/ls/inspect/rm`, `-v name:/path`, data survives `rm`; a database (`postgres:16-alpine` or `redis:7-alpine`) that keeps its data.
- Bind mounts: `-v "$PWD"/site:/usr/share/nginx/html`, live editing, `:ro`; differences from volumes and when to use which; `--mount` long syntax.
- Anonymous volumes and the `VOLUME` instruction; `docker rm -v`; `docker volume prune`.
- Sharing one volume between containers; read-only for consumers.
- `tmpfs` mounts for scratch data.
- Backup and restore of a volume with a helper container and `tar`.
- Ownership and permissions surprises with bind mounts (short, practical).
- Leave for later: Compose volumes (07).

### docker-06 · Container Networking · Intermediate
*How containers find and reach each other, and how you control it.*
- Every container gets its own network stack and IP; the default `bridge` network; containers there reach each other by IP only.
- User-defined bridge networks: `docker network create`, built-in DNS (reach `db` by name), isolation between networks.
- `docker network connect/disconnect`, a container on two networks, `--network-alias`.
- Port publishing in depth: `-p` forms, binding to `127.0.0.1`, `-P`, `EXPOSE` vs publish; container-to-container traffic needs no published port.
- `host` and `none` networks: what they are for.
- Investigating: `docker network inspect`, a throw-away tools container (`busybox`/`alpine`) with `ping`, `wget`, `nslookup`.
- A two-tier app by hand: web container + `redis` on a private network, only the web port published.
- Leave for later: Compose networking (07), namespaces internals (08).

### docker-07 · Multi-Container Apps with Compose · Advanced
*Describe a whole application in one file and run it with one command.*
- From long `docker run` lines to `compose.yaml`: services, `image`, `ports`, `environment`, `volumes`, `networks`.
- `docker compose up -d`, `ps`, `logs -f`, `exec`, `stop`, `down`, `down -v`; project names; what Compose creates (network, volumes, container names).
- Service discovery by service name on the project network.
- `build:` in a service; `up --build`.
- Start-up order: `depends_on`, `healthcheck`, `condition: service_healthy`.
- Configuration: `.env` file, `${VAR:-default}` substitution, `env_file`, `docker compose config`.
- Named volumes and bind mounts in Compose; data across `down`/`up`.
- Scaling a service (`--scale`), `profiles`, override files (`compose.override.yaml`).
- Capstone: a 3-service app (web + API or worker + redis/postgres).
- Leave for later: production hardening (08).

### docker-08 · Production-Grade Docker and Internals · Pro
*Small, safe images, well-behaved containers, and what the engine really does underneath.*
- Multi-stage builds: build in one stage, ship only the result; `--target`.
- Small and safe base images (`alpine`, `-slim`, distroless/`scratch` explained); fewer packages, fewer vulnerabilities; pinning versions and digests.
- Do not run as root: `USER`, file ownership (`COPY --chown`), `--user`.
- `HEALTHCHECK`, health states, and what restarts (and does not restart) an unhealthy container.
- Resource limits: `--memory`, `--cpus`, `--pids-limit`; the OOM killer and exit code 137; `docker stats`.
- Hardening at run time: `--read-only` with `--tmpfs`, `--cap-drop ALL`/`--cap-add`, `--security-opt no-new-privileges`.
- Secrets: never bake them into layers (`docker history` reveals them); build secrets with `--mount=type=secret`; runtime env vs files.
- Signals and PID 1: graceful shutdown, exec form, `--init`, `STOPSIGNAL`; exit codes 125, 126, 127, 137, 139, 143.
- Under the hood: namespaces (pid, net, mnt, uts, ipc, user) and cgroups, seen with `lsns`, `nsenter`, `/proc`, `/sys/fs/cgroup`; a container is a process.
- Logging in production: the `json-file` driver, `max-size`/`max-file`; `docker events`; `docker system df` and pruning.

## Kubernetes

### k8s-01 · Your First Cluster · Beginner
*Why Kubernetes exists, what a cluster is made of, and your first commands against a real one.*
- From one container to many machines: what goes wrong at scale (crashes, updates, load, placement) and the idea of **desired state**: you declare, the cluster reconciles.
- Cluster anatomy: control plane (API server, etcd, scheduler, controller manager) and worker nodes (kubelet, kube-proxy, container runtime). The lab's nodes are containers (`docker ps`).
- `kubectl`: `cluster-info`, `get nodes`, `-o wide`, `describe node`; kubeconfig in one paragraph.
- The first **Pod**: `kubectl run`, `get pods`, `describe pod`, `logs`, `delete pod`; a Pod is a wrapper around containers.
- Namespaces as folders: `get ns`, `-n`, `-A`, the `kube-system` namespace and what runs there, `create namespace`.
- Finding your way: `kubectl explain`, `api-resources`, short names, `--help`.
- Leave for later: YAML manifests (02), Deployments (03), Services (04).

### k8s-02 · Pods in Depth · Beginner
*Write Pods as YAML, understand their life cycle, and look inside them.*
- Manifests: `apiVersion`, `kind`, `metadata`, `spec`; `kubectl apply -f`, `get -o yaml`, `delete -f`; generating a starting point with `--dry-run=client -o yaml`.
- Imperative vs declarative; why files win.
- Labels and selectors: `--show-labels`, `-l app=web`, `kubectl label`; annotations.
- Pod life cycle: Pending → Running → Succeeded/Failed; container states; `restartPolicy`; reading `describe` Events.
- First failures: `ImagePullBackOff`, `CrashLoopBackOff`, what they mean and how to see why (`describe`, `logs --previous`).
- Multi-container Pods: shared network (`localhost`) and shared volumes (`emptyDir`); the sidecar pattern; init containers.
- Working inside: `kubectl exec`, `port-forward`, `cp`; `command`/`args` and `env` in the spec.
- Leave for later: Deployments (03), Services (04), ConfigMaps (05), probes and resources (08).

### k8s-03 · Deployments and Self-Healing · Beginner
*Keep copies of your app running, scale them, and ship new versions without downtime.*
- Why not bare Pods; ReplicaSet (briefly, as the thing in between); Deployment → ReplicaSet → Pods, linked by labels.
- `kubectl create deployment`, the Deployment manifest (`replicas`, `selector`, `template`), `apply`.
- Self-healing: delete a Pod and watch it replaced; `kubectl get pods -w`.
- Scaling: `kubectl scale`, editing `replicas` and re-applying.
- Rolling updates: `kubectl set image` or editing the file (`nginx:1.27-alpine` → `nginx:1.28-alpine`), `rollout status`, `maxSurge`/`maxUnavailable`, two ReplicaSets during the rollout.
- When it goes wrong: a bad image tag, the rollout stalls safely; `rollout history`, `rollout undo`, `--to-revision`.
- `Recreate` strategy; `rollout pause/resume`; `rollout restart`; `kubectl diff`.
- Leave for later: Services (04), probes (08), HPA (08).

### k8s-04 · Services and Networking · Intermediate
*Give a changing set of Pods one stable address, inside and outside the cluster.*
- The problem: Pod IPs change. A Service = stable virtual IP + DNS name + a label selector.
- ClusterIP: `kubectl expose` and the manifest; `port` vs `targetPort`; testing from a temporary Pod; load balancing shown with `traefik/whoami`.
- How it works: selector → EndpointSlices; `kubectl get endpointslices`; kube-proxy in one paragraph.
- DNS: `service`, `service.namespace`, the full `…svc.cluster.local` name; CoreDNS; cross-namespace calls.
- NodePort (reach it on a node's IP) and LoadBalancer (k3s ServiceLB); when to use which.
- Headless Services (`clusterIP: None`) and ExternalName, briefly.
- Debugging: a Service with no endpoints (selector or port mismatch), `port-forward` to a Service.
- Leave for later: Ingress and NetworkPolicy (07).

### k8s-05 · Configuration: ConfigMaps and Secrets · Intermediate
*Keep settings and passwords out of your images.*
- Why separate configuration from the image; `env` in the Pod spec.
- ConfigMaps: `create configmap --from-literal/--from-file`, the manifest; consuming as environment variables (`valueFrom`, `envFrom`) and as files (volume mount).
- Secrets: `create secret generic`, base64 is encoding not encryption, `stringData`; consuming as env and as files; types (`Opaque`, TLS, registry credentials) briefly.
- What happens on change: env vars are fixed at start, mounted files update; `rollout restart`; `immutable: true`.
- Missing references: `CreateContainerConfigError` and how to diagnose it.
- The Downward API (a Pod reading its own name/namespace), briefly.
- Good habits: one ConfigMap per app, no secrets in Git, least exposure.
- Leave for later: RBAC on Secrets (10), Helm/Kustomize generators (11).

### k8s-06 · Storage and Stateful Apps · Intermediate
*Give Pods disks that survive them, and run a database properly.*
- A container's filesystem dies with it; `emptyDir` (shared, Pod lifetime); `hostPath` and why to avoid it.
- PersistentVolume, PersistentVolumeClaim, StorageClass: who creates what; dynamic provisioning with `local-path`; `WaitForFirstConsumer` (a claim stays Pending until a Pod uses it).
- Using a claim in a Pod and a Deployment; data survives Pod deletion; access modes; reclaim policy; deleting a claim.
- Why a Deployment is wrong for a database (shared claim, random names).
- StatefulSets: stable names (`db-0`), `volumeClaimTemplates`, headless Service, ordered start, scaling, what happens to claims on delete.
- A small stateful app: `postgres:16-alpine` or `redis:7-alpine` with a claim, data proven to persist.
- Leave for later: backups/operators (mention only), security contexts (10).

### k8s-07 · Ingress and Network Policies · Advanced
*Route outside traffic to the right Service, and decide which Pods may talk to which.*
- From NodePort to Ingress: one entry point, routing by host and path; the Ingress controller (Traefik in this lab, `ingressClassName: traefik`).
- An Ingress for one host; testing with `curl -H 'Host: …' http://localhost:8880/`; two hosts; path-based routing to two Services.
- TLS: a self-signed certificate in a `kubernetes.io/tls` Secret, `tls:` in the Ingress, `curl -k https://localhost:8843`.
- The Gateway API: what it is and why it is replacing Ingress (concept only).
- NetworkPolicy: by default everything can talk to everything; default-deny; allowing by `podSelector`, `namespaceSelector` and port; ingress vs egress; allowing DNS when restricting egress.
- Testing policies from temporary Pods; a three-tier example (web → api → db).
- Leave for later: RBAC (10).

### k8s-08 · Resources, Health and Autoscaling · Advanced
*Tell Kubernetes what your app needs and how to know it is alive, then let it scale itself.*
- Requests and limits for CPU and memory; units (`250m`, `128Mi`); what the scheduler uses; CPU throttling vs memory `OOMKilled`.
- QoS classes (Guaranteed, Burstable, BestEffort) and who is evicted first.
- `LimitRange` and `ResourceQuota` for a namespace.
- Probes: liveness, readiness, startup; `httpGet`, `tcpSocket`, `exec`; tuning (`initialDelaySeconds`, `periodSeconds`, `failureThreshold`); a failing readiness probe removes the Pod from its Service; a failing liveness probe restarts it.
- Graceful shutdown: `terminationGracePeriodSeconds`, `preStop`, SIGTERM.
- `kubectl top`; HorizontalPodAutoscaler: `kubectl autoscale`, the manifest, generating load, watching it scale out and back.
- Leave for later: scheduling rules (09), PodDisruptionBudget (09).

### k8s-09 · Scheduling and Workload Types · Advanced
*Control where Pods land, and pick the right controller for the job.*
- How the scheduler decides (filter, then score); a Pending Pod and how to read why.
- Node labels and `nodeSelector`; node affinity (required vs preferred).
- Pod affinity and anti-affinity (spread replicas across nodes); topology spread constraints, briefly.
- Taints and tolerations: `NoSchedule`, `PreferNoSchedule`, `NoExecute`; dedicating a node.
- Node maintenance: `cordon`, `drain`, `uncordon`; PodDisruptionBudget.
- DaemonSet: one Pod per node.
- Job: `completions`, `parallelism`, `backoffLimit`, `ttlSecondsAfterFinished`; CronJob: schedule, `concurrencyPolicy`, history limits, triggering a run by hand.
- Choosing: Deployment vs StatefulSet vs DaemonSet vs Job vs CronJob.

### k8s-10 · Security and Access Control · Pro
*Decide who may do what, and stop containers from doing more than they should.*
- Authentication vs authorisation; users, groups and ServiceAccounts; every Pod runs as a ServiceAccount and gets a token.
- RBAC: Role and ClusterRole (verbs on resources), RoleBinding and ClusterRoleBinding; `kubectl create role/rolebinding`, manifests; `kubectl auth can-i … --as`; least privilege; built-in roles (`view`, `edit`, `admin`).
- A Pod calling the API with its ServiceAccount (curl from inside); turning off token mounting.
- `securityContext`: `runAsNonRoot`, `runAsUser`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, dropping capabilities, `seccompProfile`.
- Pod Security Standards (privileged, baseline, restricted) enforced per namespace with labels; fixing a Pod so `restricted` accepts it.
- Secrets hygiene: who can read them (RBAC), base64 reminder, encryption at rest (concept).
- Defence in depth recap: RBAC + security contexts + NetworkPolicy + quotas.

### k8s-11 · Running Kubernetes Like a Pro · Pro
*Troubleshoot methodically, package and customise applications, and release without downtime.*
- A method for troubleshooting: `get` → `describe` → `logs` (`--previous`) → `events` → `exec`/`debug`; start from the symptom.
- A field guide to failures: Pending (resources, taints, unbound claim), `ImagePullBackOff`, `CrashLoopBackOff`, `OOMKilled`, `CreateContainerConfigError`, a Service without endpoints, a failing probe.
- `kubectl debug`: ephemeral containers for images without a shell; debugging a node.
- Helm: charts, releases, values; `helm create`, `install`, `upgrade --set`, `history`, `rollback`, `uninstall`, `template` (use a locally created chart: no external repository needed).
- Kustomize: a base and overlays, patches, `kubectl apply -k`, `kubectl kustomize`.
- Release strategies with labels and Services: blue/green and canary by hand.
- The zero-downtime checklist: several replicas, readiness probes, `maxUnavailable: 0`, graceful shutdown, PodDisruptionBudget, requests set, anti-affinity.
- Capstone tasks that combine the whole track.

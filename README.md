# Docker & Kubernetes: Zero to Hero

**Learn Docker and Kubernetes by doing, on your own laptop, from your very
first container to running a cluster like a professional.**

Every lesson explains one idea in plain words, lets you try it in a real
terminal, and shows you a live, animated picture of what your command just did.
Each level ends with an exam; score 80% to unlock the next one.

![The course: lesson on the left, a real terminal in the middle, a live picture of what each command does on the right](docs/images/workspace.png)

- **19 levels, 2 tracks**, from *"what is a container?"* to production-grade
  images, rolling updates, RBAC and troubleshooting.
- **A real lab, not a simulation**: a private Docker engine and a real 3-node
  Kubernetes cluster, inside one container.
- **Every command explained** word by word, while the picture of your
  containers, images, networks, Pods and Services updates live.
- **Predict first.** At the moments where beginners usually guess wrong, the
  course asks what you expect before you run the command, then shows what
  really happened.
- **More than 450 exam questions** that get harder as you go. Hands-on tasks
  are checked against the real system: the lab looks at what you built.
- **Nothing to install except Docker.** No packages, no accounts, no cloud
  bill. Your own Docker, files and network are never touched.

> **Status: first public release.** Every lab step and every hands-on exam
> task of all 19 levels has been run in a real lab, and is run again
> automatically on every change. It is still young: if an explanation is
> unclear, or a step will not tick off although you did it right, please
> [open an issue](../../issues). Feedback is very welcome.

## Start in two minutes

**1. Install Docker**, if you do not have it:
[Docker Desktop](https://www.docker.com/products/docker-desktop/) for Windows
and macOS, or [Docker Engine](https://docs.docker.com/engine/install/) on
Linux. Start it.

**2. Get the course:**

```bash
git clone https://github.com/ayoubighissou99/docker-k8s-zero-to-hero.git
cd docker-k8s-zero-to-hero
```

No Git? Use the green **Code → Download ZIP** button above and unpack it.

**3. Start it:**

| Your computer | Do this |
| --- | --- |
| **Windows** | Double-click **`start.bat`** |
| **macOS** | Double-click **`start.command`** (the first time: right-click → *Open*), or run `./start.sh` in Terminal |
| **Linux** | Run `./start.sh` |

The first start downloads the lab (a few hundred MB). Then a window opens with
the course. If it does not, open <http://localhost:4600> in your browser.

**To stop:** `stop.bat`, `stop.command` or `./start.sh stop`. Your progress and
your files are kept for next time.

## What it looks like

| | |
| --- | --- |
| ![Course map with locked and unlocked levels](docs/images/map.png) | ![An animated concept diagram next to the lesson](docs/images/concept.png) |
| **The map.** Two tracks; a level opens when you pass the one before it. | **Concepts, animated.** Each idea has a small diagram you can play step by step. |

![An exam question, with the live picture of the lab beside it](docs/images/exam.png)

**Exams that check your work.** Questions get harder as you go, and hands-on
tasks are verified against the lab itself. In the Kubernetes track the right-hand
panel shows your real cluster: nodes, the Pods on each of them, Deployments,
Services and more, redrawn as you scale and roll out.

## The course

### Docker

| Level | You will be able to |
| --- | --- |
| 1. Hello, Containers | Explain what containers are, and run, stop and remove them |
| 2. Working with Containers | Work inside containers; give them ports and settings; inspect them |
| 3. Images and Registries | Read image names, tags and digests; use layers and a private registry |
| 4. Building Your Own Images | Write Dockerfiles and build fast, cache-friendly images |
| 5. Data and Volumes | Keep data safe with volumes and bind mounts; back it up |
| 6. Container Networking | Connect containers by name, isolate them, publish only what is needed |
| 7. Multi-Container Apps with Compose | Describe a whole application in one file and run it with one command |
| 8. Production-Grade Docker and Internals | Build small, safe images; limit and harden containers; see namespaces and cgroups at work |

### Kubernetes

| Level | You will be able to |
| --- | --- |
| 1. Your First Cluster | Explain what a cluster is made of and talk to one with `kubectl` |
| 2. Pods in Depth | Write Pods as YAML, follow their life cycle, debug the first failures |
| 3. Deployments and Self-Healing | Scale, roll out new versions without downtime, and roll back |
| 4. Services and Networking | Give Pods a stable address and name, inside and outside the cluster |
| 5. Configuration: ConfigMaps and Secrets | Keep settings and passwords out of images |
| 6. Storage and Stateful Apps | Give Pods disks that survive them; run a database with a StatefulSet |
| 7. Ingress and Network Policies | Route outside traffic by host and path; control which Pods may talk |
| 8. Resources, Health and Autoscaling | Set requests, limits and probes; let the cluster scale your app |
| 9. Scheduling and Workload Types | Control where Pods run; use DaemonSets, Jobs and CronJobs |
| 10. Security and Access Control | Grant least privilege with RBAC; lock containers down |
| 11. Running Kubernetes Like a Pro | Troubleshoot methodically; use Helm and Kustomize; release safely |

The full outline is in [`docs/SYLLABUS.md`](docs/SYLLABUS.md).

## What you need

- **Docker**: Docker Desktop (Windows, macOS, Linux) or Docker Engine (Linux).
- **Memory**: the Docker track is light. The Kubernetes track runs a 3-node
  cluster and wants about **4 GB assigned to Docker** (a laptop with 8 GB or
  more). The cluster only runs when you start it.
- **Disk**: about 6 GB free.
- **Internet**: exercises download container images when they need them.
- Works on Intel/AMD and ARM computers, including Apple silicon.

## Everyday commands

| | macOS / Linux | Windows |
| --- | --- | --- |
| Start (and update) | `./start.sh` | `start.bat` |
| Stop | `./start.sh stop` | `stop.bat` |
| Fetch the newest version now | `./start.sh update` | `start.bat update` |
| Troubleshooting log | `./start.sh logs` | `start.bat logs` |
| Start over (deletes progress and files) | `./start.sh reset` | `start.bat reset` |
| Remove everything | `./start.sh uninstall` | `start.bat uninstall` |

Each start checks for a newer version of the course, so you never update
anything by hand.

Prefer one plain command? This is all the launcher does:

```bash
docker run -d --name zero-to-hero --privileged -p 127.0.0.1:4600:4600 \
  -v zero-to-hero-home:/home/learner -v zero-to-hero-engine:/var/lib/docker \
  ghcr.io/ayoubighissou99/docker-k8s-zero-to-hero:latest
```

## How it works

```
 your computer
 └─ Docker
    └─ the lab (one container)
       ├─ the course web app  ──────────────►  http://localhost:4600  (your browser)
       ├─ a terminal (bash) with docker, kubectl, helm, …
       ├─ a private Docker engine        ◄── everything you run lands here
       └─ a 3-node Kubernetes cluster    ◄── started when you ask for it
```

- Commands you type run inside the lab. Your own containers, images and files
  are out of reach, so you cannot break anything by experimenting.
- The right-hand panel reads the lab's real state (from the Docker engine and
  the Kubernetes API) and redraws when it changes. Nothing is simulated.
- Progress and the files you create live in two Docker volumes, so they
  survive restarts and updates.
- The page is only reachable from your own computer. See
  [`SECURITY.md`](SECURITY.md) for the details, including why the lab
  container is started with `--privileged`.

## Questions and problems

<details>
<summary><b>"Docker is installed but not running"</b></summary>

Start Docker Desktop and wait until it says it is running, then start the
course again. On Linux: `sudo systemctl start docker`.
</details>

<details>
<summary><b>The window does not open</b></summary>

Open <http://localhost:4600> yourself. If port 4600 was busy, the launcher
picked the next free one and printed the address.
</details>

<details>
<summary><b>The Kubernetes cluster does not start, or Pods stay Pending</b></summary>

Give Docker more memory (Docker Desktop → Settings → Resources; with WSL 2 on
Windows, the `.wslconfig` file), then use the cluster menu at the top of the
course → *Rebuild the cluster*.
</details>

<details>
<summary><b>Image downloads fail with "toomanyrequests"</b></summary>

Docker Hub limits anonymous downloads per hour. Wait a little and run the
command again; images you already downloaded are kept.
</details>

<details>
<summary><b>macOS says start.command "cannot be opened"</b></summary>

Right-click the file and choose *Open* once, or run `./start.sh` in Terminal.
</details>

<details>
<summary><b>Can I use Podman, Rancher Desktop or Colima?</b></summary>

Anything that provides a `docker` command and can run privileged containers
should work (Colima and Rancher Desktop do). Rootless set-ups usually cannot
run the lab's inner Docker engine.
</details>

<details>
<summary><b>I am a teacher: can I unlock everything?</b></summary>

Yes: start it with `ZTH_UNLOCK_ALL=1 ./start.sh` (on Windows: `set ZTH_UNLOCK_ALL=1`, then `start.bat`). Stop the course first if it is already running.
</details>

Something else? [Open an issue](../../issues) and include the output of
`./start.sh logs`.

## Contributing

Corrections, clearer explanations, new questions and new levels are welcome.
Start with [`CONTRIBUTING.md`](CONTRIBUTING.md); the content format is
described in [`docs/AUTHORING.md`](docs/AUTHORING.md). Every lab step and
hands-on exam task is executed in a real lab by CI, so the course cannot
silently rot.

## Licence

[MIT](LICENSE). Docker and Kubernetes are trademarks of their respective
owners; this is an independent educational project and is not affiliated with
or endorsed by Docker, Inc., the Linux Foundation or the CNCF.

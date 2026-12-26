---
title: How images are named
scene:
  title: How Docker completes a short image name
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: docker pull, sub: nginx, at: [0, 0], size: [7, 3]}
    - {id: hub, kind: registry, label: Docker Hub, sub: docker.io, at: [17, 0], size: [7, 3]}
    - {id: reg, kind: registry, label: docker.io, sub: registry, at: [0, 5], size: [5.4, 4], hidden: true}
    - {id: ns, kind: user, label: library, sub: namespace, at: [6.2, 5], size: [5.4, 4], hidden: true}
    - {id: repo, kind: folder, label: nginx, sub: repository, at: [12.4, 5], size: [5.4, 4]}
    - {id: tag, kind: box, tone: amber, label: latest, sub: tag, at: [18.6, 5], size: [5.4, 4], hidden: true}
    - {id: full, kind: note, label: "nginx", at: [1, 10.5], size: [22, 2.5]}
  steps:
    - say: "You type `docker pull nginx`. One short word, but Docker needs four pieces of information to find an image. `nginx` is only one of them: the **repository**."
      do:
        - pulse: [repo]
    - say: "You gave no tag, so Docker adds the default tag: `latest`."
      do:
        - show: [tag]
        - set: {id: full, label: "nginx:latest"}
    - say: "You named no owner, so Docker assumes the namespace `library`. That is the home of the **official images**."
      do:
        - show: [ns]
        - set: {id: full, label: "library/nginx:latest"}
    - say: "You named no registry, so Docker uses `docker.io`, which is Docker Hub."
      do:
        - show: [reg]
        - set: {id: full, label: "docker.io/library/nginx:latest"}
    - say: "Now the name is complete. The engine asks that registry for that repository and that tag, and the image comes down."
      do:
        - send: {from: you, to: hub, label: "library/nginx:latest"}
        - send: {from: hub, to: you, label: image, tone: purple}
    - say: "Write more parts yourself and Docker fills in less. In `traefik/whoami` you give the namespace, so only the registry and the tag are added."
      do:
        - set: {id: you, sub: traefik/whoami}
        - set: {id: ns, label: traefik}
        - set: {id: repo, label: whoami}
        - set: {id: full, label: "docker.io/traefik/whoami:latest"}
        - pulse: [ns, repo]
lab:
  intro: "You will pull the same image under a short name and under its full name, and then an image that has a namespace."
  steps:
    - do: "Pull a small image. You give two of the four parts: the repository `alpine` and the tag `3.20`. Read the **last line** of the output."
      command: docker pull alpine:3.20
      expect:
        cmd: '^docker (image )?pull\b.*\balpine:3\.20\b'
        test: |
          docker image inspect alpine:3.20 >/dev/null 2>&1
      note: "The last line is the full name that Docker used: `docker.io/library/alpine:3.20`. Docker added the registry and the namespace for you."
    - do: "Pull it again, but this time write all four parts yourself."
      command: docker pull docker.io/library/alpine:3.20
      expect:
        cmd: '^docker (image )?pull\b.*\bdocker\.io/library/alpine:3\.20\b'
      note: "`Image is up to date`: nothing was downloaded, because it is the same image. The short name and the full name are one and the same address."
    - do: "Now an image that is **not** an official one. `traefik` is the namespace and `whoami` the repository. This time you give no tag."
      command: docker pull traefik/whoami
      expect:
        cmd: '^docker (image )?pull\b.*\btraefik/whoami\b'
        test: |
          docker image inspect traefik/whoami:latest >/dev/null 2>&1
      note: "The first line says `Using default tag: latest`. The last line shows the full name again: `docker.io/traefik/whoami:latest`."
    - do: "List your images."
      command: docker images
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "Docker shows the short forms: `alpine:3.20` and `traefik/whoami:latest`. It leaves out `docker.io` and `library`, because they are the defaults."
    - do: "Your turn: download version `1.36` of the official image `busybox` (a tiny set of Linux tools)."
      solution: |
        docker pull busybox:1.36
      expect:
        test: |
          docker image inspect busybox:1.36 >/dev/null 2>&1
      note: "`busybox:1.36` is short for `docker.io/library/busybox:1.36`. A one-word repository name always means an official image on Docker Hub."
---
In Level 1 you typed `docker run nginx`, and Docker found the right image among millions. How? The word `nginx` is a short form. Behind it is a full name with four parts, and Docker fills in the parts that you leave out.

## The four parts

```text
docker.io / library   / nginx      : 1.27-alpine
registry    namespace   repository   tag
```

- **Registry**: a server that stores images and hands them out. `docker.io` is the registry of Docker Hub.
- **Namespace**: the user or organisation that owns the image on that registry.
- **Repository**: one image in all its versions. Every nginx image lives in the repository `nginx`.
- **Tag**: a label that picks one version out of the repository, such as `1.27-alpine`.

> **Analogy:** a full image name is like a full postal address: country, city, street, house number. Among neighbours you only say "number 12", and everybody knows the rest.

## What Docker fills in

| You leave out | Docker uses |
| --- | --- |
| The registry | `docker.io` (Docker Hub) |
| The namespace | `library` |
| The tag | `latest` |

So these three names mean exactly the same image:

```text
nginx
nginx:latest
docker.io/library/nginx:latest
```

How does Docker know whether the first part is a registry or a namespace? If the part before the first `/` contains a dot or a colon, or is the word `localhost`, it is a registry: `ghcr.io/…`, `localhost:5000/…`. Otherwise it is a namespace on Docker Hub: `traefik/whoami`.

## Official images

The namespace `library` is special. It holds the **official images**: popular programs such as nginx, redis, postgres, python and alpine, which Docker reviews and publishes, usually together with the people who make the software.

Official images are the only ones you can call with a single word. Every other image on Docker Hub has a namespace in front: `traefik/whoami` is the repository `whoami` of the organisation `traefik`.

> **Key idea:** an image name is an address. Docker completes a short name with `docker.io`, `library` and `latest`.

You do not have to guess what Docker made of your short name. The last line that `docker pull` prints is always the full name. Press **play** on the right to watch a name being completed, then try it in the lab below.

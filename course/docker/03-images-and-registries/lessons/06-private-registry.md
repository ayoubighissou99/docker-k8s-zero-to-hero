---
title: "Your own registry: push and pull"
scene:
  title: From your machine into a registry, and back
  grid: [24, 14]
  boxes:
    - {id: lab, label: Your lab machine, at: [6.5, 0], size: [17.5, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: img, kind: image, label: "httpd:2.4-alpine", sub: local image, at: [7.5, 1.5], size: [8, 3]}
    - {id: name2, kind: box, tone: amber, label: "localhost:5000/myweb:v1", at: [7.5, 5.5], size: [10, 1.5], hidden: true}
    - {id: back, kind: image, label: "localhost:5000/myweb:v1", sub: local image, at: [7.5, 1.5], size: [10, 3], hidden: true}
    - {id: reg, kind: registry, label: registry, sub: "localhost:5000", at: [16, 9.5], size: [7, 3.5], hidden: true}
  links:
    - {from: name2, to: img}
  steps:
    - say: "A registry is just a program, and it comes as an image: `registry:2`. You start it like any other container, with its port 5000 published."
      do:
        - show: [reg]
        - set: {id: reg, state: running}
        - pulse: [reg]
    - say: "Your image is called `httpd:2.4-alpine`. That name says `docker.io`: the wrong address. `docker push` has no option for the destination. The **name** is the destination."
      do:
        - pulse: [img]
    - say: "So you give the image a second name that starts with the address of your registry: `docker tag httpd:2.4-alpine localhost:5000/myweb:v1`."
      do:
        - show: [name2]
        - pulse: [name2]
    - say: "`docker push localhost:5000/myweb:v1` uploads the layers to the registry named at the front."
      do:
        - send: {from: img, to: reg, label: layers, tone: purple}
        - set: {id: reg, sub: "holds myweb:v1"}
    - say: "To prove it, you delete your local copy with `docker rmi`. The image now exists only inside the registry."
      do:
        - hide: [img, name2]
        - pulse: [reg]
    - say: "`docker pull localhost:5000/myweb:v1` brings it back: on this machine, or on any other machine that can reach the registry."
      do:
        - send: {from: reg, to: back, label: layers, tone: purple}
        - show: [back]
lab:
  intro: "You will run a registry, publish an image to it, delete your local copy and get it back from the registry."
  setup: |
    docker rm -f -v registry myweb >/dev/null 2>&1
    docker rmi localhost:5000/myweb:v1 >/dev/null 2>&1
    docker pull -q httpd:2.4-alpine >/dev/null 2>&1
  steps:
    - do: "Start the registry. It is an ordinary container: `-d` runs it in the background, `-p 5000:5000` publishes its port, `--name registry` names it."
      command: docker run -d -p 5000:5000 --name registry registry:2
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' registry 2>/dev/null)" = true ]
          curl -fsS --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://localhost:5000/v2/ >/dev/null
      note: "You now have a private registry at the address `localhost:5000`. It is empty."
    - do: "The lab has downloaded `httpd:2.4-alpine` (the Apache web server) for you. Give it a second name that starts with the address of your registry."
      command: docker tag httpd:2.4-alpine localhost:5000/myweb:v1
      expect:
        test: |
          docker image inspect localhost:5000/myweb:v1 >/dev/null 2>&1
      note: "Read the new name with what you know from the first lesson: registry `localhost:5000`, repository `myweb`, tag `v1`."
    - do: "Upload it. Docker reads the destination from the name."
      command: docker push localhost:5000/myweb:v1
      expect:
        test: |
          curl -fsS --max-time 5 http://localhost:5000/v2/myweb/tags/list | grep -q '"v1"'
      note: "Each `Pushed` line is one layer. The `Info` lines at the end are harmless: the image on Docker Hub exists in versions for several processor types, and only the version that your lab uses was uploaded."
    - do: "Ask the registry what it stores. A registry speaks HTTP, so `curl` can talk to it."
      command: curl http://localhost:5000/v2/_catalog
      expect:
        cmd: '^curl\b.*\blocalhost:5000/v2/_catalog\b'
      note: "`{\"repositories\":[\"myweb\"]}`: the repository was created by your push."
    - do: "Now remove both local names of the image, so that it exists only in the registry."
      command: docker rmi localhost:5000/myweb:v1 httpd:2.4-alpine
      expect:
        test: |
          ! docker image inspect localhost:5000/myweb:v1 >/dev/null 2>&1
      note: "`Untagged` twice, then `Deleted`: your machine no longer has this image."
    - do: "Download it again, this time from your own registry."
      command: docker pull localhost:5000/myweb:v1
      expect:
        cmd: '^docker (image )?pull\b.*\blocalhost:5000/myweb:v1\b'
        test: |
          docker image inspect localhost:5000/myweb:v1 >/dev/null 2>&1
      note: "The first line says `Pulling from myweb`, and the last line is the full name. Docker Hub was not involved at all."
    - do: "Your turn: start a container named `myweb` from the image `localhost:5000/myweb:v1`. It must run in the background, with port 3036 of the lab published to port 80 of the container."
      solution: |
        docker run -d --name myweb -p 3036:80 localhost:5000/myweb:v1
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' myweb 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.Config.Image}}' myweb)" = localhost:5000/myweb:v1 ]
          curl -fsS --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://localhost:3036 | grep -q 'It works'
      note: "Open the **Preview** tab on port 3036, or run `curl http://localhost:3036`: Apache answers \"It works!\". This container came from an image that you published yourself."
---
So far every image came from Docker Hub. But Docker Hub is only one registry among many. GitHub runs one (`ghcr.io`), every cloud provider runs one, and most companies keep their private images in a registry of their own. In this lesson you run one yourself.

## A registry is a container too

The registry software is free, and it is published as an official image named `registry`. It listens on port 5000:

```bash
docker run -d -p 5000:5000 --name registry registry:2
```

## The name is the destination

`docker push` uploads an image to a registry. It has no option that says where to. The destination is the first part of the image name, as you learned in the first lesson. An image called `httpd:2.4-alpine` would go to `docker.io`. To send it somewhere else, give it a name that starts with the address of that registry:

```bash
docker tag httpd:2.4-alpine localhost:5000/myweb:v1   # new name = new address
docker push localhost:5000/myweb:v1                   # upload
docker pull localhost:5000/myweb:v1                   # download it again, here or elsewhere
```

`localhost:5000` is the registry, `myweb` is the repository (the first push creates it), and `v1` is the tag. Like `pull`, `push` skips the layers that the other side already has.

A registry speaks HTTP, the language of the web, so you can ask it what it stores:

```bash
curl http://localhost:5000/v2/_catalog          # all repositories
curl http://localhost:5000/v2/myweb/tags/list   # the tags of one repository
```

## What `docker login` is for

The registry in your lab accepts everybody. A real registry wants to know who you are before it lets you push, or pull private images:

```bash
docker login                        # Docker Hub
docker login registry.example.com   # any other registry
```

`docker login` asks for a user name and a password, checks them with the registry, and remembers them on your machine. From then on, `push` and `pull` to that registry are allowed. `docker logout` forgets them again.

On Docker Hub, anyone can pull public images without logging in. Pushing is different: you must log in, and you can only push into your own namespace, for example `docker push yourname/myweb:v1`. Otherwise Docker Hub answers `push access denied`.

> **Good to know:** by default, Docker only talks to a registry over an encrypted connection (HTTPS). `localhost` is the exception. That is why the registry in your lab needs no certificates.

Press **play** on the right to follow an image into the registry and back. Then do it yourself.

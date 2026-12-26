---
title: Why build your own images
scene:
  title: Two ways to make an image
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: ctr, kind: container, label: container, sub: nginx + your changes, at: [7, 1], size: [7, 4], hidden: true}
    - {id: img1, kind: image, label: "handmade:1.0", sub: what is inside?, at: [17, 1], size: [7, 4], hidden: true}
    - {id: df, kind: file, label: Dockerfile, sub: the steps, written down, at: [7, 9], size: [7, 4], hidden: true}
    - {id: img2, kind: image, label: "site:1.0", sub: built from the file, at: [17, 9], size: [7, 4], hidden: true}
  links:
    - {from: you, to: ctr}
    - {from: ctr, to: img1, label: commit}
    - {from: you, to: df}
    - {from: df, to: img2, label: build}
  steps:
    - say: "You want an image with nginx **and your own web page**. The tempting way: start a container and change the files inside it by hand."
      do:
        - show: [ctr]
        - send: {from: you, to: ctr, label: change files}
        - set: {id: ctr, state: running}
    - say: "`docker commit` freezes the container's files into a new image. It works: you can start containers from it."
      do:
        - send: {from: ctr, to: img1, label: commit, tone: purple}
        - show: [img1]
    - say: "But the image is a **closed box**. Nothing records which files you changed or which commands you typed. Nobody can check it, and nobody can make it again."
      do:
        - set: {id: img1, tone: red}
        - pulse: [img1]
    - say: "The better way: write the steps down in a small text file, the **Dockerfile**."
      do:
        - send: {from: you, to: df, label: write}
        - show: [df]
    - say: "`docker build` reads the Dockerfile and carries out the steps for you. Anyone can read the file and see exactly how the image was made."
      do:
        - send: {from: df, to: img2, label: build, tone: purple}
        - show: [img2]
        - set: {id: img2, state: ok}
    - say: "Need a change? Edit one line and build again. The same file gives the same image: on your laptop, on a colleague's PC, on a server."
      do:
        - focus: [you, df, img2]
        - pulse: [df]
        - send: {from: df, to: img2, label: build again, tone: purple}
lab:
  intro: "You will make an image **the wrong way** once, to see exactly what is wrong with it."
  setup: |
    docker rm -f handmade >/dev/null 2>&1 || true
    docker rmi handmade:1.0 >/dev/null 2>&1 || true
  steps:
    - do: "Start a plain nginx web server in the background."
      command: docker run -d --name handmade nginx:1.27-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' handmade 2>/dev/null)" = true ]
    - do: "Change its home page **by hand**. `sh -c '…'` runs the quoted line with a shell *inside* the container, so `>` writes the file there and not in your lab."
      command: docker exec handmade sh -c 'echo "<h1>Made by hand</h1>" > /usr/share/nginx/html/index.html'
      expect:
        test: |
          docker exec handmade cat /usr/share/nginx/html/index.html | grep -q 'Made by hand'
      note: "No output means it worked. The container now differs from the image it came from."
    - do: "Freeze the container into a new image. `docker commit <container> <new image name>` saves the container's current files as an image."
      command: docker commit handmade handmade:1.0
      expect:
        cmd: '^docker (container )?commit\b.*\bhandmade\b'
        test: |
          docker image inspect handmade:1.0 >/dev/null 2>&1
      note: "The `sha256:…` line is the ID of the new image. It appeared in the picture on the right, too."
    - do: "Check that the new image really contains your page: start a throw-away container from it that only prints the file."
      command: docker run --rm handmade:1.0 cat /usr/share/nginx/html/index.html
      expect:
        cmd: '^docker (container )?run\b.*\bhandmade:1\.0\b.*\bcat\b'
      note: "It works. That is what makes `docker commit` tempting."
    - do: "Now ask the image how it was made. You met `docker history` in Level 3: it lists the layers, newest first."
      command: docker history handmade:1.0
      expect:
        cmd: '^docker (image )?history\b.*\bhandmade:1\.0\b'
      note: "Look at the **top line**, your layer. Under `CREATED BY` it only says `nginx -g daemon off;`: the program the container was running. Not a word about the page you changed. And the layer is about 80 kB for one tiny file, because it also holds files that nginx wrote while it ran."
    - do: "Your turn: clean up. Remove the container `handmade` **and** the image `handmade:1.0`."
      solution: |
        docker rm -f handmade
        docker rmi handmade:1.0
      expect:
        test: |
          ! docker inspect handmade >/dev/null 2>&1
          ! docker image inspect handmade:1.0 >/dev/null 2>&1
      note: "Gone. From the next lesson on, every image you make comes from a Dockerfile."
---
Until now, every image you ran was made by somebody else: `nginx`, `redis`, `alpine`. They contain *their* software. The promise of Level 1 was to pack **your** application together with everything it needs. For that you need an image of your own.

There are two ways to make one. The first is tempting, and wrong.

## The tempting way: change a container, then freeze it

You already know how to change files inside a running container. The command `docker commit` saves a container's current files as a new image:

```bash
docker run -d --name handmade nginx:1.27-alpine
docker exec handmade sh -c 'echo "<h1>Made by hand</h1>" > /usr/share/nginx/html/index.html'
docker commit handmade handmade:1.0
```

It works. The trouble starts later, when somebody asks how the image was made:

```text
$ docker history handmade:1.0
IMAGE          CREATED BY                      SIZE
efceb9a99f9f   nginx -g daemon off;            81.9kB
65645c7bb6a0   RUN /bin/sh -c set -x && …      39.7MB
…
```

*(Output shortened.)* The new layer records only which program the container was running. It does not say which files you changed, or how.

- **Nobody knows what is inside**, including you in six months.
- **You cannot repeat it.** When a new nginx version comes out, you must do every step again from memory.
- **Nobody can review it.** A colleague cannot read what you did before trusting the image.
- **Leftovers travel along.** Temporary files, logs, anything the container wrote is frozen into the image as well.

## The right way: write the steps down

A **Dockerfile** is a text file that lists, line by line, the steps that produce an image. This one makes the same web server:

```dockerfile
FROM nginx:1.27-alpine
COPY index.html /usr/share/nginx/html/index.html
```

The command `docker build` reads the file, carries out the steps, and gives you the image.

| | By hand (`docker commit`) | Dockerfile (`docker build`) |
| --- | --- | --- |
| What is inside? | Nobody knows | Written down, line by line |
| Make it again | From memory | One command |
| Change something | Redo everything | Edit one line, build again |
| Share how it is made | Impossible | The file lives next to your code |

> **Analogy:** a Dockerfile is like the **assembly instructions** of a piece of furniture: follow the steps and you get the same result every time. `docker commit` is furniture assembled from memory, with the instructions thrown away.

> **Key idea:** build images from a Dockerfile, so that anyone can read how an image was made and make it again.

`docker commit` is still useful for one thing: saving the state of a container you are investigating, to look at it later. It is not for images you give to others.

Press **play** on the right to compare the two ways. Then do the lab: you will use `docker commit` once, so that you never need it again.

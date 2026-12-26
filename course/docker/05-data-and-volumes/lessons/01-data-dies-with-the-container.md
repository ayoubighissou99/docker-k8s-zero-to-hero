---
title: Data dies with its container
scene:
  title: Where a container keeps the files it writes
  grid: [24, 14]
  boxes:
    - {id: box, label: Container diary, at: [7, 0], size: [10, 7]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: wl, kind: layer, label: Writable layer, sub: empty, at: [8, 1.5], size: [8, 4], tone: blue}
    - {id: img, kind: image, label: nginx image, sub: read-only, at: [8, 9], size: [8, 4]}
    - {id: vol, kind: volume, label: Volume, sub: outside, at: [18.5, 1.5], size: [5.5, 4], hidden: true}
  links:
    - {from: img, to: wl}
  steps:
    - say: "A container's files come from its **image**. The image is read-only: no container can ever change it."
      do:
        - pulse: [img]
    - say: "On top of the image, every container gets its own thin **writable layer**. It starts empty."
      do:
        - pulse: [wl]
    - say: "You create a file inside the container. It is stored in the writable layer. The image below is untouched."
      do:
        - send: {from: you, to: wl, label: diary.txt}
        - set: {id: wl, sub: holds diary.txt, tone: amber}
    - say: "`docker stop`, then `docker start`: it is still the same container, so the writable layer and your file are still there."
      do:
        - send: {from: you, to: wl, label: stop + start}
        - pulse: [wl]
    - say: "`docker rm` deletes the container **together with its writable layer**. The file is gone for good."
      do:
        - send: {from: you, to: wl, label: rm, tone: red}
        - hide: [wl, box]
    - say: "A new container from the same image starts with a fresh, empty writable layer. To survive, data must live **outside** the container, in a **volume**. That is the next lesson."
      do:
        - set: {id: box, label: New container}
        - set: {id: wl, sub: empty again, tone: blue}
        - show: [box, wl]
        - show: [vol]
        - pulse: [vol]
lab:
  intro: "You will write a file inside a container, then find out what survives a restart and what survives a removal."
  setup: |
    docker rm -f diary >/dev/null 2>&1 || true
  steps:
    - do: "Start a web server container named `diary`, in the background (`-d`)."
      command: docker run -d --name diary nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' diary 2>/dev/null)" = true ]
    - do: "Write a file **inside** the container. `docker exec` (Level 2) runs a command in a running container. This one puts a line of text into the file `/diary.txt`."
      command: >-
        docker exec diary sh -c 'echo "Dear diary, today I learned Docker" > /diary.txt'
      expect:
        test: |
          docker exec diary test -s /diary.txt
      note: "No output means it worked. The file exists only inside this one container."
    - do: "Ask Docker what this container has changed compared with its image."
      command: docker diff diary
      expect:
        cmd: '^docker (container )?diff\b.*\bdiary\b'
      note: "Find the line `A /diary.txt`: `A` means *added*, and that is your file. The other lines are files that nginx itself wrote when it started (`C` means *changed*). Everything in this list sits in the writable layer."
    - do: "Restart the container. `docker restart` is a `stop` followed by a `start`."
      command: docker restart diary
      expect:
        cmd: '^docker (container )?(restart|start)\b.*\bdiary\b'
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' diary 2>/dev/null)" = true ]
    - do: "Is the file still there? Read it."
      predict:
        question: "You stopped the container `diary` and started it again. Is the file you wrote inside it still there?"
        options:
          - text: "Yes: stopping a container does not delete its files"
            correct: true
          - text: "No: a restarted container gets a fresh filesystem"
      command: docker exec diary cat /diary.txt
      expect:
        cmd: '^docker (container )?exec\b.*\bdiary\b.*\bcat\b.*diary\.txt'
      note: "Still there. Stopping and starting keeps the same container, and so the same writable layer."
    - do: "Now remove the container. `-f` removes it even though it is running."
      command: docker rm -f diary
      expect:
        test: |
          ! docker container inspect diary >/dev/null 2>&1
      note: "Watch the picture on the right: the container's card disappears. The `nginx` image is still there."
    - do: "Your turn: start a **new** container with the same name, `diary`, from the same image. Then try to read `/diary.txt` in it."
      solution: |
        docker run -d --name diary nginx
        docker exec diary cat /diary.txt
      expect:
        cmd: '^docker (container )?exec\b.*\bdiary\b.*diary\.txt'
        anyExit: true
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' diary 2>/dev/null)" = true ]
          ! docker exec diary test -e /diary.txt
      note: "`No such file or directory`. Same name, same image, but a different container with a new, empty writable layer. The file was deleted together with the old container."
---
In Level 1 you read a sentence that deserves a closer look: *when you remove a container, everything it wrote inside itself is lost.*

For a web server that only shows pages, that is fine. For a database, it would be a disaster: remove the container, lose every customer. This level shows how to keep data safe. First you need to see exactly **where** a container's files live, and **when** they disappear.

## Two places for files

A container's files come from two places:

- The **image**, which is read-only. Every container started from it sees the same files, and none of them can change it.
- A thin **writable layer** (a private storage space that Docker adds on top of the image, one per container). Every file the container creates or changes is stored there.

> **Analogy:** the image is a printed book. The writable layer is a sheet of tracing paper laid over a page. You write your notes on the paper and see notes and print together, but the book stays clean. Throw the paper away and the notes are gone.

## When is the writable layer deleted?

| You run | The writable layer |
| --- | --- |
| `docker stop`, `docker start`, `docker restart` | is **kept**: it is still the same container |
| `docker rm` | is **deleted**, with everything in it |

So data does not disappear when a container *stops*. It disappears when the container is *removed*.

And containers are removed all the time. To move to a newer image, to change a published port or a setting, you remove the old container and run a new one.

> **Key idea:** a container is meant to be replaceable. Anything you want to keep must be stored **outside** its writable layer.

## Looking into the writable layer

```bash
docker diff diary
```

`docker diff` lists what a container has changed compared with its image: `A` marks a file that was added, `C` one that was changed, `D` one that was deleted.

```text
A /diary.txt
C /run
A /run/nginx.pid
…
```

It is a quick way to find out where a program writes its data.

Press **play** on the right to watch a file appear and disappear. Then prove it yourself in the lab below. In the next lesson you meet the place where data can outlive a container: a **volume**.

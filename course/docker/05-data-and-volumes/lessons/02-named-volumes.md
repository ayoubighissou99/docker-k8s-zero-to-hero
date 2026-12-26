---
title: Named volumes
scene:
  title: A volume lives outside the container
  grid: [24, 14]
  boxes:
    - {id: area, label: Managed by Docker, at: [16, 3], size: [8, 8]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: c1, kind: container, label: container 1, at: [7, 0], size: [7, 5], hidden: true}
    - {id: c2, kind: container, label: container 2, at: [7, 9], size: [7, 5], hidden: true}
    - {id: vol, kind: volume, label: notes, sub: volume, at: [17, 5], size: [6, 4], hidden: true}
  links:
    - {from: c1, to: vol, label: /data}
    - {from: c2, to: vol, label: /data}
  steps:
    - say: "`docker volume create notes` asks the engine for a **volume**: a storage area that the engine manages, outside of every container."
      do:
        - send: {from: you, to: vol, label: volume create}
        - show: [vol]
        - pulse: [vol]
    - say: "`docker run -v notes:/data …` starts a container with the volume **mounted** at `/data`: that folder inside the container *is* the volume."
      do:
        - send: {from: you, to: c1, label: run -v}
        - show: [c1]
        - set: {id: c1, state: running}
    - say: "The program writes `/data/todo.txt`. The file goes straight into the volume. It never touches the container's writable layer."
      do:
        - send: {from: c1, to: vol, label: todo.txt, tone: amber}
        - set: {id: vol, sub: todo.txt}
    - say: "`docker rm` deletes the container and its writable layer. The volume is not part of the container, so it **stays**."
      do:
        - send: {from: you, to: c1, label: rm, tone: red}
        - hide: [c1]
        - pulse: [vol]
    - say: "A new container mounts the same volume and finds the file exactly as it was left."
      do:
        - send: {from: you, to: c2, label: run -v}
        - show: [c2]
        - set: {id: c2, state: running}
        - send: {from: vol, to: c2, label: todo.txt, tone: amber}
    - say: "A volume is deleted only when *you* ask for it, with `docker volume rm notes`. The engine refuses as long as a container, even a stopped one, still uses it."
      do:
        - pulse: [vol]
lab:
  intro: "You will create a volume, put a file into it with one container, and read the file with another."
  setup: |
    docker rm -f notebook >/dev/null 2>&1 || true
    docker volume rm notes >/dev/null 2>&1 || true
  steps:
    - do: "Create a volume named `notes`."
      command: docker volume create notes
      expect:
        test: |
          docker volume inspect notes >/dev/null 2>&1
      note: "Docker answers with the name of the new volume. Look at the picture on the right: a **Volumes** section shows `notes`, marked *not in use*."
    - do: "Start a throw-away container with the volume mounted at `/data`, and let it write a file there. `--rm` (Level 2) removes the container as soon as its command has finished."
      command: >-
        docker run --rm -v notes:/data alpine:3.20 sh -c 'echo "buy milk" > /data/todo.txt'
      expect:
        test: |
          [ -s "$(docker volume inspect -f '{{.Mountpoint}}' notes)/todo.txt" ]
      note: "That container no longer exists: `docker ps -a` does not list it, and its writable layer is deleted. The file was never in it."
    - do: "Start a **new** container with the same volume and read the file."
      command: docker run --rm -v notes:/data alpine:3.20 cat /data/todo.txt
      expect:
        cmd: '^docker (container )?run\b.*\bnotes\b.*\bcat\b.*todo\.txt'
      note: "`buy milk`: written by one container, read by another. The data lives in the volume, not in either container."
    - do: "Look at the details of the volume."
      command: docker volume inspect notes
      expect:
        cmd: '^docker volume inspect\b.*\bnotes\b'
      note: "`Mountpoint` is the folder on the lab machine where the engine keeps the volume's files. You never need to go there: a container is the way in. `Driver: local` means that the data is on this machine's own disk."
    - do: "Volumes are protected while they are in use. Start a long-running container that mounts `notes`."
      command: docker run -d --name notebook -v notes:/data nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' notebook 2>/dev/null)" = true ]
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}' notebook | grep -q 'volume:notes:/data '
      note: "In the picture, the container's card now carries the tag `notes → /data`, and the volume's card names `notebook`. Point at one of them and the other lights up."
    - do: "Now try to delete the volume."
      predict:
        question: "A container still uses the volume `notes`. What will Docker do when you try to remove the volume?"
        options:
          - text: "Remove the volume and its data"
          - text: "Refuse, because the volume is in use"
            correct: true
          - text: "Remove the volume and the container that uses it"
      command: docker volume rm notes
      expect:
        cmd: '^docker volume (rm|remove)\b.*\bnotes\b'
        anyExit: true
        test: |
          docker volume inspect notes >/dev/null 2>&1
      note: "`volume is in use`, followed by the ID of the container that uses it. Docker refuses to delete data that a container still depends on. Stopping the container would not be enough: it must be removed."
    - do: "Your turn: delete the volume `notes` for real. Remove what stands in the way first."
      solution: |
        docker rm -f notebook
        docker volume rm notes
      expect:
        test: |
          ! docker volume inspect notes >/dev/null 2>&1
      note: "Only now is `todo.txt` gone. Removing the container did not delete the data. Removing the **volume** did."
---
The writable layer dies with its container. So where can data live that must not die? In a **volume** (a storage area that the Docker engine manages outside of every container).

> **Analogy:** a container is a hotel room. When you check out, the room is cleaned and nothing of yours remains. A volume is a locker at the reception desk: it has a name, it belongs to no room, and what you put into it is still there on your next visit, whichever room you get.

## Create a volume and plug it in

```bash
docker volume create notes
docker run -d --name notebook -v notes:/data nginx
```

The new option is `-v` (short for `--volume`). Read `-v notes:/data` as *"mount the volume `notes` at `/data`"*. To **mount** means to make a piece of storage appear as a folder.

```text
-v notes:/data
   │     └── the path where it appears inside the container
   └──────── the name of the volume
```

Inside the container, `/data` looks like any other folder. But whatever is written there goes into the volume, not into the writable layer.

You gave this volume a name, so it is called a **named volume**. If the name does not exist yet, `docker run` creates the volume for you: typing `docker volume create` first is optional.

## Manage volumes

```bash
docker volume ls              # list all volumes
docker volume inspect notes   # show the details of one volume
docker volume rm notes        # delete it, with all the data in it
```

A volume has its own life, separate from any container:

- `docker rm` on a container **never** deletes a named volume.
- A named volume is deleted only when you delete it yourself, normally with `docker volume rm`. Even then, the engine refuses as long as a container still uses it. A stopped container counts.

> **Key idea:** containers come and go, the volume stays. Remove a container, start a new one with the same `-v`, and the data is back.

## Watch it in the live view

As soon as you run a command in the lab, the panel on the right shows the live state of your lab. It has a **Volumes** section: each volume names the containers that mount it, and each container carries a small tag such as `notes → /data`.

Keep an eye on it during this whole level. It answers the question "where is my data?" at a glance.

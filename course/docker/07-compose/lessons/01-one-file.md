---
title: From long commands to one file
scene:
  title: Four commands by hand, or one file
  grid: [24, 16]
  boxes:
    - {id: proj, label: The application, at: [15, 0], size: [9, 16]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 1.5], size: [5, 3]}
    - {id: file, kind: file, label: compose.yaml, sub: your description, at: [0, 10.5], size: [6.5, 3.5], hidden: true}
    - {id: eng, kind: engine, label: Docker engine, at: [8.5, 6], size: [5, 4]}
    - {id: net, kind: network, label: shop-net, at: [16, 2], size: [7, 2], hidden: true}
    - {id: web, kind: container, label: web, sub: nginx, at: [16, 5], size: [7, 3], hidden: true}
    - {id: cache, kind: container, label: cache, sub: redis, at: [16, 9], size: [7, 3], hidden: true}
    - {id: vol, kind: volume, label: cache-data, at: [16, 13], size: [7, 2], hidden: true}
  links:
    - {from: you, to: eng}
    - {from: file, to: eng, dashed: true}
    - {from: web, to: cache}
  steps:
    - say: "By hand, you give the engine one command per thing: `docker network create`, `docker volume create`, then a long `docker run` for each container. The order matters, and so does every option."
      do:
        - send: {from: you, to: eng, label: network create}
        - show: [net]
        - send: {from: you, to: eng, label: volume create}
        - show: [vol]
        - send: {from: you, to: eng, label: run redis}
        - show: [cache]
        - send: {from: you, to: eng, label: run nginx}
        - show: [web]
    - say: "Cleaning up is the same work backwards. And a teammate who wants this application must repeat every command without a single typing mistake."
      do:
        - pulse: [you]
        - hide: [web, cache, net, vol]
    - say: "With Compose you write the result down once, in `compose.yaml`: two **services** (`web` and `cache`) and a volume. The file says *what* should exist, not *how* to create it."
      do:
        - show: [file]
        - pulse: [file]
    - say: "`docker compose up` reads the file and asks the engine for everything that is missing. First come a private network for the project, and the volume."
      do:
        - send: {from: you, to: file, label: compose up}
        - send: {from: file, to: eng, tone: purple}
        - set: {id: net, label: shop_default}
        - show: [net, vol]
    - say: "Then it starts one container per service, with the image, ports and volumes that the file lists. On the project's network, `web` reaches the other service simply by its name: `cache`."
      do:
        - show: [cache, web]
        - set: {id: cache, state: running}
        - set: {id: web, state: running}
        - send: {from: web, to: cache, label: "cache:6379", tone: green}
    - say: "`docker compose down` removes the containers and the network again. The volume stays, so the data is safe. One file and two short commands replace all the typing."
      do:
        - send: {from: you, to: eng, label: compose down}
        - hide: [web, cache, net]
        - pulse: [vol]
---
At the end of Level 6 you built a small application by hand: a web container and a Redis container on a private network. It took commands like these:

```bash
docker network create shop-net
docker volume create cache-data
docker run -d --name cache --network shop-net -v cache-data:/data redis:7-alpine
docker run -d --name web --network shop-net -p 8090:80 -e SHOP_NAME=Corner nginx:1.27-alpine
```

It works, but it does not survive real life:

- You must remember every option, and type the commands in the right order.
- A teammate who wants the same application needs your notes, and one typing mistake gives them a different result.
- Stopping and removing everything takes four more commands.

## The idea: describe it, do not type it

**Docker Compose** is a tool that reads a description of your whole application from one file, and creates everything in it. You stop saying *how* ("create this, then run that") and write down *what* you want. The file is named **`compose.yaml`**. It is plain text, so you can keep it next to your code and share it.

Here is the same application as a Compose file:

```yaml
services:
  web:
    image: nginx:1.27-alpine
    ports:
      - "8090:80"
    environment:
      SHOP_NAME: Corner
  cache:
    image: redis:7-alpine
    volumes:
      - cache-data:/data

volumes:
  cache-data:
```

A **service** is one part of your application: an image plus the settings to run it. Compose starts a container for each service. Everything that one file describes is called a **project**.

## Reading the file

Each key replaces an option you already know:

| In `docker run` | In `compose.yaml` |
| --- | --- |
| `--name web` | the service name, `web:` |
| `nginx:1.27-alpine` | `image:` |
| `-p 8090:80` | `ports:` |
| `-e SHOP_NAME=Corner` | `environment:` |
| `-v cache-data:/data` | `volumes:` |
| `--network shop-net` | nothing: Compose gives the project its own network |

The format is **YAML** (a way to write structured settings as indented text). Two rules cover most of it:

- **Indentation is meaning.** `image:` is indented under `web:`, so it belongs to `web`. Use two spaces per level, never tabs.
- A line that starts with `- ` is one item of a list. That is how a service gets several ports or volumes.

> **Careful:** always put port mappings in quotes, like `"8090:80"`. Compose's own documentation asks for this, because YAML can read some `number:number` pairs as one number instead of text.

Press **play** on the right to compare the two ways. In the next lesson you run this file.

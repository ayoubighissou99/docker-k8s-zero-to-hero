---
title: Settings from outside
scene:
  title: One image, different settings
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container db, at: [8, 5], size: [16, 9]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: img, kind: image, label: postgres image, sub: the same for everyone, at: [10, 0], size: [10, 3]}
    - {id: env, kind: config, label: Environment, sub: "PATH, HOSTNAME…", at: [9.5, 7.5], size: [6, 5]}
    - {id: app, kind: db, label: postgres, sub: reads its settings, at: [16.5, 7.5], size: [6, 5]}
    - {id: file, kind: file, label: db.env, sub: NAME=value lines, at: [0, 10.5], size: [5, 3], hidden: true}
  links:
    - {from: env, to: app}
  steps:
    - say: "An image is the same for everybody who downloads it. Yet every user needs different settings: a password, a name, a mode."
      do:
        - pulse: [img]
    - say: "The program looks for its settings in the container's **environment**: a list of `NAME=value` pairs. Without the variable `POSTGRES_PASSWORD`, postgres refuses to start."
      do:
        - send: {from: env, to: app, label: no password, tone: red}
        - set: {id: app, state: error, sub: exits with an error}
    - say: "`-e POSTGRES_PASSWORD=…` on `docker run` adds a variable to the environment of the **new** container."
      do:
        - set: {id: ctr, label: Container db (a new one)}
        - set: {id: app, state: pending, sub: reads its settings}
        - send: {from: you, to: env, label: -e POSTGRES_PASSWORD=…}
        - set: {id: env, sub: + POSTGRES_PASSWORD, tone: green}
    - say: "When it starts, the program reads the variable and configures itself. Same image, different behaviour."
      do:
        - send: {from: env, to: app, label: password, tone: green}
        - set: {id: app, state: running, sub: running}
    - say: "Many settings? Write them in a file, one `NAME=value` per line, and hand over the whole file with `--env-file`."
      do:
        - show: [file]
        - send: {from: file, to: env, label: --env-file}
        - pulse: [env]
    - say: "The environment is fixed when a container is created. To change a variable, remove the container and create a new one."
      do:
        - focus: [ctr, env, app]
lab:
  intro: "You will pass a variable to a container, then meet an image that refuses to start without one."
  setup: |
    docker rm -f db shop >/dev/null 2>&1 || true
  steps:
    - do: "Start a throw-away `alpine` container with one extra variable, and let it run `env`, the command that prints all environment variables."
      command: docker run --rm -e GREETING=hello alpine env
      expect:
        cmd: '^docker (container )?run\b.*\s(-e|--env)[ =]?GREETING=hello\b.*\balpine\b.*\benv$'
      note: "`GREETING=hello` is in the list, next to variables that Docker and the image set by themselves (`PATH`, `HOSTNAME`, `HOME`)."
    - do: "Start a PostgreSQL database server. `postgres:16-alpine` is version 16 of that image, in a small variant (Level 3 explains what follows the colon). The first start downloads about 110 MB, so give it a moment."
      command: docker run -d --name db postgres:16-alpine
      wait: 20
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' db 2>/dev/null)" = exited ]
      note: "Docker printed a container ID, but look at the picture on the right (or run `docker ps -a`): `db` has already stopped, with the status `Exited (1)`. Something went wrong inside."
    - do: "A container that stops unexpectedly: read its logs."
      command: docker logs db
      expect:
        cmd: '^docker (container )?logs\b.*\bdb\b'
      note: "The image says exactly what it needs: `You must specify POSTGRES_PASSWORD to a non-empty value`. The program inside looked for that environment variable and did not find it."
    - do: "The environment of an existing container cannot be changed, so remove this one."
      command: docker rm db
      expect:
        test: |
          ! docker inspect db >/dev/null 2>&1
    - do: "Create the container again, this time with the variable the image asked for."
      command: docker run -d --name db -e POSTGRES_PASSWORD=lab-secret postgres:16-alpine
      wait: 20
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' db 2>/dev/null)" = true ]
          docker inspect -f '{{json .Config.Env}}' db | grep -q '"POSTGRES_PASSWORD=lab-secret"'
      note: "Same image, one variable more, and now it stays up."
    - do: "Print the environment as the running database sees it."
      command: docker exec db env
      expect:
        cmd: '^docker (container )?exec\b.*\bdb\b.*\b(env|printenv)$'
      note: "`POSTGRES_PASSWORD=lab-secret` is there, in plain text. The other variables, such as `PG_VERSION`, were set by the people who made the image."
    - do: "Your turn: create this file with the button below. Then start a container named `shop` from the `nginx` image, in the background, that receives **all** the variables in the file. Check your work with `docker exec shop env`."
      file:
        path: shop.env
        content: |
          # Settings for the shop
          SHOP_NAME=Corner Shop
          SHOP_COLOR=green
      solution: |
        printf '# Settings for the shop\nSHOP_NAME=Corner Shop\nSHOP_COLOR=green\n' > ~/shop.env
        docker run -d --name shop --env-file ~/shop.env nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' shop 2>/dev/null)" = true ]
          docker inspect -f '{{json .Config.Env}}' shop | grep -q '"SHOP_NAME=Corner Shop"'
          docker inspect -f '{{json .Config.Env}}' shop | grep -q '"SHOP_COLOR=green"'
      note: "Both variables arrived, and the comment line was ignored. nginx does nothing with these two names: a variable only has an effect if the program inside reads it."
---
An image is the same for everybody. Yet the people who use it need different settings: one password for you, another for me; test mode today, production mode tomorrow. Building a separate image for every setting would defeat the whole idea of images. The settings must come from **outside**.

## Environment variables

An **environment variable** is a named value, such as `LANG=en_US`, that the operating system hands to a program when it starts. Every program receives a list of them, called its **environment**, and may read it to decide how to behave. Most images are built to be configured this way.

> **Analogy:** the image is a new phone, identical for every buyer. Environment variables are the answers you give on first start: your language, your name, your password.

## Setting them: `-e`

```bash
docker run --rm -e GREETING=hello alpine env
```

```text
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
HOSTNAME=9565e2a5f937
GREETING=hello
HOME=/root
```

`-e NAME=value` (long form `--env`) adds one variable to the new container. Repeat `-e` for more: `-e MODE=test -e COLOR=blue`. The command `env` prints the whole environment.

Which names matter? That depends on the program inside. The makers of an image list the variables it understands on its Docker Hub page. Some variables are required: the `postgres` database image refuses to start without `POSTGRES_PASSWORD`, as you will see in the lab.

## Many variables: `--env-file`

Long lists are easier to keep in a file, one `NAME=value` per line:

```text
# Settings for the shop
SHOP_NAME=Corner Shop
SHOP_COLOR=green
```

```bash
docker run -d --name shop --env-file shop.env nginx
```

Lines that start with `#` are comments. Write every other line exactly as `NAME=value`: no spaces around the `=`, and no quotation marks, because Docker would keep them as part of the value.

## Checking them

`docker exec` gives its command the variables the container was created with, so this shows what the main program received:

```bash
docker exec shop env
```

> **Careful:** the environment is fixed when the container is created. `docker start` brings a container back with the **same** variables. To change one, remove the container and create it again.

> **Warning:** anyone who can run `docker exec` or `docker inspect` on your containers can read these values. That is fine for learning. Level 8 shows safer ways to handle real passwords.

Press **play** on the right, then configure your first containers in the lab below.

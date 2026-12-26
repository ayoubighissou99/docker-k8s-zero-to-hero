---
title: "Settings: .env, variables and env_file"
scene:
  title: Where a value in the Compose file comes from
  grid: [24, 16]
  boxes:
    - {id: proj, label: "Project: portal", at: [15, 0], size: [9, 16]}
  nodes:
    - {id: sh, kind: terminal, label: Your shell, sub: WEB_PORT=8094, at: [0, 0.5], size: [6.5, 3], hidden: true}
    - {id: envf, kind: config, label: .env, sub: WEB_PORT=8093, at: [0, 5.5], size: [6.5, 3], hidden: true}
    - {id: file, kind: file, label: compose.yaml, sub: "${WEB_PORT:-8092}", at: [0, 10.5], size: [6.5, 3.5]}
    - {id: cmp, kind: process, label: Compose, sub: fills in values, at: [8.5, 6], size: [5, 4]}
    - {id: web, kind: container, label: web, sub: port ?, at: [16, 3], size: [7, 3], hidden: true}
    - {id: appenv, kind: config, label: app.env, sub: APP_COLOR=blue, at: [16, 11], size: [7, 3], hidden: true}
  links:
    - {from: file, to: cmp}
    - {from: envf, to: cmp, dashed: true}
    - {from: sh, to: cmp, dashed: true}
    - {from: cmp, to: web}
    - {from: appenv, to: web, label: env_file}
  steps:
    - say: "The Compose file holds a placeholder instead of a fixed port: `${WEB_PORT:-8092}`. Before it does anything else, Compose replaces every placeholder with a value."
      do:
        - pulse: [file]
        - send: {from: file, to: cmp, label: "${WEB_PORT}"}
    - say: "If Compose finds no value anywhere, it uses the default written after `:-`. The web service is published on port 8092."
      do:
        - show: [web]
        - set: {id: web, sub: port 8092, state: running}
    - say: "A file named `.env`, next to `compose.yaml`, supplies values. `WEB_PORT=8093` beats the default."
      do:
        - show: [envf]
        - send: {from: envf, to: cmp, label: "8093", tone: teal}
        - set: {id: web, sub: port 8093}
    - say: "A variable set in your shell beats the `.env` file: `WEB_PORT=8094 docker compose up -d`."
      do:
        - show: [sh]
        - send: {from: sh, to: cmp, label: "8094", tone: purple}
        - set: {id: web, sub: port 8094}
    - say: "`docker compose config` prints the file after all replacements, without starting anything. Use it to check your work."
      do:
        - pulse: [cmp]
    - say: "None of these values enters the container. Variables *inside* a container come from the service's `environment:` and `env_file:` keys, here from the file `app.env`."
      do:
        - show: [appenv]
        - send: {from: appenv, to: web, label: APP_COLOR=blue, tone: green}
        - pulse: [web]
lab:
  intro: "One web service whose port, image version and settings come from outside the Compose file."
  setup: |
    docker compose -p portal down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf ~/portal
  steps:
    - do: "Start with the settings that are meant for the **container**. Create this file (the button is enough, there is nothing to type)."
      file:
        path: portal/app.env
        content: |
          APP_COLOR=blue
          APP_LANGUAGE=en
      solution: |
        mkdir -p ~/portal
        cat > ~/portal/app.env <<'EOF'
        APP_COLOR=blue
        APP_LANGUAGE=en
        EOF
      expect:
        test: |
          grep -q '^APP_COLOR=blue' ~/portal/app.env
    - do: "Now the Compose file. It has three placeholders, each with a default after `:-`. Create it, then ask Compose to print the file **as it understands it**. Nothing is started."
      file:
        path: portal/compose.yaml
        content: |
          services:
            web:
              image: nginx:${NGINX_TAG:-1.27-alpine}
              ports:
                - "${WEB_PORT:-8092}:80"
              environment:
                APP_MODE: ${APP_MODE:-development}
              env_file:
                - app.env
      command: cd ~/portal && docker compose config
      solution: |
        mkdir -p ~/portal
        cat > ~/portal/compose.yaml <<'EOF'
        services:
          web:
            image: nginx:${NGINX_TAG:-1.27-alpine}
            ports:
              - "${WEB_PORT:-8092}:80"
            environment:
              APP_MODE: ${APP_MODE:-development}
            env_file:
              - app.env
        EOF
        cd ~/portal && docker compose config
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bconfig\b'
        test: |
          grep -q 'WEB_PORT:-8092' ~/portal/compose.yaml
      note: "No placeholder is left. With no value set anywhere, Compose used the defaults: image `nginx:1.27-alpine`, published port `8092`, `APP_MODE: development`. The two variables from `app.env` are listed under `environment` too."
    - do: "Give Compose other values in a `.env` file next to `compose.yaml`, and print the result again."
      file:
        path: portal/.env
        content: |
          WEB_PORT=8093
          NGINX_TAG=1.28-alpine
      command: cd ~/portal && docker compose config
      solution: |
        mkdir -p ~/portal
        cat > ~/portal/.env <<'EOF'
        WEB_PORT=8093
        NGINX_TAG=1.28-alpine
        EOF
        cd ~/portal && docker compose config
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bconfig\b'
        test: |
          grep -q '^WEB_PORT=8093' ~/portal/.env
      note: "Same Compose file, different result: image `nginx:1.28-alpine`, published port `8093`. `APP_MODE` is still `development`, because `.env` says nothing about it."
    - do: "Start the project."
      command: cd ~/portal && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' portal-web-1 2>/dev/null)" = 8093 ]
          [ "$(docker inspect -f '{{.Config.Image}}' portal-web-1 2>/dev/null)" = nginx:1.28-alpine ]
    - do: "Look at the environment variables **inside** the container."
      command: cd ~/portal && docker compose exec web env
      expect:
        cmd: '^(cd \S+ ?&& ?)?docker[ -]compose\b.*\bexec\b.*\bweb\b.*\benv\b'
      note: "`APP_COLOR` and `APP_LANGUAGE` came through `env_file`, `APP_MODE` through `environment`. But there is no `WEB_PORT` and no `NGINX_TAG`: the `.env` file is read by Compose, not by your containers."
    - do: "A variable in your shell beats the `.env` file. Set one for a single command by writing it in front."
      command: cd ~/portal && WEB_PORT=8094 docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' portal-web-1 2>/dev/null)" = 8094 ]
      note: "Compose recreated `web` on port 8094. The value lasted for that one command only: the next plain `docker compose up -d` goes back to the 8093 of `.env`."
    - do: "Your turn: make the container run with `APP_MODE=production`, for good, **without editing `compose.yaml`**. Then apply the change."
      solution: |
        echo 'APP_MODE=production' >> ~/portal/.env
        cd ~/portal && docker compose up -d
      expect:
        test: |
          grep -q '^APP_MODE=production' ~/portal/.env
          docker inspect -f '{{json .Config.Env}}' portal-web-1 | grep -q '"APP_MODE=production"'
      note: "The value travelled twice: from `.env` into the placeholder `${APP_MODE:-development}` of the Compose file, and from the `environment:` key into the container. Clean up when you are done: `cd ~/portal && docker compose down`."
---
The same application usually runs in several places: on your laptop, on a test server, in production. The services are the same everywhere, but a few values differ: a port, an image version, a password. A copy of the Compose file for each place would bring back the old problem of notes that drift apart. It is better to keep one file, and move the values that change out of it.

## Placeholders in the Compose file

```yaml
services:
  web:
    image: nginx:${NGINX_TAG:-1.27-alpine}
    ports:
      - "${WEB_PORT:-8092}:80"
```

`${WEB_PORT}` is a placeholder. Before Compose does anything else, it replaces every placeholder with a value. This is called **substitution**. Compose looks for the value in two places, in this order:

1. the environment of your shell, for example `WEB_PORT=8094 docker compose up -d`;
2. a file named **`.env`** in the folder of the project.

`${WEB_PORT:-8092}` adds a **default**: if no value is found, use `8092`. Without a default, a missing variable becomes empty text and Compose prints a warning.

A `.env` file is a plain list of `NAME=value` lines:

```text
WEB_PORT=8093
NGINX_TAG=1.28-alpine
```

## Check the result: `docker compose config`

```bash
docker compose config
```

This prints the Compose file as Compose understands it, with every placeholder filled in. It starts nothing, so it is the safe way to check a file before `up`. It also reports mistakes in the YAML.

## Variables for the containers

`.env` only fills placeholders in the **Compose file**. It puts nothing into your **containers**. A service gets its environment variables from two keys:

```yaml
    environment:
      APP_MODE: production      # one variable, like -e
    env_file:
      - app.env                 # a whole file of NAME=value lines, like --env-file
```

| File | Who reads it | What for |
| --- | --- | --- |
| `.env` | Compose | Fill the `${…}` placeholders in `compose.yaml` |
| a file listed under `env_file:` | The container | Become environment variables of the service |

You can combine the two ideas: `APP_MODE: ${APP_MODE:-development}` under `environment:` takes a value from `.env` and hands it to the container.

> **Careful:** `.env` files often end up holding passwords. Do not share them, and do not put them in a Git repository. Level 8 shows safer ways to handle secrets.

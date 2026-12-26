---
title: Keep secrets out of images
scene:
  title: Two ways to hand a token to a build
  grid: [24, 14]
  boxes:
    - {id: img, label: The image, at: [15, 0.5], size: [9, 9]}
  nodes:
    - {id: tok, kind: key, label: token.txt, sub: the secret, at: [0, 5], size: [5, 4]}
    - {id: bld, kind: engine, label: docker build, at: [7, 5], size: [6, 4]}
    - {id: l1, kind: layer, label: FROM alpine, at: [16, 2], size: [7, 2.5]}
    - {id: l2, kind: layer, label: RUN download, sub: one build step, at: [16, 5.5], size: [7, 3]}
    - {id: reg, kind: registry, label: Registry, sub: anyone who pulls, at: [16, 10.5], size: [7, 3]}
  links:
    - {from: tok, to: bld}
    - {from: bld, to: l2}
    - {from: l2, to: reg}
  steps:
    - say: "A build step needs a token, for example to download a private package. The easy way is a build argument: `--build-arg TOKEN=…`."
      do:
        - send: {from: tok, to: bld, label: --build-arg, tone: amber}
    - say: "The builder writes every step into the image's history, together with the build arguments that the step used. The token is now part of the image."
      do:
        - send: {from: bld, to: l2, tone: red}
        - set: {id: l2, sub: TOKEN=tok-4f9a…, tone: red}
    - say: "You push the image. Everybody who can pull it can run `docker history --no-trunc` and read the token."
      do:
        - send: {from: l2, to: reg, label: push, tone: red}
        - set: {id: reg, tone: red}
    - say: "A **build secret** travels another way. `--secret id=token,src=token.txt` hands the file to the builder, not to the image."
      do:
        - set: {id: l2, sub: one build step, tone: blue}
        - set: {id: reg, tone: blue}
        - send: {from: tok, to: bld, label: --secret, tone: green}
    - say: "`RUN --mount=type=secret,id=token` shows it to one step as the file `/run/secrets/token`, only while that step runs. Nothing is written into the layer or the history."
      do:
        - send: {from: bld, to: l2, tone: green}
        - set: {id: l2, sub: nothing recorded, tone: green}
    - say: "The pushed image does its job and gives nothing away."
      do:
        - send: {from: l2, to: reg, label: push, tone: green}
        - set: {id: reg, tone: green}
lab:
  intro: "You will leak a token into an image on purpose, find it again, and then build the same image without the leak."
  setup: |
    docker rm -f reader >/dev/null 2>&1 || true
  steps:
    - do: "Make a folder for this lab and put a pretend API token into a file."
      command: mkdir -p ~/vault && echo tok-4f9a2c7e > ~/vault/token.txt
      expect:
        test: |
          grep -qx 'tok-4f9a2c7e' ~/vault/token.txt
    - do: "This Dockerfile takes the token as a build argument (`ARG`, Level 4) and uses it in a `RUN` step that stands in for a private download. Create it, then build. `$(cat ~/vault/token.txt)` is replaced by the content of the file."
      file:
        path: vault/Dockerfile
        content: |
          FROM alpine:3.20
          ARG TOKEN
          # A pretend download that needs the token
          RUN test -n "$TOKEN" && echo "private package" > /package.txt
      command: docker build -t vault:leaky --build-arg TOKEN=$(cat ~/vault/token.txt) ~/vault
      solution: |
        mkdir -p ~/vault
        [ -f ~/vault/token.txt ] || echo tok-4f9a2c7e > ~/vault/token.txt
        cat > ~/vault/Dockerfile <<'EOF'
        FROM alpine:3.20
        ARG TOKEN
        # A pretend download that needs the token
        RUN test -n "$TOKEN" && echo "private package" > /package.txt
        EOF
        docker build -t vault:leaky --build-arg TOKEN=$(cat ~/vault/token.txt) ~/vault
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bvault:leaky\b'
        test: |
          docker history --no-trunc vault:leaky 2>/dev/null | grep -q 'tok-4f9a2c7e'
      note: "The build worked, and the token is not in any file of the image. But the builder printed a warning, `SecretsUsedInArgOrEnv`: it guessed from the name `TOKEN` what you are about to see."
    - do: "Now play someone who pulled this image. Print the instructions it was built from. `--no-trunc` shows the lines in full; `--format '{{.CreatedBy}}'` keeps only the instruction of each layer."
      command: docker history --no-trunc --format '{{.CreatedBy}}' vault:leaky
      expect:
        cmd: '^docker (image )?history\b.*\bvault:leaky\b'
      note: "Look at the lines `RUN |1 TOKEN=tok-4f9a2c7e …` and `ARG TOKEN=tok-4f9a2c7e`: the token, readable by everyone who has the image. The builder records the build arguments that a step used."
    - do: "The safe version has no `ARG`. The `RUN` step asks for a **secret mount** and reads the token from the file `/run/secrets/token`. Replace the Dockerfile and build with `--secret`: `id` is the name of the secret, `src` the file it comes from."
      file:
        path: vault/Dockerfile
        content: |
          FROM alpine:3.20
          # The token is mounted only while this RUN step executes
          RUN --mount=type=secret,id=token test -s /run/secrets/token && echo "private package" > /package.txt
      command: docker build -t vault:safe --secret id=token,src=$HOME/vault/token.txt ~/vault
      solution: |
        cat > ~/vault/Dockerfile <<'EOF'
        FROM alpine:3.20
        # The token is mounted only while this RUN step executes
        RUN --mount=type=secret,id=token test -s /run/secrets/token && echo "private package" > /package.txt
        EOF
        docker build -t vault:safe --secret id=token,src=$HOME/vault/token.txt ~/vault
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bvault:safe\b'
        test: |
          docker run --rm vault:safe cat /package.txt | grep -q 'private package'
          ! docker history --no-trunc vault:safe | grep -q 'tok-4f9a2c7e'
      note: "`test -s` succeeds only if the file exists and is not empty, so the step really did see the token. `$HOME` is your home folder, written this way because `~` is not replaced in the middle of a word."
    - do: "Look at the history of the safe image."
      command: docker history --no-trunc --format '{{.CreatedBy}}' vault:safe
      expect:
        cmd: '^docker (image )?history\b.*\bvault:safe\b'
      note: "The `RUN` line shows the path `/run/secrets/token`, but the token itself appears nowhere. It was lent to one build step and never stored. Even the folder `/run/secrets` is absent from the finished image."
    - do: "Your turn, for a secret at **run time**. Start a container named `reader` from `alpine:3.20` that runs `sleep 3600` in the background and can read the token as the file `/run/secrets/token`. Mount `~/vault/token.txt` there, read-only. Do not use `-e`."
      solution: |
        docker rm -f reader >/dev/null 2>&1 || true
        docker run -d --name reader -v ~/vault/token.txt:/run/secrets/token:ro alpine:3.20 sleep 3600
      expect:
        test: |
          [ "$(docker exec reader cat /run/secrets/token 2>/dev/null)" = tok-4f9a2c7e ]
          [ "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/run/secrets/token"}}{{.RW}}{{end}}{{end}}' reader)" = false ]
          ! docker inspect -f '{{json .Config.Env}}' reader | grep -q 'tok-4f9a2c7e'
      note: "`docker exec reader cat /run/secrets/token` prints the token, but `docker inspect reader` does not contain it anywhere. With `-e TOKEN=…` it would be in the `Env` list for everyone who can inspect the container."
---
A **secret** is anything that gives access: a password, an API token, a private key. Sooner or later a build needs one, for example to download a private package. The danger: an image travels to registries, laptops and servers, and everyone who can pull it can read **everything** in it.

## Three ways to leak a secret into an image

```dockerfile
# 1. stored in the image's settings
ENV API_TOKEN=tok-4f9a2c7e

# 2. the value given with --build-arg is recorded next to the step
ARG API_TOKEN
RUN ./download.sh "$API_TOKEN"

# 3. one layer adds the key, a later layer only hides it
COPY id_rsa /root/.ssh/id_rsa
RUN ./download.sh && rm /root/.ssh/id_rsa
```

`docker history --no-trunc` (Level 3) prints the first two for anybody. The third is no better: layers are only ever added, so the key is still inside the `COPY` layer, and `docker save` hands it over.

> **Key idea:** what was in a layer once is in the image forever. Deleting it in a later step does not remove it.

## Build secrets

BuildKit, the builder behind `docker build`, can lend a secret to **one** `RUN` step without storing it:

```dockerfile
RUN --mount=type=secret,id=token ./download.sh "$(cat /run/secrets/token)"
```

```bash
docker build --secret id=token,src=token.txt -t app .
```

`--secret` hands the file to the build under the name `token`. `--mount=type=secret,id=token` makes it appear as the file `/run/secrets/token`, only while that one command runs. Neither the layer nor the history contains it.

Also keep secret files out of the build context with `.dockerignore` (Level 4), so that a `COPY . .` cannot pick them up.

## Secrets at run time

A secret that the *running* app needs, such as a database password, does not belong in the image either. Pass it when the container starts.

| Way | Good | Bad |
| --- | --- | --- |
| `-e DB_PASSWORD=…` | Simple, every app can read it | Shown by `docker inspect`, copied to every child process, easily printed into logs |
| A file, mounted read-only | Not in `docker inspect`; only who may open the file can read it | The app must know how to read a file |

```bash
docker run -d -v "$PWD"/db_password.txt:/run/secrets/db_password:ro …
```

Many official images accept both. `postgres`, for example, reads the password from `POSTGRES_PASSWORD`, or from the file named in `POSTGRES_PASSWORD_FILE`.

Press **play** to compare the two ways a token can travel, then leak one yourself.

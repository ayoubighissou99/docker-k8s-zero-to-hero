---
title: "Least privilege: not root, read-only, no extras"
scene:
  title: Taking rights away, one option at a time
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container, at: [7, 0.5], size: [17, 13]}
  nodes:
    - {id: att, kind: user, label: Attacker, at: [0, 5], size: [5, 4]}
    - {id: app, kind: app, label: app, sub: runs as root, at: [9, 2], size: [6, 3.5]}
    - {id: fs, kind: folder, label: filesystem, sub: writable, at: [17, 2], size: [6, 3.5]}
    - {id: caps, kind: key, label: capabilities, sub: 14 of about 40, at: [9, 8], size: [6, 3.5]}
    - {id: tmp, kind: folder, label: /tmp, sub: tmpfs in memory, at: [17, 8], size: [6, 3.5], hidden: true}
  links:
    - {from: att, to: app}
  steps:
    - say: "By default the app in a container runs as **root**, on a writable filesystem, with 14 special permissions of the kernel called *capabilities*."
      do:
        - pulse: [app]
    - say: "Imagine a bug in the app lets an attacker run commands. As root, they can change every file in the container and use every one of those capabilities."
      do:
        - send: {from: att, to: app, label: commands, tone: red}
        - set: {id: app, state: error}
        - pulse: [fs, caps]
    - say: "`USER app` in the Dockerfile, or `--user` at run time: the app is an ordinary user. The system files of the container are no longer writable for it."
      do:
        - set: {id: app, sub: runs as app, tone: green, state: running}
    - say: "`--read-only`: the container's filesystem refuses every write. `--tmpfs /tmp` adds a small folder in memory for temporary files."
      do:
        - set: {id: fs, sub: read-only, tone: green}
        - show: [tmp]
    - say: "`--cap-drop ALL`: no capabilities at all. If the app really needs one, give back just that one with `--cap-add`."
      do:
        - set: {id: caps, sub: none, tone: green}
    - say: "`--security-opt no-new-privileges`: no program can gain rights later. If the attacker gets in now, they land in a small, bare room."
      do:
        - send: {from: att, to: app, label: commands, tone: slate}
        - focus: [att, app]
lab:
  intro: "You will build an image that does not run as root, then start it with fewer and fewer rights."
  setup: |
    docker rm -f locked >/dev/null 2>&1 || true
  steps:
    - do: "Ask a plain `alpine` container who it is. `id` prints the user and groups of the program that runs it."
      command: docker run --rm alpine:3.20 id
      expect:
        cmd: '^docker (container )?run\b.*\balpine(:3\.20)?\b.*\bid$'
      note: "`uid=0(root)`: unless the image says otherwise, the main program of a container is root."
    - do: "Here is a pretend app. It says who it is, lists its own files, and writes one small file to `/tmp`, as many real apps do. Create it."
      file:
        path: safe/app.sh
        content: |
          #!/bin/sh
          # A pretend app: it says who it is, lists its files, then writes a small file.
          echo "I run as: $(id)"
          ls -l /app
          date > /tmp/started || exit 1
          echo "wrote /tmp/started"
      solution: |
        mkdir -p ~/safe
        cat > ~/safe/app.sh <<'EOF'
        #!/bin/sh
        # A pretend app: it says who it is, lists its files, then writes a small file.
        echo "I run as: $(id)"
        ls -l /app
        date > /tmp/started || exit 1
        echo "wrote /tmp/started"
        EOF
      expect:
        test: |
          grep -q 'I run as' ~/safe/app.sh
    - do: "The Dockerfile creates an ordinary user named `app`, gives it the copied file with `--chown`, and switches to it with `USER`. Create it, then build the image."
      file:
        path: safe/Dockerfile
        content: |
          FROM alpine:3.20
          RUN adduser -D -u 10001 app
          WORKDIR /app
          COPY --chown=app:app app.sh .
          USER app
          CMD ["sh", "app.sh"]
      command: docker build -t safe ~/safe
      solution: |
        mkdir -p ~/safe
        cat > ~/safe/Dockerfile <<'EOF'
        FROM alpine:3.20
        RUN adduser -D -u 10001 app
        WORKDIR /app
        COPY --chown=app:app app.sh .
        USER app
        CMD ["sh", "app.sh"]
        EOF
        docker build -t safe ~/safe
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bsafe\b'
        test: |
          [ "$(docker image inspect -f '{{.Config.User}}' safe 2>/dev/null)" = app ]
    - do: "Run the app once."
      command: docker run --rm safe
      expect:
        cmd: '^docker (container )?run\b.*\bsafe(:latest)?$'
      note: "`uid=10001(app)`: an ordinary user, not root. The listing shows that `app.sh` belongs to `app`: that is the work of `--chown`. Without it the file would belong to root."
    - do: "`--user` overrides the user chosen by the image. Give a user ID and a group ID that exist nowhere in the image."
      command: docker run --rm --user 1234:1234 safe
      expect:
        cmd: '^docker (container )?run\b.*(--user|-u)[ =]1234(:1234)?\b.*\bsafe(:latest)?$'
      note: "`uid=1234 gid=1234`, without a name, and the app still works. For the kernel a user is only a number. Some platforms start every container with a number of their own choosing, so an image should not depend on one particular user."
    - do: "Now make the container's filesystem read-only."
      predict:
        question: "This app writes a small file under `/tmp` when it starts. What happens when you run it with `--read-only`?"
        options:
          - text: "It works: `/tmp` is always writable"
          - text: "It fails: `/tmp` is read-only too"
            correct: true
      command: docker run --rm --read-only safe
      expect:
        cmd: '^docker (container )?run\b.*--read-only\b.*\bsafe(:latest)?$'
        anyExit: true
      note: "`can't create /tmp/started: Read-only file system`, and the app gave up. A read-only filesystem is safe, but the app needs somewhere to put its temporary file."
    - do: "Your turn. Run the app so that it **succeeds** while fully locked down: read-only filesystem, a tmpfs at `/tmp`, all capabilities dropped, and no new privileges. Name the container `locked` and do not use `--rm`, so that the lab can look at it afterwards."
      solution: |
        docker rm -f locked >/dev/null 2>&1 || true
        docker run --name locked --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges safe
      expect:
        test: |
          [ "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' locked 2>/dev/null)" = true ]
          docker inspect -f '{{json .HostConfig.CapDrop}}' locked | grep -qi 'all'
          docker inspect -f '{{json .HostConfig.SecurityOpt}}' locked | grep -q 'no-new-privileges'
          docker logs locked 2>&1 | grep -q 'wrote /tmp/started'
      note: "Not root, nothing to write to except a scrap of memory, no capabilities, no way up. The app did not notice: it never needed any of those rights. That is least privilege."
---
Run `docker run --rm alpine:3.20 id` and the answer starts with `uid=0(root)`. By default, the program in a container is **root**, the all-powerful user of Linux. The container's fence holds it in. But if a bug in the app lets an attacker take control, the attacker is root inside that fence, with every tool in the image at hand. And if a second bug ever lets them through the fence, they are root on the host too.

The rule that limits the damage is called **least privilege**: give a program only the rights it needs for its job.

## 1. Not root

```dockerfile
FROM alpine:3.20
RUN adduser -D -u 10001 app
WORKDIR /app
COPY --chown=app:app app.sh .
USER app
CMD ["sh", "app.sh"]
```

- `adduser -D -u 10001 app` creates an ordinary user named `app` with the user ID 10001 (`-D`: without a password).
- `USER app` makes the instructions after it, and the container's main program, run as that user.
- `COPY` creates files that belong to root. `--chown=app:app` hands them to the user and group `app`. Use it for files the app must be able to change.

At run time, `--user 1234:1234` (user ID, then group ID) overrides the image's choice.

## 2. A read-only filesystem

`--read-only` makes the container's own filesystem read-only: nobody can change the app or place new programs next to it. Most apps need somewhere for temporary files, so add `--tmpfs /tmp`, a folder that lives in memory (Level 5). Volumes stay writable.

## 3. No capabilities

Linux splits root's power into about 40 **capabilities**. `CHOWN` may change the owner of any file, `NET_BIND_SERVICE` may listen on ports below 1024, and so on. Docker gives a container 14 of them. Most apps need none:

```bash
docker run --rm --cap-drop ALL alpine:3.20 chown nobody /tmp
```

```text
chown: /tmp: Operation not permitted
```

Still root, but powerless. If an app needs one capability, add only that one: `--cap-add NET_BIND_SERVICE`.

## 4. No new privileges

Some programs are marked to run with the rights of their owner. That is how `su` and `sudo` turn an ordinary user into root. `--security-opt no-new-privileges` switches this off: a process can never get more rights than it started with.

| Option | Takes away |
| --- | --- |
| `USER` or `--user` | root's rights over files and processes |
| `--read-only` | writing to the container's filesystem |
| `--cap-drop ALL` | the special powers of root |
| `--security-opt no-new-privileges` | every way of gaining rights later |

> **Warning:** `--privileged` does the opposite of all this: every capability, and full access to the host's devices. Your lab is started with it, because it runs a Docker engine inside a container. An ordinary app never needs it.

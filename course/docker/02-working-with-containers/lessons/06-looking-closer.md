---
title: Look closer at a container
scene:
  title: Five questions, five commands
  grid: [24, 14]
  boxes:
    - {id: ctr, label: Container site, at: [8, 0], size: [16, 14]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: out, kind: file, label: Output, sub: what it printed, at: [9.5, 1.5], size: [6, 3.5]}
    - {id: procs, kind: process, label: Processes, sub: nginx, at: [16.5, 1.5], size: [6, 3.5]}
    - {id: res, kind: cpu, label: "CPU, memory", at: [9.5, 5.5], size: [6, 3.5]}
    - {id: cfg, kind: config, label: Settings, sub: "state, ports…", at: [16.5, 5.5], size: [6, 3.5]}
    - {id: files, kind: folder, label: Files, at: [13, 9.5], size: [6, 3.5]}
  steps:
    - say: "A running container is a closed box. Docker gives you one window for each kind of question."
      do:
        - focus: [ctr, out, procs, res, cfg, files]
    - say: "*What did it say?* `docker logs --tail 5 site` shows the last 5 lines it printed. Add `-f` to keep following new lines."
      do:
        - send: {from: you, to: out, label: logs --tail 5}
        - pulse: [out]
        - send: {from: out, to: you, label: GET / 200, tone: green}
    - say: "*What is running in it?* `docker top site` lists the processes inside the container."
      do:
        - send: {from: you, to: procs, label: top}
        - pulse: [procs]
        - send: {from: procs, to: you, label: nginx master + workers, tone: green}
    - say: "*How hard is it working?* `docker stats` shows live CPU, memory and network use."
      do:
        - send: {from: you, to: res, label: stats}
        - pulse: [res]
        - send: {from: res, to: you, label: 0.1% · 6 MiB, tone: green}
    - say: "*How is it set up?* `docker inspect site` prints everything the engine knows about it. `--format` picks out a single value."
      do:
        - send: {from: you, to: cfg, label: inspect --format}
        - pulse: [cfg]
        - send: {from: cfg, to: you, label: running, tone: green}
    - say: "*Can I get a file in or out?* `docker cp` copies files between your machine and the container, in either direction."
      do:
        - send: {from: you, to: files, label: cp page.html, tone: purple}
        - pulse: [files]
        - send: {from: files, to: you, label: cp nginx.conf, tone: purple}
lab:
  intro: "You will examine the web server `site` from the publishing lesson. If it is missing, the lab starts it for you on port 8080."
  setup: |
    rm -f ~/hello.html ~/nginx.conf
    docker run -d --name site -p 8080:80 nginx >/dev/null 2>&1 || docker start site >/dev/null 2>&1 || true
    for i in 1 2 3 4 5; do curl -s -o /dev/null --retry 5 --retry-connrefused --retry-delay 1 http://localhost:8080/; done
  steps:
    - do: "List the processes that run inside `site`."
      command: docker top site
      expect:
        cmd: '^docker (container )?top\b.*\bsite\b'
      note: "One `nginx: master process` and a few `nginx: worker process` lines: the main program and its helpers. This works even though the `nginx` image has no `ps` command inside."
    - do: "Show how much CPU and memory `site` uses. `--no-stream` prints one measurement and returns. Without it, the table refreshes until you press Ctrl+C."
      command: docker stats --no-stream site
      expect:
        cmd: '^docker (container )?stats\b'
      note: "`MEM USAGE` is a few megabytes and `CPU %` is close to zero: an idle web server costs almost nothing."
    - do: "Show the last 3 lines that `site` printed and keep following (`-f`). While it follows, open the **Preview** tab on port 8080 (press **Open** to load the page again): every visit prints a new line. Press **Ctrl+C** to stop following."
      command: docker logs -f --tail 3 site
      solution: |
        # Type the command above yourself and stop it with Ctrl+C.
        # The automatic test of this course stops it after 3 seconds:
        timeout 3 docker logs -f --tail 3 site || true
      expect:
        cmd: '^docker (container )?logs\b(?=.*\s(-f|--follow)\b)(?=.*\s(-n|--tail)[ =]?\d+\b).*\bsite\b'
        anyExit: true
      note: "nginx prints one line per request: who asked, when, for which page, and the result (`200` means OK). Ctrl+C only stops the watching. The container keeps running."
    - do: "Print everything the engine knows about `site`."
      command: docker inspect site
      expect:
        cmd: '^docker (container )?inspect\b.*\bsite\b'
      note: "More than 200 lines. Scroll up and find the sections `State`, `Config` and `NetworkSettings`. Nobody reads all of this: you search it, or you ask for one value."
    - do: "Ask for exactly two values: the status of the container and the moment it started."
      command: "docker inspect --format '{{.State.Status}} since {{.State.StartedAt}}' site"
      expect:
        cmd: '^docker (container )?inspect\b.*\s(-f|--format)\b.*\bsite\b'
      note: "One short line instead of 200. `.State.Status` means: the field `Status` inside the section `State`. Text outside the double braces, like the word `since`, is printed as it is."
    - do: "Create this file with the button, then copy it into the running container, over the home page of nginx."
      file:
        path: hello.html
        content: |
          <h1>Copied in with docker cp</h1>
      command: docker cp ~/hello.html site:/usr/share/nginx/html/index.html
      solution: |
        printf '<h1>Copied in with docker cp</h1>\n' > ~/hello.html
        docker cp ~/hello.html site:/usr/share/nginx/html/index.html
      expect:
        test: |
          docker exec site cat /usr/share/nginx/html/index.html 2>/dev/null | grep -q 'docker cp'
      note: "Run `curl localhost:8080` or reload the Preview tab: the page changed, and the container never stopped."
    - do: "Your turn: copy the file `/etc/nginx/nginx.conf` **out of** `site` into your home folder (`~`)."
      solution: |
        docker cp site:/etc/nginx/nginx.conf ~/nginx.conf
      expect:
        test: |
          grep -q 'worker_processes' ~/nginx.conf
      note: "Open `nginx.conf` with the **Files** button: this is the main configuration file of nginx, straight from the container."
---
When a container misbehaves, guessing is slow. You need facts. Docker has one command for each kind of question:

| Question | Command |
| --- | --- |
| What did it print? | `docker logs web` |
| Which processes run in it? | `docker top web` |
| How much CPU and memory does it use? | `docker stats` |
| How is it set up? | `docker inspect web` |
| Can I get a file in or out? | `docker cp` |

## More from `docker logs`

You know `docker logs` from Level 1. On a busy container it prints thousands of lines, so narrow it down:

```bash
docker logs --tail 20 web      # only the last 20 lines
docker logs --since 10m web    # only the last 10 minutes (s, m or h)
docker logs -f --tail 5 web    # the last 5 lines, then follow new ones
```

With `-f`, Ctrl+C stops the watching, not the container.

## `docker top` and `docker stats`

`docker top web` lists the container's processes, seen from outside. It works even when the image contains no `ps` command.

`docker stats` shows a live table of CPU, memory and network use for all running containers, until you press Ctrl+C. Add `--no-stream` for a single measurement.

## `docker inspect` and `--format`

`docker inspect web` prints everything the engine knows about a container as **JSON** (a text format made of nested names and values): its state, its settings, its ports, more than 200 lines. To get a single value, describe the path to it with `--format` (short: `-f`):

```bash
docker inspect --format '{{.State.Status}}' web
```

```text
running
```

Read `{{.State.Status}}` as: inside the section `State`, the field `Status`. Every name starts with a dot and is spelled exactly as in the JSON, capital letters included. The double braces mark the part to replace, and the single quotes keep your shell from touching them. Other useful paths are `{{.Config.Image}}`, `{{.State.ExitCode}}` and `{{.State.StartedAt}}`.

> **Analogy:** `docker inspect` is the complete file that the engine keeps on a container. `--format` asks the clerk for one line of that file instead of the whole folder.

## `docker cp`

`docker cp` copies files between your machine and a container. The container side is written `NAME:/path`:

```bash
docker cp page.html web:/usr/share/nginx/html/index.html   # into the container
docker cp web:/etc/nginx/nginx.conf .                      # out of it (. is the current folder)
```

It also works on a stopped container, which helps when you need a file from a container that no longer starts.

> **Key idea:** `logs` for what it said, `top` for what runs, `stats` for what it costs, `inspect` for how it is set up, `cp` for its files.

Press **play** on the right, then examine a real container in the lab below.

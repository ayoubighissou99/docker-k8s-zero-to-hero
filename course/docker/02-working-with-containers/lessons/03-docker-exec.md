---
title: Work inside a running container
scene:
  title: run, exec and attach
  grid: [24, 14]
  boxes:
    - {id: web, label: web (running), at: [7, 0.5], size: [17, 9]}
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: nginx, kind: process, label: nginx, sub: main program, at: [15.5, 2], size: [7, 3.5], state: running}
    - {id: extra, kind: process, label: ls, sub: extra program, at: [8.5, 5], size: [6.5, 3.5], tone: amber, hidden: true}
    - {id: newc, kind: container, label: A new container, sub: "its own files, not those of web", at: [9.5, 10.5], size: [12, 3], hidden: true}
  links:
    - {from: you, to: extra}
    - {id: att, from: you, to: nginx, hidden: true}
  steps:
    - say: "`web` is running: its main program, nginx, is serving pages. You want to look inside **without** stopping it."
      do:
        - pulse: [nginx]
    - say: "`docker run` cannot do that. It always creates a **new** container with its own files, separate from `web`."
      do:
        - send: {from: you, to: newc, label: run}
        - show: [newc]
    - say: "`docker exec web ls /usr/share/nginx/html` starts an **extra** program inside the running container. It sees the same files as nginx."
      do:
        - hide: [newc]
        - send: {from: you, to: extra, label: exec web ls …}
        - show: [extra]
        - set: {id: extra, state: running}
    - say: "The output comes back to you and the extra program ends. nginx did not notice anything."
      do:
        - send: {from: extra, to: you, label: index.html …, tone: green}
        - hide: [extra]
    - say: "`docker exec -it web sh` does the same with a shell, so you can type inside `web`. When you `exit`, only that shell ends. The container keeps running."
      do:
        - set: {id: extra, label: sh}
        - show: [extra]
        - set: {id: extra, state: running}
        - send: {from: you, to: extra, label: exit}
        - hide: [extra]
        - pulse: [nginx]
    - say: "`docker attach web` is different: it connects your terminal to the **main program** itself. Pressing Ctrl+C there stops nginx, and the container with it."
      do:
        - show: [att]
        - send: {from: you, to: nginx, label: Ctrl+C, tone: red}
        - set: {id: nginx, state: stopped, sub: stopped}
        - set: {id: web, label: web (exited)}
lab:
  intro: "The lab makes sure a web server named `web` is running. You will look inside it and change it while it runs."
  setup: |
    docker run -d --name web nginx >/dev/null 2>&1 || docker start web >/dev/null 2>&1 || true
  steps:
    - do: "Run one command inside the running container `web`: list the folder from which nginx serves its pages."
      command: docker exec web ls /usr/share/nginx/html
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b.*\bls\b'
      note: "Two files, `50x.html` and `index.html`. The command ran inside `web`, next to nginx, and `web` kept running the whole time."
    - do: "Now open a shell in the same container. As with `docker run`, a shell needs `-it`."
      command: docker exec -it web sh
      solution: |
        # Type the command above yourself: it needs your keyboard.
        # The automatic test of this course runs one command through a shell instead:
        docker exec web sh -c 'echo "a shell ran inside web"'
      expect:
        cmd: '^docker (container )?exec\b(?=.*\s(-it|-ti|-i -t|-t -i)\b).*\bweb (/bin/)?(sh|bash)$'
        anyExit: true
      note: "The prompt changed to `#`: you are inside `web`, while nginx goes on serving pages next to you."
    - do: "Inside the container, replace the home page of the web server."
      command: "echo '<h1>Hello from inside</h1>' > /usr/share/nginx/html/index.html"
      solution: |
        # Inside the container, type the command above.
        # The same from outside, as a single docker exec:
        docker exec web sh -c "echo '<h1>Hello from inside</h1>' > /usr/share/nginx/html/index.html"
      expect:
        test: |
          docker exec web cat /usr/share/nginx/html/index.html 2>/dev/null | grep -q 'Hello from inside'
      note: "You changed a file of a running container. The change lives in this container only: the `nginx` image is untouched."
    - do: "Leave the shell by typing `exit`, then list the running containers."
      predict:
        question: "You just typed `exit` in a shell that `docker exec` opened inside `web`. Is `web` still running?"
        options:
          - text: "No: `exit` stops the container, as in the previous lesson"
          - text: "Yes: `exit` only ended the extra shell"
            correct: true
      command: docker ps
      expect:
        cmd: '^docker (ps|container (ls|list))\b'
      note: "`web` is still `Up`. This time `exit` ended only your extra shell, not the main program. Compare with the last lesson, where `exit` stopped the container."
    - do: "`docker exec` needs a container that is running. To see what happens otherwise, stop `web`."
      command: docker stop web
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' web 2>/dev/null)" = exited ]
    - do: "Try to run a command in the stopped container."
      command: docker exec web ls /
      expect:
        cmd: '^docker (container )?exec\b.*\bweb\b'
        anyExit: true
      note: "`Error response from daemon: container … is not running`. A stopped container has no running program for `exec` to join."
    - do: "Your turn: start `web` again, then use `docker exec` to create the empty file `/tmp/visited` inside it. (`touch /tmp/visited` is the command that creates an empty file.)"
      solution: |
        docker start web
        docker exec web touch /tmp/visited
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' web 2>/dev/null)" = true ]
          docker exec web test -f /tmp/visited
      note: "Run `docker exec web cat /usr/share/nginx/html/index.html`: your page from step 3 is still there. A container keeps its files when it is stopped and started again."
---
`docker run` always creates a **new** container. But the container you want to examine is usually one that is already running: your web server, with its files and its current state. Stopping it to look inside would defeat the purpose.

## One more program in the same container

```bash
docker exec web ls /usr/share/nginx/html
```

```text
50x.html
index.html
```

`docker exec CONTAINER COMMAND` starts an **additional** program inside a container that is already running. It sees the same files and the same network as the main program. When the command ends, nothing else changes: the main program never noticed.

For a shell, add `-it`, exactly as with `docker run`:

```bash
docker exec -it web sh
```

Here `exit` ends only your shell. The container keeps running, because its main program is still alive.

> **Analogy:** `docker run` opens a new shop. `docker exec` is a visitor who walks into a shop that is already open, looks at the shelves and leaves again. The shop stays open.

## `run`, `exec` and `attach`

| Command | Where your command runs | When you leave |
| --- | --- | --- |
| `docker run IMAGE CMD` | In a **new** container, as its main program | The container stops |
| `docker exec NAME CMD` | In a **running** container, as an extra program | The container keeps running |
| `docker attach NAME` | Nowhere: it connects your terminal to the **main program** | Ctrl+C stops the main program, so the container stops |

`docker attach` starts nothing. It plugs your keyboard and screen into the program that is already running as the container's main program. You rarely need it: `docker logs -f` shows the same output safely, and `docker exec -it` gives you a shell.

> **Common mistake:** `docker exec` works only on a **running** container. On a stopped one it answers `container … is not running`. Start the container first.

Two more limits are worth knowing:

- `exec` can only start programs that exist in the image. `docker exec web ps` fails with `executable file not found`, because the `nginx` image does not contain `ps`.
- What you change inside a container (a file you edit, a tool you install) exists in that container only, and disappears when the container is removed. `exec` is for looking and repairing, not for building. Level 4 shows the right way to build.

> **Key idea:** `run` = a new container. `exec` = one more program in a running container. `attach` = your terminal on the main program.

Press **play** on the right to compare the three, then try `exec` in the lab below.

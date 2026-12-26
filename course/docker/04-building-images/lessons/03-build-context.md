---
title: The build context and .dockerignore
scene:
  title: What the build can see
  grid: [24, 14]
  boxes:
    - {id: ctx, label: "Build context: ~/site", at: [0, 0], size: [9, 14]}
  nodes:
    - {id: f1, kind: file, label: index.html, at: [1, 1.8], size: [7, 2]}
    - {id: f2, kind: file, label: passwords.txt, at: [1, 4.6], size: [7, 2]}
    - {id: f3, kind: file, label: backup.bin, at: [1, 7.4], size: [7, 2]}
    - {id: di, kind: file, label: .dockerignore, at: [1, 10.6], size: [7, 2.4], tone: amber, hidden: true}
    - {id: eng, kind: engine, label: Docker engine, sub: the builder, at: [10.5, 4.5], size: [5.5, 4.5]}
    - {id: img, kind: image, label: site, sub: the new image, at: [17.5, 4.5], size: [6.5, 4.5], hidden: true}
  steps:
    - say: "The last word of `docker build` names the **build context**: a folder. The build may use the files in this folder, and nothing outside it."
      do:
        - pulse: [f1, f2, f3]
    - say: "`COPY . /usr/share/nginx/html/` asks for **everything** in the context. So everything is sent to the builder…"
      do:
        - send: {from: f1, to: eng, label: index.html}
        - send: {from: f2, to: eng, label: passwords.txt, tone: red}
        - send: {from: f3, to: eng, label: backup.bin, tone: red}
    - say: "…and everything ends up in the image: the page, but also the password file and a big backup. Whoever gets the image can read them."
      do:
        - show: [img]
        - send: {from: eng, to: img, tone: red}
        - set: {id: img, sub: page + passwords + backup, tone: red}
    - say: "A `.dockerignore` file lists what to leave out. It lives in the context folder, next to the Dockerfile."
      do:
        - show: [di]
        - pulse: [di]
        - set: {id: f2, state: "off", tone: slate}
        - set: {id: f3, state: "off", tone: slate}
    - say: "Build again. Ignored files are **not sent at all**: for the build they do not exist. The image holds only what the site needs."
      do:
        - send: {from: f1, to: eng, label: index.html}
        - send: {from: eng, to: img, tone: green}
        - set: {id: img, sub: only the page, tone: green}
lab:
  intro: "Your `site` folder has grown: the lab has put a few extra files into it, the kind that pile up in every real project."
  setup: |
    docker rm -f site >/dev/null 2>&1 || true
    mkdir -p ~/site/drafts
    [ -f ~/site/index.html ] || echo '<h1>Hello from my own image</h1>' > ~/site/index.html
    echo 'admin password: correct-horse-battery-staple' > ~/site/passwords.txt
    echo '<h1>Ideas that are not ready yet</h1>' > ~/site/drafts/ideas.html
    head -c 5000000 /dev/zero > ~/site/backup.bin
    rm -f ~/site/.dockerignore
  steps:
    - do: "Look at everything the folder contains now. `-l` adds details such as the size; `-a` also lists hidden files (names that start with a dot)."
      command: ls -la ~/site
      expect:
        cmd: '^ls\b.*\bsite\b'
      note: "Besides `index.html` there is a password file, a `drafts` folder and a backup of 5 MB (`5000000` bytes)."
    - do: "A real site has many files, so copy the whole folder instead of one file. The first dot after `COPY` means \"everything in the build context\". Create this Dockerfile, then build it."
      file:
        path: site/Dockerfile
        content: |
          FROM nginx:1.27-alpine
          COPY . /usr/share/nginx/html/
      command: docker build -t site:leaky ~/site
      solution: |
        mkdir -p ~/site
        cat > ~/site/Dockerfile <<'EOF'
        FROM nginx:1.27-alpine
        COPY . /usr/share/nginx/html/
        EOF
        docker build -t site:leaky ~/site
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bsite:leaky\b'
        test: |
          grep -q '^COPY \. ' ~/site/Dockerfile
          docker history --no-trunc --format '{{.CreatedBy}}' site:leaky 2>/dev/null | grep -q '^COPY \. '
      note: "Under `load build context`, find the line `transferring context: 5.00MB`. The whole folder was sent to the builder, backup included."
    - do: "Run the new image."
      command: docker run -d --name site -p 8090:80 site:leaky
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' site 2>/dev/null)" = "true site:leaky" ]
    - do: "Now play the curious visitor, and ask the web server for a file that was never meant to be published."
      command: curl http://localhost:8090/passwords.txt
      solution: |
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 http://localhost:8090/passwords.txt
      expect:
        cmd: '^curl\b.*\blocalhost:8090/passwords\.txt'
      note: "The password, handed to anyone who asks. And even without a web server, whoever gets this image can read every file in it."
    - do: "Keep those files out of the build. Create `.dockerignore` in the context folder, then build again under a new name."
      file:
        path: site/.dockerignore
        content: |
          # files that must never end up in the image
          passwords.txt
          *.bin
          Dockerfile
          .dockerignore
      command: docker build -t site:clean ~/site
      solution: |
        mkdir -p ~/site
        cat > ~/site/.dockerignore <<'EOF'
        # files that must never end up in the image
        passwords.txt
        *.bin
        Dockerfile
        .dockerignore
        EOF
        docker build -t site:clean ~/site
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bsite:clean\b'
        test: |
          grep -q '^passwords.txt' ~/site/.dockerignore
          docker image inspect site:clean >/dev/null 2>&1
      note: "`transferring context` has shrunk from 5 MB to almost nothing: ignored files are not even sent. The builder still finds the `Dockerfile` itself; the ignore list only hides it from `COPY`."
    - do: "Your turn. Two things are still wrong: the running container uses the leaky image, and the `drafts` folder is not ignored yet. Add a line `drafts` to `~/site/.dockerignore` (the **Files** button opens an editor), build `site:clean` again, and replace the container `site` with one from `site:clean`, on port 8090 as before."
      solution: |
        echo 'drafts' >> ~/site/.dockerignore
        docker build -t site:clean ~/site
        docker rm -f site
        docker run -d --name site -p 8090:80 site:clean
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' site 2>/dev/null)" = "true site:clean" ]
          curl -fsS --max-time 5 http://localhost:8090/ >/dev/null
          ! curl -fsS --max-time 5 http://localhost:8090/passwords.txt >/dev/null 2>&1
          ! curl -fsS --max-time 5 http://localhost:8090/drafts/ideas.html >/dev/null 2>&1
      wait: 10
      note: "Check it yourself: `curl http://localhost:8090/passwords.txt` now answers `404 Not Found`. The file is still in your folder, but it is not in the image."
---
The last word of `docker build -t site:1.0 ~/site` does more than say where the Dockerfile is. It names the **build context**: the folder whose files the build is allowed to use.

## What the context is

- `COPY` can take files **only from the build context**. A path such as `../other/file` does not work: the build cannot see anything outside the folder.
- By default, the Dockerfile is the file named `Dockerfile` at the top of the context.
- The files that your instructions ask for are **sent to the builder**. `COPY index.html …` sends one file. `COPY . …` sends everything.

The build output tells you how much was sent:

```text
 => [internal] load build context
 => => transferring context: 5.00MB
```

> **Analogy:** the build context is a suitcase packed for a trip. At the destination you have what is in the suitcase, and nothing else.

## The trouble with `COPY .`

Real projects have many files, so most Dockerfiles copy a whole folder:

```dockerfile
COPY . /usr/share/nginx/html/
```

But project folders collect things that do not belong in an image: password files and keys, backups and downloads, notes, the Dockerfile itself. Whatever `COPY .` picks up is in the image, for **everyone who gets the image**. Large files also make every build slower and the image bigger.

## `.dockerignore`: the list of things to leave out

A text file named `.dockerignore`, at the top of the build context, lists what the build must not see. One pattern per line:

```text
# files that must never end up in the image
passwords.txt
drafts
*.bin
```

| Pattern | Leaves out |
| --- | --- |
| `passwords.txt` | That file |
| `drafts` | The folder `drafts` and everything in it |
| `*.bin` | Files in the top folder whose name ends in `.bin` |
| `!keep.bin` | Nothing: it is an **exception** that brings `keep.bin` back |
| `# …` | Nothing: a comment |

An ignored file is not sent. For the build, it does not exist.

> **Careful:** if a build says a file is "not found" although you can see it in the folder, look at `.dockerignore`. An instruction such as `COPY passwords.txt …` fails when the file is ignored.

> **Good to know:** file names that start with a dot are hidden. Plain `ls` does not show `.dockerignore`; `ls -a` does. And when your Dockerfile has another name or place, tell `docker build` with `-f`: `docker build -f ~/site/Dockerfile.test -t site:test ~/site`.

Press **play** on the right to see what travels to the builder, then try it on your own site.

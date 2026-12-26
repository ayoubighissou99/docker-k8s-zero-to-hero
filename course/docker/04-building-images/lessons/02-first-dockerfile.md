---
title: Your first Dockerfile
scene:
  title: What docker build does
  grid: [24, 14]
  boxes:
    - {id: ctx, label: "~/site", at: [0, 4], size: [8, 10]}
    - {id: img, label: "Image site:1.0", at: [16, 3], size: [8, 10.5], hidden: true}
  nodes:
    - {id: you, kind: terminal, label: docker build, at: [0, 0], size: [6, 3]}
    - {id: df, kind: file, label: Dockerfile, at: [1, 6], size: [6, 3]}
    - {id: page, kind: file, label: index.html, at: [1, 10], size: [6, 3]}
    - {id: eng, kind: engine, label: Docker engine, sub: the builder, at: [9, 5], size: [6, 4]}
    - {id: new, kind: layer, label: index.html, sub: your layer, at: [17, 5], size: [6, 3], tone: green, hidden: true}
    - {id: base, kind: layer, label: nginx, sub: base image layers, at: [17, 9], size: [6, 3], hidden: true}
    - {id: ctr, kind: container, label: site, at: [9, 10.5], size: [6, 3], hidden: true}
  links:
    - {from: you, to: eng}
  steps:
    - say: "You type `docker build -t site:1.0 ~/site`. The `docker` command hands the folder you named, the **build context**, to the engine."
      do:
        - send: {from: you, to: eng, label: build}
        - pulse: [df, page]
        - send: {from: df, to: eng, label: the folder}
    - say: "The engine reads the **Dockerfile** from top to bottom. `FROM nginx:1.27-alpine` means: start from that image. Its layers become the bottom of yours."
      do:
        - pulse: [df]
        - show: [img, base]
    - say: "`COPY index.html …` takes the file from the build context and puts it into the image, as **one new layer** on top."
      do:
        - send: {from: page, to: new, label: COPY, tone: green}
        - show: [new]
    - say: "There are no more lines, so the engine saves the result and names it `site:1.0`, as you asked with `-t`."
      do:
        - focus: [img, base, new, eng]
        - pulse: [base, new]
    - say: "It is now an image like any other: `docker run` starts containers from it. You never said how to start nginx. That note comes with the base image."
      do:
        - show: [ctr]
        - send: {from: new, to: ctr, label: run, tone: purple}
        - set: {id: ctr, state: running}
lab:
  intro: "You will write a Dockerfile for a one-page web site, build it, and run it. Files are created with one click: no text editor needed."
  setup: |
    docker rm -f site >/dev/null 2>&1 || true
  steps:
    - do: "Every project gets its own folder. Start with the web page: click **Create this file**. It is saved as `index.html` in a new folder `site` inside your home folder (`~`)."
      file:
        path: site/index.html
        content: |
          <h1>Hello from my own image</h1>
      solution: |
        mkdir -p ~/site
        cat > ~/site/index.html <<'EOF'
        <h1>Hello from my own image</h1>
        EOF
      expect:
        test: |
          grep -q 'my own image' ~/site/index.html
    - do: "Now the Dockerfile, in the same folder. Two lines: start from the nginx image, then copy the page to the place where nginx looks for pages."
      file:
        path: site/Dockerfile
        content: |
          FROM nginx:1.27-alpine
          COPY index.html /usr/share/nginx/html/index.html
      solution: |
        mkdir -p ~/site
        cat > ~/site/Dockerfile <<'EOF'
        FROM nginx:1.27-alpine
        COPY index.html /usr/share/nginx/html/index.html
        EOF
      expect:
        test: |
          grep -q '^FROM nginx:1.27-alpine' ~/site/Dockerfile
          grep -q '^COPY index.html' ~/site/Dockerfile
    - do: "Build the image. `-t site:1.0` names it; the last word is the folder that holds the Dockerfile and the page."
      command: docker build -t site:1.0 ~/site
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bsite:1\.0\b'
        test: |
          docker image inspect site:1.0 >/dev/null 2>&1
      note: "Find the two numbered lines, `[1/2] FROM …` and `[2/2] COPY …`: your two instructions, carried out in order. Near the end, `naming to docker.io/library/site:1.0` is the `-t` at work."
    - do: "Start a container from **your** image, exactly as you would from any other. `-p 8090:80` publishes nginx's port 80 on port 8090 of the lab."
      command: docker run -d --name site -p 8090:80 site:1.0
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' site 2>/dev/null)" = "true site:1.0" ]
    - do: "Ask the web server for its page."
      command: curl http://localhost:8090
      solution: |
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 http://localhost:8090
      expect:
        cmd: '^curl\b.*\blocalhost:8090\b'
      note: "Your page, served by nginx, from an image you built. You can also look at it in the **Preview** tab on the right (port 8090)."
    - do: "Ask the image how it was made, as you did with the hand-made one."
      command: docker history site:1.0
      expect:
        cmd: '^docker (image )?history\b.*\bsite:1\.0\b'
      note: "The top line reads `COPY index.html /usr/share/nginx/html/index.html`: your Dockerfile line, recorded in the image. Every line below it comes from the nginx base image."
    - do: "Your turn. Change the text in `~/site/index.html` (the **Files** button opens an editor). Build the new page as `site:2.0`. Then replace the running container: the new one is also named `site`, uses port 8090, and runs `site:2.0`."
      solution: |
        echo '<p>This is version 2.</p>' >> ~/site/index.html
        docker build -t site:2.0 ~/site
        docker rm -f site
        docker run -d --name site -p 8090:80 site:2.0
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}}' site 2>/dev/null)" = "true site:2.0" ]
          [ "$(cat ~/site/index.html)" != '<h1>Hello from my own image</h1>' ]
          [ "$(curl -fsS --max-time 5 http://localhost:8090)" = "$(cat ~/site/index.html)" ]
      wait: 10
      note: "Edit, build, run: this is the daily loop of working with images. `site:1.0` still exists next to `site:2.0`, unchanged: an image never changes once it is built."
---
A **Dockerfile** is a plain text file with the steps that build an image. By convention it is named exactly `Dockerfile` (capital D, no extension) and lives in the folder of your project.

## Two instructions are enough

Each line starts with an **instruction** (a keyword, written in capitals), followed by its arguments.

```dockerfile
FROM nginx:1.27-alpine
COPY index.html /usr/share/nginx/html/index.html
```

- **`FROM <image>`** names the **base image**: the image yours starts from. Every Dockerfile begins with `FROM`. Here you get everything `nginx:1.27-alpine` contains: the web server, its settings, and the note that says how to start it.
- **`COPY <source> <destination>`** copies a file or folder from your project folder into the image. `/usr/share/nginx/html` is the folder where this nginx image keeps its web pages.

Lines that start with `#` are comments.

## Building it

```bash
docker build -t site:1.0 ~/site
```

- **`-t site:1.0`** (*tag*) gives the new image its name and tag. Without a tag you get `latest`. Without `-t` the image has no name at all, only an ID.
- **The last word** is the folder to build from. `docker build` looks for a file named `Dockerfile` in it. If you are already inside the folder, you write a dot, which means "this folder":

```bash
docker build -t site:1.0 .
```

> **Common mistake:** forgetting the dot (or the folder) at the end. `docker build -t site:1.0` alone fails: Docker does not know where to build from.

## Reading the output

```text
[+] Building 3.1s (7/7) FINISHED
 => [internal] load build definition from Dockerfile
 => [internal] load metadata for docker.io/library/nginx:1.27-alpine
 => [internal] load .dockerignore
 => [internal] load build context
 => [1/2] FROM docker.io/library/nginx:1.27-alpine@sha256:6564…
 => [2/2] COPY index.html /usr/share/nginx/html/index.html
 => exporting to image
 => => naming to docker.io/library/site:1.0
```

*(Shortened.)* The `[internal]` lines are preparation. The numbered lines, `[1/2]` and `[2/2]`, are your instructions. The `naming to` line shows the full name of the image. You know those defaults from Level 3: `docker.io/library/` is added to any short name. Nothing is uploaded: the image exists only on your machine until you push it.

> **Good to know:** some lines may start with the word `CACHED`. It means "already done earlier, reused". Lesson 5 is about that.

## It is a normal image

```bash
docker run -d --name site -p 8090:80 site:1.0
```

Nothing here is new. Your image works with every command you know: `run`, `history`, `tag`, `push`.

> **Key idea:** Dockerfile + folder → `docker build` → image. `FROM` gives the starting point; every following line adds to it.

Press **play** on the right to watch the build, then do it yourself.

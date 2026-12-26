---
title: Bind mounts
scene:
  title: One folder, seen from two sides
  grid: [24, 14]
  boxes:
    - {id: host, label: Lab machine, at: [0, 0], size: [10, 14]}
    - {id: ctr, label: Container blog, at: [14, 0], size: [10, 14]}
  nodes:
    - {id: you, kind: user, label: You, sub: edit files, at: [1.5, 2], size: [7, 3]}
    - {id: dir, kind: folder, label: ~/blog, sub: index.html, at: [1.5, 8], size: [7, 4]}
    - {id: ngx, kind: app, label: nginx, sub: serves pages, at: [15.5, 2], size: [7, 3]}
    - {id: mnt, kind: folder, label: nginx/html, sub: default page, at: [15.5, 8], size: [7, 4]}
  links:
    - {id: bind, from: dir, to: mnt, label: bind mount, hidden: true}
    - {from: ngx, to: mnt, dashed: true}
  steps:
    - say: "On the lab machine you have a folder, `~/blog`, with a web page in it. The container has its own files: nginx's web folder holds the default page from the image."
      do:
        - pulse: [dir, mnt]
    - say: "`-v \"$PWD\"/blog:/usr/share/nginx/html` **binds** your folder to that path in the container. Nothing is copied: both sides now look at the very same files."
      do:
        - show: [bind]
        - set: {id: mnt, sub: = ~/blog, tone: amber}
        - set: {id: dir, tone: amber}
    - say: "nginx reads its web folder and finds *your* page. The default page is still in the image, but it is hidden behind the mount."
      do:
        - send: {from: dir, to: mnt, label: index.html, tone: amber}
        - send: {from: mnt, to: ngx, tone: amber}
    - say: "You edit `index.html` on the lab machine. The container sees the change at once: no rebuild, no restart."
      do:
        - send: {from: you, to: dir, label: edit}
        - send: {from: dir, to: mnt, tone: amber}
        - pulse: [ngx]
    - say: "It works in both directions: a file that the container writes into the folder appears on the lab machine."
      do:
        - send: {from: ngx, to: mnt, label: new file}
        - send: {from: mnt, to: dir, tone: amber}
    - say: "Add `:ro` and the container may only **read**. A program inside can no longer change or delete your files. You can still edit them from outside."
      do:
        - set: {id: mnt, sub: read-only}
        - send: {from: ngx, to: mnt, label: write refused, tone: red}
        - pulse: [mnt]
lab:
  intro: "You will serve a folder of the lab machine with nginx, edit the page while the container runs, and meet the two classic surprises: read-only and permissions. Run the commands from your home folder: the prompt shows `~` (type `cd` to go there)."
  setup: |
    docker rm -f blog >/dev/null 2>&1 || true
  steps:
    - do: "Create a web page on the lab machine: click **Create this file**. It is saved as `index.html` in a new folder `blog` inside your home folder."
      file:
        path: blog/index.html
        content: |
          <h1>My blog</h1>
          <p>First post.</p>
      solution: |
        mkdir -p ~/blog
        cat > ~/blog/index.html <<'EOF'
        <h1>My blog</h1>
        <p>First post.</p>
        EOF
      expect:
        test: |
          grep -q 'First post' ~/blog/index.html
    - do: "Start nginx with your folder mounted on the folder it serves pages from. `\"$PWD\"/blog` is the full path of `blog` in the folder you are in. `:ro` makes the mount read-only for the container: a web server only needs to read its pages. `-p 8085:80` publishes the server on port 8085 of the lab."
      command: docker run -d --name blog -p 8085:80 -v "$PWD"/blog:/usr/share/nginx/html:ro nginx
      expect:
        test: |
          docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Source}}:{{.Destination}}:{{.RW}} {{end}}' blog | grep -q "bind:$HOME/blog:/usr/share/nginx/html:false "
          curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 http://localhost:8085 | grep -q 'First post'
      wait: 10
      note: "The container's card in the picture has a folder tag, `~/blog → /usr/share/ngin…`. No volume appeared: a bind mount is not a volume."
    - do: "Ask the web server for its page. (`curl` fetches a web page and prints it.)"
      command: curl http://localhost:8085
      expect:
        cmd: '^curl\b.*\blocalhost:8085\b'
      note: "Your page, not the nginx welcome page. You can also open the **Preview** tab on the right (port 8085)."
    - do: "Now edit the page while the container keeps running. Click **Create this file** to save the new version (or change the text yourself with the **Files** button). Then ask the server again."
      file:
        path: blog/index.html
        content: |
          <h1>My blog</h1>
          <p>First post.</p>
          <p>Second post: edited while the container was running.</p>
      command: curl http://localhost:8085
      solution: |
        cat > ~/blog/index.html <<'EOF'
        <h1>My blog</h1>
        <p>First post.</p>
        <p>Second post: edited while the container was running.</p>
        EOF
        curl http://localhost:8085
      expect:
        cmd: '^curl\b.*\blocalhost:8085\b'
        test: |
          [ "$(cat ~/blog/index.html)" != "$(printf '<h1>My blog</h1>\n<p>First post.</p>')" ]
          [ "$(curl -fsS --max-time 5 http://localhost:8085)" = "$(cat ~/blog/index.html)" ]
      note: "The new text is served at once. Nothing was rebuilt or restarted. And note that `:ro` did not stop **you**: read-only limits the container, not the lab machine."
    - do: "Try to create a file in the mounted folder from **inside** the container."
      command: docker exec blog touch /usr/share/nginx/html/hacked.txt
      expect:
        cmd: '^docker (container )?exec\b.*\bblog\b.*\bhtml\b'
        anyExit: true
        test: |
          [ ! -e ~/blog/hacked.txt ]
      note: "`Read-only file system`: that is `:ro` at work. Without it, the file would now be in your `~/blog` folder."
    - do: "Now a surprise that catches everybody once. `chmod 600` changes the permissions of your page so that only its owner may read and write it. The owner is you (`root` in this lab)."
      command: chmod 600 ~/blog/index.html
      expect:
        test: |
          [ "$(stat -c %a ~/blog/index.html)" = 600 ]
      note: "Nothing looks broken yet. Go on to the last step."
    - do: "Your turn. Ask the server for the page again with `curl http://localhost:8085`: it answers `403 Forbidden`. Find the reason in the logs of the container, then repair the page **without** touching the container."
      solution: |
        curl -s http://localhost:8085
        docker logs --tail 2 blog
        chmod 644 ~/blog/index.html
      expect:
        test: |
          [ "$(stat -c %a ~/blog/index.html)" != 600 ]
          [ "$(curl -fsS --max-time 5 http://localhost:8085)" = "$(cat ~/blog/index.html)" ]
      note: "The log said `open() … failed (13: Permission denied)`. nginx serves pages as user number 101, not as `root`, so a file that only its owner may read is closed to it. `chmod 644` lets everybody read the file again."
---
A volume is storage that Docker manages for you. Sometimes you want the opposite: a folder that **you** manage (your web pages, your source code, a settings file) should be visible inside a container. That is a **bind mount** (a folder or file of the **host**, mounted into a container). The host is the machine that runs Docker: here, your lab machine.

## The same option, with a path

```bash
docker run -d --name blog -p 8085:80 -v "$PWD"/blog:/usr/share/nginx/html nginx
```

It is still `-v`, but the left side is now a **path** instead of a volume name.

- `"$PWD"` is how the shell writes "the folder I am in now". In your home folder, the left side becomes `/home/learner/blog`.
- `/usr/share/nginx/html` is the folder that nginx serves web pages from.

Docker decides by the first character. A left side that starts with `/` is a path: a bind mount. (`./blog` and `~/blog` work too: they are turned into a full path first.) A plain word is a volume name.

> **Common mistake:** `-v blog:/usr/share/nginx/html` does **not** mount your folder `blog`. It creates a volume named `blog`.

## Live editing

A bind mount is not a copy. The container and the host look at the **same files**. Change `index.html` on the host, reload the page, and the new text is there. This is why developers like bind mounts: you edit code with your own editor, and the container runs it at once.

It works in both directions: a file that the container writes into the folder appears on the host.

The mount also **covers** whatever the image has at that path. nginx's default page is still in the image, but the container cannot see it under your folder.

## Read-only: `:ro`

```bash
-v "$PWD"/blog:/usr/share/nginx/html:ro
```

A third part, `:ro` (read-only), lets the container read the files but not change them. Use it whenever reading is enough: a bug or an intruder in the container then cannot damage your files. `:ro` works for volumes too.

## Two surprises with permissions

A bind mount shows the container your real files, with their real owners and permissions. Two things follow:

- **The container cannot read your file.** Many programs in containers do not run as the all-powerful user `root`. nginx serves pages as user number 101. A file that only its owner may read gives `403 Forbidden`. `chmod 644 file` (owner may write, everybody may read) repairs it.
- **Files made by the container are not yours.** A file created through a bind mount belongs to the user that the program in the container runs as, often `root`. On your own Linux machine you then need administrator rights to change or delete it. In this lab you are `root` yourself, so you will not notice.

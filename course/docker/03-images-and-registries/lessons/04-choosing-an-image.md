---
title: Choosing the right image
scene:
  title: Three tags of the nginx repository
  grid: [24, 14]
  boxes:
    - {id: b1, label: "1.27", at: [0, 1], size: [7.5, 11]}
    - {id: b2, label: "1.27-alpine", at: [8.25, 1], size: [7.5, 11]}
    - {id: b3, label: "1.27-alpine-slim", at: [16.5, 1], size: [7.5, 11]}
  nodes:
    - {id: ex1, kind: file, label: extra modules, at: [1, 2.5], size: [5.5, 2.5]}
    - {id: ng1, kind: app, label: nginx 1.27, at: [1, 5.5], size: [5.5, 2.5]}
    - {id: os1, kind: os, label: Debian 12, at: [1, 8.5], size: [5.5, 2.5]}
    - {id: ex2, kind: file, label: extra modules, at: [9.25, 2.5], size: [5.5, 2.5]}
    - {id: ng2, kind: app, label: nginx 1.27, at: [9.25, 5.5], size: [5.5, 2.5]}
    - {id: os2, kind: os, label: Alpine 3.21, at: [9.25, 8.5], size: [5.5, 2.5]}
    - {id: ng3, kind: app, label: nginx 1.27, at: [17.5, 5.5], size: [5.5, 2.5]}
    - {id: os3, kind: os, label: Alpine 3.21, at: [17.5, 8.5], size: [5.5, 2.5]}
    - {id: s1, kind: note, label: about 70 MB, at: [0, 12.3], size: [7.5, 1.5], hidden: true}
    - {id: s2, kind: note, label: about 20 MB, at: [8.25, 12.3], size: [7.5, 1.5], hidden: true}
    - {id: s3, kind: note, label: about 6 MB, at: [16.5, 12.3], size: [7.5, 1.5], hidden: true}
  steps:
    - say: "Three tags of the same repository. All three contain the same nginx 1.27. What differs is what is packed *around* it."
      do:
        - pulse: [ng1, ng2, ng3]
    - say: "The plain tag `nginx:1.27` is built on **Debian**, a complete Linux distribution. It is the most compatible variant and the biggest: about 70 MB to download."
      do:
        - focus: [b1, ex1, ng1, os1, s1]
        - show: [s1]
        - pulse: [os1]
    - say: "`-alpine` means: built on **Alpine Linux**, a distribution designed to be tiny. Same nginx, same modules, about 20 MB."
      do:
        - focus: [b2, ex2, ng2, os2, s2]
        - show: [s2]
        - pulse: [os2]
    - say: "`-slim` means: parts that many people never need are left out. Here the extra modules are gone, and about 6 MB remain."
      do:
        - focus: [b3, ng3, os3, s3]
        - show: [s3]
        - pulse: [ng3]
    - say: "Smaller images download faster, use less disk, and contain fewer programs that could have security holes. The price: a tool you expect, such as `bash`, may be missing."
      do:
        - pulse: [os2, os3]
    - say: "Whichever variant you choose, always write the version. `nginx:1.27-alpine` says exactly what runs. `nginx` alone does not."
lab:
  intro: "You will compare three variants of the same nginx version: their size, and the Linux system inside."
  setup: |
    docker rm -f small >/dev/null 2>&1
    docker pull -q nginx:1.27-alpine >/dev/null 2>&1
    docker pull -q nginx:1.27-alpine-slim >/dev/null 2>&1
  steps:
    - do: "Pull the default variant of nginx 1.27: the tag has no suffix. It is the biggest download of this level, so give it a moment."
      command: docker pull nginx:1.27
      expect:
        cmd: '^docker (image )?pull\b.*\bnginx:1\.27( |$)'
        test: |
          docker image inspect nginx:1.27 >/dev/null 2>&1
      note: "The lab already has the two Alpine variants, `nginx:1.27-alpine` and `nginx:1.27-alpine-slim`."
    - do: "List only the images of the `nginx` repository, by adding the repository name."
      command: docker images nginx
      expect:
        cmd: '^docker (images|image (ls|list))\b.*\bnginx\b'
      note: "Compare `CONTENT SIZE`, the amount that is downloaded: the default variant is about three times as big as `-alpine`, and more than ten times as big as `-alpine-slim`. Same program, same version."
    - do: "Which Linux is inside the default variant? Run a one-off command in a throw-away container, as in Level 2. The file `/etc/os-release` holds the name of the distribution."
      command: docker run --rm nginx:1.27 cat /etc/os-release
      expect:
        cmd: '^docker (container )?run\b.*\bnginx:1\.27 cat /etc/os-release'
      note: "`Debian GNU/Linux`: a complete, widely used distribution."
    - do: "And inside the `-alpine` variant?"
      command: docker run --rm nginx:1.27-alpine cat /etc/os-release
      expect:
        cmd: '^docker (container )?run\b.*\bnginx:1\.27-alpine cat /etc/os-release'
      note: "`Alpine Linux`. The same nginx, on a much smaller system."
    - do: "Small has a price. Try to start the `bash` shell in the Alpine variant."
      command: docker run --rm nginx:1.27-alpine bash --version
      expect:
        cmd: '^docker (container )?run\b.*\bnginx:1\.27-alpine bash\b'
        anyExit: true
      note: "An error: `bash` is not in this image. Alpine only brings the simpler shell `sh`. The same command with `nginx:1.27` works, because Debian includes `bash`."
    - do: "Your turn: start a web server named `small` from the **smallest** of the three images. It must run in the background, with port 3034 of the lab published to port 80 of the container."
      solution: |
        docker run -d --name small -p 3034:80 nginx:1.27-alpine-slim
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' small 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.Config.Image}}' small)" = nginx:1.27-alpine-slim ]
          curl -fsS --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://localhost:3034 | grep -qi 'nginx'
      note: "Open the **Preview** tab on port 3034: the usual nginx welcome page, served from an image of about 6 MB."
---
Open the nginx page on Docker Hub (`hub.docker.com`) and you find hundreds of tags: `1.27`, `1.27-alpine`, `1.27-alpine-slim`, `stable-perl`, `mainline`… They are all nginx. Which one do you take?

Three questions lead to the answer: which **version**, which **variant**, and **who made it**.

## Reading a tag

Most tags have the form `version-variant`. The variant usually names the Linux **distribution** inside the image (a ready-made collection of Linux system files and tools, such as Debian or Alpine):

| Part of the tag | What it means |
| --- | --- |
| `1`, `1.27`, `1.27.5` | The version of the program. More digits are more precise |
| *no suffix* | The default variant, usually built on Debian Linux. Big, but everything works |
| `-slim` | Rarely needed files and tools are removed |
| `-alpine` | Built on Alpine Linux, a very small distribution |

These suffixes are a habit, not a law. The page of each repository on Docker Hub lists its tags and says what they contain.

## Why size matters

A smaller image

- is downloaded faster, on every machine that uses it,
- takes less disk space,
- contains fewer programs, so there are fewer places where a security hole can hide.

The price is comfort. Alpine images have no `bash` shell, only the simpler `sh`. Alpine is also built differently inside, so now and then a program that works on Debian does not work on Alpine. If something strange happens with an `-alpine` image, try the default variant.

## Who made it?

An image is somebody else's software running on your machine. Docker Hub marks the publishers you can trust more easily:

| Badge on Docker Hub | Meaning |
| --- | --- |
| **Docker Official Image** | Reviewed and published by Docker. One-word names: `nginx`, `redis` |
| **Verified Publisher** | Published by a company whose identity Docker has checked |
| *no badge* | Anyone with an account. Check who it is and when it was last updated |

> **Remember:** prefer official images. Write an exact version, never `latest`. Start with a small variant, and switch to a bigger one only when something is missing.

Press **play** on the right to compare three packagings of the same nginx, then measure them yourself in the lab.

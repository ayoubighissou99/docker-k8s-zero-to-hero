---
title: Tags move, digests do not
scene:
  title: A tag is a label that can be moved
  grid: [24, 14]
  boxes:
    - {id: repo, label: The repository nginx on Docker Hub, at: [8, 1], size: [16, 12]}
  nodes:
    - {id: you, kind: terminal, label: You, sub: docker pull, at: [0, 7], size: [6, 5]}
    - {id: t1274, kind: box, tone: slate, label: "1.27.4", at: [9, 4.5], size: [3, 1.5]}
    - {id: t127, kind: box, tone: amber, label: "1.27", at: [12, 4.5], size: [3, 1.5]}
    - {id: t1275, kind: box, tone: slate, label: "1.27.5", at: [20, 4.5], size: [3, 1.5], hidden: true}
    - {id: imgA, kind: image, label: Image A, sub: "sha256:9a3f…", at: [9, 7], size: [6, 5]}
    - {id: imgB, kind: image, label: Image B, sub: "sha256:6784…", at: [17, 7], size: [6, 5], hidden: true}
  steps:
    - say: "A repository holds many images. A **tag** is a label stuck on one of them. Today the tags `1.27` and `1.27.4` both sit on image A."
      do:
        - pulse: [t127, t1274]
    - say: "You run `docker pull nginx:1.27` and receive image A."
      do:
        - send: {from: imgA, to: you, label: image A, tone: purple}
    - say: "Later the nginx team fixes some bugs and publishes image B. It gets the new tag `1.27.5`."
      do:
        - show: [imgB, t1275]
    - say: "The team also **moves** the tag `1.27` to the new image. Nobody tells you."
      do:
        - move: {id: t127, at: [17, 4.5]}
        - pulse: [t127]
    - say: "The very same command, `docker pull nginx:1.27`, now delivers image B. Same name, different content."
      do:
        - send: {from: imgB, to: you, label: image B, tone: purple}
    - say: "Each image also has a **digest**: a fingerprint calculated from its content. It cannot be moved. `nginx@sha256:9a3f…` means image A, today and in ten years."
      do:
        - focus: [imgA, you, repo]
        - pulse: [imgA]
        - send: {from: imgA, to: you, label: "@sha256:9a3f…", tone: green}
lab:
  intro: "You will look at the digest of an image, move a tag with your own hands, and start a container from a digest."
  setup: |
    docker rm -f pinned >/dev/null 2>&1
    docker rmi myweb:latest >/dev/null 2>&1
    docker pull -q alpine:3.20 >/dev/null 2>&1
  steps:
    - do: "Pull a precise version of nginx. Look for the line that starts with `Digest:`."
      command: docker pull nginx:1.27-alpine
      expect:
        cmd: '^docker (image )?pull\b.*\bnginx:1\.27-alpine\b'
        test: |
          docker image inspect nginx:1.27-alpine >/dev/null 2>&1
      note: "`Digest: sha256:…` is the fingerprint of exactly what you received."
    - do: "List your images together with their digests. `--digests` adds a column."
      command: docker images --digests
      expect:
        cmd: '^docker (images|image (ls|list))\b.*--digests\b'
      note: "Find `nginx` and compare the columns `DIGEST` and `IMAGE ID`. For an image that you pulled, the ID in this lab is simply the first 12 characters of the digest."
    - do: "Now play the publisher. `docker tag` sticks a new label on an image you already have: first the existing image, then the new name. Create the name `myweb:latest`."
      command: docker tag nginx:1.27-alpine myweb:latest
      expect:
        test: |
          [ "$(docker image inspect -f '{{.Id}}' myweb:latest 2>/dev/null)" = "$(docker image inspect -f '{{.Id}}' nginx:1.27-alpine)" ]
      note: "No output means it worked. Nothing was copied: `myweb:latest` is a second label on the same image."
    - do: "Move the label. Stick `myweb:latest` on a completely different image: the small Alpine Linux image that the lab downloaded for you."
      command: docker tag alpine:3.20 myweb:latest
      expect:
        test: |
          [ "$(docker image inspect -f '{{.Id}}' myweb:latest 2>/dev/null)" = "$(docker image inspect -f '{{.Id}}' alpine:3.20)" ]
      note: "Docker did not complain. A tag can be moved at any time by whoever controls the repository."
    - do: "Check where the labels point now."
      predict:
        question: "You pointed the tag `myweb:latest` at a different image. Which image does `myweb:latest` name now?"
        options:
          - text: "Still the first one: a tag cannot be changed"
          - text: "The new one: the tag has moved"
            correct: true
          - text: "Both: the tag now names two images"
      command: docker images
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "`myweb:latest` now has the same ID as `alpine:3.20`. Your \"latest myweb\" is not a web server any more. The word `latest` promised nothing."
    - do: "A digest cannot be moved like that. Print the name of your nginx image **with its digest**. You know `inspect -f` from Level 2; `.RepoDigests` is the field that holds it."
      command: docker image inspect -f '{{.RepoDigests}}' nginx:1.27-alpine
      expect:
        cmd: '^docker (image )?inspect\b.*RepoDigests.*\bnginx:1\.27-alpine\b'
      note: "Between the square brackets you see `nginx@sha256:…`. That is a complete image name, with `@` and a digest in place of `:` and a tag."
    - do: "Your turn: start a container named `pinned` in the background, from nginx **by digest**. Copy the `nginx@sha256:…` name from the previous output (without the square brackets) and use it as the image."
      solution: |
        # The part in $( ) looks up the nginx@sha256:… name, so that you do not have to copy it by hand.
        docker run -d --name pinned "$(docker image inspect -f '{{index .RepoDigests 0}}' nginx:1.27-alpine)"
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' pinned 2>/dev/null)" = true ]
          docker inspect -f '{{.Config.Image}}' pinned | grep -Eq 'nginx@sha256:[0-9a-f]{64}$'
      note: "This container is tied to exact content. Whatever happens to the tag `1.27-alpine` in the future, the name you used will always mean this same image. In `docker ps`, the `IMAGE` column of `pinned` shows a short ID: the first characters of that digest."
---
Imagine you test your app with `nginx:1.27` on Monday. On Friday a colleague installs "the same" `nginx:1.27` on a server, and the app behaves differently. How can one name give two different results?

## A tag is a movable label

A **tag** is a label that the publisher sticks on one image in a repository. It is not part of the image. The publisher can peel it off and stick it on a newer image at any time, and that is normal practice:

| Tag | It moves… |
| --- | --- |
| `nginx:1.27.5` | rarely: only when this exact release is rebuilt |
| `nginx:1.27` | with every bug-fix release 1.27.x |
| `nginx:1` | with every release 1.x |
| `nginx:latest` | whenever the publisher decides |

The more precise the tag, the less it moves.

## `latest` is just a tag

The name `latest` has no magic. It is simply the tag Docker uses when you write none. It does not mean "the newest version": it points wherever the publisher last put it, and some repositories have no `latest` tag at all.

Docker also never refreshes an image on its own. An image you pulled a year ago as `latest` is still that one-year-old image, until you pull again.

> **Common mistake:** using `latest` for something you want to keep. Later you cannot tell which version you really ran. Write the version: `nginx:1.27-alpine`.

## A digest is a fingerprint

Every image has a **digest**: a fingerprint calculated from its content. It is written `sha256:` followed by 64 letters and digits. Change one byte of the image and the digest is completely different. Nobody can choose a digest or move it.

You can use a digest in place of a tag, with `@`:

```bash
docker pull nginx@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
```

This name can only ever mean one exact image. Professionals use it to **pin** (fix) what runs in production.

| | Tag | Digest |
| --- | --- | --- |
| Looks like | `nginx:1.27` | `nginx@sha256:6564…` |
| Decided by | the publisher | the content itself |
| Can it change? | Yes | Never |

> **Analogy:** a tag is a sticker with a name on a parcel. The sender can move the sticker to another parcel. A digest describes what is *inside* the parcel, so it can never belong to a different one.

Press **play** on the right to watch a tag move. In the lab you move a tag yourself.

---
title: "Images as files: save and load"
scene:
  title: Carrying an image in a file
  grid: [24, 14]
  boxes:
    - {id: a, label: Machine A, at: [0, 1], size: [9.5, 12]}
    - {id: b, label: Machine B, at: [14.5, 1], size: [9.5, 12]}
  nodes:
    - {id: imgA, kind: image, label: "travel:1.0", sub: image, at: [1.5, 2.5], size: [6.5, 4]}
    - {id: tarA, kind: file, label: travel.tar, at: [1.5, 8.5], size: [6.5, 3], hidden: true}
    - {id: tarB, kind: file, label: travel.tar, at: [16, 8.5], size: [6.5, 3], hidden: true}
    - {id: imgB, kind: image, label: "travel:1.0", sub: image, at: [16, 2.5], size: [6.5, 4], hidden: true}
    - {id: gap, kind: note, label: no registry in reach, at: [9.7, 3], size: [4.6, 3]}
  steps:
    - say: "Machine A has an image. Machine B needs it. But there is no registry that both can reach: B has no internet connection, for example."
      do:
        - pulse: [imgA]
    - say: "`docker save -o travel.tar travel:1.0` writes the whole image into **one file**: all its layers, its settings and its name."
      do:
        - send: {from: imgA, to: tarA, tone: purple}
        - show: [tarA]
    - say: "A file can travel in any way you like: on a USB stick, by e-mail, through a shared folder."
      do:
        - send: {from: tarA, to: tarB, label: travel.tar}
        - show: [tarB]
    - say: "`docker load -i travel.tar` on machine B reads the file and stores the image in the engine, under the same name and tag."
      do:
        - send: {from: tarB, to: imgB, tone: purple}
        - show: [imgB]
    - say: "The image on B is identical to the one on A. The price: the file always contains **every** layer. A registry only sends the layers that are missing."
      do:
        - pulse: [tarB]
lab:
  intro: "You will write an image into a file, delete the image, and bring it back from the file."
  setup: |
    docker rm -f zth-tmp >/dev/null 2>&1
    docker rmi travel:1.0 >/dev/null 2>&1
    rm -f ~/travel.tar ~/bundle.tar
    docker pull -q alpine:3.20 >/dev/null 2>&1
    docker run --name zth-tmp alpine:3.20 sh -c 'echo "I travelled inside a tar file." > /message.txt' >/dev/null 2>&1
    docker commit -c 'CMD ["cat", "/message.txt"]' zth-tmp travel:1.0 >/dev/null 2>&1
    docker rm zth-tmp >/dev/null 2>&1
  steps:
    - do: "The lab has prepared an image named `travel:1.0`. It exists **only on this machine**: no registry has it. Run it once to see what it does. `--rm` deletes the container afterwards."
      command: docker run --rm travel:1.0
      expect:
        cmd: '^docker (container )?run\b.*\btravel:1\.0\b'
      note: "It prints one sentence and ends. Now imagine a colleague needs this image, and you have no registry."
    - do: "Write the image into a file in your home folder (`~`). `-o` names the output file."
      command: docker save -o ~/travel.tar travel:1.0
      expect:
        test: |
          tar -xOf ~/travel.tar index.json manifest.json 2>/dev/null | grep -q 'travel:1.0'
      note: "No output means it worked."
    - do: "Look at the file."
      command: ls -lh ~/travel.tar
      expect:
        cmd: '^(ls|ll|du|stat|file)\b.*\btravel\.tar\b'
      note: "One ordinary file of a few megabytes. You could copy it to a USB stick or attach it to an e-mail."
    - do: "Delete the image, as if you were now on a machine that has never seen it."
      command: docker rmi travel:1.0
      expect:
        test: |
          ! docker image inspect travel:1.0 >/dev/null 2>&1
      note: "`Untagged` and `Deleted`: the image is really gone from the engine. Only the file is left."
    - do: "Bring the image back from the file. `-i` names the input file."
      command: docker load -i ~/travel.tar
      expect:
        test: |
          docker image inspect travel:1.0 >/dev/null 2>&1
      note: "`Loaded image: travel:1.0`. The name and the tag came out of the archive. Run `docker run --rm travel:1.0` again if you want proof."
    - do: "Your turn: pack **two** images, `alpine:3.20` and `travel:1.0`, into one archive named `bundle.tar` in your home folder."
      solution: |
        docker save -o ~/bundle.tar alpine:3.20 travel:1.0
      expect:
        test: |
          tar -xOf ~/bundle.tar index.json manifest.json 2>/dev/null | grep -q 'travel:1.0'
          tar -xOf ~/bundle.tar index.json manifest.json 2>/dev/null | grep -q 'alpine:3.20'
      note: "`docker load -i ~/bundle.tar` would bring back both images in one go."
---
A registry is the normal way to move images. But sometimes there is none that you can use: a server without an internet connection, the closed network of a customer, or you simply want to hand an image to a colleague right now.

For these cases, Docker can turn an image into an ordinary file, and a file back into an image.

## `docker save`: from image to file

```bash
docker save -o travel.tar travel:1.0
```

`-o` (*output*) names the file to write. The result is a **tar archive**: one file that bundles many files, a bit like a zip file. It contains every layer of the image, its settings and its name.

You can put several images into one archive by listing them:

```bash
docker save -o bundle.tar alpine:3.20 travel:1.0
```

## `docker load`: from file to image

```bash
docker load -i travel.tar
```

`-i` (*input*) names the file to read. Docker stores the image exactly as it was saved, and reports what it found:

```text
Loaded image: travel:1.0
```

Same name, same tag, same content as on the machine where it was saved.

> **Common mistake:** saving an image by its ID, as in `docker save -o app.tar 65645c7bb6a0`. The archive then carries no name. After `docker load`, the image exists but is nameless, and `docker run app:1.0` cannot find it. Always save by `name:tag`.

## Registry or file?

| | Registry: `push`, `pull` | File: `save`, `load` |
| --- | --- | --- |
| You need | A registry that both sides can reach | Any way to copy a file |
| What travels | Only the layers the other side lacks | Every layer, every time |
| Good for | Teams, servers, automation | Offline machines, one-off hand-overs |

Use a registry whenever you can. Keep `save` and `load` for the moments when no registry is in reach.

## You have finished Level 3

You can now read any image name, pin an image by its digest, look at its layers, choose a sensible variant, clean up your disk, and move images through a registry or a file.

Finish the lab, then take the **exam** to unlock Level 4, where you build images of your own.

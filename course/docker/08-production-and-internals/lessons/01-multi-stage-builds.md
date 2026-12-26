---
title: "Multi-stage builds: ship only the result"
scene:
  title: Build in one stage, ship another
  grid: [24, 14]
  boxes:
    - {id: s1, label: "Stage 1: build", at: [0, 1], size: [11, 12]}
    - {id: s2, label: "Stage 2: the image", at: [13, 1], size: [11, 12]}
  nodes:
    - {id: go, kind: image, label: "golang:1.25-alpine", sub: compiler and tools, at: [1, 2.5], size: [9, 3]}
    - {id: src, kind: file, label: main.go, sub: source code, at: [1, 6.5], size: [9, 2]}
    - {id: bin, kind: app, label: hello, sub: the compiled program, at: [1, 9.5], size: [9, 2.5], hidden: true}
    - {id: base2, kind: image, label: scratch, sub: an empty image, at: [14, 2.5], size: [9, 3]}
    - {id: bin2, kind: app, label: hello, sub: copied from stage 1, at: [14, 9.5], size: [9, 2.5], hidden: true}
  links:
    - {from: src, to: bin}
    - {from: bin, to: bin2}
  steps:
    - say: "A Dockerfile may contain several `FROM` lines. Each one starts a new **stage**. Stage 1 begins from an image that contains the Go compiler."
      do:
        - pulse: [go]
    - say: "`COPY` and `RUN go build` work as you know them: the source code goes in, and the compiler produces one program file."
      do:
        - send: {from: src, to: bin, label: go build}
        - show: [bin]
    - say: "This stage is now heavy: a compiler, its tools, your source code. The program needs none of that to *run*."
      do:
        - set: {id: go, tone: amber, sub: hundreds of megabytes}
        - pulse: [go, src]
    - say: "The second `FROM` starts again from almost nothing. `scratch` is a special, completely empty image."
      do:
        - pulse: [base2]
    - say: "`COPY --from=build` takes just the program out of stage 1 and puts it into stage 2."
      do:
        - send: {from: bin, to: bin2, label: COPY --from, tone: purple}
        - show: [bin2]
    - say: "Only the **last** stage becomes your image. Stage 1 is left behind: the image now takes about 12 MB on disk instead of more than 400 MB."
      do:
        - focus: [s2, base2, bin2]
        - set: {id: bin2, sub: all that you ship, state: ok}
lab:
  intro: "You will build the same small web server twice: first in one stage, then in two, and compare the images."
  setup: |
    docker rm -f hello >/dev/null 2>&1 || true
  steps:
    - do: "This is a complete web server written in Go. You do not need to read Go: it answers every request with one line of text, on port 8080. Create the file."
      file:
        path: hello/main.go
        content: |
          package main

          import (
              "fmt"
              "net/http"
          )

          func main() {
              http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
                  fmt.Fprintln(w, "Hello from a tiny image!")
              })
              fmt.Println("listening on port 8080")
              http.ListenAndServe(":8080", nil)
          }
      solution: |
        mkdir -p ~/hello
        cat > ~/hello/main.go <<'EOF'
        package main

        import (
            "fmt"
            "net/http"
        )

        func main() {
            http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
                fmt.Fprintln(w, "Hello from a tiny image!")
            })
            fmt.Println("listening on port 8080")
            http.ListenAndServe(":8080", nil)
        }
        EOF
      expect:
        test: |
          grep -q 'ListenAndServe' ~/hello/main.go
    - do: "First the way you know from Level 4: a single stage that starts from the Go image, compiles, and stays as it is. Create this Dockerfile, then build it. The first build downloads the Go image and compiles the program, so give it a minute or two."
      file:
        path: hello/Dockerfile
        content: |
          FROM golang:1.25-alpine
          WORKDIR /src
          COPY main.go .
          RUN CGO_ENABLED=0 go build -o /hello main.go
          CMD ["/hello"]
      command: docker build -t hello:big ~/hello
      solution: |
        mkdir -p ~/hello
        cat > ~/hello/Dockerfile <<'EOF'
        FROM golang:1.25-alpine
        WORKDIR /src
        COPY main.go .
        RUN CGO_ENABLED=0 go build -o /hello main.go
        CMD ["/hello"]
        EOF
        docker build -t hello:big ~/hello
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello:big\b'
        test: |
          docker image inspect hello:big >/dev/null 2>&1
      note: "`go build -o /hello main.go` compiled the source into one program file, `/hello`. `CGO_ENABLED=0` made it a **static** program: it needs no other file from the system."
    - do: "Look at the size of the image you just built. A name after `docker images` limits the list to that repository."
      command: docker images hello
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "`DISK USAGE` (Level 3: the space on your disk) is over 400 MB, for a program that prints one line. Nearly all of it is the Go compiler, which the running program never uses."
    - do: "Now two stages. The first four lines are the same, plus a name: `AS build`. The second stage starts from `scratch` and copies only the program. Replace the Dockerfile, then build under a new tag."
      file:
        path: hello/Dockerfile
        content: |
          FROM golang:1.25-alpine AS build
          WORKDIR /src
          COPY main.go .
          RUN CGO_ENABLED=0 go build -o /hello main.go

          FROM scratch
          COPY --from=build /hello /hello
          CMD ["/hello"]
      command: docker build -t hello:small ~/hello
      solution: |
        cat > ~/hello/Dockerfile <<'EOF'
        FROM golang:1.25-alpine AS build
        WORKDIR /src
        COPY main.go .
        RUN CGO_ENABLED=0 go build -o /hello main.go

        FROM scratch
        COPY --from=build /hello /hello
        CMD ["/hello"]
        EOF
        docker build -t hello:small ~/hello
      expect:
        cmd: '^docker (image |buildx )?build\b.*\bhello:small\b'
        test: |
          grep -q 'COPY --from' ~/hello/Dockerfile
          [ "$(docker image inspect -f '{{.Size}}' hello:small 2>/dev/null)" -lt 40000000 ]
      note: "This build took only a moment. The steps of the first stage are marked `CACHED`: they are the same instructions as before, so the build cache from Level 4 reused them."
    - do: "Compare the two images."
      command: docker images hello
      expect:
        cmd: '^docker (images|image (ls|list))\b'
      note: "`hello:small` takes about 12 MB on disk instead of over 400 MB, and its `CONTENT SIZE`, the part that is downloaded, fell from over 80 MB to about 4 MB. Same program, same behaviour."
    - do: "Run the small image and publish its port 8080 as port 8081 of the lab."
      command: docker run -d --name hello -p 8081:8080 hello:small
      expect:
        test: |
          [ "$(docker inspect -f '{{.Config.Image}}' hello 2>/dev/null)" = hello:small ]
          curl -fsS --max-time 5 --retry 5 --retry-connrefused --retry-delay 1 http://localhost:8081/ | grep -q 'tiny image'
      note: "Try `curl localhost:8081`: it answers, with no Linux distribution underneath. Then try `docker exec hello sh`: it fails, because the image contains no shell. Nothing to attack, but also nothing to debug with."
    - do: "Your turn. Build **only the first stage** of the same Dockerfile, as the image `hello:build`. The lesson shows the option that stops a build at a named stage."
      solution: |
        docker build --target build -t hello:build ~/hello
      expect:
        test: |
          [ "$(docker image inspect -f '{{.Config.WorkingDir}}' hello:build 2>/dev/null)" = /src ]
      note: "`hello:build` is the big stage with the compiler inside: `docker run --rm hello:build go version` works there. Teams use `--target` to run tests in the build stage, or to look around in it when a build fails."
---
In Level 4, an image contained everything its Dockerfile touched. For a compiled program that is a waste. The **compiler** (the tool that turns source code into a program) and the source code are needed to *build* the app, but not to *run* it. Shipping them makes the image slow to download, and hands an attacker more tools to work with.

## Two stages in one Dockerfile

A **multi-stage build** uses several `FROM` lines. Each `FROM` starts a new **stage** with its own base image. A later stage can copy files out of an earlier one, and only the **last** stage becomes the image.

```dockerfile
FROM golang:1.25-alpine AS build
WORKDIR /src
COPY main.go .
RUN CGO_ENABLED=0 go build -o /hello main.go

FROM scratch
COPY --from=build /hello /hello
CMD ["/hello"]
```

- `AS build` gives the first stage a name.
- `COPY --from=build` copies from that stage instead of from your folder.
- `CGO_ENABLED=0` asks Go for a **static** program: one file that needs no other file from the system. Only such a program can run in an empty image.

`docker build --target build …` stops at the named stage and makes an image of it. That is handy to debug a build, or to run tests where the tools still are.

## What goes into the last stage

| Base | What it contains | Good for |
| --- | --- | --- |
| `alpine` | A tiny Linux with a shell and a package manager, about 8 MB | Most apps |
| `-slim` tags | Debian with the extras removed | Apps that need Debian's libraries |
| *distroless* images | Only the libraries a program needs: no shell, no package manager | Python, Java, Node apps |
| `scratch` | Nothing at all | Static programs (Go, Rust, C) |

Every package in an image can contain security holes. Scanners such as Docker Scout or Trivy compare the packages in an image with public lists of known holes. (The lab has no scanner installed.) Fewer packages means a shorter list and less to patch.

> **Careful:** an image without a shell cannot be entered with `docker exec … sh`. Lesson 7 shows how to look inside anyway.

## Pin what you build on

`FROM golang` means `golang:latest`: maybe a different image next month. Write the version, as in `golang:1.25-alpine`. When a build must be repeatable byte for byte, add the digest you met in Level 3:

```dockerfile
FROM alpine:3.20@sha256:…
```

A tag can be moved to new content. A digest cannot.

Press **play** on the right, then build the same program both ways.

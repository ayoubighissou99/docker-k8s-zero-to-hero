# Security

## How the lab is isolated

The course runs in one container, "the lab". Inside it are a private Docker
engine, an optional Kubernetes cluster, a terminal and the course itself.

- Commands typed in the course terminal run **inside the lab**. They cannot
  see your own Docker containers, images or files.
- The course web page is published on **`127.0.0.1` only**. Other computers on
  your network cannot reach it.
- The lab refuses requests that do not come from its own page: it checks the
  `Host` and `Origin` of every request and websocket, so a website open in
  another browser tab cannot send commands to your terminal.
- Web pages served by containers you start are shown in the Preview tab inside
  a sandbox: they cannot call the course's own API.

## What you should know

- The lab container is started with Docker's `--privileged` flag. Running a
  Docker engine inside a container needs it. With Docker Desktop (macOS,
  Windows, Linux) the lab is privileged inside Docker Desktop's virtual
  machine, not on your computer itself. With Docker Engine installed directly
  on Linux, a privileged container has root-level access to the host kernel;
  treat the lab as you would treat any software you run as an administrator.
- The terminal in the lab is a real root shell (inside the lab). Only run
  images and commands you would be comfortable running in a test machine.
- Do not change the launcher to publish the course on `0.0.0.0`, and do not
  put it behind a public URL: anyone who can open the page can use the
  terminal.
- The lab downloads container images from Docker Hub and other public
  registries when exercises ask for them.

## Reporting a problem

Please report security problems privately through GitHub's
["Report a vulnerability"](../../security/advisories/new) button on this
repository, not in a public issue. You will get an answer within a few days.

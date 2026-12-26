---
title: Containers that come back by themselves
scene:
  title: Who restarts a container that stops?
  grid: [24, 14]
  nodes:
    - {id: you, kind: terminal, label: You, at: [0, 5], size: [5, 4]}
    - {id: eng, kind: engine, label: Docker engine, sub: "policy: no", at: [8, 4.5], size: [6, 5]}
    - {id: app, kind: container, label: app, sub: running, at: [17, 4.5], size: [7, 5], state: running}
    - {id: cnt, kind: note, label: "restarts: 0", at: [15, 11], size: [9, 2]}
  links:
    - {from: you, to: eng}
    - {from: eng, to: app}
  steps:
    - say: "The program in a container crashes during the night. With the default policy, `no`, the engine does nothing: the container stays down until somebody starts it."
      do:
        - set: {id: app, state: error, sub: exited (1)}
        - pulse: [app]
    - say: "A **restart policy** tells the engine what to do when a container stops. You choose it with `--restart`, here `on-failure`."
      do:
        - send: {from: you, to: eng, label: --restart on-failure}
        - set: {id: eng, sub: "policy: on-failure"}
    - say: "`on-failure`: the program ended with an **error** (an exit code other than 0), so the engine starts the container again."
      do:
        - send: {from: eng, to: app, label: start again, tone: green}
        - set: {id: app, state: running, sub: running}
        - set: {id: cnt, label: "restarts: 1", tone: green}
    - say: "If the program ends **normally** (exit code 0), `on-failure` leaves the container stopped. The policy `always` would restart it even then."
      do:
        - set: {id: app, state: stopped, sub: exited (0)}
        - pulse: [eng]
    - say: "`docker stop` is your decision, and no policy fights it: the container stays stopped."
      do:
        - set: {id: app, state: running, sub: running}
        - send: {from: you, to: eng, label: stop}
        - set: {id: app, state: stopped, sub: stopped by you}
    - say: "After the engine itself restarts (a reboot, for example), `always` starts its containers again, even those you stopped by hand. `unless-stopped` leaves those stopped."
      do:
        - set: {id: eng, sub: "policy: always"}
        - pulse: [eng]
        - send: {from: eng, to: app, label: start, tone: green}
        - set: {id: app, state: running, sub: running}
lab:
  intro: "You will watch a container crash, give it a restart policy, and see the engine bring it back."
  setup: |
    docker rm -f flaky keeper >/dev/null 2>&1 || true
  steps:
    - do: "Start a container that imitates a crashing app. `sh -c \"…\"` makes the shell run the short script between the quotes: print `started`, wait 3 seconds, then end with exit code 1, which means *error*."
      command: docker run -d --name flaky alpine sh -c "echo started; sleep 3; exit 1"
      wait: 15
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' flaky 2>/dev/null)" = exited ]
          [ "$(docker inspect -f '{{.State.ExitCode}}' flaky 2>/dev/null)" = 1 ]
      note: "Three seconds after it started, the container was down, and it stays down."
    - do: "Look at it."
      command: docker ps -a
      expect:
        cmd: '^docker (ps|container (ls|list)) .*(-[a-z]*a[a-z]*|--all)\b'
      note: "`Exited (1)`. Without a restart policy, nobody brings it back."
    - do: "Give the existing container the policy `on-failure`. `docker update` changes a setting without creating a new container."
      command: docker update --restart on-failure flaky
      expect:
        test: |
          [ "$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' flaky 2>/dev/null)" = on-failure ]
      note: "Nothing happens yet: a policy acts when the container **stops**, and this one has already stopped."
    - do: "Start it by hand, once. Then wait about ten seconds."
      command: docker start flaky
      wait: 30
      expect:
        test: |
          [ "$(docker inspect -f '{{.RestartCount}}' flaky 2>/dev/null)" -ge 1 ]
      note: "Watch the card of `flaky` in the picture on the right: it stops and comes back, again and again. Each time its program fails, the engine starts it again."
    - do: "Ask the engine how many times it has restarted `flaky`."
      command: "docker inspect --format '{{.RestartCount}}' flaky"
      expect:
        cmd: '^docker (container )?inspect\b.*\s(-f|--format)\b.*RestartCount.*\bflaky\b'
      note: "Run it again in a few seconds and the number is higher. `docker logs flaky` shows one `started` line for every start."
    - do: "Now stop it yourself. This can take up to ten seconds: `docker stop` first asks politely, and this little script does not listen."
      command: docker stop flaky
      wait: 15
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Status}}' flaky 2>/dev/null)" = exited ]
          [ "$(docker inspect -f '{{.State.Restarting}}' flaky 2>/dev/null)" = false ]
      note: "It stays down this time. A restart policy reacts to crashes, not to your own `docker stop`."
    - do: "Your turn: start a container named `keeper` from the `nginx` image, in the background, with the restart policy `unless-stopped`."
      solution: |
        docker run -d --name keeper --restart unless-stopped nginx
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' keeper 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' keeper 2>/dev/null)" = unless-stopped ]
          docker inspect -f '{{.Config.Image}}' keeper | grep -q '^nginx'
      note: "`keeper` will now survive a crash of nginx and a restart of the Docker engine. You have finished the lessons of this level."
---
A container stops when its main program ends. Programs crash, and machines reboot. On a server, nobody is watching at three in the morning to type `docker start`. Docker can do it for you.

## The four policies

A **restart policy** is a rule that tells the engine what to do when a container stops. You choose it with `--restart` when you create the container:

```bash
docker run -d --name web --restart unless-stopped nginx
```

| Policy | The engine restarts the container… |
| --- | --- |
| `no` (the default) | never |
| `on-failure` | when its program ends with an error, that is, an exit code other than 0 |
| `always` | whenever it stops by itself, whatever the exit code |
| `unless-stopped` | like `always`; the difference shows only after an engine restart (see below) |

> **Analogy:** a restart policy is the instruction you leave with a night guard. "If the machine stops, switch it on again" (`always`). "Only if it stopped because of a fault" (`on-failure`). "Do not touch it" (`no`).

## Three details that matter

**Your own stop wins.** After `docker stop`, no policy starts the container again straight away.

**`always` and `unless-stopped` differ only after an engine restart**, for example when the machine reboots. `always` then starts its containers again, even those you had stopped by hand. `unless-stopped` leaves those stopped. For most services, `unless-stopped` is the comfortable choice.

**A crash loop is slowed down.** If a container fails again and again, the engine waits a little longer before each new attempt, so a broken container does not keep the machine busy.

## Changing and checking the policy

Ports and environment variables are fixed when a container is created. The restart policy is an exception: `docker update` changes it on an existing container.

```bash
docker update --restart on-failure web
docker inspect --format '{{.HostConfig.RestartPolicy.Name}}' web
docker inspect --format '{{.RestartCount}}' web
```

The first `inspect` prints the policy, the second how many times the engine has restarted the container.

> **Good to know:** `--restart` and `--rm` cannot be combined. One says "bring it back", the other says "throw it away", so Docker refuses the pair.

> **Remember:** a restart policy brings a container back. It does not repair it. When the restart count keeps growing, read `docker logs` to find out why the program fails.

Finish the lab, then take the **exam** to unlock Level 3.

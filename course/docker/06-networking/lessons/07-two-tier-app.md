---
title: A two-tier app, by hand
scene:
  title: One private network, one published port
  grid: [24, 14]
  boxes:
    - {id: lab, label: Lab machine, at: [6.5, 0], size: [17.5, 14]}
    - {id: net, label: counter-net, at: [13.5, 1], size: [9.5, 12], tone: teal, hidden: true}
  nodes:
    - {id: out, kind: browser, label: You, sub: curl or Preview, at: [0, 5], size: [5, 4]}
    - {id: port, kind: box, label: port 3067, at: [7.5, 6], size: [5, 2], tone: amber, hidden: true}
    - {id: web, kind: container, label: counter-web, sub: "Python, port 8000", at: [14.75, 2.5], size: [7, 3.5], hidden: true}
    - {id: db, kind: db, label: counter-db, sub: "Redis, port 6379", at: [14.75, 8.5], size: [7, 3.5], hidden: true}
  links:
    - {from: out, to: port}
    - {from: port, to: web}
    - {from: web, to: db}
  steps:
    - say: "`docker network create counter-net`: a private network for this application and nothing else."
      do:
        - show: [net]
    - say: "The database goes first: Redis on `counter-net`, with **no** published port. Only members of this network can talk to it."
      do:
        - show: [db]
        - set: {id: db, state: running}
    - say: "The web tier joins the same network. `-e REDIS_HOST=counter-db` gives the program the **name** of its database, and `-p 3067:8000` opens one door to the outside."
      do:
        - show: [web, port]
        - set: {id: web, state: running}
    - say: "You ask for the page. The request enters through port 3067 of the lab machine and is forwarded to port 8000 of `counter-web`."
      do:
        - send: {from: out, to: port, label: GET /}
        - send: {from: port, to: web, label: GET /}
    - say: "`counter-web` looks up the name `counter-db` in the network's DNS, connects to port 6379, and asks Redis to add 1 to the counter."
      do:
        - send: {from: web, to: db, label: INCR visits}
        - send: {from: db, to: web, label: "1", tone: green}
    - say: "The page travels back with the new number."
      do:
        - send: {from: web, to: out, label: visitor number 1, tone: green}
    - say: "Nobody outside can reach Redis: it has no published port, and outsiders are not on `counter-net`. Two small decisions do all the protecting."
      do:
        - focus: [net, db, out]
        - set: {id: out, sub: cannot reach Redis}
        - pulse: [db]
lab:
  intro: "You will build the whole application: one file, one network, two containers."
  setup: |
    docker rm -f counter-web counter-db >/dev/null 2>&1 || true
    docker network rm counter-net >/dev/null 2>&1 || true
  steps:
    - do: "Create the program of the web tier. It answers every visit to `/` with a number, and keeps that number in Redis. Read the comments: the only thing it knows about its database is a **name**, taken from the environment variable `REDIS_HOST`."
      file:
        path: counter/app.py
        content: |
          # A tiny web page that counts its visitors in Redis.
          import os
          import socket
          from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

          # The NAME of the Redis container. Docker's DNS turns it into an address.
          REDIS_HOST = os.environ.get("REDIS_HOST", "db")


          def count_visit():
              """Ask Redis to add 1 to the number stored under "visits"."""
              with socket.create_connection((REDIS_HOST, 6379), timeout=3) as conn:
                  conn.sendall(b"INCR visits\r\n")
                  reply = conn.recv(64).decode()      # Redis answers ":7"
              return int(reply[1:])


          class Page(BaseHTTPRequestHandler):
              def do_GET(self):
                  if self.path != "/":
                      self.send_error(404)
                      return
                  try:
                      status, text = 200, f"Hello! You are visitor number {count_visit()}.\n"
                  except (OSError, ValueError) as error:
                      status, text = 500, f"Cannot reach Redis at '{REDIS_HOST}': {error}\n"
                  self.send_response(status)
                  self.send_header("Content-Type", "text/plain; charset=utf-8")
                  self.end_headers()
                  self.wfile.write(text.encode())


          print(f"Listening on port 8000. Redis host: {REDIS_HOST}", flush=True)
          ThreadingHTTPServer(("", 8000), Page).serve_forever()
      solution: |
        mkdir -p ~/counter
        cat > ~/counter/app.py <<'EOF'
        # A tiny web page that counts its visitors in Redis.
        import os
        import socket
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        # The NAME of the Redis container. Docker's DNS turns it into an address.
        REDIS_HOST = os.environ.get("REDIS_HOST", "db")


        def count_visit():
            """Ask Redis to add 1 to the number stored under "visits"."""
            with socket.create_connection((REDIS_HOST, 6379), timeout=3) as conn:
                conn.sendall(b"INCR visits\r\n")
                reply = conn.recv(64).decode()      # Redis answers ":7"
            return int(reply[1:])


        class Page(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path != "/":
                    self.send_error(404)
                    return
                try:
                    status, text = 200, f"Hello! You are visitor number {count_visit()}.\n"
                except (OSError, ValueError) as error:
                    status, text = 500, f"Cannot reach Redis at '{REDIS_HOST}': {error}\n"
                self.send_response(status)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.end_headers()
                self.wfile.write(text.encode())


        print(f"Listening on port 8000. Redis host: {REDIS_HOST}", flush=True)
        ThreadingHTTPServer(("", 8000), Page).serve_forever()
        EOF
      expect:
        test: |
          grep -q 'INCR visits' ~/counter/app.py
          grep -q 'REDIS_HOST' ~/counter/app.py
    - do: "Create a private network for the application."
      command: docker network create counter-net
      expect:
        test: |
          docker network inspect counter-net >/dev/null 2>&1
    - do: "Start the data tier: Redis, on that network. There is **no** `-p`: nobody outside needs to reach the database."
      command: docker run -d --name counter-db --network counter-net redis:7-alpine
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' counter-db 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' counter-db | grep -q '"counter-net"'
    - do: "Start the web tier. Same network; `-e REDIS_HOST=counter-db` tells the program the name of its database; `-p 3067:8000` publishes its port; `-v ~/counter:/app:ro` gives it your `counter` folder as a read-only bind mount; the last words are the command to run."
      command: docker run -d --name counter-web --network counter-net -e REDIS_HOST=counter-db -p 3067:8000 -v ~/counter:/app:ro python:3.12-alpine python /app/app.py
      wait: 30
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' counter-web 2>/dev/null)" = true ]
          docker inspect -f '{{json .NetworkSettings.Networks}}' counter-web | grep -q '"counter-net"'
          docker port counter-web 8000 | grep -q ':3067$'
          curl -s -o /dev/null --max-time 5 http://localhost:3067/ready
      note: "The picture shows the finished layout: both containers on `counter-net`, and one port tag, `3067 → 8000`, on `counter-web` only."
    - do: "Visit the page. Run the command a few times (or open port 3067 in the **Preview** tab)."
      command: curl http://localhost:3067
      expect:
        cmd: '^curl\b.*\b(localhost|127\.0\.0\.1):3067\b'
      note: "The number goes up at every visit. Your request reached `counter-web` through the published port, and `counter-web` reached Redis by the name `counter-db`."
    - do: "Check what is published for the database."
      command: docker port counter-db
      expect:
        cmd: '^docker (container )?port\b.*\bcounter-db\b'
      note: "Nothing is printed: no port of `counter-db` is published. From outside Docker, the database cannot be reached. (`6379/tcp` in `docker ps` is only the `EXPOSE` label of the image.)"
    - do: "Your turn: read the counter straight from the database. Run `redis-cli -h counter-db get visits` in a throw-away container from the image `redis:7-alpine`. Put that container where it can find `counter-db` by name."
      solution: |
        docker run --rm --network counter-net redis:7-alpine redis-cli -h counter-db get visits
      expect:
        cmd: '^docker (container )?run\b.*--(network|net)[= ]counter-net\b.*\bredis-cli\b.*\bget visits\b'
      note: "The same number as on the page. The tools container could read it only because you put it on `counter-net`. Leave out `--network counter-net` and the name `counter-db` is unknown."
---
You now have every piece. Time to assemble a small real application by hand: a web page that counts its visitors and keeps the number in **Redis** (a small, fast database that stores values under names).

This is the classic **two-tier** layout: a web tier that people visit, and a data tier behind it that only the web tier may touch.

## The plan

| Piece | Network | Published port |
| --- | --- | --- |
| `counter-db` (image `redis:7-alpine`) | `counter-net` | **none** |
| `counter-web` (a small Python program) | `counter-net` | `3067` → `8000` |

```bash
docker network create counter-net
docker run -d --name counter-db --network counter-net redis:7-alpine
docker run -d --name counter-web --network counter-net -e REDIS_HOST=counter-db \
  -p 3067:8000 -v ~/counter:/app:ro python:3.12-alpine python /app/app.py
```

Read the last command piece by piece: the same network as the database; an environment variable (Level 2) that gives the program the **name** of its database; one published port; the program's folder as a read-only bind mount (Level 5).

Two decisions do all the protecting: the database has **no published port**, and it sits on a network that **only its client** has joined.

## When a connection fails

Read the error message first. It tells you how far the request got:

| The message | What it means | Where to look |
| --- | --- | --- |
| `bad address`, or "name does not resolve" | The name is unknown: no shared user-defined network, or a typing mistake | `docker network inspect NETWORK` |
| `Connection refused` | The container was reached, but nothing listens on that port: wrong port, or the program is not running | `docker ps`, `docker logs NAME` |
| A long silence, then `timed out` | The request never arrived: no shared network | `docker inspect` on both containers |
| It works between containers, but not from outside | The port is not published, or only on `127.0.0.1` | `docker port NAME` |

Then test from where the caller stands: `docker exec` into the calling container, or start a throw-away tools container on the same network.

> **In short:** one network per application, names instead of addresses, publish only what outsiders need.

You typed three long commands for two containers. Level 7 introduces **Compose**, which writes all of this down in one file. Finish the lab, then take the **exam** to unlock it.

---
title: "Capstone: build your own three-service app"
scene:
  title: One request through three services
  grid: [24, 16]
  boxes:
    - {id: front, label: network front, at: [6, 5.5], size: [12, 7.5], tone: blue}
    - {id: back, label: network back, at: [12, 4.5], size: [12, 9], tone: purple}
  nodes:
    - {id: you, kind: browser, label: You, sub: port 8096, at: [0, 7.5], size: [5, 3.5]}
    - {id: src, kind: folder, label: ./api, sub: Dockerfile + code, at: [12, 0], size: [6, 3]}
    - {id: web, kind: container, label: web, sub: nginx, at: [6.5, 7.5], size: [5, 3.5], hidden: true}
    - {id: api, kind: container, label: api, sub: your code, at: [12.5, 7.5], size: [5, 3.5], hidden: true}
    - {id: redis, kind: container, label: redis, sub: database, at: [18.5, 7.5], size: [5, 3.5], hidden: true}
    - {id: vol, kind: volume, label: redis-data, at: [18.25, 14], size: [5.5, 2]}
  links:
    - {from: you, to: web}
    - {from: web, to: api}
    - {from: api, to: redis}
    - {from: redis, to: vol}
  steps:
    - say: "The service `api` has `build: ./api` instead of an image name. `docker compose up` first builds an image from the Dockerfile in that folder, and calls it `counter-api`."
      do:
        - pulse: [src]
        - send: {from: src, to: api, label: build, tone: purple}
        - show: [api]
        - set: {id: api, state: pending, sub: image built}
    - say: "Then the start-up order. `redis` comes first, and Compose waits until its healthcheck reports `healthy`."
      do:
        - show: [redis]
        - set: {id: redis, state: pending}
        - pulse: [redis]
        - set: {id: redis, state: running}
    - say: "Only then does `api` start, because it waits for `service_healthy`. `web` depends on `api`, so it comes last."
      do:
        - set: {id: api, state: running, sub: your code}
        - show: [web]
        - set: {id: web, state: running}
    - say: "A request arrives on port 8096, the only published port. `web` passes it to `api` over the network `front`, using the service name as the address."
      do:
        - send: {from: you, to: web, label: GET /}
        - send: {from: web, to: api, label: "api:8000"}
    - say: "`api` asks `redis` to add 1 to the counter, over the network `back`. `web` is not on `back`: it cannot reach the database at all."
      do:
        - send: {from: api, to: redis, label: INCR visits}
        - send: {from: redis, to: vol, tone: amber}
    - say: "The number is saved in the volume, and the answer travels back the same way."
      do:
        - send: {from: redis, to: api, label: "7", tone: green}
        - send: {from: api, to: web, tone: green}
        - send: {from: web, to: you, label: visitor 7, tone: green}
    - say: "After you change your code, `docker compose up -d --build` rebuilds the image and recreates only `api`. The counter in the volume is not touched."
      do:
        - send: {from: src, to: api, label: rebuild, tone: purple}
        - pulse: [api]
lab:
  intro: "You build a visit counter out of three services. Four small files, then one command."
  setup: |
    docker compose -p counter down -v --remove-orphans >/dev/null 2>&1 || true
    docker rmi counter-api >/dev/null 2>&1 || true
    rm -rf ~/counter
  steps:
    - do: "Start with your own code: a small Python web server. For each visit it asks Redis to add 1 to a counter, then answers with the new number. You do not need to know Python: just note that it reaches Redis at the host name in `REDIS_HOST`, and that it stops at once if Redis does not answer when it starts."
      file:
        path: counter/api/app.py
        content: |
          import os
          import signal
          import socket
          import sys
          from http.server import BaseHTTPRequestHandler, HTTPServer

          REDIS_HOST = os.environ.get("REDIS_HOST", "redis")
          GREETING = open("greeting.txt").read().strip()


          def ask_redis(command):
              """Send one command to Redis and return its answer as text."""
              with socket.create_connection((REDIS_HOST, 6379), timeout=2) as conn:
                  conn.sendall(command.encode() + b"\r\n")
                  return conn.recv(100).decode().strip()


          class Handler(BaseHTTPRequestHandler):
              def do_GET(self):
                  if self.path != "/":
                      self.send_error(404)
                      return
                  visits = ask_redis("INCR visits").lstrip(":")
                  text = f"{GREETING} You are visitor number {visits}.\n"
                  self.send_response(200)
                  self.send_header("Content-Type", "text/plain")
                  self.end_headers()
                  self.wfile.write(text.encode())


          ask_redis("PING")  # stop here, with an error, if Redis does not answer
          signal.signal(signal.SIGTERM, lambda *args: sys.exit(0))  # stop quickly when asked
          print("api: ready on port 8000", flush=True)
          HTTPServer(("", 8000), Handler).serve_forever()
      solution: |
        mkdir -p ~/counter/api
        cat > ~/counter/api/app.py <<'EOF'
        import os
        import signal
        import socket
        import sys
        from http.server import BaseHTTPRequestHandler, HTTPServer

        REDIS_HOST = os.environ.get("REDIS_HOST", "redis")
        GREETING = open("greeting.txt").read().strip()


        def ask_redis(command):
            """Send one command to Redis and return its answer as text."""
            with socket.create_connection((REDIS_HOST, 6379), timeout=2) as conn:
                conn.sendall(command.encode() + b"\r\n")
                return conn.recv(100).decode().strip()


        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path != "/":
                    self.send_error(404)
                    return
                visits = ask_redis("INCR visits").lstrip(":")
                text = f"{GREETING} You are visitor number {visits}.\n"
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(text.encode())


        ask_redis("PING")  # stop here, with an error, if Redis does not answer
        signal.signal(signal.SIGTERM, lambda *args: sys.exit(0))  # stop quickly when asked
        print("api: ready on port 8000", flush=True)
        HTTPServer(("", 8000), Handler).serve_forever()
        EOF
      expect:
        test: |
          grep -q 'INCR visits' ~/counter/api/app.py
    - do: "The program reads its greeting from a second file in the same folder."
      file:
        path: counter/api/greeting.txt
        content: |
          Hello!
      solution: |
        mkdir -p ~/counter/api
        cat > ~/counter/api/greeting.txt <<'EOF'
        Hello!
        EOF
      expect:
        test: |
          [ -s ~/counter/api/greeting.txt ]
    - do: "Next, the Dockerfile that packs both files into an image. Nothing new here: it is the kind of Dockerfile you wrote in Level 4."
      file:
        path: counter/api/Dockerfile
        content: |
          FROM python:3.12-alpine
          WORKDIR /app
          COPY . .
          EXPOSE 8000
          CMD ["python", "app.py"]
      solution: |
        mkdir -p ~/counter/api
        cat > ~/counter/api/Dockerfile <<'EOF'
        FROM python:3.12-alpine
        WORKDIR /app
        COPY . .
        EXPOSE 8000
        CMD ["python", "app.py"]
        EOF
      expect:
        test: |
          grep -q '^FROM python' ~/counter/api/Dockerfile
    - do: "The front door is nginx. This small configuration file tells it to pass every request on to the service `api`, port 8000."
      file:
        path: counter/web/default.conf
        content: |
          server {
              listen 80;
              location / {
                  proxy_pass http://api:8000;
              }
          }
      solution: |
        mkdir -p ~/counter/web
        cat > ~/counter/web/default.conf <<'EOF'
        server {
            listen 80;
            location / {
                proxy_pass http://api:8000;
            }
        }
        EOF
      expect:
        test: |
          grep -q 'proxy_pass http://api:8000' ~/counter/web/default.conf
    - do: "Now the Compose file that ties it all together. Read it line by line: you know every key. Then start the project. The first `up` builds the image for `api`, so it takes a little longer."
      file:
        path: counter/compose.yaml
        content: |
          services:
            web:
              image: nginx:1.27-alpine
              ports:
                - "${WEB_PORT:-8096}:80"
              volumes:
                - ./web/default.conf:/etc/nginx/conf.d/default.conf:ro
              networks:
                - front
              depends_on:
                - api

            api:
              build: ./api
              environment:
                REDIS_HOST: redis
              networks:
                - front
                - back
              depends_on:
                redis:
                  condition: service_healthy

            redis:
              image: redis:7-alpine
              volumes:
                - redis-data:/data
              networks:
                - back
              healthcheck:
                test: ["CMD", "redis-cli", "ping"]
                interval: 3s
                timeout: 2s
                retries: 5

          networks:
            front:
            back:

          volumes:
            redis-data:
      command: cd ~/counter && docker compose up -d
      solution: |
        mkdir -p ~/counter
        cat > ~/counter/compose.yaml <<'EOF'
        services:
          web:
            image: nginx:1.27-alpine
            ports:
              - "${WEB_PORT:-8096}:80"
            volumes:
              - ./web/default.conf:/etc/nginx/conf.d/default.conf:ro
            networks:
              - front
            depends_on:
              - api

          api:
            build: ./api
            environment:
              REDIS_HOST: redis
            networks:
              - front
              - back
            depends_on:
              redis:
                condition: service_healthy

          redis:
            image: redis:7-alpine
            volumes:
              - redis-data:/data
            networks:
              - back
            healthcheck:
              test: ["CMD", "redis-cli", "ping"]
              interval: 3s
              timeout: 2s
              retries: 5

        networks:
          front:
          back:

        volumes:
          redis-data:
        EOF
        cd ~/counter && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{.State.Running}}' counter-web-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Running}}' counter-api-1 2>/dev/null)" = true ]
          [ "$(docker inspect -f '{{.State.Health.Status}}' counter-redis-1 2>/dev/null)" = healthy ]
      wait: 30
      note: "Compose built the image `counter-api`, created two networks and a volume, waited for `redis` to be healthy, then started `api` and finally `web`. `docker compose ps` shows all three."
    - do: "Visit the application. Run the command two or three times."
      command: curl localhost:8096
      solution: |
        curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 5 localhost:8096
      expect:
        cmd: '^curl\b.*\b8096\b'
        test: |
          curl -fsS --max-time 5 http://localhost:8096 | grep -q 'visitor number'
      wait: 10
      note: "The number goes up with every visit. Your request went to `web`, which passed it to `api`, which asked `redis`. You can also open port 8096 in the **Preview** tab on the right."
    - do: "Change your code: replace the greeting. Then run `up -d` with `--build`, so that Compose builds the image again before it compares it with what is running."
      file:
        path: counter/api/greeting.txt
        content: |
          Welcome back!
      command: cd ~/counter && docker compose up -d --build
      solution: |
        cat > ~/counter/api/greeting.txt <<'EOF'
        Welcome back!
        EOF
        cd ~/counter && docker compose up -d --build
      expect:
        test: |
          curl -fsS --max-time 5 http://localhost:8096 | grep -q 'Welcome back'
      wait: 15
      note: "Only `api` was recreated. `redis` kept running, so the count simply continued. Without `--build`, Compose would have found nothing to do, and the old greeting would still be there."
    - do: "Your turn: make the application answer on port **8097** instead of 8096, without editing `compose.yaml`. Look at how the file writes the port of `web`, and remember where Compose looks for such values."
      solution: |
        echo 'WEB_PORT=8097' > ~/counter/.env
        cd ~/counter && docker compose up -d
      expect:
        test: |
          [ "$(docker inspect -f '{{(index (index .NetworkSettings.Ports "80/tcp") 0).HostPort}}' counter-web-1 2>/dev/null)" = 8097 ]
          grep -q 'WEB_PORT:-8096' ~/counter/compose.yaml
          curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 5 http://localhost:8097 | grep -q 'visitor number'
      wait: 10
      note: "A `.env` file with `WEB_PORT=8097` filled the placeholder, and `up -d` recreated only `web`. You have just run a complete application from one file. When you have finished exploring, remove it with `cd ~/counter && docker compose down -v`."
---
Until now every service used a ready-made image. Real applications also contain your own code. This last lesson adds that piece, and then puts everything from this level together.

## `build:`, an image from your own Dockerfile

```yaml
services:
  api:
    build: ./api
```

Instead of `image:`, the service has `build:` followed by a folder that contains a Dockerfile (the *build context* from Level 4). If the image does not exist yet, `docker compose up` builds it first, and names it `project-service`, here `counter-api`.

One thing surprises everybody once: Compose builds only when the image is **missing**. After you change your code, a plain `up -d` still uses the old image. Ask for a new build:

```bash
docker compose up -d --build
```

Compose builds the image again (quickly, thanks to the build cache) and recreates only the containers whose image has changed.

## The application

A visit counter made of three services:

| Service | Image | Job |
| --- | --- | --- |
| `web` | `nginx:1.27-alpine` | The only door to the outside. Passes each request on to `api`. |
| `api` | built from `./api` | Your code. Counts the visit and writes the answer. |
| `redis` | `redis:7-alpine` | The database. Keeps the number of visits. |

Everything you learned in this level appears in its Compose file:

- **Two networks.** `front` connects `web` and `api`; `back` connects `api` and `redis`. `web` has no way to reach the database.
- **A bind mount** hands nginx its configuration file; **a named volume** keeps the data of Redis.
- **A healthcheck** on `redis`, and `api` waits for `service_healthy`. `web` waits for `api`.
- **A placeholder**, `${WEB_PORT:-8096}`, for the one published port.

Press **play** on the right to follow one request through the three services. Then build the application in the lab.

When the lab is complete, you are ready for the **exam**. It ends with a small application that you write on your own, and a broken one that you repair.

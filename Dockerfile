# syntax=docker/dockerfile:1
#
# Docker & Kubernetes: Zero to Hero — the lab image.
#
# One image holds everything a learner needs: a private Docker engine
# (Docker-in-Docker), the tools to run a small Kubernetes cluster inside it,
# the terminal, the course and the web app. Nothing is installed on the
# learner's computer except Docker itself.

ARG DOCKER_VERSION=29.9.3

# ---------------------------------------------------------------- base
FROM docker:${DOCKER_VERSION}-dind AS base
RUN apk add --no-cache \
      nodejs tini bash bash-completion ca-certificates \
      curl wget jq yq git nano vim less tree openssl \
      bind-tools iproute2 iputils procps coreutils findutils grep sed gawk tar gzip \
      util-linux ncurses

# ---------------------------------------------------------------- deps
# node-pty has no prebuilt binary for Alpine, so compile it here and copy
# only the result into the final image (no compilers shipped to learners).
FROM base AS deps
RUN apk add --no-cache npm python3 make g++ linux-headers
WORKDIR /opt/zth/app
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---------------------------------------------------------------- tools
FROM base AS tools
ARG TARGETARCH
ARG KUBECTL_VERSION=v1.37.4
ARG K3D_VERSION=v5.9.0
ARG HELM_VERSION=v4.3.3
WORKDIR /out
RUN set -eux; \
    curl -fsSLo kubectl "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl"; \
    echo "$(curl -fsSL "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl.sha256")  kubectl" | sha256sum -c -; \
    curl -fsSLo k3d "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/k3d-linux-${TARGETARCH}"; \
    curl -fsSLo helm.tgz "https://get.helm.sh/helm-${HELM_VERSION}-linux-${TARGETARCH}.tar.gz"; \
    echo "$(curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-${TARGETARCH}.tar.gz.sha256sum" | cut -d' ' -f1)  helm.tgz" | sha256sum -c -; \
    tar -xzf helm.tgz --strip-components=1 "linux-${TARGETARCH}/helm"; rm helm.tgz; \
    chmod +x kubectl k3d helm

# ---------------------------------------------------------------- lab
FROM base AS lab
ARG KUBECTL_VERSION=v1.37.4
ARG K3S_VERSION=v1.37.4-k3s1
ARG APP_VERSION=dev

COPY --from=tools /out/kubectl /out/k3d /out/helm /usr/local/bin/
RUN mkdir -p /etc/zth/completions /home/learner /run/zth \
 && docker completion bash  > /etc/zth/completions/docker \
 && kubectl completion bash > /etc/zth/completions/kubectl \
 && helm completion bash    > /etc/zth/completions/helm \
 && k3d completion bash     > /etc/zth/completions/k3d

COPY --from=deps /opt/zth/app/node_modules /opt/zth/app/node_modules
COPY app    /opt/zth/app
COPY course /opt/zth/course
COPY docker/entrypoint.sh /usr/local/bin/zth-entrypoint
COPY docker/bashrc        /etc/zth/bashrc
RUN chmod +x /usr/local/bin/zth-entrypoint

ENV ZTH_LAB=1 \
    ZTH_VERSION=${APP_VERSION} \
    ZTH_K3S_IMAGE=rancher/k3s:${K3S_VERSION} \
    HOME=/home/learner \
    DOCKER_CLI_HINTS=false \
    NODE_ENV=production

WORKDIR /home/learner
# /var/lib/docker : the private engine's images & containers (kept between runs)
# /home/learner   : the learner's files and course progress
VOLUME ["/var/lib/docker", "/home/learner"]
EXPOSE 4600
HEALTHCHECK --interval=15s --timeout=4s --start-period=40s --retries=4 \
  CMD curl -fsS http://127.0.0.1:4600/api/health >/dev/null || exit 1

ENTRYPOINT ["tini", "--", "zth-entrypoint"]

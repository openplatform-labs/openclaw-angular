# Same base image digest as the repository's root Dockerfile.
FROM docker.io/library/node:24.24.0-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7

# Both values keep every installed package at least 7 days old. When you raise
# OPENCLAW_VERSION, move NPM_BEFORE to a date that is at least 7 days ago.
ARG OPENCLAW_VERSION=2026.12.14
ARG NPM_BEFORE=2026-12-17T08:00:00Z

RUN npm install --global --no-audit --no-fund --before="${NPM_BEFORE}" "openclaw@${OPENCLAW_VERSION}" \
  && npm cache clean --force \
  && install -d -o node -g node -m 700 /home/node/.openclaw

COPY --chown=node:node openclaw.json /opt/openclaw-angular/openclaw.json
COPY entrypoint.sh /usr/local/bin/openclaw-angular-entrypoint

USER node
WORKDIR /home/node
ENV HOME=/home/node OPENCLAW_STATE_DIR=/home/node/.openclaw
EXPOSE 18789
ENTRYPOINT ["sh", "/usr/local/bin/openclaw-angular-entrypoint"]
CMD ["openclaw", "gateway", "--bind", "lan", "--port", "18789"]

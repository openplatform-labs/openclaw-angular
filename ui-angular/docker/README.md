# Real gateway in Docker

Runs the published `openclaw` npm package (2026.12.14) in an isolated container for the Angular app.

## Start

```sh
cd ui-angular/docker
(umask 077; mkdir -p .secrets; [ -s .secrets/gateway-token ] || openssl rand -hex 32 > .secrets/gateway-token)
docker compose build             # the image is about 1.35 GB
docker compose up -d --wait
node ../mock/verify.ts --url ws://127.0.0.1:18889 --token-file .secrets/gateway-token
```

`verify.ts` needs the install described in `../mock/README.md`.

In the Angular app, set the gateway URL to `ws://127.0.0.1:18889` and the token to the content of `.secrets/gateway-token`. Git ignores that file. A browser on this computer pairs automatically when it signs in with the token.

To use another host port, set `OPENCLAW_ANGULAR_GATEWAY_PORT`.

## Allow an origin

The gateway accepts browser connections only from the origins in `gateway.controlUi.allowedOrigins`. `openclaw.json` lists ports 4200 and 18889 on `127.0.0.1` and `localhost`. An origin must match exactly, including scheme and port.

`openclaw.json` is copied into the volume on the first start only. To change the list later, give the complete new list:

```sh
docker compose exec gateway openclaw config set gateway.controlUi.allowedOrigins \
  '["http://127.0.0.1:4200","http://127.0.0.1:4300"]' --strict-json
docker compose restart
```

## Stop and remove

```sh
docker compose stop                         # keeps the state
docker compose down --volumes               # deletes the container, state, and network
docker image rm openclaw-angular-gateway:2026.12.14
```

## Isolation

- The port is published on `127.0.0.1` only.
- State is in the volume `openclaw-angular-gateway-state`. The only host file in the container is the token, read-only.
- There is no Docker socket and no host credential. The process runs as `node` without Linux capabilities.
- The container has outbound internet access. The gateway uses it for update checks and the model catalog.
- No model provider is configured, so chat runs need one before they can answer.

## Update the version

Change `OPENCLAW_VERSION` and `NPM_BEFORE` in `Dockerfile` and the image tag in `compose.yml`. Both the version and `NPM_BEFORE` must be at least 7 days old.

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
docker compose exec gateway sh -c 'OPENCLAW_GATEWAY_TOKEN="$(cat /run/secrets/gateway_token)" exec openclaw "$@"' sh \
  config set gateway.controlUi.allowedOrigins \
  '["http://127.0.0.1:4200","http://127.0.0.1:4300"]' --strict-json
docker compose restart
```

The command line changes the running gateway, so it needs the token. The token stays in the container this way.

## Check the app on this gateway

The scripts in `testing/` work in the app as a person does, in headless Chromium, on this gateway and with a fake model. They need the install described in `../mock/README.md` and a production build. Run them from `ui-angular`:

```sh
pnpm exec ng build --output-path=/tmp/ui-build
node docker/testing/gateway.mjs setup                      # fake model, approvals, plugins with pages
node docker/testing/gateway.mjs ui /tmp/ui-build/browser   # the gateway serves the build
node docker/testing/chat.mjs --out /tmp/ui-pictures
```

The native views of plugins are part of a build only if it finds the packages of the plugins. Without them the views in the settings, such as Memory, are missing, and an app on port 4200 has no pages of plugins, since the gateway serves those only to its own app. For the plugins of this gateway, copy `/usr/local/lib/node_modules/openclaw/dist/extensions` out of the container and name that folder in `OPENCLAW_UI_PLUGIN_SETTINGS_DIR` when you build.

| Script                | What it does                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `sign-in.mjs`         | token, wrong token, pairing with a code, a deep link through the login                          |
| `pages.mjs`           | opens every page of the sidebar and the settings by its address                                 |
| `late-connection.mjs` | opens each page before the gateway answers, and compares what it asks for                       |
| `chat.mjs`            | new session, streaming, stop, slow model, failure of the model, approval, attachments           |
| `sessions.mjs`        | rename, pin, archive, search, palette, delete                                                   |
| `cron.mjs`            | creates, runs, pauses and deletes an automation                                                 |
| `settings.mjs`        | saves a setting of the gateway and the color mode of the person, and reads them back            |
| `plugins.mjs`         | ClawRouter, Logbook, Connected apps, Memory and Workboard, each also after a reload             |
| `docks.mjs`           | terminal as a page and beside a chat, a dashboard of the agent, files                           |
| `assistant.mjs`       | the panel of the Home agent beside a page: opens, answers, closes, and again after a reload     |
| `http.mjs`            | document, policy, files, caches, routes with a token, service worker, start without the network |
| `reconnect.mjs`       | restarts the gateway while a chat is open and while an answer is written                        |

Every script runs at 1280 and 400 px, light and dark. It saves pictures in the folder of `--out` and fails on errors in the console, failed requests, refused methods, untranslated keys and pages that are too wide. `testing/browser.mjs` describes the options. The most useful ones:

- `--only <words>`, `--width <px>` and `--mode <light|dark>` run a part.
- `--static <build>` serves a build at `http://127.0.0.1:4200` and connects it to the gateway from there. With the UI out of the package of the gateway, the same script shows how the original behaves.
- `--base /ui` is for a gateway that serves the UI below a path, after `gateway.mjs base /ui`. `gateway.mjs base /` ends that.
- `http.mjs --packaged` also checks compressed files and lasting caches. The gateway has these only for the UI in its own package, so run `gateway.mjs package <build>` before it and `gateway.mjs package original` after it. There the gateway answers 503 for a UI with another build id. So set `OPENCLAW_CONTROL_UI_BUILD_ID` for that build to the id in the log line "Stale Control UI assets".

`settings.mjs` changes the color mode of the account, so run no other script beside it. The scripts leave sessions and boards in the volume. Pairing with a code has a limit: after about ten attempts the gateway refuses more for some minutes, or until `gateway.mjs restart`.

`browser.mjs` and `pages.mjs` list what the gateway of this version does not know yet, so that it is not a failure. Clear those lists when you update the version.

From port 4200 three things are missing, as in the original UI: pairing with a code, terminals, and the files of sent attachments after a reload.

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
- No model provider is configured, so chat runs need one before they can answer. `testing/gateway.mjs setup` configures a fake one that listens only inside the container.

## Update the version

Change `OPENCLAW_VERSION` and `NPM_BEFORE` in `Dockerfile` and the image tag in `compose.yml`. Both the version and `NPM_BEFORE` must be at least 7 days old.

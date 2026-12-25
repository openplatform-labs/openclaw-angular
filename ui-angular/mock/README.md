# Mock gateway

A WebSocket gateway on `127.0.0.1` with the same data as `pnpm dev:ui:mock`. It needs no root install.

```sh
cd ui-angular/mock
pnpm install --frozen-lockfile   # about 80 MB
pnpm start                       # ws://127.0.0.1:18989
pnpm verify                      # in a second terminal
```

It needs Node 24 or later, and the types in `ui-angular/generated` for a type check. `pnpm verify` completes the `connect` handshake as the Control UI, then calls `sessions.list`, `config.get`, and `models.list`.

## Test

```sh
node --test --test-force-exit answers.test.ts
```

It asks every method of `answers/` and checks the parameters and answers against the schemas in `packages/gateway-protocol`. It also checks that a write changes the next read. The last check covers all tests together, so it fails when you run only some of them.

## Options

These are options of `scripts/control-ui-mock-dev.ts`:

- `pnpm start --port 18990`
- `pnpm start --fixture workboard`. The upstream script lists the names in `FIXTURES`. `backgrounds`, `session-design`, and `workboard-states` work only with `pnpm dev:ui:mock`.
- `pnpm start --operator-scopes operator.read`

The server always listens on `127.0.0.1`.

## Connect the Angular app

Set the gateway URL to `ws://127.0.0.1:18989`. Any token is accepted. Only loopback origins can connect.

The app also reads `/control-ui-config.json` and some images from its own origin. Forward those paths to the mock with:

```sh
ng serve --host 127.0.0.1 --proxy-config mock/proxy.conf.json
```

## Pictures of a page

```sh
node mock/screens.mjs usage <output folder> --path /usage
```

Run it from `ui-angular`. It builds the app with this page alone, starts its own mock, signs in, and takes pictures at 400, 820 and 1280 px in light and dark. It fails on console errors, failed requests, untranslated keys and sideways scrolling. The top of the file lists the options: answers for empty and failed states, clicks, and a script that works the page.

It serves `index.html` with the policy of the gateway, so WebAssembly compiles only while the mock says that the terminal is enabled. `src/app/docks/terminal/testing/browser/terminal.mjs` checks the terminal this way, with the real emulator; its first lines have the command.

## How it works

- `scenario-bundle.ts` bundles `scripts/control-ui-mock-dev.ts` into `.cache/` without its Vite entry point. If that script changes its last section, the build stops with a message that names `entryMarker`.
- `gateway-realm.ts` runs the resulting in-page mock in a `node:vm` context.
- `answers/` answers the methods that the original mock leaves out, with one file for each area. An answer of its own comes before one of the original mock. `answers/index.ts` lists the exceptions for fixtures.
- `mock-gateway.ts` puts both together and advertises the methods to clients.
- `protocol-schemas.ts` finds the schema of a method. Only the test uses it.
- `server.ts` connects each WebSocket client to a mock socket in that context.

All clients share one state, which lasts until the server stops. Restart it to reset. The mock sends some simulated events only to the newest connection, so use one tab.

Some answers take a few seconds, as the real gateway does:

- A guest asks to join about four seconds after you create an OpenClaw ID invitation.
- `environments.prepare` takes about six seconds to build a snapshot.

`/approve/mock-approval` and `/ask/mock_tax_question` show one approval and one question.

A method that neither mock knows answers `{}`. Examples are `sessions.fork`, `sessions.compact` and `board.*`.

Native plugin pages are Solid bundles, so the mock reports none.

`@openclaw/fs-safe` is 0.29.0, not the root's 0.29.1, because 0.29.1 was less than 7 days old when this was written.

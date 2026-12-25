# Angular Control UI architecture

This package rebuilds `ui/` (SolidJS) in Angular 22. `ui/` stays untouched. Its framework-neutral TypeScript is bundled from the original files, so there is no second copy to keep in step.

The login page, the shell with its sidebars and docks, the chat, and every other page are real. [docs/porting/INDEX.md](docs/porting/INDEX.md) says under "State of the code" what is still missing and what was checked.

Views: [docs/ui-style-policy.md](docs/ui-style-policy.md) says when to use Carbon, [docs/carbon-components.md](docs/carbon-components.md) which component, and [docs/carbon-usage.md](docs/carbon-usage.md) how to write it.

## Commands

| Command                                                                | Does                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm start`                                                           | Dev server on 127.0.0.1. Add `--proxy-config mock/proxy.conf.json` for the mock gateway.                                                                                                                                                                                                                                                                                                                                      |
| `pnpm build`                                                           | Production build.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pnpm test`                                                            | Unit tests (Vitest, jsdom).                                                                                                                                                                                                                                                                                                                                                                                                   |
| `pnpm test:source`                                                     | Original `ui/src` tests that `ng test` cannot run, against the Angular substitutes. `test:source:<part>` runs one of the 25 parts: `chat`, `send`, `composer`, `pane`, `route`, `sidebar`, `actions`, `links`, `terminal`, `desktop`, `new-session`, `templates`, `template-creator`, `custodian`, `access`, `activity`, `talk`, `start`, `browser`, `assistant`, `native`, `openclaw-id`, `mcp-app`, `board`, `plugin-host`. |
| `pnpm test:build`                                                      | Tests of `builders/` and `scripts/`, and every `src/**/*.test.mjs`.                                                                                                                                                                                                                                                                                                                                                           |
| `pnpm check:types`                                                     | Strict type-check of the app, every spec and the gallery. `ng build` checks only the app. The specs need up to 6 GB of memory, and so does `pnpm test`; both scripts allow it.                                                                                                                                                                                                                                                |
| `ng build gallery`                                                     | Pages that show each shared component in every state, from `src/gallery`. Not part of the app.                                                                                                                                                                                                                                                                                                                                |
| `node mock/screens.mjs <page folder> <output folder> --path <address>` | Opens a real page against the mock gateway and takes pictures. See [mock/README.md](mock/README.md).                                                                                                                                                                                                                                                                                                                          |
| `pnpm check:imports`                                                   | Fails when `src/` reaches the Solid UI, a package that is not installed or Vite-only syntax, or when a substitute is missing or incomplete.                                                                                                                                                                                                                                                                                   |
| `pnpm check:imports --explain <module>`                                | Says whether a `ui/src` module may be imported, with the blocking chain.                                                                                                                                                                                                                                                                                                                                                      |
| `pnpm check:imports --list [text]`                                     | Lists importable `ui/src` modules. Vite-only syntax is reported by the plain check and `--explain`, not here.                                                                                                                                                                                                                                                                                                                 |
| `pnpm prepare:ui`                                                      | Writes `generated/`. `start`, `build`, `test` and `check:types` run it; it does nothing when no input changed.                                                                                                                                                                                                                                                                                                                |

Run `pnpm prepare:ui` yourself before a direct `ng build` or `ng test`. It replaces only files that changed, so it is safe while someone else builds. Texts of our own, which `ui/src` does not have, are in `scripts/prepare/own-translations.ts`.

`generated/` holds the type declarations, the locales, the protocol validators (`protocol.generated` of `packages/gateway-protocol` included), the substitute types, the background pictures of the themes with their style rules, which `src/styles.scss` reads, and the fonts, themes, icons, manifest and talk chimes of `ui`, which the build copies to the output.

To serve below a path, build with `--base-href /ui/`. The gateway sends `base-uri 'none'`, so there is no `<base>` element: `builders/index-html.mjs` writes absolute addresses into `index.html` and records the path in `data-openclaw-control-ui-base-path` on `<html>`, where `ui/src` looks for it. Never write a relative address that depends on the current page, and none in a component style: `url("./...")` breaks below `/chat/...`.

`builders/control-ui-output.mjs` finishes a production build for the gateway: it moves the files to `assets/`, writes the boot frame, the preloads, `sw.js` and `social-card.png`, and fails when the first load exceeds 1.50 MB. The budget in `angular.json` sees only what `main.ts` imports. When you move or rename a file of its list `BOOT_ENTRIES`, change it there. `OPENCLAW_UI_PLUGIN_SETTINGS_DIR` names a folder for the settings views of plugins; see `builders/plugin-settings.mjs`.

## Layout

```
src/main.ts                    opens the gateway connection, then loads main.runtime.ts
src/main.runtime.ts            starts Angular and the app
src/app/app.routes.ts          route table and route id -> page folder
src/app/app.pages.ts           page folder -> lazy import
src/app/app.ts                 draws what ShellRootService.view() names: the shell or a document
src/app/core/runtime/          composes the ui/src stores and the shared ApplicationContext
                               (from ui/src/app/bootstrap.ts)
src/app/core/bootstrap/        landing page, warm boot, sign-in recovery, link routing, boot frame,
                               opening page, service worker, favicon
src/app/core/gateway/          GatewayService
src/app/core/settings/         SettingsService
src/app/core/i18n/             I18nService and the `t` pipe
src/app/core/routing/          NavigationService, APPLICATION_ROUTER, redirects, URL serializer
src/app/core/state/            storeSignal
src/app/core/adapters/         gateway resources, polling, timers, observers, settings targets, pointer drag
src/app/core/dialogs/          DialogService, SecretRevealService and the dialog functions
                               ui/src calls; the views are in shared/dialogs and shell/hosts
src/app/core/toasts/           ToastService and the host element the toast owner drives
src/app/core/navigation/       section navigation
src/app/core/substitutes/      Angular versions of Solid seams
src/app/shared/content/        Markdown rendering, tables, code blocks, math, artwork
src/app/shared/carbon/         generated directives for the Carbon elements, icons
src/app/shared/{ui,dialogs,floating,select,panel,settings-kit,config-form,cards,...}/
                               shared views, each shown in the gallery
src/app/shared/session-actions/ session menus, their dialogs, group defaults, link titles
src/app/shared/session-view/   session presentation, hover card, progress card, background
src/app/shared/plugin-host/    native views of plugins
src/app/shared/mcp-app/        running MCP apps
src/app/shared/board/          boards and their widgets
src/app/shell/root/            ShellRootService, document modes, readiness, hosts of dialogs
src/app/shell/outlet/          RouteOutlet, which mounts the pages of the shell
src/app/shell/hosts/           draws every dialog, revealed secret and question of the shell
src/app/shell/login/           login page
src/app/shell/updates/         update dialog
src/app/shell/pairing/         host of the dialog for a new device, from pages/devices/pairing
src/app/shell/command-palette/ search and compose
src/app/shell/{approvals,attention}/   approval cards and the inbox
src/app/shell/settings-sidebar/ navigation of the settings
src/app/shell/native/          bridges to the native apps, embedded look
src/app/shell/shortcuts/       list of keyboard shortcuts
src/app/shell/frame/           ShellFrame: panels, navigation, title, layout around the pages
src/app/shell/sidebar/         navigation, session list, catalogs, people, menus
src/app/chat/contracts/        what the parts of a chat pane require of each other
src/app/chat/transcript/       virtual transcript, search, position rail
src/app/chat/{messages,tools,media}/   what a message shows
src/app/chat/{composer,composer-menus,model-controls,voice}/   the message box
src/app/chat/{side-panel,details,header}/   what stands around the conversation
src/app/chat/questions-approvals/      questions, pull requests, goal, publications
src/app/docks/{assistant,browser,desktop,link-reader,terminal}/   panels of the shell and of a chat pane
src/app/features/github-connections/   GitHub accounts
src/app/features/openclaw-id/{account,people,setup}/   OpenClaw ID
src/app/pages/<route-group>/   one lazy page per folder: <route-group>.page.ts
src/app/pages/<group>/state/   stores and models of that page, without a view
src/app/pages/chat/            the chat page, one folder per part; see "Chat"
src/app/pages/new-session/     /new; palette/ is its form in the command palette
src/styles/                    Carbon themes, original CSS variables, theme-boot.js
src/gallery/                   pages that show the shared components
builders/                      @angular/build plus the esbuild plugin for repo sources
scripts/                       import graph, prepare step, import check
```

## Page conventions

- A page is `pages/<route-group>/<route-group>.page.ts`. Keep the file name, the class name and the `routeId` input. Several route ids can share one page.
- Standalone components, `ChangeDetectionStrategy.OnPush`, `inject()`, signal inputs. The app is zoneless: state that a template reads must be a signal.
- Path syntax belongs to `@ui/app-route-paths.ts`. Do not add matchers for dynamic segments. Parse the location instead, for example `agentRouteFromPath(navigation.location().pathname)`.
- Navigate with `NavigationService.navigate(routeId, { pathname, search, hash })`, and build links with `href()`. `location()` and `routeId()` are signals. Locations inside the app carry no base path.
- Route parameters are not decoded: `UrlSegment.path` is the raw segment.
- New redirects go in `core/routing/canonical-location.ts`.
- Set the display of a page with a CSS rule (`:host { display: contents; }`), never with a host binding. The outlet hides a page with the `hidden` attribute.
- The shell scrolls to the setting that the hash of a settings address names. A settings page only gives the element its id, and does not call `createSettingsTargetArrival`.

### A page and its outlet

Pages of the shell are mounted by `RouteOutlet` (`shell/outlet`), not by `<router-outlet>`. A page that loads data for its address, or that may be hidden instead of destroyed, injects `ROUTE_PAGE`:

- `location()` is the address of this page. Use it instead of `ActivatedRoute`, which a page that comes back does not get anew.
- `presented()` is false while the page is mounted but hidden.
- `connect({ status, reload })` from the constructor. `status` is a signal: `pending`, `ready`, `not-found` or `error`. Derive it from `location()`, so that it is never ready for the previous address. `reload` serves the retry button, the gateway that is still starting, and `onRevalidate`.
- A page that calls nothing counts as ready.

Only Chat and Dashboard stay mounted after they are left, and only while they report `ready` with `retain: true`. With `not-found` the shell opens the session of the reader instead; until then the page says that the address is unknown.

After a navigation to another path the outlet moves the focus to `<main>`, unless the reader or the new page has put it somewhere. A page that wants the focus takes it itself.

`reportShellLayout(traits)` and `registerFooterControl()` in `shell/frame/page-layout.ts` tell the shell what a page needs from its layout. Call them from the component whose host element is concerned.

## Using ui/src

```ts
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import type { AgentsListResult } from "@ui/api/types.ts";
```

Write `@ui/...` with the `.ts` extension. `@openclaw/*` workspace packages keep their names. `@openclaw-src/...` names a file in the repository's `src/`; use it only where `ui/src` imports the same file.

How it resolves:

- **Types** come from `generated/repo`, declarations emitted from the sources. The full type graph pulls in about 14,000 server files, so server imports are followed 3 levels deep. Types beyond that, and types of packages not installed here, become `any`. Check the type when it matters.
- **Code** comes from the original file. The esbuild plugin resolves third-party packages of those files from `ui-angular/node_modules`.
- **Missing package**: when the build cannot resolve one, add it at the version in `ui/package.json`, or in the workspace package that imports it. Keep the 7-day `minimumReleaseAge`.
- **Node built-ins** are empty modules, as in Vite. Do not call a helper that needs `node:path`.
- **Workers** of `ui/src` (`new Worker(new URL("...", import.meta.url))`) are bundled into `worker-<hash>.js`.
- **Class fields** of `ui/src` run after the parameter properties of the constructor are assigned (`useDefineForClassFields: false`), as in the original build. The code in `src/` follows the standard, where fields run first: do not read a parameter property in a field there.
- **Vite-only syntax** is not transformed: `import.meta.glob`, asset queries such as `?url`, and `new URL("...", import.meta.url)` for anything but a worker. Reimplement such a module here.

### Forbidden imports

Anything that reaches `solid-js`, `@solidjs/*`, `@zag-js/*` or a `.tsx` file at run time. The build fails on them, and `pnpm check:imports` prints the chain. Type-only imports of such modules are allowed inside `ui/src`, not in `src/`.

When one small Solid module blocks useful code:

1. Write a file here with the same exports.
2. Add it to `scripts/substitutes.json` (repo path to `ui-angular` path).
3. Every importer in `ui/src` then gets the substitute. Keep the behaviour, because modules you do not see depend on it.

A substitute for a module in `packages/` is for its users only: the modules of the same package still get the original. `core/substitutes/sessions-patch.ts` is the one case, and it keeps the protocol schemas out of the first load.

The list in `scripts/substitutes.json` is complete; the file named there explains itself. A substitute that stands for a view, such as the thread menu or the project dialog, has a `register…` or `provide…` function that takes the view, and says so when none is there.

`core/substitutes/projection.ts` is the important one. It makes `ui/src/lib/reactive/*` and the modules above it track Angular signals, so `t()` or a projection's `read()` can be used in a template or `computed`.

## Gateway

```ts
readonly #gateway = inject(GatewayService);

readonly connected = this.#gateway.connected;

constructor() {
  this.#gateway.onEvent("cron", () => void this.reload());
}

async reload() {
  const jobs = await this.#gateway.request("cron.list", {});
}
```

- Signals: `snapshot`, `phase`, `connected`, `hello`, `lastError`, `lastErrorCode`, `reconnectAt`, `selfUser`, `sessionKey`, `assistantAgentId`.
- `request()` rejects while disconnected. Without a type argument the result is `unknown`.
- `onEvent()` stops with the injection context that called it. Outside one, pass `destroyRef` or call the returned function.
- Prefer an existing store over raw requests. `inject(APPLICATION_CONTEXT)` is the `ApplicationContext` of `ui/src`, with every shared store; see [Shared context](#shared-context).

Bridge such a store with `storeSignal`:

```ts
const { agents } = inject(APPLICATION_CONTEXT);
const state = storeSignal(agents, () => agents.state);
```

It notifies on every publication by default, because several stores mutate their state in place. A `computed` that returns the same object still does not notify, so derive plain values from it. Pass `{ equal: Object.is }` for stores that publish new objects.

## Shared context

| Token                       | Holds                                                                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLICATION_RUNTIME`       | The stores that need neither router nor shell: gateway, sessions, agents, config, theme. Starts before the router reads the URL.                                             |
| `APPLICATION_ROUTER`        | The Angular Router with the navigation contract of `ui/src`. Its locations include the base path.                                                                            |
| `APPLICATION_CONTEXT`       | Both, plus overlays and update prompts, plugins, placements, web push, native drafts and sidebar attention. Pass it to `ui/src` functions that take an `ApplicationContext`. |
| `APPLICATION_CONTEXT_OWNER` | For the shell only: `setShell()` registers its element and route outlet.                                                                                                     |

- One instance serves the application. Do not build a second store of the same kind in a page.
- `acquireChannels(create)` makes the channel store on first use. It outlives the page that asked.
- `ShellRootService.start()` is the only place that starts the runtime. It connects the native bridges first, because a host may bring the gateway address and the token.
- `PendingGatewayService` holds a gateway named by a link. Nothing connects to it before `confirm()`. The gateway question in `shell/hosts` asks.
- `provideApplicationContext()` gives the context to the state folders that declare their own token for it.

## Root and shell

`ShellRootService.view()` decides what the document shows: the shell, the login, an approval, a question, a focus document, or a message for an account without access. `app.ts` draws it.

`openclaw-app-shell` is loaded when it is needed. It provides one `ShellFrame`, which registers itself with `APPLICATION_CONTEXT_OWNER.setShell()`; never create a second one. `createFrameView(frame)` has what a template reads. `shellPart="..."` and `frame.mountElement()` hand over the elements that `ui/src` works with.

`app.ts` mounts `openclaw-shell-hosts` above every view. It draws the dialogs, the revealed secrets, `ShellHostsService.modals()` and the review of a private draft. Toasts are in the shell and on the login page, so a document without a shell shows none.

A part of the shell that opens on demand is a `ShellPart`: `createShellPart({ frame, component, load })`, drawn with `<app-shell-part-view [part] [label]>`, which also shows the loading and failed states. The list of shortcuts is the example. A full-window part is a `LazyPart`, drawn with `<app-root-part>`, like the login page.

A lost connection is told in two ways, as in `ui`: `connectionAnnouncement()` tells screen readers, and the sidebar or the top bar shows it.

The assistant panel (`docks/assistant`) stands beside every page with Home, the custodian or a session that a plugin opened. `<app-shell-assistant />` loads its frame right after the first drawing of the shell, because plugins may open a session at any time; the conversations load when it first opens. The rules are those of `createAssistantPanel()` in `ui/src`, on the element `openclaw-assistant-panel`. Open it with the toggle events of `panel-toggle-contract.ts` or through `context.assistantDock`.

## Chat

`pages/chat/chat.page.ts` resolves its address with `createChatRouteResolver()` and shows the sessions with `openclaw-chat-page` (`page-view`), which keeps the split layout and the panes. `pane-view/chat-pane.component.ts` is one pane, and `conversation/` puts the transcript, the composer and the notices together. The page, and Home in the assistant panel, provide the views of the panels with `provideChatPanePanels()` (`provideDetailPanel()`, `provideSessionFilesPanel()`, `provideChatTerminalPanel()`, `provideChatBrowserPanel()` and the others). Both create `SessionDialogs` and `ChatDialogs`. A page with its own composer needs the last two as well, as `/new` does.

`createChatPane()` in `pages/chat/pane` builds a pane in the injection context of its component. It creates three parts in this order; their contracts are in `chat/contracts`:

1. The `PaneCore`: connection, session, history, sending, composer, scrolling and talk.
2. `createPanePanels(core)` from `pages/chat/panels`: side region, rails, board, discussion, workspace, mobile sheets.
3. `createPaneSessionFeatures(core, panels)` from `pages/chat/session-features`: header, session menu, sharing, reactions, suggestions, placement, publication.

- The selector of the component has to be `openclaw-chat-pane`. Wait for `prepareChatPane()` before it is created, and call `attachChatPaneElement()` in it, because the page modules of `ui/src` work with the element.
- A pane keeps its conversation. When `outdated()` is true, the page mounts another pane.
- `core.repository().snapshot` has the pull requests of the session, as the store of the gateway publishes them.
- `createWorkspacePanel(data)` joins the files of the session with their panel, for the view of the `workspace` slot. `createPreviewPage(() => page)` takes a function, because the files store changes a preview in place.
- `PANE_PANEL_VIEWS` takes the views of the panels, `FILE_EDITOR` the editor, `provideTranscriptViews()` the messages.
- Import `chat/transcript/view/transcript-search` and `selection-toolbar` on demand. The index leaves them out on purpose.
- Pass the `stream` of a transcript as a getter over a signal. Otherwise every streamed word projects the whole list again.
- `openChatPage()` in `pages/chat/testing/chat-page-fixture.ts` runs all of it in a spec, on a scripted gateway.

The connection holds background reads back until the open session has its transcript, which the pane reports.

The browser checks are in `pages/chat/testing/browser` and `chat/transcript/view/testing/browser`; the first lines of each script have the command.

## Dialogs, toasts and menus

`ui/src` code opens these itself:

- `DialogService` and `showConfirmDialog()` queue requests; `shell/hosts` draws the current one.
- `ToastService` shows what `ui/src/lib/toast.ts` decides, in `openclaw-toast-host`. Toasts shown before the host exists wait.
- `confirmAndStartUpdate()` opens the update dialog.
- `registerNativeLinkMenuView()`, `registerChatBrowserPanelView()`, `provideMarkdownViews()`, `provideSessionPlacementDialog()`, `provideSessionGroupDefaultsDialog()` and `provideMentionInviteDialog()` take the views. `SessionDialogs`, `ChatDialogs`, `provideContentViews()` and `provideChatBrowserPanel()` call them.

## Settings

`SettingsService.settings()` is the live preference object, `select(key)` one signal, `patch({...})` persists. Storage format and gateway scoping stay in `@ui/app/settings.ts`. The theme store of `ui/src` is the only owner of the preferences and also writes theme and color mode to the document.

## Translations

```html
{{ "common.refresh" | t }} {{ "common.helpFor" | t: { section: name() } }}
```

English beyond the startup catalog lives in `ui/src/i18n/locales/en-*.ts`. Register it at the top level of the page file, not during rendering:

```ts
import { registerAboutEnglish } from "@ui/i18n/locales/en-about.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerAboutEnglish);
```

Some `ui/src` functions register their texts when they are first called. Called in a `computed`, that fails with NG0600, because it writes a signal. Register such texts earlier, as `core/runtime/application-context.ts` does for the reasons of a failed update.

The router waits for the locale's namespaces after loading a page. Other locales load on demand from `generated/locales`.

`src/main.ts` may import neutral modules only, because everything it imports runs before the gateway is asked.

## Tests

Put `*.spec.ts` beside the code. Provide `APPLICATION_GATEWAY` with a fake store to test gateway code; see `core/gateway/gateway.service.spec.ts`.

- Each spec file gets its own environment (`isolate` in `angular.json`). `ui/src` keeps state in modules, such as queued toasts and loaded renderers, and a shared environment carried it from one file to the next.
- A spec can import an original `ui/src` test; see `*-source.spec.ts`. Tests that mock modules, spy on exports or need Node built-ins run through `pnpm test:source`.
- `VITEST_MAX_WORKERS=2` limits memory.

The builder warns that `./builders:application` is "not supported" as a build target. That is harmless: it has the same options as `@angular/build:application`.

## Not ported from the original start

- Telemetry and the measurement of interaction timing.

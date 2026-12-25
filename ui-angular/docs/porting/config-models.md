# Porting spec: config, models and devices

Scope: `pages/` config (all sub-routes), model-providers, model-setup, search, secrets, labs, about, connection, device, devices.
Paths are relative to `ui/src` unless they start with `packages/`, `src/`, `extensions/` or `ui-angular/`.
UI needs are described neutrally. Component choices wait for the Carbon MCP.

How far each file was read is stated in section 9. Read it before trusting a detail: many views were read as a skeleton (function names, labels, branches), not line by line.

## 1. Facts that shape the work

| Page | Lines incl. tests | Difficulty | Own route |
| --- | ---: | --- | --- |
| config | 39,313 | XL | 13 settings routes plus redirects |
| model-providers | 23,930 | XL | `/settings/model-providers` |
| model-setup | 10,704 | XL | redirect only |
| devices | 8,970 | XL | `/settings/devices` |
| search | 2,670 | M | `/settings/search` |
| secrets | 2,043 | M | `/settings/secrets` |
| connection | 1,985 | M | `/settings/connection` |
| device | 1,688 | M | `/settings/device`, `/settings/device/permissions` |
| labs | 859 | S | `/settings/labs` |
| about | 556 | S | `/settings/about` |

There is no `pages/security`. Security is `pages/config/security.tsx` at `/settings/security`.

### 1.1 Decisions needed before any unit starts

- **D1. Owner adapter.** Most state objects are plain classes with `subscribe(listener)`. Solid code wraps them with `projectSource`, `projectOwner` or `projectMutableSource` (`lib/reactive/projection.ts`). Angular needs one equivalent: neutral owner to read-only signal, released with `DestroyRef`. Owners mutate in place, so the signal must change by revision, not by reference.
- **D2. i18n shim.** Done. `scripts/substitutes.json` replaces `lib/reactive/projection.ts`, so `lib/reactive/i18n.ts` and the files this document calls "clean once D2 is applied" can be imported unchanged.
- **D3. Dialog shims.** `components/confirm-dialog.ts` reaches `confirm-dialog-loading.tsx`. The same alias method with an Angular `showConfirmDialog` would make `secrets/state.ts` reusable, and removes one of two blockers from `devices/devices-dialogs.ts` (the other is `showSecretRevealDialog` in `components/secret-reveal-dialog.tsx`). **Still open**; shell unit S06 delivers it through `scripts/substitutes.json`.
- **D4. Route files.** Every page `route.ts` reaches `app-route-types.tsx` (`defineSolidPage`) or calls `renderSolid`. Rewrite them as Angular routes; keep only the pure loader and redirect logic.
- **D5. English catalogs.** Pages register lazily loaded English catalogs (`registerEnglishCatalog(registerSettingsEnglish)` and similar). Each Angular page must do the same, or raw keys show.

### 1.2 Rules every unit must keep

1. **Stale results are dropped.** An async result applies only if the gateway client, connection epoch and (where relevant) selected agent are the same as at the start. Use `AbortController` where the source passes a signal.
2. **Reconnect and navigation retire pending UI.** Spinners, optimistic values, dialogs and one-off errors end when the gateway identity changes or the route is left. The underlying write may still finish. The source calls this `presentationLifetime`, `retire()` or `commandLifetime`.
3. **Loading and refresh differ.** First load shows a skeleton. A refresh keeps the old content, and a failed refresh keeps content plus an error with Retry.
4. **Config writes go through one owner**, `context.runtimeConfig` (`lib/config/*`). Pages never call `config.set` themselves.
5. **Setting targets.** `#<setting id>` in the URL scrolls to, opens and highlights a row. Every settings row needs its stable id (`lib/config-setting-id.ts`, `pages/config/settings-targets.ts`).

### 1.3 Permissions

Sources: `app/operator-access.ts`, `lib/gateway-methods.ts` (`canCallGatewayMethod`, `isGatewayMethodAdvertised`, `canPresentGatewayMethod`); server table in `src/gateway/methods/core-descriptors.ts` and `core-descriptors.appended.ts`.

- With no auth object, read, write and admin count as granted. Pairing and approvals count as **not** granted by the helper, but the devices page treats a missing auth object as pairing allowed (`!auth || hasOperatorPairingAccess(auth)`).
- `isGatewayMethodAdvertised` has three states: yes, no, unknown. Unadvertised-by-design methods need `requireAdvertisement: false`.
- `config.get` needs only `operator.read` on the server, yet the config editor shows its content only to admins (`configReadAccess` in `config-page-state.ts`). Keep that difference. Appearance is the exception: it shows from a cached display config.
- Hidden from non-admins in settings navigation: security, secrets, labs, infrastructure, mcp, communications, automation, ai-agents. `updates` needs admin or a native device. `device` needs the native bridge. `device-permissions` needs a native snapshot with permission, location or presence data.
- Hiding a nav entry is not access control. Each page still handles "no permission" on a direct URL.

### 1.4 Shared data owners

| Owner | Source | Solid in runtime closure |
| --- | --- | --- |
| Runtime config | `lib/config/runtime-config-capability.ts` | none |
| Model auth and catalog | `lib/model-auth.ts`, `lib/model-catalog-store.ts` | none |
| Devices and nodes | `lib/nodes/page-operations.ts`, `lib/nodes/inventory.ts` | none |
| Secrets store | `lib/secrets-store/index.ts` | none |
| Device pairing setup | `lib/device-pair-setup.ts` | not run through the analyser; its imports show none |
| Web push | `app/web-push.ts` | none; `app/web-push.runtime.ts` via i18n (D2) |
| Updates and overlays | `app/overlays.ts`, `app/overlays-updates.ts` | via i18n (D2) |
| Native device bridge | `app/native-device-settings.ts` | via i18n (D2) |
| Server-side preferences | `app/server-prefs-controls.ts` | via i18n (D2) |

`app/bootstrap.ts` builds the application context and reaches TSX. An Angular context provider is a prerequisite outside this spec.

Runtime config surface used by pages: `state` (`configForm`, `configSnapshot`, `configRaw`, `configValid`, `configIssues`, `configLoading`, `configSaving`, `configApplying`, `configSchema`, `configUiHints`, `configFormMode`, `configFormDirty`, `configNeedsApply`, `configRecoveryError`, `configReadFailed`, `configAutoSaveStatus`, `lastError`, `connected`), `canSet`, `canPatch`, `canOpenFile`, `ensureLoaded`, `ensureSchemaLoaded`, `refresh`, `refreshSchema`, `retry`, `patchForm`, `removeFormValue`, `flushFormChanges`, `setRaw`, `save`, `discardDraft`, `apply`, `patch`, `runExternalMutation`, `agentEntry`, `subscribe`. Form edits save automatically. Conflicts are detected with a base hash.

### 1.5 Shared UI needed

- **Settings kit** (`components/solid/settings-ui.tsx` 668, `settings-workspace.tsx`, `settings-disclosure.tsx`, `settings-select.tsx`): page header with subtitle and docs link, section, group, row, navigation row, on/off row, single-choice row, segmented choice, status badge, read-only value, disclosure, empty state, unavailable state, loading skeleton, masked secret input with reveal, retry action.
- **Dialogs**: confirm (with danger tone, detail line, abort signal), modal with header, one-time secret reveal.
- **Inputs**: searchable picker, model picker with provider icon, menu, radio, checkbox, switch.
- **Feedback**: inline alert, toast (`lib/toast.ts`, no Solid), tooltip, copy button, refresh button, settings save indicator (`components/settings-save-indicator.tsx` 365).
- **Visuals**: icons, provider icons, avatar, sparkline tile, gateway vitals, capacity meter, QR image.
- **Helpers to rewrite**: `lib/reactive/gateway-page.ts` (48), `visible-poll.ts` (64), `settings-target-arrival.ts` (90), `pages/config/settings-status.ts` (184).

## 2. Config

### 2.1 Routes and URL parameters

| Route | Sections |
| --- | --- |
| `/settings/general` (alias `/config`) | removed page; redirects to appearance `?section=__appearance__#settings-language`, or to model-providers `#settings-model-behavior` for hash `settings-general-model` |
| `/settings/communications` | messages, tts, transcripts |
| `/settings/appearance` | `__appearance__`, ui |
| `/settings/notifications` | `__notifications__` |
| `/settings/security` | security, approvals |
| `/settings/automation` | commands, hooks, bindings, cron |
| `/settings/mcp` | mcp |
| `/settings/memory`, `/memory/memories`, `/memory/settings` | memory (alias `/settings/memory/dreams`) |
| `/settings/talk` | talk |
| `/settings/infrastructure` | gateway, browser, nodeHost, discovery, acp |
| `/settings/updates` | update |
| `/settings/ai-agents` | agents, skills, tools, session |
| `/settings/advanced` | everything else, as an accordion, with a Form/Raw switch |

`/settings` redirects to chat unless a native embed host is present.

URL parameters: `section`; `advanced=1`; `tab` (`history` on updates); `agent` (memory); `from=task-progress` with `#local.chatShowTaskProgress`; `#<setting id>`; internal `__openclawMemoryPath`.

Moved sections, from `MOVED_SECTION_ROUTES` in `route.ts`:

| Old | New |
| --- | --- |
| communications `__notifications__` | notifications |
| communications `channels` | channels page |
| communications `broadcast` | advanced |
| communications `talk` | talk |
| appearance `wizard` | advanced |
| advanced `transcripts` | communications `?section=transcripts&advanced=1` |
| automation `approvals` | security |
| automation `plugins` | plugin-settings `?tab=advanced` |
| ai-agents `memory` | memory |
| ai-agents `models` | model-providers |

### 2.2 Page shell

Sources: `config-page.tsx` 375, `config-page-state.ts` 733, `config-page-models.ts` 178, `view-readiness.tsx` 185, `view-navigation.tsx` 151, `settings-status.ts` 184. Difficulty L.

- States: waiting for connection, skeleton, config error with Retry (focus returns to Retry), schema error with Retry, read denied (`configView.readRestricted`), disconnected (`configView.readDisconnected`), stale content during refresh.
- Editing is off while disconnected, saving, applying, updating, refreshing update status, or without admin.
- Methods: `config.get`, `config.schema`, `config.schema.lookup` (read); `config.set`, `config.apply`, `config.patch`, `config.openFile` (admin). Types: `packages/gateway-protocol/src/schema/config.ts`, `api/types.ts`.

### 2.3 Schema-driven form

Sources: `components/config-form*`. TSX to rewrite: `.render` 420, `.node` 465, `.node.scalar` 706, `.node.collection` 632, `.node.collection-map` 333, `.node.shared` 574, `.secret-field` 286, `-collection-draft` 315, `-structured-draft` 118; about 3,850 lines. Difficulty XL.

- Reuse unchanged (all verified clean): `.analyze`, `.array-items`, `.constraints`, `.help`, `.label-context`, `.labels`, `.leaf-fields`, `.meta`, `.node.collection.ts`, `.node.shared.ts`, `.numeric`, `.scalar-edit`, `.search`, `.shared`, `.tiers`, and `config-form-structured-draft.ts`.
- UI: text, number (step, range), single choice, segmented choice, on/off, secret with mask, reveal and stored state, object group, ordered list with add and remove, key/value map with key rename, union choice, JSON text area for unsupported shapes, field help popover, "advanced" tier behind a disclosure, section search.
- Invariants: an invalid or partial edit stays a local draft and is never written; collection edits must not change identity of other items; required, default and inherited values are shown differently; stored secrets are never replaced by the mask.
- Consumers: every config section, search, plugin settings, memory, talk, security. Build it first.
- Tests: 30 `components/config-form*.test.ts` files (6,524 lines). They are the behaviour contract.

### 2.4 Generic editor and advanced page

Sources: `view.tsx` 703, `view-schema.tsx` 97, `view-diff.ts` 186, `view-state.ts` 107, `setup.tsx` 76, `setup-schema.ts` 23, `tool-workflows.tsx` 89. Difficulty L. (`local-toggle-row.tsx` 84 and `settings-select-row.tsx` 68 are used by many pages, so they belong to `shared/settings-kit`.)

- Sections shown as tabs, stack or accordion, with per-section docs link and curated parts.
- Raw JSON5 editor on advanced only; hidden while sensitive values are masked, with a count and reveal action.
- Pending-change list (path, old, new), Save, Discard, Open file.
- Invalid-config warning that can be dismissed, issue list, notice for unsupported paths with "open raw editor".
- i18n: `configView`, `configPage`.

### 2.5 Appearance

Sources: `view-appearance*.tsx` (598, 266, 188, 110, 514), `view-tab-icon.tsx` 314, `appearance-background-state.ts` 655, `appearance-background.tsx` 130, `session-sources.tsx` 203, `session-observer-settings-view.tsx` 297. Difficulty XL in total.

- Theme cards, imported theme by URL (replace, clear; blocked while a draft or load is open), colour mode, accent presets plus custom colour, tab icon with shape and preview, language, text size, three font choices with preview.
- Background: none, theme or uploaded image; presentation, visibility slider with live preview, scope switches. Methods `users.background.get` (read), `.upload`, `.remove` (write). Event `users.prefs.changed`. Types: `schema/users-background.ts`, `background-preferences.ts`.
- Chat: send shortcut, follow-up mode with reset, message width with validation, task progress, link handling. Microphone and camera choice with permission request. Sidebar options and restore of hidden catalogs.
- Session observer: on/off and model; writes `gateway.controlUi.sessionObserver` and `agents.defaults.utilityModel` with `config.patch`; reads `system.info`.
- Session sources: on/off per source; `plugins.list`, `sessions.catalog.list` (read), requested only when the block is visible.
- Each preference shows where it lives: synced to profile, this browser only, or pending. Lobster block only when `branding.lobsterdex`.
- i18n: mainly `configView.appearance`, `configView.chatPrefs`, `configView.sidebarPrefs`, `configView.themes`, `quickSettings.appearance`.

### 2.6 Notifications

Sources: `notifications-section.tsx` 463, `notification-agents.tsx` 320, `web-push-preferences.tsx` 361, `chat-app-notifications.tsx` 198, `chat-app-notifications-state.ts` 367. Difficulty L.

- Native host block or web push block: status, subscribe, unsubscribe, send test, blocked-by-browser hint.
- Account defaults and per-device overrides: categories, quiet hours with time zone, lock-screen detail, session scope, agent selection dialog.
- Chat-app delivery: channel choice and identity linking. Hidden for the gateway owner profile and without read access.
- Methods: `push.web.vapidPublicKey`, `.subscribe`, `.unsubscribe`, `.test`, `.preferences.set` (write), `.preferences.get` (read); `channels.status`, `users.prefs.get`, `users.prefs.set` (read; key `notifications.channels.v1`); `users.channelIdentity` (sessions.read); `users.linkChannelIdentity` (admin). Types: `schema/push.ts`, `users.ts`, `channels.ts`. i18n: `configView.notifications`.

### 2.7 Security

Sources: `security.tsx` 302, `security-model.ts` 199 (clean). Difficulty M.

- Gateway access: auth mode, network exposure (links to infrastructure), devices link. Agent abilities: exec policy (`exec.approvals.get`, admin), tool profile choice writing `tools.profile`, browser on/off, approvals link. Then the forwarding and policy sections through the shared form.
- i18n: `quickSettings.security`. Setting ids use the prefix `securityPage`. Tests: `security.test`, `security.browser.test`.

### 2.8 MCP servers

Sources: `mcp.tsx` 59, `mcp-server-editor.tsx` 299, `mcp-settings-auth.tsx` 74, `mcp-schema.ts` 123; shared `components/mcp-servers-card.tsx` 710, `mcp-servers-form.tsx` 110; clean `lib/config/mcp-servers.ts`, `mcp-server-status.ts`, `components/mcp-server-form.ts`. Difficulty L.

- Server list with status, on/off, add, edit, remove, sign in. Editor: rename with "taken", "invalid" and "blocked by hidden values" errors; command and arguments, or HTTP address; other schema fields by tier. Apps on/off. Operator commands with copy.
- Methods: `mcp.authStatus` (read), `mcp.authLogin` (admin, uses the wizard dialog, unit 4), config writes. Type: `schema/mcp-auth-status.ts`. i18n: `mcpPage`, `mcpServers`.

### 2.9 Memory

Sources: `memory-page.tsx` 776, `memory.tsx` 483, clean `memory-schema.ts`, `memory-addon-presentation.ts`. Difficulty L.

- Tabs overview, memories, settings. Engine choice (`plugins.slots.memory`), enable a disabled engine, add-ons, notices, switch to Knowledge with `memory.knowledgeImport.start { baseHash }`, link to memory import for admins, embedded memory config.
- Overview and memories show **plugin-provided UI**. This depends on the plugin contribution host, which is outside this spec. Until it exists, show the source's unavailable state, and say so in the unit's result.
- i18n: `memoryPage`.

### 2.10 Talk

Sources: `talk-page.tsx` 787, `talk.tsx` 717, `talk-device.tsx` 437, `talk-device-controls.tsx` 229, `talk-curated-fields.tsx` 392, `talk-transcription.tsx` 669, clean `talk-schema.ts`. Difficulty XL.

- Mode (realtime, speech pipeline, transcription), provider, model and voice choice with custom entry, readiness rows, agent settings, live tuning, separate voice, transcription and voice notes, chimes, native voice block (switches, microphone, languages, test panel), embedded advanced fields.
- Wake words: list editor, saves 400 ms after the last edit, Retry on failure, draft survives a reconnect to the same gateway.
- Methods: `talk.catalog`, `voicewake.get` (read), `voicewake.set` (write), `models.authStatus` (read). i18n: `talkPage`, `configPage.deviceTalk`.

### 2.11 Updates

Sources: `updates-page.tsx` 95, `updates.tsx` 1,112, `updates-timeline.tsx` 639, `updates-schedule.tsx` 145, `updates-device.tsx` 144; owner `app/overlays-updates.ts`. Difficulty L.

- Current state: up to date, available, updating, restarting, failed, diverged, managed by host, check failed. Commit list with compare link. Actions: update, retry, check, hold one hour, diagnose in chat, report failure (preview, copy).
- History list that groups quiet runs; `?tab=history` shows it in full. Step progress. One-second countdown while an update is scheduled or running.
- Settings: channel (stable, beta, dev, extended-stable), check on/off, auto-update on/off, schedule presets or custom cron.
- Methods, all admin: `update.status`, `.run`, `.hold`, `.report`, `.runs.get`, `.runs.list`. Type: `schema/update-runs.ts`. Non-admin sees an "admin required" notice; a native device shows its own update block. i18n: `updates`.

### 2.12 Meeting capture, session storage, backups

| Block | Source | Needs |
| --- | --- | --- |
| Meeting capture | `meeting-capture.tsx` 638 | `transcripts.status` (read); admin to edit; inline source form, health, last transcript, notice while a raw draft is pending. i18n `meetingCapture`, `transcripts` |
| Session storage | `session-storage.tsx` 557 | `sessions.storage.status`, `.run` (admin); totals, per-agent list, archive on/off, days (default 30), run now. i18n `configView.sessionStorage` |
| Backups | `backups-settings.tsx` 329 | `backup.status`, `storage.locations.probe` (read); targets, schedules, locations with Check. i18n `configView.backups` |

Difficulty M each. All three use the status helper in 2.2.

### 2.13 Settings search data

`settings-search.ts` 218 and `settings-targets.ts` 525 are clean. The settings sidebar, command palette, profile, plugins, meetings and connection also use them. Import; do not copy.

## 3. Model providers

Difficulty XL. More than 12,000 non-test lines. File classes are in appendix A.

**URL.** `connect=1`; `provider`; `plugin` (only with connect); `connectProfile`; `connectAgent`; `firstRun=1` or `firstRun=explicit`; hash `#providers.<id>`. After an automatic connect, the connect parameters are removed with a history replace. Entry points: `navigation.ts`.

| Method | Scope | Used for |
| --- | --- | --- |
| `models.authStatus`, `models.list`, `usage.status` | read | initial load, refresh |
| `models.probe` | admin | connection check |
| `models.authLogin`, `models.authLogout` | admin | sign in, sign out |
| `models.authSetApiKey` | admin | add or replace a key |
| `models.authOrderSet`, `models.authProfileRename` | admin | account order and name |
| `openclaw.setup.activate` | admin | activate a newly added provider |
| `wizard.next`, `wizard.status`, `wizard.cancel` | admin | sign-in steps |
| `acpx.agents.list` | read (plugin method) | installed agents |
| `ollama.pull.start`, `.cancel`, `.search` | admin (plugin methods) | local model download |
| `codex.accountUsage` | admin (plugin method) | account limits, 30 s timeout |

Events: `models.snapshot`, `config.changed`, `plugin.ollama.pull.progress`. Types: `schema/models-auth.ts`, `schema/wizard.ts`, `api/types.ts`. Defaults, provider removal and agent enablement use `config.patch`.

**Access.** Read is needed to load. Account details show only when scopes are known and include admin; otherwise only a credential count. Blocked edits give a reason from `modelProviderConfigMutationBlockedReason`. No agents: `agents.noAgents`.

**UI.**

- Default models: main, utility, subagent, fallbacks, thinking level, fast mode. Sources `default-models-view.tsx` 410, `utility-overrides.tsx` 63.
- Connected providers: expandable rows with status, key, accounts reorderable by drag and keyboard, rename, sign in again, sign out, connection result, usage limits, remove. Sources `provider-row.tsx` 788, `profiles-view.tsx` 687, `account-usage*.tsx` 495, `profile-actions-controller.ts` 681.
- Add provider: search, catalog, key dialog, provider then method choice, step dialog, start chat. Sources `login-*.ts(x)`, `provider-catalog.tsx` 190.
- Installed agents: on/off with sign-in steps. Source `installed-agents.tsx` 705.
- Local models: search and download with progress and cancel. Sources `model-pull*.ts(x)`, `model-search*.ts(x)`.
- Discovery dialog that hosts model setup. Source `discovery-controller.tsx` 142.
- States: skeleton, partial load, load failure with Retry, account needs attention, late usage data, saving, reconnecting.

`login-providers.ts` and `config-actions.ts` reach TSX only through helpers in `profiles-view.tsx`. Move those helpers' Angular equivalents to a plain file so the logic can be reused as a copy.

i18n: `modelProviders`, `usage.providerUsage`, `modelSetup`, `quickSettings.model`. Tests: 34 files, listed in appendix A; e2e `ui/src/e2e/model-provider*.e2e.test.ts`, `model-pull-search`, `model-defaults-*`, `subagent-model-defaults`.

## 4. Model setup and step dialogs

Difficulty XL. `/settings/model-setup` (alias `/model-setup`) only redirects to model-providers with `?firstRun=<v>` or `?connect=1`. The UI appears inside model-providers: as first-run page and in the discovery dialog.

- **Reuse unchanged:** `wizard-runner.ts` 737, `first-run-setup.ts` 623, `first-run-activation-receipt.ts` 231, `first-run.ts` 106, `state.ts` 237, `prepare-options.ts`, `wizard-copy.ts`, type files. With D2, also `model-setup-completion.ts` 103.
- **Rewrite:** `model-setup-owner.ts` 692, `rpc.ts` 102 (only a cleanup hook), `model-setup-saving.ts` 41, `view.tsx` 623, `wizard-view-solid.tsx` 459, `success-dialog.tsx`, `configured-model.tsx`, `candidate-models.tsx`, `provider-picker.tsx`, `model-setup-icon-loader.tsx`; shared `components/wizard-step-controls.tsx` 688, `wizard-login-controller.tsx` 224, `wizard-sign-in.tsx` 299.
- **Step dialog users:** model sign-in, MCP sign-in, installed agents, setup. It is its own unit.

| Method (all admin) | Timeout |
| --- | --- |
| `openclaw.setup.detect`, `.options` | 40 s |
| `.verify` | 150 s |
| wizard starts (`.activate.start`, `.auth.start`, `.prepare.start`, `.runtime.start`, `models.authLogin`, `mcp.authLogin`), `wizard.next`, `wizard.status` | none; the session owns the wait |
| `wizard.cancel` | 30 s |

- Every wizard write runs inside `runtimeConfig.runExternalMutation`, so autosave does not collide.
- `localStorage` key `openclaw.modelSetup.pendingActivation.v1` lets setup recover after reload or reconnect. Keep the key and format. The receipt expires after 480 s (25 min for provider sign-in) plus a safety margin; that is not a request timeout.
- States: loading, detection error with Retry, admin required, gateway too old, testing, unresolved activation, check running, passed or failed, steps (start, step, done, cancelled, error), session expired, reconnecting.
- The default chat landing redirects here when `modelConfigured === false`. The router owner must call `first-run.ts`.
- i18n `modelSetup`. Tests: `wizard-runner`, `first-run*`, `model-setup-*`, `view`, `wizard-view-solid*`, `rpc`, `state`, `prepare-options`, `provider-picker`, `route`; e2e `model-setup*.e2e.test.ts`.

## 5. Search and secrets

### 5.1 Search

Sources: `search-page.tsx` 787, `search-setup.tsx` 307, `search-results.tsx` 50, clean `search-config.ts` 88. URL: `#<setting id>` opens the matching provider. Difficulty M (L if the credential editor is included).

- Search on/off; provider (automatic or named, keeping an unknown configured value visible); agent and model choice; current route with status and Refresh; test query; provider list with one open at a time; advanced fields.
- Test query: up to 500 code points, counted as code points; Enter submits but not during IME composition; draft survives a language change; result shows provider, duration and "cached".
- Test is allowed only when connected, admin, config settled (`isSearchConfigSettled`), no load running and the route can be tested. Otherwise the page may offer "test in chat", which navigates to new-session.
- Methods: `webSearch.status` (read), `webSearch.test` (admin), `models.list`. Type: `schema/web-search.ts`. Status reloads when the config revision or agent changes.
- States: read denied, status not ready, config read failure, save failure, conflict, with separate titles.
- Provider keys use `PluginCredentialEditor` (`pages/plugins/credential-editor.tsx` 765) and `credential-presentation.ts`. U06 owns the one Angular version; the plugins page (AP35, AP37) and the search page use it.
- i18n `searchPage`. Tests: `search-page.browser.test` 1,153 lines; e2e `search-page.layout`, `deepseek-search.real-gateway`.

### 5.2 Secrets

Sources: `secrets-page.tsx` 91, `view.tsx` 591, `state.ts` 412. No URL parameters. Difficulty M.

- List of entries: name, kind (protected or readable), updated time and author, allowed hosts, row menu (edit, allowed hosts, delete).
- Add and edit dialog: name is upper-cased; kind is guessed from the name until the user picks one; value limit 64 KiB; allowed hosts, one per line, for protected entries.
- Allowed-hosts dialog: sends the entry's known state, and blocks saving if it changed meanwhile, with a reload action.
- Bulk paste with automatic kind detection, counts and invalid names. Delete asks for confirmation.
- A protected value is never shown again.
- Methods, all admin: `secrets.store.list`, `.set`, `.delete`, `.allowedHosts` (called with `requireAdvertisement: false`). Type: `schema/secrets.ts`. Bulk writes repeat `.set`; `secrets.store.import` exists on the server but was not seen in this page.
- Unavailable messages differ: offline, gateway without support, not admin. States: skeleton, empty, load error with Retry, save error in the dialog, success notice.
- i18n `secretsStore`. Tests: `secrets-page` 385, `view` 171, e2e `secrets-confirmed-receipts`.

## 6. Labs and about

### 6.1 Labs

Sources: `labs-page.tsx` 333, `labs-registry.ts` 89 (D2), clean `labs-feature-state.ts` 86. Difficulty S.

- Eight on/off rows: decisionAssistance, usageRankedToolIndex, composerPredictions, chatBubbles, audioRecordings, hostDesktop, openclawId, workerDesktop. Predictions also has a model choice (utility, conversation, default).
- Uses `runtimeConfig.patch`. Turning a feature back to its default removes the override instead of writing the default; hostDesktop and openclawId never do this (`resetScope: null`).
- One save at a time. The new value shows at once and returns on failure, with an error row. `decisionAssistance` stays unavailable until the config is known, with Refresh.
- No page-level admin check was seen; the nav hides it from non-admins. Verify the direct-URL case against the source.
- i18n `labsPage`. Tests: `labs-page` 315, `labs-registry` 28; e2e `labs-decision-readiness`, `labs-graduation.real-gateway`.

### 6.2 About

Sources: `about-page.tsx` 57, `view.tsx` 250, `build-info.ts`. No methods; reads `hello.server`. Difficulty S.

- Brand mark (lobster waves for 1.4 s when pressed), Control UI build and gateway build (version, short commit, branch, build time, copy), links when `branding.communityLinks`.
- Missing facts are left out. A disconnected gateway shows "unavailable".
- i18n `aboutPage`. Tests: 66 and 178 lines.

## 7. Connection and this device

### 7.1 Connection

Sources: `connection-page.tsx` 68, `view.tsx` 625, `connection-draft.ts` 430. Difficulty M.

- Status with auth mode and tick; gateway address; secret with reveal and a hint when a mobile setup code is pasted; actions connect, apply and reconnect, retry, reconnect, discard. Address and secret are hidden behind a remote ingress. A trusted proxy replaces the secret with a status.
- Changing the address must reset credentials through `resolveGatewayCredentialsForUrlEdit` (`app/settings.ts`). Security relevant.
- Session key edit with its own save and discard. Forget this browser, with confirmation.
- Activity: round-trip time (latest, average, p50, p95, p99 over the last 100), CPU, memory, delay charts. Host block: CPU, memory, disk meters.
- Methods: `last-heartbeat`, `system.info` (read). Polls at `SYSTEM_INFO_POLL_INTERVAL_MS`, only while the tab is visible. The two reads fail and are denied independently. Type: `schema/system-info.ts`.
- `ConnectionDraft` needs two injected parts (`gateway`, `polling`) that are Solid hooks today; port it as a service with the same method order.
- i18n `connection`, `quickSettings.system`. Tests: 857 lines; e2e `connection-settings`, `gateway-connect-denial`.

### 7.2 This device and permissions

Sources: `device-page.tsx` 687, `permissions-page.tsx` 257, `launch-at-login-setting.tsx` 52, clean `cookie-sync-edits.ts` 35. Difficulty M.

- Data comes from the native host bridge (`app/native-device-settings.ts`), not from gateway methods. The snapshot is optional field by field: absent means hide the control. Without the bridge: "app only". Without a snapshot: loading.
- Device: app options, icon style, launch at login, keep gateway running, quick chat shortcut, capabilities, desktop sharing, control provider, browser login import, cookie sync (domains, profile saved after 400 ms and on leave), developer options, iOS panels.
- Permissions: per-permission status with Grant or Open settings, location mode and precision, activity presence.
- Failed native saves return the control to the native value and show the error.
- i18n `configPage.deviceSettings`, `appsPage`. Tests: `device-pages` 627; e2e `native-device-settings`, `native-embed-settings`.

## 8. Devices

Difficulty XL. Sources in appendix A. The loader in `route.ts` reads nodes, devices and exec approvals in parallel, each only with its scope. No URL parameters were found beyond setting targets.

| Method | Scope |
| --- | --- |
| `node.list`, `system.info` | read |
| `system-presence` | sessions.read |
| `environments.list` | decided per call (`src/gateway/method-scopes.ts`) |
| `device.pair.list`, `.approve`, `.reject`, `.remove`, `.rename` | pairing |
| `device.token.rotate`, `.revoke` | pairing |
| `node.pair.approve`, `.reject`, `.remove` | pairing |
| `device.pair.setupCode`, `.setupStatus` | admin |
| `exec.approvals.get`, `.set`, `.node.get`, `.node.set` | admin |

Events: `presence`, device-pair-changed (`GATEWAY_EVENT_DEVICE_PAIR_CHANGED`), `device.pair.requested`, `device.pair.resolved`, `device.pair.setup.completed`, `device.pair.setup.deliveryUncertain`, `node.pair.requested`, `node.pair.resolved`, `node.runnerInventory.changed`, `node.hostStats`. Types: `schema/devices.ts`, `nodes.ts`, `exec-approvals.ts`, `environments.ts`, `system-info.ts`.

Polling: inventory every 30 s, host data every 60 s, only while visible. Method names are in `lib/nodes/page-operations.ts` (594, clean), with exec-approval names built from a template, so a text search misses them.

- **Inventory** (`view-inventory.tsx` 696, `host-stats.tsx`, `capability-list.tsx`, `entry-actions.tsx`, `view-shared.tsx`): pending requests with requested and already approved access; one expandable row per machine with older pairings folded; gateway row; connected-but-unpaired rows; warnings (version difference, missing worker, manual wake); load, memory, disk; tokens with rotate and revoke; alias edit; remove one or all stale. Open rows and focus must survive a refresh.
- **Token rotation** either shows the new token once or says it was withheld. Both dialogs are required.
- **SSH machines** (`ssh-machines.tsx` 277): add, edit, remove; stored in config `gateway.nodes.ssh`; admin and `canPatch`.
- **Pairing dialog** (`view-pairing.tsx` 622, `lib/device-pair-setup.ts` 384): access choice (full, limited, node), QR and code or one command, expiry countdown, reduced-access notice, secure-access help, outcomes success, expired, uncertain, failed. The owner is `context.overlays`, and `app/app-shell-device-pair-setup.tsx` hosts it in the shell, so it can open on any page.
- **Node binding** (`view.tsx`): default node and per-agent node, written to `tools.exec.node`; unavailable in raw mode.
- **Exec approvals** (`view-exec-approvals.tsx` 701): host choice (gateway or node), defaults, per-agent override or "use default", allowed patterns, explicit Save. Changing host with unsaved edits asks first. "Saved" disappears after 2.4 s.
- One notice explains a browse-only session: pairing missing, admin missing or both.
- i18n `devices`. Tests: `devices-page*`, `view.devices` 966, `view.execution` 408, `view-pairing` 374, `view-disclosure`, `view-inventory-readiness`, `capability-list`, `devices-dialogs`; e2e `device-*.e2e.test.ts`, `settings-reload-devices-draft`.

## 9. What was and was not read

**Read in full:** `app-navigation.ts`, `app-routes.ts`; config `route.ts`, `route-data.ts`, `config-sections.ts`, `config-page.tsx`, `view.tsx`, `view-types.ts`, `view-readiness.tsx`, `config-page-reads.ts`, `config-page-models.ts`, `config-page-preferences.ts`, `appearance-catalogs.ts`, `chat-app-notifications-state.ts`, `updates-page.tsx`; model-providers `route.ts`, page, controller, `load.ts`, `supplemental-load.ts`, `navigation.ts`, `settings-action.ts`; model-setup `route.ts`, page, `first-run.ts`, `rpc.ts`, `state.ts`, types, `prepare-options.ts`, owner; `search-config.ts`, `search-results.tsx`; secrets `state.ts`, page; labs registry and state; connection page and draft; about page; devices `route.ts`, `view.types.ts`, policy actions and reads, inventory readiness.

**Read in part:** `config-page-state.ts` (from line 60), `appearance-background-state.ts`, `talk-page.tsx`, `security-model.ts`, `mcp-schema.ts`, `settings-status.ts`, `login-controller.ts`, `core-load.ts`, `config-actions.ts`, `installed-agents.tsx`, `search-page.tsx` (logic yes, markup as skeleton), `labs-page.tsx`, `device-page.tsx`, `devices-page.tsx` (from line 60), `devices-dialogs.ts`, `lib/device-pair-setup.ts`, `app/native-device-settings.ts`, `app-route-paths.ts`, `config-gateway-operations.ts`, `context-types.ts`.

**Skeleton only** (function names, labels, conditions): the other config views, model-providers `provider-row`, `profiles-view`, `default-models-view`, `login-view`, `model-pull-section`; model-setup views; `search-setup.tsx`; secrets, about and connection views; `permissions-page.tsx`, `launch-at-login-setting.tsx`; all other devices views.

**Not read:**

- Test bodies. Only titles and sizes were used, and only for the smaller pages.
- CSS, including everything in `styles/`.
- `components/config-form*` bodies (sizes, exports and import closure only), `mcp-servers-card.tsx`, `wizard-*` components, settings kit and other shared components.
- model-providers `provider-catalog`, `account-usage*`, `view-status`, `utility-overrides`, `model-search*`, `discovery-controller`, `profile-actions-controller`, `login-providers`, `login-sign-in`, `login-start-chat`, `data.ts`, `config-mutation.ts`.
- `wizard-runner.ts`, `first-run-setup.ts`, `settings-targets.ts`, `settings-search.ts` bodies; most of `lib/config/*`.
- `pages/plugins/credential-editor.tsx`, `app/overlays*.ts` bodies, `devices-inventory-presentation.ts`.

The unit that ports a file listed as skeleton or not read must read it, and its tests, first.

**Method:** Solid reach was computed from static, non-type imports; dynamic imports were ignored, so a "clean" file can still load TSX at run time. "Clean" also does not mean "compiles in `ui-angular`": nothing was built or run.

## Appendix A. File inventory

### pages/config (39313 lines)

- **Import unchanged (no Solid in the static runtime closure)** (20): `appearance-catalogs.ts` 94, `chat-app-notifications-state.ts` 367, `config-page-reads.ts` 26, `config-sections.ts` 130, `custom-theme-import-owner.ts` 150, `media-device-discovery.ts` 118, `memory-addon-presentation.ts` 13, `memory-schema.ts` 112, `route-data.ts` 83, `route.ts` 132 (blocked by a lazy import, see D4; U07 owns it), `security-model.ts` 199, `session-observer-settings.ts` 35, `session-source-presentation.ts` 17, `settings-search.ts` 218, `settings-targets.ts` 525, `setup-schema.ts` 23, `talk-schema.ts` 133, `updates-types.ts` 43, `view-state.ts` 107, `view-types.ts` 118.
- **Solid only through `lib/reactive/i18n.ts` (clean once decision D2 is applied)** (6): `config-page-preferences.ts` 157, `custom-theme-import.ts` 164, `gateway-command-defaults.ts` 18, `mcp-schema.ts` 123, `talk-status.ts` 22, `view-raw-secrets.ts` 9.
- **Reaches Solid or TSX another way; rewrite or split** (7): `appearance-background-state.ts` 655, `config-page-models.ts` 178, `config-page-state.ts` 733, `settings-status.ts` 184, `updates-page-presentation.ts` 56, `view-diff.ts` 186, `view-lazy.ts` 23.
- **TSX; rewrite as Angular** (43): `appearance-background.tsx` 130, `backups-settings.tsx` 329, `chat-app-notifications.tsx` 198, `config-page.tsx` 375, `local-toggle-row.tsx` 84, `mcp-server-editor.tsx` 299, `mcp-settings-auth.tsx` 74, `mcp.tsx` 59, `meeting-capture.tsx` 638, `memory-page.tsx` 776, `memory.tsx` 483, `notification-agents.tsx` 320, `notifications-section.tsx` 463, `security.tsx` 302, `session-observer-settings-view.tsx` 297, `session-sources.tsx` 203, `session-storage.tsx` 557, `settings-section-header.tsx` 7, `settings-select-row.tsx` 68, `setup.tsx` 76, `talk-curated-fields.tsx` 392, `talk-device-controls.tsx` 229, `talk-device.tsx` 437, `talk-page.tsx` 787, `talk-transcription.tsx` 669, `talk.tsx` 717, `tool-workflows.tsx` 89, `updates-device.tsx` 144, `updates-page.tsx` 95, `updates-schedule.tsx` 145, `updates-timeline.tsx` 639, `updates.tsx` 1112, `view-appearance-background.tsx` 266, `view-appearance-lobster.tsx` 110, `view-appearance-preferences.tsx` 514, `view-appearance-typography.tsx` 188, `view-appearance.tsx` 598, `view-navigation.tsx` 151, `view-readiness.tsx` 185, `view-schema.tsx` 97, `view-tab-icon.tsx` 314, `view.tsx` 703, `web-push-preferences.tsx` 361.
- **Tests and test support** (72): `appearance-background.browser.test.tsx` 704, `backups-settings.test.tsx` 168, `browser-link-preferences.test.tsx` 42, `chat-app-notifications-state.test.ts` 379, `config-page-catalog.test-support.ts` 37, `config-page.appearance-catalogs.test.ts` 240, `config-page.cold-read.test.ts` 435, `config-page.custom-theme.test.ts` 228, `config-page.lazy-editor.test.tsx` 154, `config-page.memory-route.test.ts` 88, `config-page.schema-read.test.ts` 621, `config-page.session-observer.test.ts` 654, `config-page.test-support.ts` 256, `config-page.test.ts` 1006, `config-page.utility-model.test.ts` 75, `config-view.test-support.tsx` 213, `mcp-schema.test.ts` 103, `mcp-server-editor.test.tsx` 217, `mcp.test.tsx` 53, `meeting-capture.test.tsx` 711, `memory-addon-presentation.node.test.ts` 46, `memory-mutation-owner.test.ts` 590, `memory-page.browser.test.ts` 89, `memory-page.test-support.tsx` 466, `memory-page.test.ts` 610, `memory.test.tsx` 146, `notification-agents.browser.test.tsx` 62, `notifications-section.test.tsx` 704, `route-data.test.ts` 85, `route.test.ts` 210, `security.browser.test.tsx` 50, `security.test.tsx` 546, `session-observer-actions.test.tsx` 178, `session-observer-settings.test.tsx` 112, `session-source-presentation.node.test.ts` 66, `session-storage-route.test.tsx` 97, `session-storage.test-support.ts` 19, `session-storage.test.tsx` 348, `settings-page.test-support.ts` 70, `settings-search.test.ts` 355, `settings-targets.test.ts` 58, `talk-agent-settings.test.ts` 82, `talk-device-navigation.test.tsx` 110, `talk-device.test.tsx` 305, `talk-provider-selection.test.ts` 129, `talk-status.test.ts` 19, `talk-transcription.test.ts` 598, `talk.test-support.tsx` 361, `talk.test.ts` 1527, `tool-workflows.test.tsx` 117, `updates-actions.test.tsx` 152, `updates-active-run.test.ts` 144, `updates-command-lifecycle.test.tsx` 170, `updates-git-revisions.test.ts` 146, `updates-page.confirmation.test.ts` 122, `updates-read-recovery.test.ts` 58, `updates-timeline.test.ts` 82, `updates.test-support.ts` 151, `updates.test.ts` 982, `view-appearance-background.browser.test.tsx` 171, `view-appearance.browser.test.tsx` 578, `view-chat-preferences.browser.test.ts` 79, `view-diff.test.ts` 53, `view-link-preferences.browser.test.ts` 30, `view-raw.browser.test.tsx` 452, `view-raw.invalidation.browser.test.tsx` 55, `view-tab-icon.browser.test.tsx` 279, `view.browser.test.tsx` 570, `view.config-read.browser.test.tsx` 297, `view.reconnect.browser.test.tsx` 89, `view.themes.browser.test.ts` 129, `web-push-route.test.tsx` 154.

### pages/model-providers (23930 lines)

- **Import unchanged (no Solid in the static runtime closure)** (11): `add-provider-activation.ts` 74, `config-mutation.ts` 411, `data.ts` 703, `navigation.ts` 24, `page-state.ts` 22, `profile-reorder.ts` 125, `record-state.ts` 13, `settings-action-access.ts` 6, `settings-action.ts` 48, `supplemental-load.ts` 131, `view-types.ts` 37.
- **Solid only through `lib/reactive/i18n.ts` (clean once decision D2 is applied)** (7): `core-load.ts` 312, `installed-agent-status.ts` 58, `load.ts` 120, `login-completion-models.ts` 133, `login-sign-in.ts` 295, `login-start-chat.ts` 146, `profile-meta.ts` 46.
- **Reaches Solid or TSX another way; rewrite or split** (10): `config-actions.ts` 383, `config-mutation-presentation.ts` 162, `login-controller.ts` 715, `login-presentation.ts` 93, `login-providers.ts` 274, `model-providers-controller.ts` 763, `model-pull.ts` 236, `model-search.ts` 80, `profile-actions-controller.ts` 681, `route.ts` 109.
- **TSX; rewrite as Angular** (17): `account-usage-bars.tsx` 362, `account-usage.tsx` 133, `default-models-view.tsx` 410, `discovery-controller.tsx` 142, `installed-agents-empty.tsx` 21, `installed-agents.tsx` 705, `login-view.tsx` 382, `model-providers-page.tsx` 208, `model-pull-section.tsx` 226, `model-search-list.tsx` 105, `profile-name-editor.tsx` 56, `profiles-view.tsx` 687, `provider-catalog.tsx` 190, `provider-row.tsx` 788, `utility-overrides.tsx` 63, `view-status.tsx` 252, `view.tsx` 459.
- **Tests and test support** (38): `account-usage.test.tsx` 106, `add-provider-activation.test.ts` 109, `config-mutation.test.ts` 317, `core-load.recovery.test.ts` 164, `data.test.ts` 584, `default-models-speed.test.ts` 40, `discovery-controller.test-support.ts` 3, `discovery-controller.test.tsx` 55, `load.test.ts` 188, `login-providers.test.ts` 125, `model-providers-login.completion.test.ts` 92, `model-providers-page.actions.test.ts` 258, `model-providers-page.installed-agents.test.ts` 732, `model-providers-page.login-external.test.ts` 600, `model-providers-page.login-refresh.test.ts` 353, `model-providers-page.login-select-model.test.ts` 211, `model-providers-page.login-start-chat.test.ts` 297, `model-providers-page.login.test-support.ts` 130, `model-providers-page.order.test.ts` 807, `model-providers-page.presentation.test.ts` 285, `model-providers-page.pull.test.ts` 139, `model-providers-page.removal.test.ts` 278, `model-providers-page.test-support.tsx` 577, `model-providers-page.test.ts` 1333, `model-providers-page.usage.test.ts` 462, `model-pull-section.test.tsx` 434, `model-search-list.test.tsx` 335, `navigation.test.ts` 85, `preload-recovery.test.ts` 66, `profiles-view.test.tsx` 692, `refresh-readiness.test.ts` 203, `route.test.ts` 329, `view-defaults.test.ts` 280, `view-status.test.ts` 427, `view.locale.test.ts` 65, `view.provider-actions.test.ts` 120, `view.test-support.tsx` 148, `view.test.ts` 1112.

### pages/model-setup (10704 lines)

- **Import unchanged (no Solid in the static runtime closure)** (10): `first-run-activation-receipt.ts` 231, `first-run-setup.ts` 623, `first-run.ts` 106, `model-setup-task-result.ts` 25, `prepare-options.ts` 47, `state.ts` 237, `view-types.ts` 32, `wizard-copy.ts` 17, `wizard-runner.ts` 737 (blocked by a lazy import until `components/native-link-menu.runtime.ts` has a substitute), `wizard-runner.types.ts` 64.
- **Solid only through `lib/reactive/i18n.ts` (clean once decision D2 is applied)** (1): `model-setup-completion.ts` 103.
- **Reaches Solid or TSX another way; rewrite or split** (4): `model-setup-owner.ts` 692, `model-setup-saving.ts` 41, `route.ts` 25, `rpc.ts` 102.
- **TSX; rewrite as Angular** (9): `__mocks__/model-setup-page.tsx` 11, `candidate-models.tsx` 114, `configured-model.tsx` 125, `model-setup-icon-loader.tsx` 86, `model-setup-page.tsx` 25, `provider-picker.tsx` 136, `success-dialog.tsx` 126, `view.tsx` 623, `wizard-view-solid.tsx` 459.
- **Tests and test support** (22): `first-run-setup.connection.test.ts` 60, `first-run.test.ts` 282, `model-setup-activation.test.ts` 707, `model-setup-discovery.test.ts` 326, `model-setup-first-run.test-support.ts` 296, `model-setup-first-run.test.ts` 577, `model-setup-gateway-owner.test.ts` 231, `model-setup-page.test.ts` 429, `model-setup-reconnect.test.ts` 246, `model-setup-refresh.test.ts` 140, `prepare-options.test.ts` 77, `provider-picker.browser.test.ts` 77, `route.test.ts` 35, `rpc.test.ts` 134, `state.test.ts` 62, `test-helpers/page.test-support.ts` 105, `test-helpers/solid-page.test-support.tsx` 86, `test-helpers/view.test-support.tsx` 126, `view.test.ts` 808, `wizard-runner.test.ts` 712, `wizard-view-solid.browser.test.ts` 84, `wizard-view-solid.test.tsx` 317.

### pages/search (2670 lines)

- **Import unchanged (no Solid in the static runtime closure)** (1): `search-config.ts` 88.
- **Reaches Solid or TSX another way; rewrite or split** (1): `route.ts` 5.
- **TSX; rewrite as Angular** (3): `search-page.tsx` 787, `search-results.tsx` 50, `search-setup.tsx` 307.
- **Other files (styles etc.)** (1): `search-page.css` 41.
- **Tests and test support** (2): `search-page.browser.test.tsx` 1153, `search-page.test-support.tsx` 239.

### pages/secrets (2043 lines)

- **Reaches Solid or TSX another way; rewrite or split** (2): `route.ts` 5, `state.ts` 412.
- **TSX; rewrite as Angular** (2): `secrets-page.tsx` 91, `view.tsx` 591.
- **Tests and test support** (3): `secrets-page.test.tsx` 385, `secrets.e2e.test.ts` 388, `view.test.tsx` 171.

### pages/labs (859 lines)

- **Import unchanged (no Solid in the static runtime closure)** (1): `labs-feature-state.ts` 86.
- **Solid only through `lib/reactive/i18n.ts` (clean once decision D2 is applied)** (1): `labs-registry.ts` 89.
- **Reaches Solid or TSX another way; rewrite or split** (1): `route.ts` 8.
- **TSX; rewrite as Angular** (1): `labs-page.tsx` 333.
- **Tests and test support** (2): `labs-page.test.tsx` 315, `labs-registry.test.ts` 28.

### pages/about (556 lines)

- **Reaches Solid or TSX another way; rewrite or split** (1): `route.ts` 5.
- **TSX; rewrite as Angular** (2): `about-page.tsx` 57, `view.tsx` 250.
- **Tests and test support** (2): `about-page.test.tsx` 66, `view.test.tsx` 178.

### pages/connection (1985 lines)

- **Reaches Solid or TSX another way; rewrite or split** (2): `connection-draft.ts` 430, `route.ts` 5.
- **TSX; rewrite as Angular** (2): `connection-page.tsx` 68, `view.tsx` 625.
- **Tests and test support** (1): `connection-page.test.ts` 857.

### pages/device (1688 lines)

- **Import unchanged (no Solid in the static runtime closure)** (1): `cookie-sync-edits.ts` 35.
- **Reaches Solid or TSX another way; rewrite or split** (1): `route.ts` 9.
- **TSX; rewrite as Angular** (3): `device-page.tsx` 687, `launch-at-login-setting.tsx` 52, `permissions-page.tsx` 257.
- **Other files (styles etc.)** (1): `device.css` 21.
- **Tests and test support** (1): `device-pages.test.ts` 627.

### pages/devices (8970 lines)

- **Import unchanged (no Solid in the static runtime closure)** (1): `view.types.ts` 66.
- **Reaches Solid or TSX another way; rewrite or split** (5): `devices-dialogs.ts` 234, `devices-inventory-presentation.ts` 70, `devices-policy-actions.ts` 131, `devices-policy-reads.ts` 127, `route.ts` 39.
- **TSX; rewrite as Angular** (12): `capability-list.tsx` 99, `devices-page.tsx` 760, `entry-actions.tsx` 107, `host-stats.tsx` 160, `ssh-machines.tsx` 277, `view-exec-approvals.tsx` 701, `view-inventory-readiness.tsx` 77, `view-inventory.tsx` 696, `view-pairing.tsx` 622, `view-pending.tsx` 191, `view-shared.tsx` 280, `view.tsx` 333.
- **Tests and test support** (12): `capability-list.test.ts` 89, `devices-dialogs.test.ts` 100, `devices-page.actions.test.tsx` 309, `devices-page.inventory-actions.test.tsx` 94, `devices-page.test-support.tsx` 330, `devices-page.test.tsx` 1018, `route.test.ts` 125, `view-disclosure.test.ts` 135, `view-inventory-readiness.test.tsx` 52, `view-pairing.test.tsx` 374, `view.devices.test.ts` 966, `view.execution.test.ts` 408.

Total: 92718 lines.

## 10. Work units

Ordered. Folders are under `ui-angular/src/app` and do not overlap. "Lines" is the approximate source to replace, without tests. Any unit may depend on the Angular application context and D1 to D5; that is U01.

**U01 to U05 are merged into `shell.md` and are not separate work:** U01 = S01, U02 = S10, U03 = S06, U04 = S17, U05 = S16. The folders are the same; the shell unit is the only owner. S16 also takes `model-setup/wizard-view-solid.tsx`, and S10 takes `local-toggle-row.tsx` and `settings-select-row.tsx`. U06 stays, and AP35 of `agents-plugins.md` builds on it.

| Unit | Target folder | Content | Lines | Size | Depends on |
| --- | --- | --- | ---: | --- | --- |
| U01 (= shell S01) | `core/adapters` | D1 owner signal, D2 and D3 shims, gateway page binding, visible polling, setting-target arrival, status read helper | 700 | M | application context |
| U02 (= shell S10) | `shared/settings-kit` | settings page, section, rows, status, empty, skeleton, secret input, save indicator | 1,300 | L | U01 |
| U03 (= shell S06) | `shared/dialogs` | confirm, modal frame, secret reveal | 500 | M | U01 |
| U04 (= shell S17) | `shared/config-form` | schema form (2.3) | 3,850 | XL | U02 |
| U05 (= shell S16) | `shared/step-dialog` | step controls, step dialog view, sign-in blocks, login controller (4) | 1,700 | L | U02, U03 |
| U06 | `shared/credential-editor` | provider key editor used by search and plugins (5.1) | 800 | L | U03, U04 |
| U07 | `pages/config/shell` | routes, redirects, page state, readiness, navigation (2.1, 2.2) | 1,700 | L | U02 |
| U08 | `pages/config/editor` | generic, raw, diff, accordion, setup, tool workflows (2.4) | 1,300 | L | U04, U07 |
| U09 | `pages/config/appearance-theme` | theme, accent, fonts, tab icon, lobster (2.5) | 1,350 | L | U07 |
| U10 | `pages/config/appearance-background` | background image and preview (2.5) | 1,050 | L | U07 |
| U11 | `pages/config/appearance-preferences` | chat, media, sidebar, observer, sources (2.5) | 1,000 | L | U07 |
| U12 | `pages/config/notifications` | 2.6 | 1,350 | L | U03, U07 |
| U13 | `pages/config/security` | 2.7 | 300 | M | U07, U08 |
| U14 | `pages/config/mcp` | 2.8, with `components/mcp-servers-card.tsx` and `mcp-servers-form.tsx` | 1,250 | L | U04, U05, U07 |
| U15 | `pages/config/memory` | 2.9 | 1,260 | L | U07, U08; plugin UI host for two tabs |
| U16 | `pages/config/talk` | mode, providers, readiness, tuning (2.10) | 1,900 | L | U07, U08 |
| U17 | `pages/config/talk-device` | native voice, wake words, transcription (2.10) | 1,340 | L | U16 |
| U18 | `pages/config/updates` | current state, actions, settings, schedule (2.11) | 1,500 | L | U03, U07 |
| U19 | `pages/config/updates-history` | timeline and history (2.11) | 640 | M | U18 |
| U20 | `pages/config/meeting-capture` | 2.12 | 640 | M | U07 |
| U21 | `pages/config/storage` | session storage and backups (2.12) | 890 | M | U07 |
| U22 | `pages/model-providers/core` | route, controller, page, defaults, status (3) | 2,300 | L | U02 |
| U23 | `pages/model-providers/providers` | rows, accounts, keys, usage (3) | 2,700 | XL | U03, U22 |
| U24 | `pages/model-providers/login` | add provider, sign-in, start chat (3) | 1,600 | L | U05, U22 |
| U25 | `pages/model-providers/local` | installed agents, download, search (3) | 1,400 | L | U05, U22 |
| U26 | `pages/model-setup` | setup owner, views, first run, discovery dialog, redirect (4) | 2,100 | XL | U05, U22 |
| U27 | `pages/search` | 5.1 | 1,150 | M | U04, U06 |
| U28 | `pages/secrets` | 5.2 | 1,100 | M | U02, U03 |
| U29 | `pages/labs` | 6.1 | 340 | S | U02 |
| U30 | `pages/about` | 6.2 | 310 | S | U02 |
| U31 | `pages/connection` | 7.1, using the sparkline tile (shell S05) and the vitals tiles (shell S23) | 1,130 | M | U02, U03 |
| U32 | `pages/device` | 7.2, both pages | 1,000 | M | U02 |
| U33 | `pages/devices/core` | route, page state, access, polling, dialogs, shared rows (8) | 1,800 | L | U02, U03 |
| U34 | `pages/devices/inventory` | inventory, pending, host data, SSH machines (8) | 1,700 | L | U33 |
| U35 | `pages/devices/pairing` | pairing dialog (8); the shell only hosts it (shell S36 publishes the inputs) | 700 | M | U03, U34 for the SSH form |
| U36 | `pages/devices/policy` | node binding and exec approvals (8) | 950 | L | U33 |

### Who rewrites which file

Complete list of the page files that cannot be imported yet, checked with `scripts/import-graph.mjs` on 2026-12-24. Each has exactly one owner. Everything else in these folders is imported unchanged. `route.ts` files become route definitions; CSS files are reference only. Paths are relative to `ui/src/pages/`.

| Unit | Lines | Files |
| --- | ---: | --- |
| U06 | 872 | `plugins/`: `credential-editor.tsx`, `credential-presentation.ts`, `credential-provider-picker.tsx` (and `credential-editor.css` for reference) |
| U07 | 2,065 | `config/`: `config-page-models.ts`, `config-page-state.ts`, `config-page.tsx`, `route.ts`, `settings-section-header.tsx`, `settings-status.ts`, `view-lazy.ts`, `view-navigation.tsx`, `view-readiness.tsx`, `view-schema.tsx` |
| U08 | 1,054 | `config/`: `setup.tsx`, `tool-workflows.tsx`, `view-diff.ts`, `view.tsx` |
| U09 | 1,100 | `config/`: `view-appearance-typography.tsx`, `view-appearance.tsx`, `view-tab-icon.tsx` |
| U10 | 1,051 | `config/`: `appearance-background-state.ts`, `appearance-background.tsx`, `view-appearance-background.tsx` |
| U11 | 1,124 | `config/`: `session-observer-settings-view.tsx`, `session-sources.tsx`, `view-appearance-lobster.tsx`, `view-appearance-preferences.tsx` |
| U12 | 1,342 | `config/`: `chat-app-notifications.tsx`, `notification-agents.tsx`, `notifications-section.tsx`, `web-push-preferences.tsx` |
| U13 | 302 | `config/`: `security.tsx` |
| U14 | 1,252 | `config/`: `mcp-server-editor.tsx`, `mcp-settings-auth.tsx`, `mcp.tsx`; `components/`: `mcp-servers-card.tsx`, `mcp-servers-form.tsx` |
| U15 | 1,259 | `config/`: `memory-page.tsx`, `memory.tsx` |
| U16 | 1,896 | `config/`: `talk-curated-fields.tsx`, `talk-page.tsx`, `talk.tsx` |
| U17 | 1,335 | `config/`: `talk-device-controls.tsx`, `talk-device.tsx`, `talk-transcription.tsx` |
| U18 | 1,552 | `config/`: `updates-device.tsx`, `updates-page-presentation.ts`, `updates-page.tsx`, `updates-schedule.tsx`, `updates.tsx` |
| U19 | 639 | `config/`: `updates-timeline.tsx` |
| U20 | 638 | `config/`: `meeting-capture.tsx` |
| U21 | 886 | `config/`: `backups-settings.tsx`, `session-storage.tsx` |
| U22 | 2,809 | `model-providers/`: `config-actions.ts`, `config-mutation-presentation.ts`, `default-models-view.tsx`, `model-providers-controller.ts`, `model-providers-page.tsx`, `route.ts`, `utility-overrides.tsx`, `view-status.tsx`, `view.tsx` |
| U23 | 2,707 | `model-providers/`: `account-usage-bars.tsx`, `account-usage.tsx`, `profile-actions-controller.ts`, `profile-name-editor.tsx`, `profiles-view.tsx`, `provider-row.tsx` |
| U24 | 1,654 | `model-providers/`: `login-controller.ts`, `login-presentation.ts`, `login-providers.ts`, `login-view.tsx`, `provider-catalog.tsx` |
| U25 | 1,373 | `model-providers/`: `installed-agents-empty.tsx`, `installed-agents.tsx`, `model-pull-section.tsx`, `model-pull.ts`, `model-search-list.tsx`, `model-search.ts` |
| U26 | 2,974 | `model-setup/`: `candidate-models.tsx`, `configured-model.tsx`, `model-setup-icon-loader.tsx`, `model-setup-owner.ts`, `model-setup-page.tsx`, `model-setup-saving.ts`, `provider-picker.tsx`, `route.ts`, `rpc.ts`, `success-dialog.tsx`, `view.tsx`, `wizard-runner.ts`; `model-providers/`: `discovery-controller.tsx` |
| U27 | 1,190 | `search/`: `route.ts`, `search-page.css`, `search-page.tsx`, `search-results.tsx`, `search-setup.tsx` |
| U28 | 1,099 | `secrets/`: `route.ts`, `secrets-page.tsx`, `state.ts`, `view.tsx` |
| U29 | 341 | `labs/`: `labs-page.tsx`, `route.ts` |
| U30 | 312 | `about/`: `about-page.tsx`, `route.ts`, `view.tsx` |
| U31 | 1,128 | `connection/`: `connection-draft.ts`, `connection-page.tsx`, `route.ts`, `view.tsx` |
| U32 | 1,026 | `device/`: `device-page.tsx`, `device.css`, `launch-at-login-setting.tsx`, `permissions-page.tsx`, `route.ts` |
| U33 | 2,051 | `devices/`: `devices-dialogs.ts`, `devices-inventory-presentation.ts`, `devices-page.tsx`, `devices-policy-actions.ts`, `devices-policy-reads.ts`, `route.ts`, `view-inventory-readiness.tsx`, `view-shared.tsx`, `view.tsx` |
| U34 | 1,530 | `devices/`: `capability-list.tsx`, `entry-actions.tsx`, `host-stats.tsx`, `ssh-machines.tsx`, `view-inventory.tsx`, `view-pending.tsx` |
| U35 | 622 | `devices/`: `view-pairing.tsx` |
| U36 | 701 | `devices/`: `view-exec-approvals.tsx` |

### Suggested waves

Order inside this spec. `INDEX.md` has the schedule across all specs, and it wins.

1. U01, then U02 and U03 together.
2. U04, U05, U07, U22, U28 to U33.
3. U06, U08 to U12, U14, U18, U20, U21, U23 to U26, U34, U36.
4. U13, U15, U16, U19, U27, U35.
5. U17.

### Done means, for every unit

- All states in its section exist: loading, empty, error with Retry, no permission, disconnected, stale during refresh.
- A reconnect during an open request does not show the old result.
- The source tests for the unit were read, and their behaviour is covered by Angular tests.
- Text comes from the existing i18n keys; none is hard-coded.
- Route registration stays with the router owner. The unit exports its routes from its own folder.

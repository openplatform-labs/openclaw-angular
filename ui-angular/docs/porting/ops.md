# Porting spec: operations and workspace pages

Scope: new-session, sessions, projects, worktrees, workboard, dashboards, portals, apps, meetings, cron, activity, usage, systems, cloud-workers, debug, logs, terminal, profile, lobsterdex.

Source: `ui/src` (SolidJS 2). Target: `ui-angular/src/app` (Angular 22, standalone). Unless a path starts with `src/`, `packages/` or `extensions/`, it is relative to `ui/src`.

UI needs are described neutrally. Carbon component choices are deferred until the official Carbon MCP is connected; the MCP is then the reference for every choice. Section 5 marks which units can start before that.

Contents: 1 Shared findings, 2 Shared dependencies, 3 Pages, 4 What was not read, 5 Work units, Appendix A file inventory, Appendix B imports outside each page.

## 1. Shared findings

### 1.1 How "neutral" was decided

A script followed static value imports from each `.ts` file and marked it neutral when it reached no `.tsx` file and no `solid-js` or `@solidjs/*` package. Limits:

- Dynamic imports were not followed. A neutral file can still lazy-load a `.tsx` file. Check each `import(` before reuse.
- Neutral does not mean it compiles in `ui-angular`. Bare packages (`@openclaw/gateway-protocol`, `@openclaw/normalization-core`, `@openclaw/uirouter` and others) and `src/` or `packages/` relative imports need path mapping there. This was not compiled.
- Browser globals and `customElements` use were not checked.

### 1.2 Two replacements free many files

1. **`lib/reactive/i18n.ts`** is the only Solid link for `pages/sessions/session-hub-tabs.ts`, `pages/cron/route-model.ts`, `pages/cron/view-props.ts`, `pages/usage/route-loader.ts`, `pages/usage/usage-details.ts` (through `lib/permission-error.ts`), `pages/systems/systems-state.ts`, `pages/profile/profile-state.ts` and `pages/profile/model-accounts-state.ts`. An Angular build of the module must keep these exports: `registerEnglishCatalog`, `projectI18n`, `t`, `getLocale`, `i18nRevision`, `subscribeI18n`. Its base, `i18n/lib/translate.ts`, is already neutral.
2. **`components/confirm-dialog.ts` and `components/input-dialog.tsx`** taint `projects-model.ts`, `worktrees-model.ts` and part of sessions and cron. An Angular dialog service must keep the call signatures of `showConfirmDialog`, `showConfirmChoiceDialog` and `showInputDialog`, including `requiredAcknowledgement` and cancellation.

The analyzer reports only the first tainting path per file. A file can have a second one that appears after the first is replaced.

### 1.3 Rules that apply to every page

- The Gateway owns shared state and authorization. The UI hides or disables an action, it does not grant it.
- Block only on the first paint. Never replace loaded rows with a skeleton. Keep stale data with an error and a retry.
- Each source loads, fails and retries on its own. Several Retry buttons on one page need distinct accessible names.
- Scope each request by connection, agent and session, and drop answers for a retired scope. Reuse `lib/page-request.ts`, `lib/gateway-page-binding.ts`, `lib/gateway-connection-lifecycle.ts` and `app/gateway-presentation-scope.ts`.
- No layout shift at 400, 820 and 1280 px.
- UI and Gateway ship together, so no old-version fallback code.
- Permission helpers: `app/operator-access.ts`, `lib/gateway-methods.ts` (`canCallGatewayMethod`, `isGatewayMethodAdvertised`), `lib/session-method-access.ts`. With no auth object, read, write and admin count as allowed; pairing and approvals count as denied. A missing `auth.scopes` counts as allowed.

### 1.4 Where parameter and result types live

Protocol schema root: `packages/gateway-protocol/src/schema/`. Scopes come from `src/gateway/methods/core-descriptors.ts` and `core-descriptors.appended.ts`. `dynamic` means the Gateway decides per call.

| Methods | Type source |
| --- | --- |
| `sessions.list` | `sessions-list.ts`, `sessions-row.ts` |
| `sessions.patch`, `sessions.patchMany` | `sessions-patch.ts` |
| `sessions.delete` / `sessions.create` / `sessions.search` | `sessions-delete.ts` / `sessions-create.ts` / `sessions-search.ts` |
| `sessions.assignOwner`, `sessions.groups.*`, `sessions.usage` params | `sessions.ts` |
| `sessions.setInvolvement` | `sessions-involvement.ts` |
| `sessions.reclaim`, `sessions.dispatch` | `session-placement.ts` |
| `sessions.activitySummary.ensure` / `sessions.title.prepare` | `sessions-activity-summary.ts` / `sessions-title.ts` |
| `sessions.catalog.*` | `sessions-catalog.ts` |
| `sessions.usage` result / `.timeseries` result / `.logs` rows | `src/shared/usage-types.ts` / `src/shared/session-usage-timeseries-types.ts` / the UI requests `{ logs?: unknown }`; row type `SessionLogEntry` in `src/infra/session-cost-usage.types.ts` |
| `projects.*` / `worktrees.*` / `fs.listDir` | `projects.ts` / `worktrees.ts` / `fs.ts` |
| `portal.*` / `ui.command.result` | `portals.ts` / `ui-command.ts` |
| `environments.*` | `environments.ts` |
| `transcripts.*` | `transcripts.ts` |
| `cron.*` | `cron.ts`, `cron.types.ts` |
| `conversations.list` | `agent.ts` (row `ConversationListItem`) |
| `mcp.events.list`, `mcp-events.status` | `mcp.events.list` is a core method (read), handler `src/gateway/server-methods/mcp-events.ts`; `mcp-events.status` is a plugin method (`operator.admin`), `extensions/mcp-events/index.ts`, and returns `{ running, profile, subscriptions }`. The UI type is inline in `pages/cron/event-source.ts` |
| `audit.run.inspect` / `artifacts.list` | `audit-run.ts` / `artifacts.ts` |
| `system.info`, `systems.history` | `system-info.ts` |
| `node.list`, `node.update` | `nodes.ts`; row `NodeListNode` in `src/shared/node-list-types.ts` |
| `logs.tail`, `chat.send` | `logs-chat.ts` |
| `agent.wait` / `terminal.*` | `agent.ts` / `terminal.ts` |
| `users.*` | `users.ts` |
| `openclawId.*` | `ui/src/lib/openclaw-id/types.ts` |
| `status`, `health` | `ui/src/api/types.ts`, `src/gateway/health/types.ts` |
| `config.patch` | `config.ts`, called through `context.runtimeConfig` |
| `crabbox.images.*` (all admin) | plugin methods in `extensions/crabbox/index.ts`; result types in `pages/cloud-workers/cloud-worker-environment-model.ts` |

## 2. Shared dependencies

These are not owned by this spec. **The ids S1 to S19 are local to this file.** They are not the units S01 to S48 of `shell.md`. The owners are:

| Here | Owner |
| --- | --- |
| S1 | done: `lib/reactive/projection.ts` has a substitute |
| S2 | shell S03, with `core/runtime` |
| S3 | shell S01 |
| S4 | shell S06 |
| S5 | shell S10 and S05 |
| S6 | shell S07 and S08 |
| S7 | shell S14; the session owner chip is in S19 |
| S8 | shell S19 and S27 |
| S9 | shell S12 |
| S10 | the unit that needs it: O02 and O16 each build on `@tanstack/virtual-core`; not installed yet |
| S11 | X-PLUGIN in `INDEX.md`, and AP31 |
| S12, S13, S14, S16 | shell S45, S39, S41, S44 |
| S15 | `chat-components.md` C06a and C07a |
| S17 | shell S31 |
| S18 | X-GITHUB in `INDEX.md`; wizard steps shell S16; scope upgrade shell S36 |
| S19 | O33 |


| Id | Need | Used by |
| --- | --- | --- |
| S1 | i18n replacement (1.2) | all |
| S2 | Application context as Angular services and signals (gateway, sessions, agents, agent selection, runtime config, theme, navigation), replacing `lib/reactive/{context,application,projection,domain-capabilities}.ts` | all |
| S3 | Gateway page helper, visible-only poll and clock, timers, observers, replacing `lib/reactive/{gateway-page,visible-poll,visible-clock,timers,observers}.ts` | all data pages |
| S4 | Dialog service (confirm, choice, input, modal) and toast host | sessions, projects, worktrees, portals, cron, cloud-workers, profile |
| S5 | Page frame: hub header with tabs, settings header, workspace, sections, rows, disclosure, empty state, skeleton, inline alert, retry, refresh button, floating header actions, `ShellLayoutBoundary` traits | all |
| S6 | Menus, popovers, phone bottom sheet, tooltip, searchable picker, switch, checkbox | most |
| S7 | Identity: avatar, session owner chip, facepile, agent scope control | sessions, dashboards, activity, usage, new-session |
| S8 | Session row and session menu shared with the sidebar | sessions, activity |
| S9 | Safe markdown and sanitized HTML, highlighted code or JSON block | meetings, cron, debug, new-session |
| S10 | Virtual list | dashboards, logs |
| S11 | Plugin page host (`pages/plugin`, `plugins/control-ui-*`) | workboard |
| S12 | Board document renderer (`components/board`, about 4,300 lines with some test support) | dashboards |
| S13 | Terminal panel (`components/terminal`, about 5,400 lines) | terminal |
| S14 | Remote desktop viewer (`components/desktop`, about 5,600 lines) | systems |
| S15 | Chat composer, model controls and message rendering (`pages/chat/components`) | new-session, cron, apps |
| S16 | MCP app view and catalog | apps, dashboards |
| S17 | Sidebar automations list (`components/app-sidebar-automations*.tsx`), which holds the cron job list | cron |
| S18 | GitHub connections feature, wizard step controls, scope upgrade actions | profile |
| S19 | Place browser (`pages/new-session/place-browser*.ts(x)`), a folder and checkout picker. Built by unit O33 | projects, new-session |

## 3. Pages

Line counts are "source / tests" for `.ts` and `.tsx`. Full file lists are in Appendix A; tests are named there too. Test names were used as evidence of behaviour; test bodies were not read.

### 3.1 sessions (4,875 / 5,082) - XL

- Route `/sessions`, alias `/settings/sessions`.
- **URL:** `session` (deep link; forces global and unknown rows in, clears search), `status` (active is the default, archived, all), `device` (ignored when `session` is set).
- **Features:** hub tabs shared with projects and worktrees; agent scope control; status segments; search with 200 ms debounce; transcript search (4,096 characters at most) that opens the message in chat; filters by group, person, device, active minutes, limit, global, unknown; group-by (date by default, stored in `openclaw:sessions:group-by`; person only with more than one owner); sort by updated or key; 50-row steps plus server paging; multi-select with archive and delete; delete all archived; drag to group; new group; nested subagents.
- **Row menu:** rename, pin, fork, archive or restore, assign owner, snooze or wake, stop cloud worker, plugin actions.
- **States:** skeleton on first load only; empty; filtered-empty with clear filters; error with retry; row states running, queued, failed, unread, idle; transcript search indexing, truncated, archived excluded and retry.
- **Methods:** `sessions.list` [read]; `sessions.patch`, `patchMany`, `delete`, `create` [dynamic]; `sessions.assignOwner`, `sessions.groups.*`, `sessions.reclaim` [write]; `sessions.search`, `sessions.setInvolvement`, `system.info` [read]; `environments.list` [dynamic]. Most calls go through `lib/sessions/*`.
- **Events:** `sessions.changed`, `session.message`, through the sessions capability.
- **Permission:** every action has a disabled reason from `lib/session-method-access.ts`: disconnected, method unavailable, missing scope, session not owned.
- **Import:** agent-scope, archive-actions, custom-groups, delete-outcome, list-query, mutation-runner, page-dialog, request-scope, roster-readiness, selection, session-devices, transcript-search, view-types, sessions-page-state.types, and most of `lib/sessions/*`.
- **Rewrite:** sessions-page-state, sessions-page-menu, sessions-page-mutations, all `.tsx`. `session-hub-tabs.ts` needs only S1.
- **UI needs:** sortable, groupable, selectable list with nested rows, drag targets and row menus; bulk action bar; filter panel that becomes a phone sheet. S2-S8.
- **i18n:** `sessionsView`, `sessionsPage`, `agentScope`, `tabs`, `common`; catalogs `en-session-organization`, `en-session-menu`, `en-cron`.

### 3.2 projects (1,216 / 737) - M

- Route `/projects`. No URL parameters.
- **Features:** search; grouped list with workspace, clone and checkout facts; row menu to rename and remove; register menu (browse folder or clone GitHub repository); folder browser dialog; detail dialog with source facts and role access switches.
- **States:** skeleton, waiting for Gateway, empty, no matches, retry, read-only config note, admin-required note. A failed rename keeps the draft. Unconfirmed writes show a toast.
- **Methods:** `projects.list` [read]; `projects.add` [write, clone by git URL]; `projects.register`, `projects.rename`, `projects.remove` [admin; `deleteCheckout` for clones]; `fs.listDir` [dynamic]; config patch at `gateway.roles.definitions.<role>.projects`.
- **Permission:** the UI requires admin for all writes. Access editing also needs `runtimeConfig.canPatch !== false` and a writable config. Each disabled access switch has a reason: admin, write, all, no sessions, agents.
- **Import:** project-access, `lib/projects.ts`, `pages/new-session/place-browser-state.ts`. **Rewrite:** projects-model (after S4 and S3 only its page glue changes), page.
- **UI needs:** grouped list with row menu, modal with switches, folder browser. S4-S6, S19, hub tabs from O08.
- **i18n:** `projectsPage`, `nav`, `common`.

### 3.3 worktrees (1,102 / 1,028) - M

- Route `/worktrees`, alias `/settings/worktrees`. No URL parameters.
- **Features:** active and restorable groups; owner session link; Workboard owner; preserved-cleanup reason with retry; copy path or branch; create form with a searchable base ref that accepts a custom value; clean now.
- **States:** skeleton, empty, error with retry, admin note and disabled tooltips, running cleanup job.
- **Methods:** `worktrees.list`, `worktrees.branches`, `worktrees.create`, `worktrees.sessionOwners` [write; owners are batched by `WORKTREE_SESSION_OWNER_BATCH_SIZE`]; `worktrees.remove` (`retryPreserved`, `force`), `worktrees.restore`, `worktrees.gc` [admin; job polled each second].
- **Import:** `lib/worktrees/create-worktree.ts`, `lib/checkout-snapshot.ts`, `lib/shortest-suffix-labels.ts`. **Rewrite:** worktrees-model (S4), page, reference choice.
- **UI needs:** grouped list with row menu, inline form, searchable picker with free text.
- **i18n:** `worktrees`, `sessionsView.deletePreservedReasons`, `common`.

### 3.4 workboard (96 / 3,074) - S, blocked by S11

- Route `/workboard/<board>`. Legacy `?board=` and an empty `p.cardId` are canonicalized by `route-location.ts`. Dynamic tails are bridged through an internal route parameter and restored by `restoreBridgedRouteLocation`.
- The page only hosts the plugin page with plugin and tab id `workboard`, passing route params plus `boardId` (default `__all__`). It is keyed by pathname.
- **Methods, events, i18n, permission:** none of its own. The board UI is in the workboard extension and was not read.
- **Import:** route-location. **Rewrite:** route.
- Ten e2e files describe behaviour: routing, scroll, selection focus, sidebar, status persistence, notes, native bundle, distribution.

### 3.5 dashboards (1,920 / 979) - L

- Route `/dashboards`. No URL parameters. The history marker `openclawDashboardReturn` restores scroll, focus and filters after opening a dashboard.
- **Features:** gallery as grid or list, virtualized; author filter with chips; search; display menu (view, sort by updated or title, group by none, updated or author); live preview mounted near the viewport; pin to sidebar; running indicator.
- **States:** skeleton, empty with a sample and new-session action, no results, error with retry, stale data.
- **Methods:** `sessions.list` through the sessions capability (`dashboardSessionListQuery`), agents list. Display settings are stored through `app/settings`.
- **Permission:** no page-specific write call found; new session and pin follow their owners.
- **Import:** gallery-filters, gallery-layout, gallery-return. **Rewrite:** route, all `.tsx`.
- **UI needs:** virtual grid and list, filter popover with chips, display menu, live thumbnail. S2, S5-S7, S10, S12.
- **i18n:** `dashboardsPage`, `dashboardDocument.loadFailed`, `lazyView`, `common`.

### 3.6 portals (1,803 / 1,095, css 482) - L

- Route `/portals`. **URL:** `portal`, `view=expanded`.
- **Features:** inventory list; iframe preview; expand and restore; refresh; open in new tab; copy link; pin to sidebar; close with confirm; reopen a closed permanent portal. Also used as an embedded panel, so the component must work without the route.
- **States:** loading, unsupported, read denied, write required, empty with prompts, load failed with retry, environment pending; probe results probing, reachable, unreachable, blocked, ingress required, new tab required.
- **Methods:** `portal.list`, `environments.status` (each 2 s while starting), `ui.command.result` [read]; `portal.open`, `portal.close` [write]. **Event:** `portal.changed`.
- **Import:** portal-reachability, portals-inventory-scroll, portals-route-search, `lib/portals/portal-directory.ts`. **Rewrite:** portals-state, `.tsx`, `lib/portals-sidebar-source.ts`.
- **UI needs:** split list and preview, row menu, empty state, sandboxed iframe. Copy the iframe `sandbox` and `allow` values exactly.
- **i18n:** `portalsPage`, `nav.pin`, `nav.unpin`.

### 3.7 apps (613 / 712) - S for the gallery, M for the conversation

- Route `/apps`. **URL** (`lib/mcp-app-route.ts`): `server` or `plugin` (one only), `marketplace`, `tool`, `path`, `settings=1`, `quickAction=1`.
- **Features:** static cards for desktop, mobile and extension apps with light and dark art, badges and links; pair-device button; macOS launch URL `openclaw://gateway/add`; native Chrome setup. With an app route, the page shows an MCP app conversation.
- **States:** app loading, missing, invalid route, retry.
- **Permission:** pairing needs a connection and admin.
- **Methods:** none direct; the conversation half uses the chat pane.
- **Import:** gateway-launch, `lib/mcp-app-route.ts`, `lib/product-links.ts`. **Rewrite:** `.tsx`. S5, S15, S16.
- **i18n:** `appsPage`, `mcpApp`.

### 3.8 meetings (1,916 / 1,981, css 544) - L

- Route `/meetings`. **URL:** `query`, `providerId`, `accountId`, `agentId`, `startedAfter`, `startedBefore`, `cursor`, `selector`, `find`, `tab=transcript`.
- **Features:** library with search, filters and paging; reader with summary and transcript tabs; find in transcript; export to markdown or jsonl; generate summary; live capture indicator; focus and scroll return to the library row.
- **States:** connecting, disconnected, forbidden (clears data), list and reader loading, empty with docs link, query over 256 characters, summary generating or unavailable.
- **Methods:** `transcripts.list`, `transcripts.get` (falls back to 50 per page on `transcript_result_too_large`), `transcripts.export` (base64 to file) [read]; `transcripts.summarize` [write, 120 s timeout; starts on its own when a summary is missing and utterances exist]. Polling: 3 s for the list and a live reader, 15 s otherwise, plus on focus and visibility.
- **Import:** route-state, view-types, `src/shared/transcript-speech-order.ts`. **Rewrite:** all `.tsx`; the page file holds the request logic.
- **UI needs:** two-pane list and reader, tabs, filter popover that becomes a phone sheet, export menu. S9.
- **i18n:** `transcripts`, `meetings`, `meetingCapture.title`, `common`.

### 3.9 cron (6,930 / 7,976, plus about 4,300 in `lib/cron`) - XL

- Route `/automations`, alias `/cron`. **URL:** `job`, `run`, `tab=settings`, `clone`, `new`, `activity`, `paused`. The last job is restored by section memory `automations`.
- **Features:** the job list is in the sidebar (S17). The page has an overview, job detail with history and settings tabs, enable switch, run now, clone, delete; sentence-style schedule editor; schedule kinds cron, every, at, event, on-exit; timezone; active hours; trigger conditions; delivery by announce, webhook or none; failure alerts; model and thinking controls; scratch editor; run history with search, status and delivery filters, sort and load more; linked run; review offers; attention banners; review of automations paused by a reset.
- **States:** loading, empty, error with retry, unresolved job, missing read scope, scheduler off, transfer conflict (changed, unavailable, missing), scratch conflict, scratch redacted or too large, event catalog loading, unavailable or over its limit.
- **Methods:** `cron.list`, `cron.status`, `cron.get`, `cron.runs` [read]; `cron.add`, `cron.update`, `cron.remove`, `cron.run`, `cron.scratch.get`, `cron.scratch.set` [admin in the core descriptors]; `cron.reauthorize` [`operator.cron`], through `lib/cron`; `conversations.list` [admin]; `mcp.events.list` [read] and `mcp-events.status` [admin, plugin method] (the UI asks for admin on both); `openclawId.status` [read].
- **Events:** `cron`, `config.changed`, `sessions.changed`, `cron.inventory.changed`, `openclawId.people.changed`. Safety refresh each 10 minutes.
- **Permission** (`lib/cron/human-owner.ts`): admin manages all. Others need write plus `job.canManage` or a matching profile owner. Running a command or on-exit job needs admin, except a sandboxed stream. Creating needs admin. Take the exact rules from that file.
- **Import:** event-editor, event-source, schedule-sentence, view-types, and `lib/cron/*` except `session-target-label.ts`. `route-model.ts` and `view-props.ts` need only S1. **Rewrite:** cron-page-state, cron-page-presentation, delivery-conversations, all `.tsx`.
- **UI needs:** sentence with inline pickers, long form with conditional sections and field errors, paged run list, code editor area, banners. S4-S7, S9, S15, S17.
- **i18n:** `cron` (338 uses), `openclawId.automations*`, `attention`, `common`; catalogs `en-cron`, `en-preferences`.

### 3.10 activity (5,252 / 4,591, css 246) - XL

- Route `/activity`, person `/activity/<person>`. **URL:** `q`, `time` (7d, 15d, 30d, 90d; default 7d, or 30d for a person), legacy `person`; inspector `view=run` with `run` or `execution`, plus `receipt` and `decision`.
- **Features:** session feed with people facepile, search and time range; recaps; git and pull request details; images; person profile with a usage chart; run inspector with evidence; return to chat.
- **States:** loading, denied, empty, no matches, running list unavailable or capped, recap updating, stale or missing with retry, person not found. Inspector: empty, loading, disconnected, unauthorized, unsupported, error (restart or retry), ready.
- **Methods:** `sessions.list`, `audit.run.inspect` (50 per page, cursors), `sessions.usage`, `artifacts.list` [read]; `sessions.activitySummary.ensure` [write, batched]. **Events:** `sessions.changed`, `presence`.
- **Permission:** read needs `operator.read` or `operator.sessions.read`. The manage-access link needs admin.
- **Import:** chat-return, person-usage, route, run-inspector-model, session-activity-owner, session-activity. **Rewrite:** activity-page-state, `.tsx`.
- **UI needs:** grouped feed with expandable rows, facepile filter, image strip, bar chart, key-value evidence view. S7, S8.
- **i18n:** `activity`, `activityFeed`, `common`.

### 3.11 usage (7,312 / 8,345) - XL

- Route `/usage`. No URL parameters.
- **Features:** date presets and range; creator filter; query language with chips, suggestions and warnings; display menu (tokens or cost, breakdown, timezone, scope, pin header); daily stacked bars with range selection; cost breakdown; insights; heatmap; creators table; paged sortable session list with detail (time series with range cursors, context weight, logs); CSV and JSON export; provider quota.
- **States:** pending skeleton, empty, error with stale data, cache retrying or paused, partial, offline, missing scope.
- **Methods:** `sessions.usage`, `sessions.usage.timeseries`, `sessions.usage.logs` [read]; provider quota through `lib/provider-usage-request.ts`. Rules: 5 minute lifetime, 3 retries for incomplete data (5 s, doubling), debounce 400 ms for dates and 250 ms for query.
- **Import:** cache-status, data-types, export, helpers, metrics, provider-series, provider-usage-load, query, refresh-policy, request-usage-snapshot, session-detail-reveal, types, usage-state-types. `route-loader.ts` and `usage-details.ts` need only S1. **Rewrite:** usage-page-state, phone-layout, `.tsx`.
- **UI needs:** stacked bar chart with keyboard and pointer range selection, line chart with two cursors, heatmap, token input with suggestions, sortable table with detail panel, phone filter sheet.
- **i18n:** `usage` (194 uses), `common`.

### 3.12 systems (3,083 / 1,472) - L

- Route `/systems`. No URL parameters; selection lives in the controller. It also supplies a sidebar panel.
- **Features:** fleet stats and charts; machine cards; offline group; machine page with charts by range, specs, abilities, connection and remote desktop; sidebar search, filter, sort and refresh.
- **States:** skeleton, offline Gateway, missing machine, history error with retry, stale, collecting.
- **Methods:** `environments.list` [dynamic, `includeDesktopSetup`]; `node.list`, `system.info` [read]; `systems.history` [read; must be advertised]; config patch to enable the host desktop.
- **Events:** `sessions.changed`, `presence`, `node.pair.resolved`, `node.runnerInventory.changed`, `config.changed`, `node.hostStats`.
- **Permission:** desktop needs admin.
- **Import:** route, systems-data, systems-fleet, systems-telemetry. `systems-state.ts` needs only S1. **Rewrite:** systems-read, `.tsx`; move the pure part of `systems-format.ts` away from the sidebar import.
- **UI needs:** stat cards, multi-series time chart with shared cursor, sidebar list with menu. S14.
- **i18n:** `systems`.

### 3.13 cloud-workers (3,174 / 2,651, css 157) - L

- Route `/settings/cloud-workers`. **URL:** hash `#cloudWorkersPage.profile.*` reveals a field; "advanced" links go to the config page with `?section=cloudWorkers`.
- **Features:** repository environments with build, rebuild, cancel, dismiss; image menu with pin, unpin, roll back, delete; recover an uncertain capture; machine profiles with add, edit, delete (backend, OS, machine class, TTL, idle timeout, setup, desktop, binary, warm image, setup env, ready workers, suspend); machine pool; snapshot retention policy; legacy leases.
- **States:** admin required, inventory loading, empty with docs, unreadable environment, repository unavailable, config error with retry, catalog failed, saving, refused before start (toast), snapshot ready, building, cold only, needs attention.
- **Methods:** `environments.list` [dynamic; the UI asks for admin; polled each 10 s while visible]; `environments.prepare`, `environments.destroy`, `crabbox.images.list`, `.recover`, `.pin`, `.delete`, `.rollback`, `config.patch` [admin]. Crabbox methods exist only when the plugin is loaded; the UI checks each one.
- **Permission:** admin for all actions. Losing admin while editing discards the draft.
- **Import:** cloud-worker-config-save, cloud-worker-config, cloud-worker-environment-model, cloud-worker-repositories-config. **Rewrite:** cloud-worker-profile-link, use-cloud-worker-config, `.tsx`. Keep optimistic pin and the refusal handling.
- **UI needs:** settings rows, long form, row menus, disclosure, confirm with a required acknowledgement.
- **i18n:** `cloudWorkersPage`, `common`, `tabs`; catalog `en-settings`.

### 3.14 debug (2,100 / 1,366) - M for the page, M for the overlay

- Route `/debug`. No URL parameters.
- **Features:** status, health, heartbeat and models as JSON; command lane table; manual RPC form with JSON params; event log. A global floating overlay has expanded and minimized forms, a shortcut, Escape and a draggable layout.
- **States:** offline, missing read scope, failed with refresh, call error, call success.
- **Methods:** `status`, `health`, `last-heartbeat` [read]; models and lanes through `lib/gateway-diagnostics.ts`; `sessions.list`, `system.info`; any advertised method from the form. Polled each 3 s.
- **Permission:** read for the panels. For the form, the Gateway decides.
- **Import:** debug-overlay-contract, debug-overlay-state, debug-overlay-loading, debug-overlay-layout.runtime, debug-pane-history. **Rewrite:** debug-overlay, debug-overlay-content, debug-overlay-frame, `.tsx`.
- **UI needs:** highlighted JSON, simple table, form with code input, draggable non-modal layer. S9.
- **i18n:** `debug`, `common`.

### 3.15 logs (1,282 / 1,242) - M

- Route `/logs`. No URL parameters. Reader position is saved per history entry and restored on return.
- **Features:** live tail; text search; level filter (trace to fatal); auto-follow switch; export visible rows; refresh; file name and truncated note.
- **States:** loading, empty or no match, failed with stale rows, missing read scope (clears rows), truncated.
- **Method:** `logs.tail` [read] with `cursor`, `limit: 500`, `maxBytes: 250000`, polled each 2 s while visible. It resets on a new boot id, file or cursor reset. The buffer keeps 2,000 rows.
- **Import:** log-lines, route, `components/panel-refresh-status-state.ts`, `lib/download.ts`, `src/shared/fnv1a.ts`. **Rewrite:** logs-page (ring buffer and reader restore), view.
- **UI needs:** virtual list with variable row height, anchor and follow; filter menu; switch; phone actions in the header. S10.
- **i18n:** `gatewayLogs`, `common`, `tabs.logs`.

### 3.16 terminal (132 / 62, css 15) - S, blocked by S13

- Route `/terminal/<sessionId>`, or a catalog key in the search string. The tail uses the internal route parameter bridge.
- **States:** skeleton while connecting; unavailable with a new-session action.
- **Permission** (`lib/terminal-availability.ts`): terminal enabled, admin, and `terminal.open` advertised. Availability is kept during a reconnect.
- **Methods:** none direct; the panel calls `terminal.*` [admin].
- **Import:** route-location, `lib/terminal-availability.ts`, `lib/sessions/catalog-key.ts`. **Rewrite:** page.
- **i18n:** `terminal`, `newSession`, `common`.

### 3.17 profile (4,285 / 4,695) - XL in total, splits cleanly

- Route `/settings/profile`, alias `/profile`. **URL:** hash is a settings target id; `reconnect` names the model account to sign in again.
- **Identity:** avatar upload with processing; display name; SSO and linked emails; Discord link (code flow, polled each 1.5 s); channel accounts by code; OpenClaw ID link; GitHub identity; Git co-author and pull request attribution switches; access summary with scopes and an admin request; link to usage.
- **Personal instructions:** a per-agent text file of at most 4,000 characters (above that the UI blocks saving), with a discard confirm. Shown for multi-profile gateways.
- **Model accounts:** inventory by provider with paging, default account picker, link by id (admin), sign-in by a server-driven step wizard with status check, polling and cancel.
- **States:** connecting, offline, identity loading, failed with retry, write required, uploads off, avatar processing or refused, sign-in unavailable with a reason, saved or unsaved draft.
- **Methods:** `users.setDisplayName`, `users.setAvatar`, `users.personalFile.get`, `users.personalFile.set`, `users.listModelAccounts` [read]; `users.channelIdentity` [sessions.read]; `users.linkAuthProfile` [admin]; `users.unlinkAuthProfile`, `users.selectModelAccount`, `users.authConnect.*` [write]; `openclawId.status`, `openclawId.account` [read]; preferences through `app/user-prefs-request.ts`.
- **Events:** `users.prefs.changed`, `sessions.changed`.
- **Permission:** identity edits need self-read access and a ready identity, not write scope. Model accounts need write; link by id needs admin.
- **Import:** avatar-processing, profile-avatar-url, channel-accounts-state, discord-identity-state. `profile-state.ts` and `model-accounts-state.ts` need only S1. **Rewrite:** model-accounts-actions (optimistic store), `.tsx`; `personal-instructions.tsx` mixes state and view, so split it.
- **UI needs:** settings rows, file input, pickers with icons, step wizard. S4-S7, S18.
- **i18n:** `profilePage`, `common`, `nav`; catalogs `en-profile`, `en-model-accounts`, `en-personal-instructions`, `en-route-subtitles`.

### 3.18 lobsterdex (198 / 337) - S

- Route `/settings/lobsterdex`, alias `/lobsterdex`. **URL:** hash `#lobsterdex-<palette>` scrolls to the card and highlights it once.
- **Features:** card grid of palettes with art, name, lore or hint, first visit and shiny dates; seen counter.
- **States:** unseen card; feature hidden by the theme, with a link to Appearance.
- **Methods, permission:** none. Entries come from browser storage through `lib/reactive/events-browser.ts`.
- **Import:** `components/lobster-pet-{identity,lore,palettes}.ts`. **Rewrite:** page and `components/lobster-pet-artwork.tsx` (S5).
- **i18n:** `quickSettings.appearance.lobsterdex*`, `tabs`, `subtitles`.

### 3.19 new-session (23,198 / 22,474) - XL, largest

- Route `/new`. **URL:** `agent`, `catalog`, `group`, `model` (ignored with `catalog`; at most 2,048 characters and must parse as a catalog reference). `route-loader.ts` resolves group folder and worktree defaults, the catalog target, and instant restore.
- **Features:** welcome with agent switcher and arc animation; composer with attachments, slash, mention, emoji and skill menus, dictation and talk; model, permission and incognito controls; project picker (recent, local, GitHub search, clone, browse, new workspace, device folder); where picker (Gateway, devices, automatic device, hosted, cloud profiles, connect machine, update device); checkout picker (current or worktree, base ref, name); native terminal start; draft persistence and recovery; background create with a notice; title preparation; command palette version with remembered settings.
- **States:** connecting and reconnecting, picker skeletons, required worker unavailable, outcome unknown with reset, placement recovery, lazy load error with retry. `submit-gates.ts` lists every reason that blocks submit: empty draft, submitting, preference restore, model setup, model unavailable, attachment reads, outcome unknown, disconnected, access, folder, placement recovery, agents, agent not allowed, device, device runtime, cloud, worktree unavailable or bad name, terminal limits, mentions unsupported.
- **Methods:** `sessions.create`, `sessions.dispatch`, `environments.list`, `fs.listDir` [dynamic]; `chat.send`, `agent.wait`, `sessions.title.prepare`, `worktrees.branches`, `worktrees.create`, `projects.add`, `projects.searchRemote` [write]; `projects.checkoutOptions`, `sessions.catalog.list`, `users.prefs.get`, `users.prefs.set` [read]; `projects.register`, `sessions.catalog.startTerminal`, `environments.adoptSuggestedProfile` [admin]; `node.update` [pairing]. **Events:** `presence`, `sessions.changed`.
- **Permission:** `readNewSessionSubmissionAccess` in `submit-gates.ts` picks the method to check: `projects.add`, `sessions.create`, `chat.send` or `sessions.dispatch`. Full permission mode and incognito have their own denied reasons. Browsing outside known workspace folders needs admin.
- **Import:** most `.ts` files; section 5 lists the rest per unit. Now importable, although Appendix A marks them `R`: background-session-notice, draft-navigation-handoff, draft-place-state, draft-submission-input, model-control. **Rewrite:** composer-placeholder, composer-textarea, composer-textarea-context, draft-submission-flow, draft, initial-session-turn-handoff, new-session-page-entry, new-session-page-owner, palette-session-draft, picker-navigation, route, submission-action, and all `.tsx`. Several reach Solid only through one chat module (`chat-field-projection.ts`, `chat-composer-emoji-state.ts`) and become reusable once S15 replaces it.
- **UI needs:** growing text area with menus at the caret, chips that open searchable pickers, popover and phone sheet versions. S4-S7, S9, S15, S19.
- **i18n:** `newSession` (251 uses), `chat`, `sessionsView`, `commandPalette`, `common`; catalogs `en-new-session-runtime`, `en-new-session-setup`, `en-session-placement`, `en-chat-composer`, `en-command-palette`, `en-model-controls`.

## 4. What was not read

- **Test bodies:** none were read, only names and line counts.
- **Views read as extracts:** most `.tsx` files were scanned for text keys, states, calls and structure, not read line by line. Exact markup, ARIA wiring, keyboard handling and animation must be taken from the source by each unit.
- **new-session:** read in full are `location.ts` and `path.ts`; in part `model-location.ts`, `route-loader.ts` and `submit-gates.ts`. `new-session-page.tsx`, `target-controls-view`, the three picker contents, `composer.tsx`, `palette-session-settings-view` and `draft-submission-view` were scanned. Everything else, including `draft-submission-flow.ts`, `draft-place-state.ts`, `draft-gateway-state.ts`, `model-control.ts` and `draft-persistence.ts`, was classified by imports only. O32 and O35 must read them first.
- **profile:** `profile-state.ts` was read to about line 330 of 529. The rest of the folder was scanned.
- **cloud-workers:** `cloud-worker-machine-pool.tsx`, `cloud-worker-repository-list.tsx` and `cloud-worker-repository-machine.tsx` were only searched for text keys.
- **Outside the page folders, not read:** plugin host, workboard extension, chat composer and chat pane, terminal panel, desktop viewer, board renderer, MCP app view, sidebar automations, GitHub connections, command palette host, most of `lib/cron` and `lib/sessions`.
- **CSS:** only line counts. `styles/*.css` was not reviewed.
- **Not run:** no build, type check, test or browser run. No neutral file has been compiled inside `ui-angular`.
- **Not confirmed:** nothing open here after review; see 1.4 for `mcp-events.status`.

## 5. Work units

Rules for every unit:

- Write only inside the target folder. Export one lazy entry (`<name>.routes.ts` or a component). The shell owner registers it in `app.routes.ts`, so units never edit that file.
- "Logic first" units have no markup and can start before the Carbon MCP is connected. "View" units must wait for it; until then they can prepare types, inputs, outputs and tests.
- Import neutral modules from `ui/src`; do not copy them.
- Port the listed tests' behaviour, not their Solid harness.
- "Needs" lists other units (O..) and shared dependencies (S.., section 2). S1, S2 and S3 are needed by every unit that loads data, S5 by every view unit; they are not repeated.

Order: earlier units are smaller or unblock later ones. Units with no dependency on each other can run at the same time.

| Unit | Target folder under `ui-angular/src/app` | Content | Size | Kind | Needs |
| --- | --- | --- | --- | --- | --- |
| O01 | `pages/lobsterdex` | Whole page, hash highlight, artwork use | S | View | - |
| O02 | `pages/logs` | Ring buffer, tail loop, reader restore, virtual list, toolbar | M | Logic, then view | S6, S10 |
| O03 | `pages/debug/page` | Status, health, lanes, models, manual RPC, event log | M | View | S9 |
| O04 | `pages/debug/overlay` | Floating overlay, layout, shortcut, vitals | M | View | O03 for shared blocks, S9 |
| O05 | `pages/terminal` | Route host, availability states | S | View | S13 |
| O06 | `pages/workboard` | Route host and canonicalization | S | Logic | S11 |
| O07 | `pages/apps/gallery` | App cards, pairing, launch, Chrome setup | S | View | S4 |
| O08 | `pages/sessions/hub-tabs` | Tabs shared by sessions, projects, worktrees; skeleton rows; hub search field | S | View | S6 |
| O09 | `pages/sessions/state` | List state, paging, URL, selection, groups, mutations | L | Logic first | S4 |
| O10 | `pages/sessions/list` | Rows, groups, nesting, drag, bulk bar, row menu | L | View | O09, S6, S7, S8 |
| O11 | `pages/sessions/filters` | Toolbar, filters, transcript search, page shell | M | View | O08, O09, O10, S6, S7 |
| O12 | `pages/worktrees` | Model and page | M | Logic, then view | O08, S4, S6 |
| O13 | `pages/portals` | State, inventory, preview, panel form | L | Logic, then view | S4, S6 |
| O14 | `pages/meetings/reader` | Transcript, find, summary, export | M | Logic, then view | S6, S9 |
| O15 | `pages/meetings/library` | Request loop, list, filters, page shell | M | Logic, then view | O14, S6 |
| O16 | `pages/dashboards` | Gallery, filters, preview, return state | L | View | S6, S7, S10, S12 |
| O17 | `pages/systems/state` | Controller, telemetry reads, events, sidebar source | M | Logic first | - |
| O18 | `pages/systems/views` | Overview, machine page, charts, sidebar panel, page shell | L | View | O17, S6, S14 |
| O19 | `pages/cron/state` | Page state, presentation, route model, permissions | L | Logic first | S4 |
| O20 | `pages/cron/schedule` | Sentence editor, schedule kinds, event source, conditions | L | View | O19, S6 |
| O21 | `pages/cron/delivery` | Delivery, conversations, alerts, model controls | L | View | O19, S6, S15 |
| O22 | `pages/cron/runs` | Run history and linked run | M | View | O19, S6, S9 |
| O23 | `pages/cron/scratch` | Scratch editor with conflict handling | S | Logic, then view | O19, S4 |
| O24 | `pages/cron/shell` | Overview, detail, tabs, editor form, banners, page shell | L | View | O19-O23, S17 |
| O25 | `pages/activity/person` | Person profile and usage chart | M | View | S7 |
| O26 | `pages/activity/run-inspector` | Inspector and evidence | M | View | - |
| O27 | `pages/activity/feed` | State, feed rows, people, git, images, page shell | L | Logic, then view | O25, O26, S6, S7, S8 |
| O28 | `pages/usage/state` | Page state, details, refresh rules, phone layout | L | Logic first | - |
| O29 | `pages/usage/charts` | Daily bars, time series, heatmap, insights, creators, provider quota | L | View | O28, S7 |
| O30 | `pages/usage/sessions` | Session list, summary, detail panel | M | View | O28, O29, S6, S7 |
| O31 | `pages/usage/shell` | Dates, query, filters, display, export, page shell | L | View | O28, O29, O30, S6 |
| O32 | `pages/new-session/places/state` | Draft place, repository, environment and preference state; route loader use | L | Logic first | S15 for model control |
| O33 | `pages/new-session/places/browser` | Folder and checkout browser (delivers S19) | S | View | S4, S6 |
| O34 | `pages/new-session/places/pickers` | Project, where, checkout and terminal host pickers; connect machine | L | View | O32, O33, S4, S6 |
| O35 | `pages/new-session/submission` | Draft, submit flow, gates, recovery, background notice | L | Logic first | O32, S4, S15 |
| O36 | `pages/new-session/composer` | Text area, menus, attachments, model and permission controls | L | View | O32, O35, S6, S15 |
| O37 | `pages/new-session/shell` | Welcome, agent arc, header, submission view, incognito, page shell | L | View | O34, O35, O36, S7, S9 |
| O38 | `pages/new-session/palette` | Command palette draft and its settings | M | View | O34, O35, O36, S6 |
| O39 | `pages/projects` | Model, list, detail, access, register | M | Logic, then view | O08, O33, S4, S6 |
| O40 | `pages/cloud-workers/profiles` | Config save, profile editor, machine class, link | M | Logic, then view | S4, S6 |
| O41 | `pages/cloud-workers/environments` | Repositories, builds, images, pool, policy, page shell | L | Logic, then view | O40, S4, S6 |
| O42 | `pages/profile/model-accounts` | Inventory, sign-in wizard, link | L | Logic, then view | S4, S6, S18 |
| O43 | `pages/profile/instructions` | Personal instructions | S | Logic, then view | S4, S6 |
| O44 | `pages/profile/linked-accounts` | Discord, channel accounts, OpenClaw ID | M | Logic, then view | S4, S6 |
| O45 | `pages/profile/identity` | Profile state, hero, avatar, name, attribution, access, page shell | L | Logic, then view | O42, O43, O44, S7, S18 |
| O46 | `pages/apps/conversation` | MCP app conversation | M | View | O07, S15, S16 |

### Who rewrites which file

Complete list of the page files that cannot be imported yet, checked with `scripts/import-graph.mjs` on 2026-12-24. Each has exactly one owner. Everything else in these folders is imported unchanged. `route.ts` files become route definitions; CSS files are reference only. Paths are relative to `ui/src/pages/`. `view.tsx` of meetings is the only shared one: O14 takes its reader (`ReaderHeading`, `Reader`), O15 the rest.

| Unit | Lines | Files |
| --- | ---: | --- |
| O01 | 198 | `lobsterdex/`: `lobsterdex-page.tsx`, `route.ts` |
| O02 | 1,245 | `logs/`: `logs-page.tsx`, `route.ts`, `view.tsx` |
| O03 | 655 | `debug/`: `debug-page.tsx`, `lane-table.tsx`, `route.ts` |
| O04 | 992 | `debug/`: `debug-overlay-content.ts`, `debug-overlay-content.tsx`, `debug-overlay-frame-view.tsx`, `debug-overlay-frame.ts`, `debug-overlay-loading-view.tsx`, `debug-overlay-pending.tsx`, `debug-overlay-sections.tsx`, `debug-overlay.ts`, `debug-overlay.tsx` |
| O05 | 126 | `terminal/`: `route.tsx`, `terminal-page.css`, `terminal-page.tsx` |
| O06 | 40 | `workboard/`: `route.tsx` |
| O07 | 542 | `apps/`: `apps-page.tsx`, `route.tsx`, `view.tsx` |
| O08 | 55 | `sessions/`: `session-skeleton-rows.tsx`, `sessions-search.tsx` |
| O09 | 1,837 | `sessions/`: `archive-actions.ts`, `page-dialog.ts`, `sessions-page-menu.ts`, `sessions-page-mutations.ts`, `sessions-page-state.ts` |
| O10 | 868 | `sessions/`: `session-list.tsx`, `session-menu.tsx`, `session-row.tsx` |
| O11 | 1,491 | `sessions/`: `route.ts`, `sessions-filters.tsx`, `sessions-page.tsx`, `transcript-search-view.tsx`, `view.tsx` |
| O12 | 1,102 | `worktrees/`: `reference-choice.tsx`, `route.tsx`, `worktrees-model.ts`, `worktrees-page.tsx` |
| O13 | 2,159 | `portals/`: `portals-page.tsx`, `portals-read-states.tsx`, `portals-state.ts`, `portals.css`, `route.ts` |
| O14 | 107 | `meetings/`: `meeting-summary.tsx` |
| O15 | 2,253 | `meetings/`: `meetings-page.tsx`, `meetings.css`, `route.tsx`, `view-filters.tsx`, `view.tsx` |
| O16 | 1,712 | `dashboards/`: `dashboard-display-menu.tsx`, `dashboard-entry.tsx`, `dashboard-preview.tsx`, `dashboard-tools.tsx`, `dashboards-page.tsx`, `route.ts`, `view.tsx` |
| O17 | 57 | `systems/`: `systems-format.ts`, `systems-read.ts` |
| O18 | 1,956 | `systems/`: `route.ts`, `systems-chart.tsx`, `systems-machine-rail.tsx`, `systems-machine.tsx`, `systems-overview.tsx`, `systems-page.tsx`, `systems-route-view.tsx`, `systems-sidebar.tsx` |
| O19 | 1,366 | `cron/`: `cron-page-presentation.ts`, `cron-page-state.ts`, `delivery-conversations.ts` |
| O20 | 1,259 | `cron/`: `view-event-source.tsx`, `view-fields.tsx`, `view-schedule-sentence.tsx`, `view-schedule.tsx`, `view-suggestions.tsx` |
| O21 | 774 | `cron/`: `view-conversations.tsx`, `view-delivery.tsx`, `view-model-controls.tsx` |
| O22 | 787 | `cron/`: `view-runs.tsx` |
| O23 | 351 | `cron/`: `scratch-editor.tsx` |
| O24 | 1,503 | `cron/`: `cron-page.tsx`, `route.tsx`, `view-attention.tsx`, `view-controls.tsx`, `view-detail.tsx`, `view-editor.tsx`, `view-job-status.tsx`, `view.tsx` |
| O25 | 749 | `activity/`: `person-profile.tsx` |
| O26 | 1,053 | `activity/`: `run-inspector-evidence-view.tsx`, `run-inspector-view.tsx`, `run-inspector.css` |
| O27 | 2,146 | `activity/`: `activity-page-state.ts`, `activity-page-view.tsx`, `activity-page.tsx`, `activity-route.tsx`, `route.ts`, `session-activity-git.tsx`, `session-activity-images.tsx`, `session-activity-people.tsx`, `session-activity-row.tsx`, `session-activity-view.tsx` |
| O28 | 784 | `usage/`: `phone-layout.ts`, `usage-page-state.ts` |
| O29 | 2,430 | `usage/`: `page-shell.tsx`, `read-status.tsx`, `view-chart.tsx`, `view-creators.tsx`, `view-heatmap.tsx`, `view-overview.tsx`, `view-timeseries.tsx`, `view-value-picker.tsx` |
| O30 | 969 | `usage/`: `view-details.tsx`, `view-session-summary.tsx`, `view-sessions-card.tsx`, `view-sessions-grid.tsx` |
| O31 | 1,629 | `usage/`: `route.tsx`, `usage-page.tsx`, `view-actions.tsx`, `view-controls.tsx`, `view-display-menu.tsx`, `view-filter-menu.tsx`, `view-filter-sheet.tsx`, `view-query-filter.tsx`, `view.tsx` |
| O32 | 0 | none; it imports neutral modules |
| O33 | 591 | `new-session/`: `picker-navigation.ts`, `picker.tsx`, `place-browser.tsx` |
| O34 | 3,270 | `new-session/`: `catalog-target-view.tsx`, `checkout-chip.tsx`, `checkout-picker-content.tsx`, `cloud-target-view.tsx`, `connect-machine-dialog-content.tsx`, `connect-machine-dialog-view.tsx`, `project-chip.tsx`, `project-folder-icon.tsx`, `project-icon.tsx`, `project-picker-content.tsx`, `target-controls-view.tsx`, `terminal-host-picker-content.tsx`, `terminal-start-view.tsx`, `where-chip-icons.tsx`, `where-chip.tsx`, `where-picker-content.tsx` |
| O35 | 1,497 | `new-session/`: `composer-textarea-context.ts`, `composer-textarea.ts`, `draft-submission-flow.ts`, `draft.ts`, `initial-session-turn-handoff.ts`, `submission-action.ts` |
| O36 | 1,423 | `new-session/`: `composer-capability-controls.tsx`, `composer-placeholder.ts`, `composer.tsx`, `creation-composer-render.tsx`, `incognito-control-view.tsx`, `model-control-view.tsx` |
| O37 | 1,973 | `new-session/`: `agent-arc.tsx`, `draft-body.solid.tsx`, `draft-mobile-header.tsx`, `draft-submission-view.tsx`, `draft-welcome.tsx`, `new-session-page-entry.ts`, `new-session-page-owner.ts`, `new-session-page.tsx`, `route.ts` |
| O38 | 1,110 | `new-session/`: `palette-session-draft-view.tsx`, `palette-session-draft.ts`, `palette-session-settings-view.tsx` |
| O39 | 1,100 | `projects/`: `projects-model.ts`, `projects-page.tsx`, `route.tsx` |
| O40 | 947 | `cloud-workers/`: `cloud-worker-machine-class.tsx`, `cloud-worker-profile-link.ts`, `cloud-workers-page.tsx`, `use-cloud-worker-config.ts` |
| O41 | 1,759 | `cloud-workers/`: `cloud-worker-admin-required.tsx`, `cloud-worker-environments.css`, `cloud-worker-environments.tsx`, `cloud-worker-machine-pool.tsx`, `cloud-worker-repository-list.tsx`, `cloud-worker-repository-machine.tsx`, `cloud-worker-snapshot-policy.tsx`, `cloud-worker-snapshot-rows.tsx`, `route.tsx` |
| O42 | 836 | `profile/`: `model-accounts-actions.ts`, `model-accounts-section.tsx`, `model-accounts.tsx` |
| O43 | 380 | `profile/`: `personal-instructions.tsx` |
| O44 | 581 | `profile/`: `channel-accounts.tsx`, `discord-identity.tsx`, `openclaw-id-identity.tsx` |
| O45 | 887 | `profile/`: `profile-attribution.tsx`, `profile-hero.tsx`, `profile-page.tsx`, `route.ts` |
| O46 | 45 | `apps/`: `apps-conversation.tsx` |

### Start sets


1. **Before the Carbon MCP, once S1-S4 exist:** O09, O17, O19, O28, plus the logic half of O02, O12, O13, O40, O42, O43 and O44.
2. **First views after the MCP is connected:** O01, O03, O07, O08, then O02 and O12. They are small and test the shared page frame.
3. **Blocked by large shared parts:** O05 (S13), O06 (S11), O16 (S12), O18 (S14, desktop section only), O32, O35, O36 and O46 (S15 or S16).

## Appendix A. File inventory

`N` neutral, import unchanged. `R` rewrite. Review found `N` files that a lazy import blocks: `sessions/archive-actions.ts`, `sessions/page-dialog.ts`, `new-session/initial-session-turn-handoff.ts`, and `route.ts` of activity, systems, logs and new-session. The table "Who rewrites which file" wins. `R(i18n)` reaches Solid first through the i18n module (1.2). `.tsx` files are always `R`. Numbers are line counts.

### sessions

Source: `sessions-page-state.ts` 736 R, `sessions-page-mutations.ts` 633 R, `sessions-filters.tsx` 520 R, `view.tsx` 506 R, `session-row.tsx` 450 R, `transcript-search-view.tsx` 302 R, `session-list.tsx` 253 R, `sessions-page-menu.ts` 250 R, `session-menu.tsx` 165 R, `custom-groups.ts` 138 N, `archive-actions.ts` 134 N, `sessions-page.tsx` 120 R, `page-dialog.ts` 84 N, `selection.ts` 64 N, `roster-readiness.ts` 60 N, `agent-scope.ts` 59 N, `list-query.ts` 59 N, `transcript-search.ts` 58 N, `delete-outcome.ts` 57 N, `route.ts` 43 R, `sessions-page-state.types.ts` 43 N, `session-skeleton-rows.tsx` 30 R, `view-types.ts` 26 N, `sessions-search.tsx` 25 R, `session-devices.ts` 23 N, `session-hub-tabs.ts` 21 R(i18n), `request-scope.ts` 12 N, `mutation-runner.ts` 4 N.

Tests: `sessions-page.test.ts` 885, `view.test.ts` 863, `sessions-page.archive-outcome.test.ts` 534, `sessions-page.scope-race.test.ts` 415, `sessions-page.test-support.ts` 377, `sessions-page.archived.test.ts` 298, `sessions-page.groups.test.ts` 212, `route.test.ts` 161, `sessions-page.grouped-paging.test.ts` 156, `view.test-support.tsx` 121, `sessions-page.archive-lifetime.test.ts` 117, `sessions-page.route-retirement.test.tsx` 110, `sessions-page.pin-clock.test.ts` 106, `sessions-page.placement-command.test.ts` 105, `transcript-search-query.browser.test.tsx` 95, `sessions-page.appearance.test.ts` 94, `view.toolbar-layout.browser.test.tsx` 90, `sessions-page-cloud-stop.test.ts` 80, `transcript-search.browser.test.tsx` 69, `list-query.test.ts` 51, `view.invalidation.browser.test.tsx` 49, `sessions-route.test-support.tsx` 47, `view.loading.browser.test.tsx` 47.

### projects

Source: `projects-page.tsx` 601 R, `projects-model.ts` 492 R, `project-access.ts` 116 N, `route.tsx` 7 R.

Tests: `projects-page.test.tsx` 605, `project-access.test.ts` 73, `project-access.config.node.test.ts` 59.

### worktrees

Source: `worktrees-page.tsx` 565 R, `worktrees-model.ts` 440 R, `reference-choice.tsx` 76 R, `route.tsx` 21 R.

Tests: `worktrees-page.test.tsx` 1028.

### workboard

Source: `route-location.ts` 56 N, `route.tsx` 40 R.

Tests: `workboard.e2e.test.ts` 723, `workboard-native-bundle.e2e.test.ts` 573, `workboard-status-persistence.e2e.test.ts` 408, `workboard-routing.e2e.test.ts` 367, `workboard-scroll.e2e.test.ts` 311, `workboard-sidebar.e2e.test.ts` 140, `workboard-distribution.e2e.test.ts` 127, `route.test.ts` 126, `workboard.e2e.test-support.ts` 113, `workboard-notes.e2e.test.ts` 88, `workboard-scroll.e2e.test-support.ts` 49, `workboard-selection-focus.e2e.test.ts` 49.

### dashboards

Source: `view.tsx` 772 R, `dashboard-entry.tsx` 299 R, `dashboard-tools.tsx` 291 R, `dashboards-page.tsx` 162 R, `gallery-return.ts` 140 N, `dashboard-display-menu.tsx` 78 R, `dashboard-preview.tsx` 63 R, `route.ts` 47 R, `gallery-layout.ts` 40 N, `gallery-filters.ts` 28 N.

Tests: `dashboards-page.test.tsx` 409, `gallery-window.browser.test.tsx` 264, `view.test.tsx` 178, `dashboard-preview.test.tsx` 71, `route.test.ts` 57.

### portals

Source: `portals-page.tsx` 911 R, `portals-state.ts` 691 R, `portals-inventory-scroll.ts` 70 N, `portals-read-states.tsx` 64 R, `portal-reachability.ts` 36 N, `portals-route-search.ts` 20 N, `route.ts` 11 R.

CSS: `portals.css` 482.

Tests: `portals-page.test.tsx` 1046, `portal-reachability.test.ts` 49.

### apps

Source: `view.tsx` 367 R, `apps-page.tsx` 160 R, `apps-conversation.tsx` 45 R, `gateway-launch.ts` 26 N, `route.tsx` 15 R.

Tests: `apps-page.test.tsx` 235, `chrome-setup.test.tsx` 204, `apps-page.browser.test.tsx` 130, `view.test.tsx` 96, `gateway-launch.test.ts` 47.

### meetings

Source: `meetings-page.tsx` 828 R, `view.tsx` 685 R, `view-filters.tsx` 175 R, `meeting-summary.tsx` 107 R, `route-state.ts` 57 N, `view-types.ts` 43 N, `route.tsx` 21 R.

CSS: `meetings.css` 544.

Tests: `meetings-page.test.ts` 1264, `meetings-library.test.ts` 223, `meetings-download.test.ts` 162, `meetings-summary.test.ts` 140, `view.browser.test.tsx` 129, `meetings-page.test-support.tsx` 63.

### cron

Source: `cron-page-state.ts` 891 R, `view-runs.tsx` 787 R, `view-schedule-sentence.tsx` 504 R, `view-editor.tsx` 439 R, `view-delivery.tsx` 429 R, `scratch-editor.tsx` 351 R, `view-detail.tsx` 346 R, `view-fields.tsx` 299 R, `view-schedule.tsx` 266 R, `delivery-conversations.ts` 265 R, `view-conversations.tsx` 218 R, `schedule-sentence.ts` 217 N, `cron-page-presentation.ts` 210 R, `event-source.ts` 210 N, `view-props.ts` 175 R(i18n), `view-controls.tsx` 173 R, `cron-page.tsx` 172 R, `view-event-source.tsx` 161 R, `view.tsx` 156 R, `event-editor.ts` 133 N, `view-model-controls.tsx` 127 R, `route-model.ts` 110 R(i18n), `view-attention.tsx` 90 R, `view-job-status.tsx` 87 R, `view-types.ts` 45 N, `route.tsx` 40 R, `view-suggestions.tsx` 29 R.

Tests: `cron-page.ownership.test.ts` 1229, `cron-page.lifecycle.test.ts` 832, `cron-page.test.ts` 726, `cron-page.delivery-conversations.test.ts` 471, `cron-page.reset.test.ts` 419, `scratch-editor.test.ts` 352, `cron-page.test-support.tsx` 324, `view-run-history.test.ts` 294, `cron-page.native.test.tsx` 283, `view.test.ts` 251, `event-source.test.ts` 201, `cron-page.alert-routes.test.ts` 187, `cron-page.reconnect.test.ts` 176, `cron-page.attention.test.ts` 170, `view.test-support.ts` 167, `cron-page.conflict.test.ts` 164, `cron-page.run-scroll.test.ts` 155, `form-suggestions.test.ts` 149, `event-editor.test.ts` 141, `view-reactivity.test.tsx` 135, `cron-page.model-thinking.test.tsx` 122, `view.browser.test.ts` 122, `view-runs.accessibility.test.ts` 116, `cron-page.catalog-notifications.test.ts` 103, `cron-page.events.test.ts` 93, `route-model.test.ts` 89, `view-attention.test.ts` 87, `schedule-sentence.test.ts` 75, `view-description.test.ts` 71, `view-one-shot-runtime.test.tsx` 66, `cron-page.attachment.test.ts` 52, `cron-rpc.test-support.ts` 50, `cron-assertions.test-support.ts` 49, `view-runs.i18n.test.tsx` 34, `timezone-suggestions.test.ts` 21.

### activity

Source: `session-activity-owner.ts` 907 N, `person-profile.tsx` 749 R, `session-activity-view.tsx` 547 R, `run-inspector-view.tsx` 452 R, `activity-page-state.ts` 431 R, `session-activity-row.tsx` 369 R, `run-inspector-evidence-view.tsx` 355 R, `session-activity.ts` 258 N, `session-activity-people.tsx` 196 R, `session-activity-images.tsx` 195 R, `session-activity-git.tsx` 190 R, `activity-page-view.tsx` 165 R, `person-usage.ts` 162 N, `run-inspector-model.ts` 138 N, `chat-return.ts` 85 N, `route.ts` 23 N, `activity-page.tsx` 18 R, `activity-route.tsx` 12 R.

CSS: `run-inspector.css` 246.

Tests: `session-activity-controller.test.ts` 1290, `session-activity-view.test.ts` 755, `activity-page.test.ts` 697, `session-activity.test.ts` 465, `run-inspector-view.test.ts` 226, `activity-page.query-readiness.test.ts` 167, `session-activity-view.browser.test.ts` 163, `person-usage.test.ts` 156, `activity-page.test-support.ts` 147, `activity-page.presence.test.ts` 121, `session-activity-summary.test.ts` 118, `session-activity-view.test-harness.ts` 107, `session-activity-controller.test-support.ts` 73, `route.test.ts` 70, `run-inspector-model.test.ts` 36.

### usage

Source: `usage-page-state.ts` 777 R, `view-timeseries.tsx` 635 R, `view-overview.tsx` 509 R, `view-details.tsx` 426 R, `view-controls.tsx` 425 R, `view-chart.tsx` 387 R, `view-filter-menu.tsx` 379 R, `view.tsx` 352 R, `view-sessions-card.tsx` 304 R, `usage-details.ts` 261 R(i18n), `view-value-picker.tsx` 253 R, `view-heatmap.tsx` 234 R, `view-creators.tsx` 227 R, `export.ts` 215 N, `query.ts` 175 N, `view-session-summary.tsx` 175 R, `metrics.ts` 161 N, `refresh-policy.ts` 150 N, `view-display-menu.tsx` 141 R, `page-shell.tsx` 125 R, `view-query-filter.tsx` 115 R, `view-actions.tsx` 107 R, `helpers.ts` 93 N, `usage-state-types.ts` 81 N, `session-detail-reveal.ts` 79 N, `route-loader.ts` 74 R(i18n), `provider-usage-load.ts` 73 N, `view-sessions-grid.tsx` 64 R, `read-status.tsx` 60 R, `provider-series.ts` 56 N, `usage-page.tsx` 52 R, `route.tsx` 39 R, `cache-status.ts` 33 N, `request-usage-snapshot.ts` 23 N, `view-filter-sheet.tsx` 19 R, `types.ts` 17 N, `data-types.ts` 9 N, `phone-layout.ts` 7 R.

Tests: `usage-page-details.test.ts` 845, `usage-page-query-ownership.test.ts` 672, `view.test.ts` 657, `view-details.test.ts` 649, `usage-page.test.ts` 623, `usage-page-exports.test.ts` 423, `usage-page-detail-identity.test.ts` 420, `view-overview.test.ts` 401, `usage-page.test-support.ts` 397, `view-chart.test.ts` 346, `view-creators.test.ts` 300, `view.test-support.ts` 236, `view-heatmap.test.ts` 220, `route.test.ts` 214, `usage-page-calendar-selection.test.ts` 205, `export.node.test.ts` 192, `query.test.ts` 163, `view-chart.browser.test.ts` 145, `view-session-reveal.browser.test.tsx` 129, `usage-details.test.ts` 121, `refresh-policy.test.ts` 117, `usage-page-retention.test.ts` 105, `view-render.test-support.ts` 98, `view-phone-layout.browser.test.ts` 85, `view-sessions-card.test.ts` 82, `view-creators-selection.test.ts` 78, `view-session-summary.locale.test.tsx` 72, `metrics.node.test.ts` 55, `test-helpers/recorded-cost.test-support.ts` 47, `usage-page-export-interruption.test.ts` 43, `provider-series.test.ts` 39, `metrics.test.ts` 31, `view-session-summary.i18n.test.tsx` 31, `usage-chart.test-support.ts` 29, `usage-details.test-support.ts` 25, `view-export-pending.test.ts` 21, `helpers.node.test.ts` 15, `export-menu.test-support.ts` 14.

### systems

Source: `systems-state.ts` 650 R(i18n), `systems-sidebar.tsx` 476 R, `systems-overview.tsx` 335 R, `systems-page.tsx` 317 R, `systems-machine.tsx` 294 R, `systems-machine-rail.tsx` 261 R, `systems-telemetry.ts` 250 N, `systems-chart.tsx` 224 R, `systems-fleet.ts` 98 N, `systems-data.ts` 72 N, `systems-format.ts` 36 R, `systems-route-view.tsx` 33 R, `systems-read.ts` 21 R, `route.ts` 16 N.

Tests: `systems-page.test.ts` 931, `systems-telemetry.test.ts` 225, `systems-refresh-failure.test.ts` 208, `systems-data.test.ts` 92, `systems.test-support.ts` 16.

### cloud-workers

Source: `cloud-worker-environments.tsx` 776 R, `cloud-workers-page.tsx` 726 R, `cloud-worker-snapshot-rows.tsx` 414 R, `cloud-worker-config.ts` 252 N, `cloud-worker-environment-model.ts` 197 N, `cloud-worker-snapshot-policy.tsx` 156 R, `use-cloud-worker-config.ts` 118 R, `cloud-worker-config-save.ts` 112 N, `cloud-worker-repository-machine.tsx` 111 R, `cloud-worker-machine-class.tsx` 68 R, `cloud-worker-machine-pool.tsx` 66 R, `cloud-worker-repositories-config.ts` 64 N, `cloud-worker-repository-list.tsx` 50 R, `cloud-worker-profile-link.ts` 35 R, `route.tsx` 19 R, `cloud-worker-admin-required.tsx` 10 R.

CSS: `cloud-worker-environments.css` 157.

Tests: `cloud-worker-snapshots.test.ts` 1080, `cloud-workers-page.test.tsx` 773, `cloud-worker-config.test.ts` 268, `cloud-workers.test-support.ts` 177, `cloud-worker-snapshots.test-support.ts` 99, `cloud-worker-access.test.ts` 93, `cloud-worker-repositories-config.test.ts` 89, `cloud-worker-snapshot-rebuild.browser.test.tsx` 72.

### debug

Source: `debug-page.tsx` 563 R, `debug-overlay-content.tsx` 305 R, `debug-overlay-layout.runtime.ts` 290 N, `debug-overlay-sections.tsx` 238 R, `debug-overlay.tsx` 225 R, `debug-pane-history.ts` 115 N, `debug-overlay-frame-view.tsx` 90 R, `lane-table.tsx` 87 R, `debug-overlay-loading-view.tsx` 70 R, `debug-overlay-pending.tsx` 60 R, `debug-overlay-state.ts` 32 N, `debug-overlay-loading.ts` 11 N, `debug-overlay-contract.ts` 5 N, `route.ts` 5 R, `debug-overlay-frame.ts` 2 R, `debug-overlay-content.ts` 1 R, `debug-overlay.ts` 1 R.

Tests: `view.test.ts` 516, `debug-overlay.test.ts` 371, `debug-overlay-layout.test.tsx` 129, `event-log.browser.test.ts` 99, `debug.test-support.ts` 93, `debug-overlay-access.test.tsx` 92, `debug-overlay-layout.browser.test.tsx` 66.

### logs

Source: `view.tsx` 849 R, `logs-page.tsx` 386 R, `log-lines.ts` 37 N, `route.ts` 10 N.

Tests: `view.test.tsx` 630, `logs-page.test.tsx` 428, `filter-status.e2e.test.ts` 110, `data.test.ts` 60, `logs-layout.test-support.ts` 14.

### terminal

Source: `terminal-page.tsx` 93 R, `route-location.ts` 21 N, `route.tsx` 18 R.

CSS: `terminal-page.css` 15.

Tests: `route-location.test.ts` 62.

### profile

Source: `profile-page.tsx` 707 R, `model-accounts-section.tsx` 608 R, `model-accounts-state.ts` 544 R(i18n), `profile-state.ts` 529 R(i18n), `personal-instructions.tsx` 380 R, `discord-identity-state.ts` 245 N, `openclaw-id-identity.tsx` 213 R, `discord-identity.tsx` 210 R, `channel-accounts-state.ts` 158 N, `channel-accounts.tsx` 158 R, `model-accounts-actions.ts` 132 R, `profile-attribution.tsx` 110 R, `model-accounts.tsx` 96 R, `avatar-processing.ts` 89 N, `profile-hero.tsx` 55 R, `profile-avatar-url.ts` 36 N, `route.ts` 15 R.

Tests: `profile-page.test.tsx` 1037, `model-accounts.test.tsx` 871, `personal-instructions.test.tsx` 619, `profile-page-preferences.test.tsx` 422, `profile-page-coauthor.test.tsx` 314, `openclaw-id-identity.test.tsx` 292, `profile-page.readiness.test.tsx` 277, `profile-page.reconnect.test.tsx` 191, `profile-page.test-support.tsx` 173, `discord-identity-state.test.ts` 144, `channel-accounts-state.test.ts` 100, `profile-hero.test.tsx` 85, `avatar-processing.test.ts` 78, `channel-accounts.test.tsx` 39, `profile-rpc.test-support.ts` 36, `profile-avatar-url.test.ts` 17.

### lobsterdex

Source: `lobsterdex-page.tsx` 193 R, `route.ts` 5 R.

Tests: `lobsterdex-page.test.tsx` 210, `lobsterdex-page.e2e.test.ts` 127.

### new-session

Source: `new-session-page.tsx` 793 R, `draft-place-state.ts` 783 R, `model-control.ts` 778 R, `draft-gateway-state.ts` 762 N, `draft-submission-flow.ts` 756 R, `composer.tsx` 743 R, `project-picker-content.tsx` 730 R, `agent-arc-motion.ts` 685 N, `draft-persistence.ts` 669 N, `cloud-target-view.tsx` 629 R, `draft-place-browser.ts` 625 N, `draft-repository-state.ts` 571 N, `new-session-page-owner.ts` 564 R, `palette-session-draft.ts` 557 R, `where-picker-content.tsx` 507 R, `palette-session-settings-view.tsx` 472 R, `draft-preference-state.ts` 465 N, `model-target.ts` 426 N, `submit-gates.ts` 405 N, `checkout-picker-content.tsx` 385 R, `model-selection.ts` 383 N, `draft.ts` 362 R, `background-session-notice.ts` 318 R(i18n), `creation-composer.ts` 317 N, `draft-place-restore.ts` 315 N, `preferences.ts` 310 N, `instant-thread-handoff.ts` 280 N, `catalog-target.ts` 271 N, `draft-session-startup.ts` 265 N, `target-controls-view.tsx` 251 R, `session-placement-recovery-state.ts` 249 N, `device-placement.ts` 236 N, `picker.tsx` 230 R, `place-browser.tsx` 226 R, `started-session-navigation.ts` 213 N, `palette-session-preferences.ts` 189 N, `creation-composer-render.tsx` 185 R, `draft-session-placement.ts` 183 N, `place-browser-state.ts` 181 N, `draft-body.solid.tsx` 178 R, `agent-arc.tsx` 173 R, `incognito-control-view.tsx` 168 R, `connect-machine-dialog.ts` 167 N, `initial-session-turn-handoff.ts` 160 N, `draft-target-actions.ts` 151 N, `composer-capability-controls.tsx` 150 R, `draft-title.ts` 148 N, `palette-session-settings.ts` 148 N, `draft-submission-input.ts` 144 R(i18n), `palette-identity-preferences.ts` 142 N, `picker-navigation.ts` 135 R, `terminal-start.ts` 132 N, `draft-submission-view.tsx` 131 R, `where-chip.ts` 128 N, `composer-textarea.ts` 122 R, `draft-create-params.ts` 122 N, `capabilities.ts` 121 N, `draft-environment-inventory.ts` 118 N, `folder-validation.ts` 108 N, `model-control-view.tsx` 108 R, `catalog-target-view.tsx` 107 R, `hosted-environments.ts` 101 N, `palette-session-starts.ts` 100 N, `draft-suggested-cloud-profile.ts` 97 N, `where-chip.tsx` 97 R, `checkout-chip.tsx` 93 R, `draft-navigation-handoff.ts` 93 R, `submission-action.ts` 93 R, `draft-cloud-machine-state.ts` 92 N, `creation-composer-registry.ts` 91 N, `background-create-preview.ts` 90 N, `connect-machine-dialog-content.tsx` 90 R, `place-facts.ts` 89 N, `palette-session-draft-view.tsx` 81 R, `route-loader.ts` 79 N, `rejected-initial-turn.ts` 77 N, `project-chip.tsx` 75 R, `terminal-host-picker-content.tsx` 75 R, `place-browser-view.ts` 74 N, `composer-placeholder.ts` 69 R, `discovery.ts` 69 N, `project-chip.ts` 68 N, `where-chip-icons.tsx` 68 R, `draft-welcome.tsx` 65 R, `cloud-target.ts` 61 N, `path.ts` 61 N, `connect-machine-dialog-view.tsx` 59 R, `composer-options.ts` 55 N, `draft-mobile-header.tsx` 55 R, `instant-thread-restore.ts` 54 N, `terminal-start-view.tsx` 52 R, `attachment-draft.ts` 51 N, `mention-directory.ts` 49 N, `location.ts` 38 N, `draft-gateway-contract.ts` 37 N, `model-location.ts` 37 N, `project-icon.tsx` 35 R, `session-notice-owner.ts` 35 N, `instant-thread-navigation.ts` 32 N, `place-labels.ts` 32 N, `draft-submission-contract.ts` 31 N, `target-controls.ts` 30 N, `runtime-resolution.ts` 28 N, `new-session-runtime.ts` 26 N, `create-params.ts` 25 N, `draft-place-contract.ts` 23 N, `project-folder-icon.tsx` 17 R, `route.ts` 13 N, `composer-textarea-context.ts` 4 R, `cloud-profile-discovery.ts` 1 N, `new-session-page-entry.ts` 1 R.

Tests: `model-control.test.ts` 1258, `composer.test.tsx` 992, `draft-place-state.test.ts` 955, `palette-session-draft.test.tsx` 870, `draft-submission-flow.test.ts` 727, `model-control.metadata-lifecycle.test.ts` 704, `draft-place-browser.test.ts` 682, `submit-gates.test.ts` 679, `draft-submission-worktree-preferences.test.ts` 670, `checkout-chip.test.ts` 584, `draft-persistence.test.ts` 545, `new-session-page.test.ts` 475, `required-placement.test.ts` 434, `session-placement-recovery.test.ts` 410, `model-control-view.test.tsx` 407, `where-chip.test.ts` 400, `session-placement-submit.test.ts` 389, `placement-invalidation.test.tsx` 376, `cloud-target.test.ts` 361, `draft-native-terminal-start.test.ts` 354, `project-chip.catalog.test.tsx` 323, `hosted-environment.test.ts` 306, `draft-submission-background.test.ts` 297, `creation-composer.test.ts` 291, `target-controls-view.test.tsx` 291, `palette-session-menus.test.tsx` 270, `device-update-card.browser.test.ts` 257, `draft-submission-flow.test-support.ts` 250, `started-session-navigation.test.ts` 246, `draft-submission-title.test.ts` 241, `new-session-page.session-facts.test.ts` 240, `place-browser-state.test.ts` 234, `create-params.test.ts` 226, `connect-machine-dialog.test.tsx` 220, `draft-preference-migration.test.ts` 219, `project-chip.remote-search.test.tsx` 205, `session-placement-recovery-state.test.ts` 199, `suggested-cloud.test.tsx` 191, `device-placement.test.ts` 185, `initial-session-turn-handoff.test.ts` 178, `project-chip.registration.browser.test.tsx` 171, `draft-dictation-session.test.ts` 170, `draft-place-default-repository.test.ts` 169, `placement-controls.browser.test.ts` 169, `composer.test-support.ts` 168, `preferences.test.ts` 168, `draft-welcome.test.tsx` 157, `new-session-page-entry.test.tsx` 148, `route.test.ts` 146, `model-control.test-support.ts` 145, `new-session-runtime.test.tsx` 135, `composer-attachments.test.ts` 132, `composer-critters.test.ts` 132, `catalog-target.test.ts` 126, `where-chip.test-support.ts` 126, `draft-body.test.tsx` 124, `new-session-attachment-lazy.test.ts` 124, `submission-action.test.tsx` 122, `draft-place-state.test-support.ts` 114, `draft-place-browser.remote-search.test.ts` 108, `place-browser.test.tsx` 106, `project-chip.test.ts` 103, `agent-arc-motion.test.ts` 100, `draft-session-placement.test.ts` 97, `draft-cloud-machine-state.test.ts` 95, `draft-title.test.ts` 93, `palette-identity-preferences.test.ts` 93, `draft-worktree-preferences.test-support.ts` 92, `palette-session-starts.test.ts` 90, `draft.catalog-reconnect.test.ts` 88, `cloud-target.browser.test.ts` 87, `draft-body.browser.test.tsx` 86, `folder-validation.test.ts` 86, `draft-worktree-checks.test-support.ts` 85, `place-labels.test.ts` 82, `where-chip.cloud-icons.test.ts` 81, `instant-thread-handoff.test.ts` 80, `rejected-initial-turn.test.ts` 79, `draft.model-defaults.test.ts` 74, `placement.test-support.ts` 70, `place-browser-view.test.ts` 69, `draft-session-startup.test.ts` 61, `composer-editor.browser.test.ts` 55, `picker.test.tsx` 55, `permission-selection.test.ts` 54, `draft-title.test-support.ts` 52, `model-control-view-queries.test-support.ts` 49, `draft-worktree-submission.test-support.ts` 45, `project-chip.test-support.tsx` 45, `path.test.ts` 44, `project-chip.trigger-icon.test.tsx` 42, `location.test.ts` 39, `terminal-start-view.test.tsx` 33, `cloud-target.test-support.ts` 25, `new-session-runtime.test.ts` 19, `draft-controller.test-support.ts` 14, `location.test-support.ts` 11.

## Appendix B. Imports outside each page folder

From the same script. `//` means the repository root; other paths are relative to `ui/src`. "Needs Angular version" lists modules that reach Solid.

### sessions

Import unchanged: `//src/shared/deferred.ts`, `//src/shared/session-list-visibility.ts`, `app-navigation.ts`, `app/agent-selection.ts`, `app/bootstrap-navigation-preferences.ts`, `app/mobile-nav-layout.ts`, `app/stale-chunk-reload.ts`, `components/app-sidebar-session-parent.ts`, `components/cloud-worker-stop.runtime.ts`, `components/cloud-worker-stop.ts`, `components/menu-surface.ts`, `components/overlay-registry.ts`, `components/session-menu-access.ts`, `components/session-menu-descendants.ts`, `components/session-menu-move.ts`, `components/session-menu-work.ts`, `components/session-mutation-scope.ts`, `components/session-placement-action.ts`, `components/tooltip.ts`, `i18n/index.ts`, `i18n/locales/en-cron.ts`, `i18n/locales/en-session-menu.ts`, `i18n/locales/en-session-organization.ts`, `lib/agents/display.ts`, `lib/agents/index.ts`, `lib/avatar.ts`, `lib/editor-links.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-methods.ts`, `lib/gateway-page-binding.ts`, `lib/keyboard-shortcuts.ts`, `lib/navigation-click.ts`, `lib/presence-users.ts`, `lib/reactive/listener.ts`, `lib/session-display.ts`, `lib/session-method-access.ts`, `lib/session-rename.ts`, `lib/session-run-state.ts`, `lib/sessions/drag.ts`, `lib/sessions/grouping.ts`, `lib/sessions/message-search-destination.ts`, `lib/sessions/navigation.ts`, `lib/sessions/paged-session-rows.ts`, `lib/sessions/patch.ts`, `lib/sessions/placement-guards.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-delete-confirmation.ts`, `lib/sessions/session-involvement-write.runtime.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-menu-navigation.ts`, `lib/sessions/session-requests.ts`, `lib/sessions/session-snooze.ts`, `lib/sessions/table-grouping.ts`, `lib/sessions/transcript-search.ts`, `lib/sessions/worktree-preservation.ts`, `lib/system-info.ts`, `local-storage.ts`, `plugins/control-ui-actions.ts`, `styles/sessions.css`, `styles/settings.css`.

Needs Angular version: `app-route-types.tsx`, `components/agent-scope-control.tsx`, `components/confirm-dialog.ts`, `components/input-dialog.tsx`, `components/session-automation-confirm.tsx`, `components/session-menu-solid.tsx`, `components/session-organizer-archive.runtime.ts`, `components/session-workspace-recovery.runtime.ts`, `components/solid/checkbox.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/identity-avatar.tsx`, `components/solid/new-session-link.tsx`, `components/solid/phone-sheet.tsx`, `components/solid/popover.tsx`, `components/solid/session-owner-chip.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-select.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/i18n.ts`, `lib/reactive/observe-state.ts`, `lib/reactive/observers.ts`, `lib/reactive/platform.ts`, `lib/reactive/projection.ts`, `lib/reactive/session-snooze-wake.ts`, `lib/reactive/visible-clock.ts`, `pages/chat/components/chat-subagent-badge.tsx`.

### projects

Import unchanged: `//src/config/patch-replace-paths.ts`, `//src/shared/operator-scope-compat.ts`, `//src/shared/search-case.ts`, `app-navigation.ts`, `app-route-paths.ts`, `app/operator-access.ts`, `i18n/index.ts`, `i18n/locales/en-session-organization.ts`, `lib/agents/display.ts`, `lib/avatar.ts`, `lib/config/config-state-model.ts`, `lib/format-error.ts`, `lib/gateway-methods.ts`, `lib/page-request.ts`, `lib/path-display.ts`, `lib/projects.ts`, `lib/toast.ts`, `pages/new-session/place-browser-state.ts`, `styles/hub-tabs.css`, `styles/new-session.css`, `styles/sessions.css`, `styles/settings.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/confirm-dialog.ts`, `components/input-dialog.tsx`, `components/modal-dialog.tsx`, `components/solid/dialog-header.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/identity-avatar.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/switch.tsx`, `lib/reactive/agent-row-context.ts`, `lib/reactive/callback-owner.ts`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/gateway-page.ts`, `lib/reactive/i18n.ts`, `lib/reactive/platform.ts`, `pages/new-session/place-browser.tsx`, `pages/sessions/session-hub-tabs.ts`, `pages/sessions/session-skeleton-rows.tsx`, `pages/sessions/sessions-search.tsx`.

### worktrees

Import unchanged: `//packages/gateway-protocol/src/worktree-session-owner-limit.ts`, `app-navigation.ts`, `app-route-paths.ts`, `app/operator-access.ts`, `i18n/index.ts`, `i18n/locales/en-session-organization.ts`, `lib/checkout-snapshot.ts`, `lib/clipboard.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/navigation-click.ts`, `lib/page-request.ts`, `lib/path-display.ts`, `lib/programmatic-focus.ts`, `lib/session-display.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-key.ts`, `lib/shortest-suffix-labels.ts`, `lib/toast.ts`, `lib/worktrees/create-worktree.ts`, `styles/hub-tabs.css`, `styles/sessions.css`, `styles/settings.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/confirm-dialog.ts`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/select-picker.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/callback-owner.ts`, `lib/reactive/context.ts`, `lib/reactive/gateway-page.ts`, `lib/reactive/i18n.ts`, `pages/sessions/session-hub-tabs.ts`, `pages/sessions/session-skeleton-rows.tsx`.

### workboard

Import unchanged: `app-route-paths.ts`.

Needs Angular version: `pages/plugin/plugin-page.tsx`, `pages/plugin/route.tsx`.

### dashboards

Import unchanged: `//src/shared/search-case.ts`, `app-navigation.ts`, `app-route-paths.ts`, `app/gateway-presentation-scope.ts`, `app/settings-contract.ts`, `app/settings.ts`, `app/stale-chunk-reload.ts`, `i18n/locales/en-dashboards.ts`, `lib/agents/display.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/navigation-click.ts`, `lib/reactive/listener.ts`, `lib/session-display.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-requests.ts`, `lib/text-match.ts`, `styles/dashboards.css`.

Needs Angular version: `app-route-types.tsx`, `components/board/board-document.tsx`, `components/solid/checkbox.tsx`, `components/solid/header-search.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/popover.tsx`, `components/solid/session-owner-chip.tsx`, `components/solid/session-presentation.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/i18n.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/observers.ts`, `lib/reactive/projection.ts`, `lib/solid/hover-marquee.tsx`.

### portals

Import unchanged: `app/gateway-presentation-scope.ts`, `i18n/index.ts`, `i18n/locales/en-portals.ts`, `lib/clipboard.ts`, `lib/format-error.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-locality.ts`, `lib/gateway-methods.ts`, `lib/portals/portal-directory.ts`, `lib/reactive/listener.ts`, `lib/toast.ts`, `styles/session-panel-rail.css`.

Needs Angular version: `app-route-types.tsx`, `app/shell-layout-traits-solid.tsx`, `components/confirm-dialog.ts`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/panel-empty-state.tsx`, `lib/portals-sidebar-source.ts`, `lib/reactive/context.ts`, `lib/reactive/i18n.ts`, `lib/reactive/projection.ts`, `lib/reactive/visible-poll.ts`, `lib/section-navigation.ts`, `lib/solid-bridge.ts`.

### apps

Import unchanged: `app-route-paths.ts`, `app/native-web-chrome.ts`, `app/operator-access.ts`, `app/public-assets.ts`, `i18n/locales/en-apps.ts`, `i18n/locales/en-mcp-app.ts`, `lib/external-link.ts`, `lib/format-error.ts`, `lib/mcp-app-route.ts`, `lib/product-links.ts`, `styles/apps.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/mcp-app-discovery-status.tsx`, `components/mcp-app-view-lazy.ts`, `components/native-chrome-setup.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon.tsx`, `components/solid/settings-workspace.tsx`, `lib/mcp-app-catalog.ts`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/i18n.ts`, `pages/chat/chat-pane.tsx`, `pages/chat/route-entry.ts`.

### meetings

Import unchanged: `//src/shared/transcript-speech-order.ts`, `app-route-paths.ts`, `app/operator-access.ts`, `i18n/locales/en-meetings.ts`, `i18n/locales/en-transcripts.ts`, `lib/bytes-base64.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-errors.ts`, `lib/navigation-click.ts`, `lib/page-request.ts`, `lib/reactive/listener.ts`, `lib/toast.ts`, `pages/config/settings-targets.ts`.

Needs Angular version: `components/markdown.ts`, `components/solid/floating-header-actions.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/hub-tabs.tsx`, `components/solid/icon.tsx`, `components/solid/menu.tsx`, `components/solid/phone-sheet.tsx`, `components/solid/popover.tsx`, `components/solid/refresh-button.tsx`, `components/solid/sanitized-html.tsx`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/i18n.ts`, `lib/reactive/live-value.ts`, `lib/reactive/platform.ts`.

### cron

Import unchanged: `//packages/gateway-protocol/src/schema/user-profile-constants.ts`, `//src/cron/agent-id.ts`, `//src/cron/delivery-config-defaults.ts`, `//src/cron/delivery-target-validation.ts`, `//src/cron/run-id.ts`, `//src/cron/run-link.ts`, `api/gateway-connect-errors.ts`, `app-route-paths.ts`, `app/gateway-presentation-scope.ts`, `app/native-web-chrome.ts`, `app/operator-access.ts`, `components/tooltip.ts`, `i18n/index.ts`, `i18n/locales/en-cron.ts`, `i18n/locales/en-preferences.ts`, `lib/agents/display.ts`, `lib/agents/index.ts`, `lib/browser-redact.ts`, `lib/channels/index.ts`, `lib/chat/thinking.ts`, `lib/config/config-state-model.ts`, `lib/config/mcp-servers.ts`, `lib/cron-status.ts`, `lib/cron/editor-status.ts`, `lib/cron/form-schedule.ts`, `lib/cron/form.ts`, `lib/cron/human-owner.ts`, `lib/cron/index.ts`, `lib/cron/inventory-connection.ts`, `lib/cron/inventory-source.ts`, `lib/cron/model-thinking-validation.ts`, `lib/cron/reset-recovery.ts`, `lib/cron/runs.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-availability.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-methods.ts`, `lib/model-catalog-store.ts`, `lib/presence-users.ts`, `lib/presenter.ts`, `lib/profile-directory.ts`, `lib/scroll-behavior.ts`, `lib/session-display.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-requests.ts`, `lib/timezone-suggestions.ts`, `lib/toast.ts`, `pages/new-session/model-target.ts`, `styles/chat/composer.css`, `styles/chat/startup-layout.css`, `styles/chat/text.css`, `styles/cron.css`.

Needs Angular version: `components/agent-scope-control.tsx`, `components/agent-select-registration.ts`, `components/app-sidebar-automations-filter.tsx`, `components/app-sidebar-automations.tsx`, `components/automation-reset-review.tsx`, `components/config-error.tsx`, `components/confirm-cron-job-removal.ts`, `components/markdown-code-blocks.ts`, `components/markdown.ts`, `components/sidebar-view-boundary.tsx`, `components/solid/channel-picker.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/markdown-html.tsx`, `components/solid/menu.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/popover.tsx`, `components/solid/sanitized-html.tsx`, `components/solid/select-picker.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/switch.tsx`, `lib/cron/session-target-label.ts`, `lib/permission-error.ts`, `lib/reactive/context.ts`, `lib/reactive/gateway-page.ts`, `lib/reactive/i18n.ts`, `lib/reactive/platform.ts`, `lib/reactive/projection.ts`, `lib/reactive/visible-poll.ts`, `lib/section-navigation.ts`, `pages/chat/components/chat-model-controls.tsx`.

### activity

Import unchanged: `//src/shared/deferred.ts`, `//src/shared/monotonic-time.ts`, `//src/shared/session-activity-timestamp.ts`, `//src/shared/session-list-visibility.ts`, `api/artifact-download.ts`, `api/gateway-connect-errors.ts`, `app-route-paths.ts`, `app/gateway-presentation-scope.ts`, `app/link-reader-routing.ts`, `app/operator-access.ts`, `app/settings.ts`, `app/user-profile.ts`, `components/link-reader-hovercard-registration.ts`, `components/session-machine.ts`, `components/theme-brand-icon.css`, `i18n/lib/translate.ts`, `i18n/locales/en-activity.ts`, `i18n/locales/en-session-organization.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-errors.ts`, `lib/gateway-methods.ts`, `lib/identity-avatar.ts`, `lib/layout-frame.ts`, `lib/navigation-click.ts`, `lib/presence-activity-lifecycle.ts`, `lib/presence-connections.ts`, `lib/presence-users.ts`, `lib/profile-directory.ts`, `lib/reactive/listener.ts`, `lib/session-display.ts`, `lib/session-pull-request-presentation.ts`, `lib/session-pull-requests.ts`, `lib/session-run-state.ts`, `lib/sessions/event-refresh-coordinator.ts`, `lib/sessions/reconcile.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-list-query.ts`, `lib/sessions/session-requests.ts`, `lib/sessions/session-row-provenance.ts`, `lib/sessions/session-row-reconcile.ts`, `lib/sessions/usage.ts`, `pages/access/access-location.ts`, `pages/chat/components/chat-message-local-media.ts`, `styles/activity.css`, `styles/agent-row-chip.css`, `styles/hub-tabs.css`, `styles/identity-avatar.css`, `styles/sessions.css`, `styles/settings.css`, `styles/tabs.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/ip-location.tsx`, `components/session-git-diff.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon.tsx`, `components/solid/loading-state.tsx`, `components/solid/menu-heading.tsx`, `components/solid/menu.tsx`, `components/solid/popover.tsx`, `components/solid/session-owner-chip.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/viewer-facepile.tsx`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/i18n.ts`, `lib/reactive/keyed-list-motion.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/pending-focus.ts`, `lib/reactive/platform.ts`, `lib/reactive/projection.ts`, `lib/reactive/scroll-state.ts`, `lib/reactive/shared-application-projections.ts`, `lib/reactive/timers.ts`, `lib/reactive/visible-clock.ts`, `pages/access/people-format.ts`, `pages/sessions/session-row.tsx`, `pages/sessions/sessions-search.tsx`.

### usage

Import unchanged: `//src/infra/session-cost-usage-totals.ts`, `//src/shared/prompt-cache-hit-rate.ts`, `//src/shared/search-case.ts`, `//src/shared/usage-aggregates.ts`, `//src/shared/usage-overview.ts`, `//src/shared/usage-query.ts`, `app-route-paths.ts`, `app/operator-access.ts`, `components/copy-button-state.ts`, `components/panel-refresh-status-state.ts`, `components/tooltip.ts`, `i18n/index.ts`, `i18n/locales/en-usage.ts`, `lib/agents/index.ts`, `lib/download.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-availability.ts`, `lib/gateway-errors.ts`, `lib/gateway-page-binding.ts`, `lib/ime.ts`, `lib/model-auth.ts`, `lib/navigation-click.ts`, `lib/page-request.ts`, `lib/presence-users.ts`, `lib/provider-usage-request.ts`, `lib/reactive/listener.ts`, `lib/scroll-behavior.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-key.ts`, `lib/sessions/usage.ts`, `lib/toast.ts`, `styles/usage.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/agent-row-chip.tsx`, `components/agent-scope-control.tsx`, `components/solid/floating-header-actions.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/middle-truncated.tsx`, `components/solid/panel-refresh-status.tsx`, `components/solid/phone-sheet.tsx`, `components/solid/provider-usage.tsx`, `components/solid/refresh-button.tsx`, `components/solid/session-owner-chip.tsx`, `components/solid/settings-select.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/switch.tsx`, `lib/permission-error.ts`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/format.ts`, `lib/reactive/i18n.ts`, `lib/reactive/platform.ts`, `lib/reactive/projection.ts`, `lib/reactive/provider-presentation.tsx`, `lib/solid-native-listener.ts`.

### systems

Import unchanged: `//src/shared/listeners.ts`, `app-route-paths.ts`, `app/gateway-presentation-scope.ts`, `app/operator-access.ts`, `app/panel-availability.ts`, `components/panel-toggle-contract.ts`, `i18n/locales/en-systems.ts`, `lib/clipboard.ts`, `lib/config/config-state-model.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-methods.ts`, `lib/page-request.ts`, `lib/platform-label.ts`, `lib/reactive/listener.ts`, `lib/system-info.ts`, `styles/systems.css`.

Needs Angular version: `components/desktop/desktop-panel-solid.tsx`, `components/desktop/host-desktop-setup.ts`, `components/solid/hub-page-header.tsx`, `components/solid/icon.tsx`, `components/solid/menu-heading.tsx`, `components/solid/menu.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/i18n.ts`, `lib/reactive/observers.ts`, `lib/reactive/pending-focus.ts`, `lib/reactive/projection.ts`, `lib/reactive/timers.ts`, `lib/solid-bridge.ts`.

### cloud-workers

Import unchanged: `//src/cli/parse-duration.ts`, `//src/config/cloud-worker-project-profiles.ts`, `//src/config/patch-replace-paths.ts`, `//src/shared/control-ui-settings/pages/cloud-workers.ts`, `api/gateway.ts`, `app-route-paths.ts`, `i18n/index.ts`, `i18n/locales/en-settings.ts`, `lib/config-setting-id.ts`, `lib/config/config-state-model.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-methods.ts`, `lib/toast.ts`, `pages/config/route-data.ts`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/confirm-dialog.ts`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/select-picker.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-select.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/gateway-page.ts`, `lib/reactive/i18n.ts`, `lib/reactive/timers.ts`, `pages/config/settings-select-row.tsx`.

### debug

Import unchanged: `app/lazy-shell-action.ts`, `app/native-web-chrome.ts`, `app/operator-access.ts`, `app/stale-chunk-reload.ts`, `components/gateway-vitals.ts`, `components/panel-toggle-contract.ts`, `i18n/locales/en-debug.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-diagnostics.ts`, `lib/keyboard-shortcut-contract.ts`, `lib/page-request.ts`, `lib/presenter.ts`, `lib/reactive/listener.ts`, `lib/system-info.ts`, `local-storage.ts`, `styles/debug-data.css`, `styles/debug.css`.

Needs Angular version: `app-route-types.tsx`, `components/markdown-code-blocks.ts`, `components/solid/gateway-vitals.tsx`, `components/solid/icon.tsx`, `components/solid/kbd.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/sanitized-html.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/permission-error.ts`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/i18n.ts`, `lib/reactive/visible-poll.ts`, `lib/solid-bridge.ts`.

### logs

Import unchanged: `//packages/terminal-core/src/ansi.ts`, `//src/logging/parse-log-line.ts`, `//src/shared/fnv1a.ts`, `//src/shared/search-case.ts`, `app-route-paths.ts`, `app/gateway-presentation-scope.ts`, `app/operator-access.ts`, `components/panel-refresh-status-state.ts`, `i18n/locales/en-logs.ts`, `lib/download.ts`, `lib/gateway-errors.ts`, `lib/layout-frame.ts`, `lib/reactive/listener.ts`, `styles/logs.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/solid/floating-header-actions.tsx`, `components/solid/icon.tsx`, `components/solid/loading-state.tsx`, `components/solid/menu.tsx`, `components/solid/panel-refresh-status.tsx`, `components/solid/refresh-button.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/switch.tsx`, `lib/permission-error.ts`, `lib/reactive/context.ts`, `lib/reactive/gateway-page.ts`, `lib/reactive/i18n.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/platform.ts`, `lib/reactive/visible-poll.ts`.

### terminal

Import unchanged: `app-route-paths.ts`, `app/mobile-nav-layout.ts`, `lib/gateway-status.ts`, `lib/sessions/catalog-key.ts`, `lib/sessions/session-key.ts`, `lib/terminal-availability.ts`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/solid/icon.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/panel-loading-skeleton.tsx`, `components/terminal/terminal-panel-registration.tsx`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `lib/reactive/i18n.ts`, `lib/reactive/platform.ts`, `lib/reactive/theme.ts`.

### profile

Import unchanged: `//packages/gateway-protocol/src/index.ts`, `//packages/gateway-protocol/src/schema/git-coauthor-identity.ts`, `//packages/gateway-protocol/src/schema/users.ts`, `//src/gateway/control-ui-user-avatar-route.ts`, `//src/shared/user-profile-display-name.ts`, `api/gateway-connect-errors.ts`, `app-navigation.ts`, `app-route-paths.ts`, `app/device-scope-upgrade-owner.runtime.ts`, `app/interaction-timing.ts`, `app/operator-access.ts`, `app/user-prefs-cache.ts`, `app/user-prefs-request.ts`, `app/user-profile.ts`, `components/openclaw-id/claw-name.ts`, `i18n/index.ts`, `i18n/locales/en-model-accounts.ts`, `i18n/locales/en-personal-instructions.ts`, `i18n/locales/en-profile.ts`, `i18n/locales/en-route-subtitles.ts`, `lib/agents/display.ts`, `lib/avatar.ts`, `lib/bytes-base64.ts`, `lib/external-link.ts`, `lib/format-error.ts`, `lib/model-auth-request-state.ts`, `lib/open-external-url.ts`, `lib/uploads.ts`, `pages/config/route-data.ts`, `pages/config/settings-targets.ts`, `styles/profile.css`.

Needs Angular version: `app-route-types.tsx`, `components/confirm-dialog.ts`, `components/scope-upgrade-actions.tsx`, `components/select-picker.ts`, `components/solid/identity-avatar.tsx`, `components/solid/inline-alert.tsx`, `components/solid/refresh-button.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-section-help.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/viewer-facepile.tsx`, `components/wizard-step-controls.tsx`, `features/github-connections/github-connections.tsx`, `lib/openclaw-id/link-profile.ts`, `lib/reactive/application.ts`, `lib/reactive/callback-owner.ts`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/i18n.ts`, `lib/reactive/projection.ts`, `lib/reactive/provider-presentation.tsx`, `lib/reactive/scroll-state.ts`, `lib/reactive/theme-branding.ts`.

### lobsterdex

Import unchanged: `app-route-paths.ts`, `components/lobster-pet-identity.ts`, `components/lobster-pet-lore.ts`, `components/lobster-pet-palettes.ts`, `i18n/locales/en-preferences.ts`, `i18n/locales/en-route-subtitles.ts`, `lib/navigation-click.ts`, `lib/reactive/listener.ts`, `styles/lobsterdex.css`, `styles/settings.css`.

Needs Angular version: `app-route-types.tsx`, `components/lobster-pet-artwork.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `lib/reactive/context.ts`, `lib/reactive/events-browser.ts`, `lib/reactive/i18n.ts`, `lib/reactive/projection.ts`.

### new-session

Import unchanged: `//packages/gateway-protocol/src/schema/user-profile-constants.ts`, `//packages/gateway-protocol/src/session-limits.ts`, `//packages/gateway-protocol/src/startup-unavailable.ts`, `//packages/gateway-protocol/src/worker-capacity.ts`, `//src/projects/project-git-url.ts`, `//src/shared/deferred.ts`, `//src/shared/listeners.ts`, `//src/shared/search-case.ts`, `//src/shared/session-title-opening.ts`, `api/gateway-connect-errors.ts`, `app-route-paths.ts`, `app/agent-selection.ts`, `app/boot-record.ts`, `app/document-reload-guard.ts`, `app/gateway-control-ui-reload.ts`, `app/gateway-presentation-scope.ts`, `app/gateway-readiness.ts`, `app/mobile-nav-layout.ts`, `app/native-window-drag.ts`, `app/notifications-auto-prompt.ts`, `app/operator-access.ts`, `app/route-transition.ts`, `app/settings.ts`, `app/stale-chunk-reload.ts`, `app/user-prefs-cache.ts`, `app/user-prefs-request.ts`, `app/user-profile.ts`, `components/cloud-profile-icon-data.ts`, `components/command-palette-contract.ts`, `components/lobster-pet-contract.ts`, `components/markdown-json.ts`, `components/tooltip.ts`, `components/workspace-icon-source.ts`, `i18n/index.ts`, `i18n/locales/en-chat-composer.ts`, `i18n/locales/en-command-palette.ts`, `i18n/locales/en-model-controls.ts`, `i18n/locales/en-new-session-runtime.ts`, `i18n/locales/en-new-session-setup.ts`, `i18n/locales/en-session-placement.ts`, `lib/agents/display.ts`, `lib/avatar.ts`, `lib/browser-platform.ts`, `lib/chat/chat-selection-quote.ts`, `lib/chat/composer-draft-changes.ts`, `lib/chat/composer-draft-store.ts`, `lib/chat/current-user-identity.ts`, `lib/chat/daybreak-access-program.ts`, `lib/chat/human-mentions.ts`, `lib/chat/message-display.ts`, `lib/chat/message-normalizer.ts`, `lib/chat/model-ref.ts`, `lib/chat/model-select-state.ts`, `lib/chat/outbox-store-codec.ts`, `lib/chat/outbox-store-draft-state.ts`, `lib/chat/outbox-store-scope.ts`, `lib/chat/outbox-store.ts`, `lib/chat/sender-label.ts`, `lib/chat/thinking.ts`, `lib/checkout-snapshot.ts`, `lib/composer-input.ts`, `lib/config/config-state-model.ts`, `lib/device-pair-setup.ts`, `lib/external-link.ts`, `lib/format-duration.ts`, `lib/format-error.ts`, `lib/format.ts`, `lib/gateway-methods.ts`, `lib/ime.ts`, `lib/keyboard-hints.ts`, `lib/keyboard-shortcut-contract.ts`, `lib/mac-form-factor.ts`, `lib/model-catalog-cache.ts`, `lib/model-catalog-reader.ts`, `lib/model-catalog-store.ts`, `lib/model-runtime-choice.ts`, `lib/navigation-click.ts`, `lib/openclaw-id/mention-invite-availability.ts`, `lib/page-request.ts`, `lib/path-display.ts`, `lib/platform-label.ts`, `lib/projects.ts`, `lib/reactive/listener.ts`, `lib/session-display.ts`, `lib/session-method-access.ts`, `lib/sessions/catalog-terminal.ts`, `lib/sessions/navigation-handoff.ts`, `lib/sessions/route-navigation.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-placement-recovery.ts`, `lib/sessions/session-placement-startup.ts`, `lib/sessions/session-row-reconcile.ts`, `lib/sessions/tool-overrides.ts`, `lib/speech-playback.ts`, `lib/system-info.ts`, `lib/toast.ts`, `lib/uploads.ts`, `lib/uuid.ts`, `lib/worktrees/create-worktree.ts`, `local-storage.ts`, `pages/chat/attachment-api.ts`, `pages/chat/attachment-payload-store.ts`, `pages/chat/attachment-restoration.ts`, `pages/chat/chat-model-setup.ts`, `pages/chat/chat-pane-shared.ts`, `pages/chat/chat-run-startup.ts`, `pages/chat/chat-send-ack.ts`, `pages/chat/components/chat-attachment-admission.ts`, `pages/chat/components/chat-attachment-reads.ts`, `pages/chat/components/chat-attachments.ts`, `pages/chat/components/chat-message-attachments.ts`, `pages/chat/components/chat-message-media-projection.ts`, `pages/chat/components/chat-welcome.ts`, `pages/chat/composer-capability-catalog.ts`, `pages/chat/composer-draft.ts`, `pages/chat/composer-persistence-feedback.ts`, `pages/chat/composer-queue-persistence.ts`, `pages/chat/durable-composer-persistence.ts`, `pages/chat/initial-turn-handoff.ts`, `pages/chat/pasted-text-card.ts`, `pages/chat/talk/chimes-gesture.ts`, `pages/chat/user-message-content.ts`, `pages/model-providers/navigation.ts`, `styles/chat/composer-surface.css`, `styles/chat/composer.css`, `styles/chat/grouped.css`, `styles/chat/message-layout.css`, `styles/chat/sidebar.css`, `styles/chat/startup-layout.css`, `styles/chat/text.css`, `styles/chat/working-indicator.css`, `styles/new-session-attachment-panel.css`, `styles/new-session.css`, `styles/palette-session-settings.css`.

Needs Angular version: `app/shell-layout-traits-solid.tsx`, `components/agent-select-registration.ts`, `components/image-lightbox.tsx`, `components/lobster-pet.tsx`, `components/modal-dialog.tsx`, `components/openclaw-id/member-welcome-slot.tsx`, `components/session-background-layout-context.tsx`, `components/session-background-view.tsx`, `components/sidebar-renderer-loader.tsx`, `components/solid/checkbox.tsx`, `components/solid/cloud-profile-icon.tsx`, `components/solid/connect-command.tsx`, `components/solid/dialog-header.tsx`, `components/solid/header-search.tsx`, `components/solid/icon.tsx`, `components/solid/identity-avatar.tsx`, `components/solid/inline-alert.tsx`, `components/solid/kbd.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/menu-heading.tsx`, `components/solid/menu.tsx`, `components/solid/middle-truncated.tsx`, `components/solid/popover.tsx`, `components/solid/stroke-icon.tsx`, `components/solid/switch.tsx`, `components/workspace-icon.tsx`, `lib/chat/commands.ts`, `lib/chat/slash-command-catalog.ts`, `lib/reactive/composer-editor.ts`, `lib/reactive/context.ts`, `lib/reactive/domain-capabilities.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/i18n.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/live-value.ts`, `lib/reactive/observers.ts`, `lib/reactive/parked-projection.ts`, `lib/reactive/participant-palette.ts`, `lib/reactive/platform.ts`, `lib/reactive/projection.ts`, `lib/reactive/scroll-state.ts`, `lib/solid-bridge.ts`, `lib/solid-native-listener.ts`, `pages/chat/chat-native-runtime-recovery.ts`, `pages/chat/components/chat-attachment-inputs.ts`, `pages/chat/components/chat-attachment-inputs.tsx`, `pages/chat/components/chat-attachments.tsx`, `pages/chat/components/chat-author-avatar.ts`, `pages/chat/components/chat-composer-controls.tsx`, `pages/chat/components/chat-composer-dom.ts`, `pages/chat/components/chat-composer-emoji-state.ts`, `pages/chat/components/chat-composer-emoji.tsx`, `pages/chat/components/chat-composer-mention-menu-state.ts`, `pages/chat/components/chat-composer-mention-menu.tsx`, `pages/chat/components/chat-composer-menus.ts`, `pages/chat/components/chat-composer-plus-menu.tsx`, `pages/chat/components/chat-composer-questions.ts`, `pages/chat/components/chat-composer-skill-menu-state.ts`, `pages/chat/components/chat-composer-skill-menu.tsx`, `pages/chat/components/chat-composer-slash-menu-state.ts`, `pages/chat/components/chat-composer-slash-menu.tsx`, `pages/chat/components/chat-composer-state.ts`, `pages/chat/components/chat-composer-width-ref.tsx`, `pages/chat/components/chat-composer.tsx`, `pages/chat/components/chat-detail-panel.tsx`, `pages/chat/components/chat-invite-access.tsx`, `pages/chat/components/chat-lazy-boundary.tsx`, `pages/chat/components/chat-message-deferred.tsx`, `pages/chat/components/chat-message-text-view.tsx`, `pages/chat/components/chat-model-account-control.ts`, `pages/chat/components/chat-model-controls.tsx`, `pages/chat/components/chat-pane-mobile-header.tsx`, `pages/chat/components/chat-permission-picker.tsx`, `pages/chat/components/chat-picker-overlay.ts`, `pages/chat/components/chat-voice-activity.tsx`, `pages/chat/components/chat-welcome.tsx`, `pages/chat/components/chat-working-indicator.tsx`, `pages/chat/components/direct-dictation-view.tsx`, `pages/chat/components/private-composer-recovery-dialog.tsx`, `pages/chat/composer-direct-dictation.ts`.

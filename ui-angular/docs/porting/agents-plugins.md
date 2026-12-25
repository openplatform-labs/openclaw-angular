# Porting spec: agents, plugins, skills, templates, channels, people and approvals

Scope: agents, agents-home, plugins, plugin, skills, skill-workshop, templates, custodian, memory-import, channels, roles, access, approvals, approval, question.

Source paths are relative to `ui/src` unless they start with `src/`, `packages/` or `extensions/`. UI needs are described neutrally. No Carbon component is chosen here: that decision waits for the Carbon MCP.

How to read the confidence of a statement:

- **Counts and file classes** come from a script that followed value imports. `N` means the file and everything it imports by value is free of Solid. Otherwise the table names the first blocker. The script is regex based, counts every `.tsx` as Solid, and does not follow dynamic imports.
- **Behaviour** comes from reading state modules and most neutral modules, and from reading only signal lines (requests, conditions, labels, handlers) of most `.tsx` views. Section 17 lists what was not read. The agent for a unit must open the named source files; this spec is a map, not a replacement.
- **Difficulty** is a judgement, not a measurement.

## 1. Overview

| Page | Route | Source files / lines | Test files / lines | Difficulty |
| --- | --- | --- | --- | --- |
| agents | `/settings/agents/{agentId}/{panel}` | 40 / 9158 | 49 / 11796 | XL |
| agents-home | none (module of templates) | 20 / 4004 | 12 / 4823 | L |
| templates | `/templates` | 17 / 2591 | 5 / 2168 | L |
| plugins | `/plugins`, `/settings/plugins` | 70 / 13347 | 54 / 17161 | XL |
| plugin | `/plugin`, `/{slug}` | 7 / 1880 | 12 / 2184 | L |
| skills | `/skills`, `/settings/skills` | 26 / 5800 | 13 / 3635 | XL |
| skill-workshop | `/skills/workshop` | 17 / 3308 | 6 / 1668 | L |
| custodian | `/custodian` | 24 / 3949 | 17 / 4425 | XL |
| memory-import | `/memory-import` | 9 / 1813 | 2 / 1442 | M |
| channels | `/settings/channels` | 19 / 4653 | 20 / 4421 | XL |
| roles | `/settings/roles` | 11 / 2705 | 3 / 515 | L |
| access | `/access` | 31 / 5369 | 17 / 3016 | XL |
| approvals | `/settings/approvals` | 5 / 779 | 1 / 593 | M |
| approval | `/approve/{id}` (document) | 2 / 1155 | 3 / 1321 | L |
| question | `/ask/{id}` (document) | 1 / 406 | 1 / 223 | M |

Line counts include CSS. The templates figure includes 213 "lines" of a PNG.

Two entries are not normal routes:

- `agents-home` has no route. It is the catalogue, preview and import module behind `/templates`, and is also used by `components/template-reference-artwork.tsx` and `components/template-reference-view.tsx`.
- `approval` and `question` are document routes (`CONTROL_UI_DOCUMENT_ROUTE_PATHS`), rendered as standalone pages outside the application shell and outside `APP_ROUTE_TREE`.

## 2. Cross-cutting rules

### 2.1 One small shim frees many modules

Several state modules are framework neutral except that they import `lib/reactive/i18n.ts`, which reaches `@solidjs/signals` through `lib/reactive/projection.ts`. It exports `t`, `getLocale`, `i18nRevision`, `subscribeI18n`, `registerEnglishCatalog` and `projectI18n`.

A replacement with the same exports, built on `i18n/index.ts`, would free: `plugins/install-progress.ts`, `skill-workshop/plugin-availability.ts`, `templates/creator-flow.ts`, `templates/creator-owner.ts`, `agents-home/templates-add-observe.ts`, `roles/roles-writer.ts`, `access/access-text.ts`, `access/people-format.ts`, `access/people-roles.ts`, `access/sandbox-setup.ts`, and most of `channels/pairing-link.ts` (which also uses `projectOwner`).

Done: `scripts/substitutes.json` replaces `lib/reactive/projection.ts`, so these files can be imported unchanged. The lists below still name them as "blocked by `lib/reactive/projection.ts`"; ignore that reason. Check one with `pnpm check:imports --explain <module>`.

Other cheap blockers:

| Blocker | Files it holds back |
| --- | --- |
| `lib/reactive/timers.ts` | `agents/agent-identity-editor.ts` |
| `components/confirm-dialog.ts` | `plugins/plugin-removal-confirmation.ts`, `channels/channel-config-navigation.ts`, `skills/library-state.ts` (also uses signals) |
| `plugin-row-message.tsx` | `plugins/plugin-prompt-launch.ts` |
| `template-artwork.tsx` | `agents-home/templates-add-agent.ts` |
| `lib/cron/session-automation-schedule-loader.ts` | `agents-home/template-automation-summary.ts` |
| `app-route-types.tsx` | the `route.ts` files; rewrite these as Angular routes |

### 2.2 Request lifetime

Every page follows the same discipline. Keep it.

- Bind to the gateway through `lib/gateway-page-binding.ts` (`N`): `capture()`, `isCurrent(scope)`, `invalidate`, `connect`, `refresh`, `dispose`, with callbacks `onIdentityChange`, `invalidateRequests`, `onSnapshot`, `ensureInitialData`. The Solid wrapper to replace is `lib/reactive/gateway-page.ts`.
- Publish a result only if client, connection generation, agent or session, and the page's own request epoch are still current. `lib/page-request.ts` (`N`) covers the single-request case.
- After a write whose outcome is unknown (disconnect, timeout), re-read and say so. Never report success or silently retry.
- Load, refresh and retry each source independently. Block only the first paint. Never replace loaded rows with a skeleton.
- Settle optimistic edits against the target they were made for, even if the user has moved to another agent or row.
- Poll only while the document is visible.
- `ui/AGENTS.md` also asks for no layout shift at 400, 820 and 1280 px, and for each Retry control to name its target for assistive technology.

### 2.3 Permissions

- `lib/gateway-methods.ts` (`N`): `canCallGatewayMethod(snapshot, method, scope, { requireAdvertisement })` means connected, advertised in `hello.features.methods`, and in scope. `canPresentGatewayMethod` drops the connection check.
- `app/operator-access.ts` (`N`): missing auth data allows read, write and admin, but denies pairing and approvals. Keep that asymmetry.
- Distinguish four results in the UI: offline, method missing on this gateway, permission denied, and request failed.
- Client checks only shape the UI. The gateway remains the authority.

Below, `(read)`, `(write)`, `(admin)`, `(pairing)`, `(approvals)`, `(questions)` abbreviate `operator.*`. `(dynamic)` means the gateway decides from the parameters. Scopes come from `src/gateway/methods/core-descriptors.ts` and `core-descriptors.appended.ts`. Plugin methods are marked with their extension.

### 2.4 Where parameter and result types live

All under `packages/gateway-protocol/src/schema/` unless noted.

| Methods | File |
| --- | --- |
| `agents.list/update/delete`, `skills.status/detail/update/install/skillCard/securityVerdicts`, `skills.workshop.*` list and read | `agents-models-skills.ts` |
| `agents.files.*` | `agents-files.ts` |
| `agents.avatar.generate` | `agents-avatar-generate.ts` |
| `agent.identity.get` | `agent.ts` |
| `skills.workshop` drafts | `skill-workshop-drafts.ts` |
| `skills.search`, `skills.categories` | `skills-search.ts` |
| `skills.library.*` | `skill-library-schemas.ts`, `skill-library.ts` |
| `SkillStatusReport` | `src/skills/discovery/status.types.ts` |
| `tools.catalog`, `tools.effective` | `tools-catalog.ts` |
| `plugins.*` | `plugins.ts`; inspection `plugin-inspection.ts`; progress `plugin-install-progress.ts` |
| `plugins.credentials.*` | `plugin-credentials-schemas.ts` |
| `plugins.skills.read` | `plugin-skills-schemas.ts` |
| `mcp.authLogin`, `wizard.*` | `wizard.ts` |
| `config.*`, `update.run` | `config.ts` |
| `cron.*` | `cron.ts`, `cron.types.ts` |
| `models.list` | `model-catalog.ts` |
| `sessions.create` / `sessions.describe` / `chat.send` | `sessions-create.ts` / `sessions.ts` / `logs-chat.ts` |
| `templates.catalog.*`, `templates.add.*` | `templates.ts` |
| `templates.drafts.*` | `template-drafts.ts` |
| `openclaw.chat*`, `openclaw.changes.list`, `openclaw.setup.activate` | `openclaw.ts` |
| `openclaw.setup.auto` | `setup-inference.ts` |
| `migrations.memory.*` | `migrations.ts` |
| `channels.status`, `channels.start/stop/logout`, `web.login.*` | `channels.ts`; the UI snapshot type is `ui/src/api/types.ts` |
| `channels.pairing.*` | `channel-pairing.ts` |
| `users.*` | `users.ts` |
| `approval.*` / `exec.approval.grants.*` | `approvals.ts` / `exec-approvals.ts` |
| `question.*` | `questions.ts` |
| `openclawId.*` | client types in `ui/src/lib/openclaw-id/`; handlers in `src/gateway/server-methods/openclaw-id.ts` |
| `logbook.*` | UI types in `pages/plugin/logbook-types.ts`; handlers in `extensions/logbook/index.ts` |
| `wiki.*` | handlers in `extensions/memory-wiki/src/gateway.ts` |

Methods whose type file has another name, or none:

- `tools.github.status`: `ToolsGitHubStatusParamsSchema` in `agents-models-skills.ts`
- `templates.scripts.*`: `templates.ts`
- `cron.status`: parameters in `cron.ts` (empty object); no result schema found by name
- `memory.sessionBackfill.*`: `extensions/memory-core/src/session-backfill-contract.ts` and `session-backfill-gateway.ts`; the UI declares its own in `memory-import/view-types.ts`
- `doctor.memory.status`: handler `src/gateway/server-methods/doctor.ts`
- `models.authLogin`: handler `src/gateway/server-methods/models-auth-login.ts`; no schema of that name

### 2.5 Routing details

- Paths come from `app-route-paths.ts` (`N`). Import it rather than retyping paths.
- `app-routes.ts` canonicalises old URLs (`canonicalPluginsRouteLocation`, `canonicalSkillsRouteLocation`, `canonicalPluginTabLocation`, `retiredAccessPluginLocation`). The Angular router needs equal redirects.
- The current router carries sub-paths in internal parameters (`__openclawAgentPath`, `__openclawPluginsPath`, and so on). Angular can use real child paths; the public URLs must not change.
- English split catalogues must be registered before a page renders, and locale preparation runs after the lazy component loads.

### 2.6 Shared pieces these pages need

| Neutral need | Used by |
| --- | --- |
| Settings page scaffold: header, section, row, disclosure, empty, unavailable, loading skeleton, status label | all |
| Inline alert with optional action; toast | all |
| Refresh button with busy state; icon button; copy button; tooltip | all |
| Modal dialog; confirm dialog with danger tone, third choice and optional required acknowledgement | all except question |
| Tabs, hub header with tabs, segmented choice | agents, plugins, skills, skill-workshop, templates |
| Menu, select, searchable select, multi select, switch, checkbox, search field | most |
| Agent selector | skills, skill-workshop, memory-import |
| Catalogue kit: card grid, shelf with "view all", chips, skeleton, load-more sentinel | plugins, skills, templates |
| Markdown view with code block actions; file preview dialog; text diff table | agents, plugins, skills, skill-workshop, templates |
| Identity avatar and emoji picker | agents, roles, access, templates |
| Model and thinking settings rows | agents |
| Schema-driven configuration form | plugins, channels |
| Wizard step controls (text, secret, choice, confirm, external link) | channels, custodian, plugins |
| Chat message group and structured question card | custodian, question |
| Channel icon | channels, agents |
| Plugin contribution slot and sandboxed frame host | plugin, channels |

The exact Solid components each page imports are listed in its section as "Solid shared imports".

## 3. agents

**Difficulty XL.** Route `/settings/agents/{agentId}/{panel}`.

**Source** `pages/agents/`: 40 files, 9158 lines.

- Import unchanged (`N`): `agent-config-actions.ts` 183, `agent-cron-presenter.ts` 181, `agent-model-catalog.ts` 88, `agents-page-data.ts` 30, `agents-page-lifetime.ts` 10, `avatar-image.ts` 114, `files.ts` 464, `identity-actions.ts` 209, `memory/view-types.ts` 5, `memory/wiki-resources.ts` 254, `route-navigation.ts` 55, `selection-drafts.ts` 156, `skills.ts` 152.
- Rewrite or unblock: `agent-file-preview.tsx` 53, `agent-identity-editor.ts` 144 (blocked by `lib/reactive/timers.ts`), `agent-model-settings.tsx` 272, `agents-page-menu.tsx` 147, `agents-page-state.ts` 722, `agents-page.tsx` 30, `avatar-picker.css` 208, `avatar-picker.tsx` 404, `memory/memory-panel-state.ts` 490, `memory/memory-panel-view.tsx` 8, `memory/memory-panel.tsx` 17, `memory/view-shared.tsx` 70, `memory/view-wiki.tsx` 437, `memory/view.tsx` 183, `panel-cron.tsx` 290, `panel-ui.tsx` 38, `panels-files.tsx` 753, `panels-overview.tsx` 426, `panels-skills.tsx` 353, `panels-status-files.tsx` 226, `panels-tools-skills.tsx` 610, `read-status.tsx` 44, `route.ts` 72 (blocked by `app-route-types.tsx`), `tool-access-diagnostics.tsx` 147, `tools-preview.tsx` 252, `tools.ts` 421, `view.tsx` 440.

**URL.** Panels: `overview`, `files`, `tools`, `skills`, `channels`, `cron`, `memory`. Legacy `?agent=` is canonicalised. The hash targets a tool row.

**Page features.** Agent tabs; warning when the requested agent no longer exists; select-an-agent prompt; menu with copy ID, set as default, pin, refresh, delete and new agent (`/custodian?intent=new-agent`); link to defaults; configuration load error with retry.

**Panels.**

- Overview: identity editor (name, emoji, avatar) that saves on blur and after 550 ms, with drafts kept per agent and profile; avatar picker (presets, generate from prompt, upload when uploads are enabled); model, utility, decision, thinking, fast and fallback settings; context section.
- Files: file tabs, add a missing file, text editor, dirty, reset and save states, conflict alert with reload or overwrite, Markdown preview with full screen, optional review and enabling of template scripts.
- Tools: GitHub identity, SSH machine access, enable or disable all, presets, inherit, grouped catalogue with a switch per tool, policy diagnostics, and a preview of effective tools for a session. An unsaved raw configuration draft blocks edits.
- Skills: filter, groups, toggles, disable all, reset; learned skills are always on.
- Channels: account summaries and a setup guide link.
- Cron: scheduler status, job list with load more, run now, edit link `/automations?job=...&tab=settings`.
- Memory: wiki insights and overview, search, browse and page preview; plugin-disabled state with an open-configuration action; links to memory settings and `/memory-import?agent=`.

**States.** Each panel reports pending, available or denied through `lib/agents/settings-access.ts`. Read failures are split into denied and retryable.

**Methods.** `agents.list` (read), `agents.files.list` (read), `agents.files.get` (read), `agents.files.set` (admin), `agents.update` (admin), `agents.avatar.generate` (admin), `agents.delete` (admin), `agent.identity.get` (read), `tools.catalog` (read), `tools.effective` (read), `tools.github.status` (read), `sessions.describe` (read), `skills.status` (read), `channels.status` (read), `cron.list` (read), `cron.status` (read), `cron.run` (admin), `config.get` (read), `config.set` (admin), `config.patch` (admin), `config.openFile` (admin), `models.list` (read), `doctor.memory.status` (read), `templates.scripts.list` (admin), `templates.scripts.enable` (admin), `templates.scripts.review` (admin). Extension memory-wiki: `wiki.importInsights`, `wiki.overview`, `wiki.get` (all read).

**Events.** `cron`, `cron.inventory.changed`, `chat.metadata.changed`, `sessions.changed`, `agent.identity.changed`, `models.snapshot`.

**Rewrite.** `agents-page-state.ts` (722 lines) is the page's orchestrator. `tools.ts` uses Solid directly. `lib/agents/delete-agent.ts` and `lib/cron/session-target-label.ts` also reach Solid.

**Text keys.** `agents.*`, `agentTools.*`, `memoryWikiPanel.*`, `modelProviders.defaults`.

**Solid shared imports** (besides `lib/reactive/*`): `app/shell-layout-traits-solid.tsx`, `components/agent-emoji-picker.tsx`, `components/config-error.tsx`, `components/cron-jobs-pagination.tsx`, `components/lobster-image.ts`, `components/lobster-pet-artwork.tsx`, `components/modal-dialog.tsx`, `components/multi-select.tsx`, `components/overlay-anchor.ts`, `components/overlay-lifecycle.ts`, `components/solid/floating-header-actions.tsx`, `components/solid/hub-tabs.tsx`, `components/solid/icon.tsx`, `components/solid/identity-avatar-view.ts`, `components/solid/identity-avatar.tsx`, `components/solid/inline-alert.tsx`, `components/solid/markdown-html.tsx`, `components/solid/menu.tsx`, `components/solid/model-settings-rows.tsx`, `components/solid/panel-refresh-status.tsx`, `components/solid/refresh-button.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/stroke-icon.tsx`, `components/solid/switch.tsx`, `features/github-connections/github-identity-view.tsx`, `lib/agents/delete-agent.ts`, `lib/cron/session-target-label.ts`, `pages/skills/skill-status.tsx`.

**Tests** (49 files, 11796 lines, including helpers): `agent-file-draft-navigation.test.tsx` 290, `agent-file-lifecycle.test.ts` 310, `agent-file-preview.browser.test.ts` 337, `agent-file-state.test-helpers.ts` 46, `agents-model-catalog-recovery.test.ts` 107, `agents-page.access.test.tsx` 167, `agents-page.config-activation.test.ts` 70, `agents-page.identity-admission.test.ts` 111, `agents-page.identity-autosave.test.ts` 97, `agents-page.route-retirement.test.tsx` 464, `agents-page.selection.test.ts` 430, `agents-page.test-support.ts` 351, `agents-page.test.ts` 934, `agents-tools-catalog.test.tsx` 295, `agents-tools-effective.test.tsx` 657, `agents-view.test-helpers.ts` 200, `avatar-image.test.ts` 84, `avatar-picker.browser.test.tsx` 41, `avatar-picker.test.tsx` 285, `default-action.test.tsx` 89, `file-status.test.tsx` 117, `files.test.ts` 599, `identity-actions.test.ts` 323, `identity-status.test.tsx` 160, `memory/memory-panel.config-opening.test.ts` 74, `memory/memory-panel.test-support.ts` 114, `memory/memory-panel.test.ts` 95, `memory/memory-panel.wiki-recovery.test.ts` 124, `memory/view-bounded-results.test.ts` 110, `memory/view.browser.test.ts` 36, `memory/view.test-helpers.ts` 54, `memory/view.test.ts` 402, `model-config.test.ts` 231, `owner-read-status.test.tsx` 86, `panel-channels.test.tsx` 199, `panel-cron.test.tsx` 303, `panels-overview.browser.test.ts` 100, `panels-overview.test.ts` 515, `panels-skills.browser.test.ts` 484, `panels-tools-skills.browser.test.ts` 616, `panels-tools-skills.test-support.ts` 83, `route-navigation.test.ts` 68, `route.test.ts` 192, `skills.test.ts` 107, `tool-access-diagnostics.browser.test.ts` 86, `view.copy-feedback.test.tsx` 150, `view.identity-avatar.test.tsx` 191, `view.skills-policy.test.tsx` 136, `view.test.tsx` 676.

## 4. agents-home (template catalogue, preview and import)

**Difficulty L** on its own, XL together with templates. No route.

**Source** `pages/agents-home/`: 20 files, 4004 lines.

- Import unchanged (`N`): `template-import-facts.ts` 74, `template-workspace-file-roles.ts` 24, `templates-catalog-client.ts` 216, `templates-catalog-view-props.ts` 39.
- Rewrite or unblock: `template-artwork.tsx` 127, `template-automation-dialog.tsx` 46, `template-automation-summary.ts` 18 (blocked by `lib/cron/session-automation-schedule-loader.ts`), `template-import-review.tsx` 134, `template-package-consent.tsx` 115, `template-plugin-dialog.tsx` 91, `template-plugin-icon.tsx` 98, `template-preview-view.tsx` 338, `template-upload.tsx` 414, `templates-add-agent.ts` 418 (blocked by `pages/agents-home/template-artwork.tsx`), `templates-add-observe.ts` 60 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `templates-catalog-dialog.tsx` 563, `templates-catalog-view.tsx` 87, `templates-detail-view.tsx` 470, `templates-explore.tsx` 576, `templates-workspace-files.tsx` 96.

**Features.** Explore view with search, category chips, featured and category shelves and "view all"; detail view with hero, personality, skills, scripts, integrations, automations, workspace files and metadata; preview dialog with category navigation; trust warning with "add anyway"; add flow; import from an uploaded archive.

**Add flow.** Plan, review (blockers, consents, risk acknowledgement), confirm, apply, observe status, open the new agent's chat. The observer distinguishes running, settled and unknown, and recovers an interrupted creation through the neutral composer registry in `pages/new-session/creation-composer-registry.ts`.

**States.** Skeleton, unavailable (method missing), error with retry, empty search, blocked plan, unknown outcome.

**Methods.** `templates.catalog.search` (read), `templates.catalog.detail` (read), `templates.catalog.preview` (read), `templates.add.plan` (read), `templates.add.apply` (admin), `templates.add.status` (admin), `skills.detail` (read), `plugins.catalog.get` (read), `plugins.list` (read), `chat.send` (write).

**Limits.** `packages/gateway-protocol/src/template-source-limits.ts`.

**Text keys.** `templatesCatalog.*`, `templatesTrustWarning.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/confirm-dialog.ts`, `components/file-preview-document.tsx`, `components/file-preview-modal.tsx`, `components/markdown.ts`, `components/modal-dialog.tsx`, `components/solid/catalog-discovery.tsx`, `components/solid/dialog-header.tsx`, `components/solid/floating-header-actions.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/sanitized-html.tsx`, `components/solid/settings-ui.tsx`, `components/solid/template-category-icon.tsx`, `components/solid/tooltip.tsx`, `lib/cron/session-automation-schedule-loader.ts`, `pages/plugins/detail-loading-hero.tsx`, `pages/plugins/detail-shell.tsx`, `pages/plugins/install-action.tsx`, `pages/plugins/overview.tsx`, `pages/plugins/plugin-card.tsx`, `pages/plugins/plugins-hub-header.tsx`, `pages/templates/template-review-card.tsx`.

**Tests** (12 files, 4823 lines, including helpers): `agents-home-page.test-helpers.ts` 338, `template-import-review.test.tsx` 216, `template-preview-geometry.test-support.ts` 21, `template-upload.test.tsx` 310, `templates-add.test.ts` 627, `templates-admission.test.ts` 650, `templates-catalog-gateway.test-support.ts` 207, `templates-catalog.e2e.test.ts` 1104, `templates-catalog.test-helpers.ts` 80, `templates-home.test.ts` 796, `templates-plugin-names.e2e.test.ts` 405, `templates-workspace-files.test.tsx` 69.

## 5. templates (page shell and creator)

**Difficulty L.** Route `/templates`, `/templates/{package}?version=`.

**Source** `pages/templates/`: 17 files, 2591 lines.

- Import unchanged (`N`): `availability.ts` 17, `creator-publication.ts` 72, `creator-sign-in.ts` 192, `draft-navigation.ts` 43, `template-package-preview.ts` 62.
- Rewrite or unblock: `clawhub-logo.png` 213, `creator-flow.ts` 609 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `creator-inline-review.tsx` 89, `creator-item-details.tsx` 203, `creator-owner.ts` 172 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `creator-review-view.tsx` 247, `creator-review.tsx` 23, `creator-sidebar-review.tsx` 42, `creator-sign-in-card.tsx` 124, `page.tsx` 133, `route.ts` 33 (blocked by `app-route-types.tsx`), `template-review-card.tsx` 317.

**URL.** `?create={agentId}` starts a creator draft. `?draft={id}&agent={agentId}` opens the existing draft's chat.

**Gate.** Hidden (not found) when `gateway.controlUi.experimental.templates` is `false` in configuration.

**Creator.** Device-code sign-in (start, poll, status, cancel); review of a draft with item details; publish states: preparing, checking, pending, published, failed, unconfirmed, not published, draft unavailable. The review renders both inline in a chat transcript and in a side panel, so chat depends on it.

**Methods.** `templates.drafts.create` (admin), `templates.drafts.read` (admin), `templates.drafts.review` (admin), `templates.drafts.publish` (admin), `templates.drafts.signIn` (admin).

**Text keys.** `templatesDraft.*`, `templatesCatalog.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/file-preview-document.tsx`, `components/modal-dialog.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/settings-ui.tsx`, `lib/cron/session-automation-schedule-loader.ts`, `pages/agents-home/template-artwork.tsx`, `pages/agents-home/templates-catalog-dialog.tsx`, `pages/agents-home/templates-explore.tsx`, `pages/plugins/detail-loading-hero.tsx`.

**Tests** (5 files, 2168 lines, including helpers): `creator-flow.test.ts` 350, `creator-owner.test.ts` 387, `creator-review.e2e.test.ts` 730, `creator-review.test.tsx` 590, `route.test.ts` 111.

## 6. plugins

**Difficulty XL**, the largest page here. Routes `/plugins`, `/plugins/{catalogId}`, `/settings/plugins`, `/settings/plugins/{pluginId}`.

**Source** `pages/plugins/`: 70 files, 13347 lines.

- Import unchanged (`N`): `credential-providers.ts` 42, `detail-tabs.ts` 20, `discovery-selection.ts` 99, `icon-loader.ts` 122, `install-policy-warning.ts` 16, `plugin-icon-owner.ts` 231, `plugin-overview-previews.ts` 126, `plugin-prompt-chat.ts` 48, `plugin-removal-focus.ts` 63, `plugins-hub.ts` 26, `plugins-inventory-read.ts` 70, `plugins-page-icons.ts` 79, `plugins-page-model.ts` 131, `route-data.ts` 70, `settings-model.ts` 121, `svg-icon-rasterizer.ts` 226, `theme-artwork-loader.ts` 44.
- Rewrite or unblock: `capability-families.tsx` 73, `catalog-category-icon.tsx` 13, `catalog-detail.tsx` 290, `catalog-filter-menu.tsx` 208, `catalog-grid.tsx` 376, `catalog-results.tsx` 886, `catalog-skeleton.tsx` 92, `consent-dialog.tsx` 478, `credential-editor.css` 52, `credential-editor.tsx` 765, `credential-presentation.ts` 33, `credential-provider-picker.tsx` 74, `custom-elements.ts` 12, `detail-loading-hero.tsx` 12, `detail-shell.tsx` 167, `extension-icons.tsx` 79, `install-action.css` 130, `install-action.tsx` 310, `install-progress.ts` 316 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `mcp-preview.tsx` 77, `overview.tsx` 636, `plugin-card.tsx` 93, `plugin-discovery.ts` 476, `plugin-help.ts` 103, `plugin-mcp-login.ts` 202, `plugin-prompt-launch.ts` 336 (blocked by `pages/plugins/plugin-row-message.tsx`), `plugin-removal-confirmation.ts` 66 (blocked by `components/confirm-dialog.ts>components/confirm-dialog-loading.tsx`), `plugin-removal.ts` 99, `plugin-row-message.tsx` 100, `plugins-consent.ts` 659, `plugins-detail-reads.ts` 237, `plugins-hub-header.tsx` 88, `plugins-mutation-presentation.ts` 79, `plugins-page-view.tsx` 671, `plugins-page.ts` 820, `plugins-page.tsx` 47, `presentation.tsx` 168, `preview-identity.tsx` 65, `reasoned-disabled-control.tsx` 24, `recommended-prompts.tsx` 93, `route.tsx` 67, `settings-advanced.tsx` 96, `settings-editor.css` 242, `settings-editor.tsx` 517, `settings-inventory.tsx` 208, `settings-lifecycle.tsx` 136, `settings-read-status.tsx` 72, `settings-retry-error.tsx` 18, `settings-view.tsx` 607, `skill-preview-document.tsx` 19, `skill-preview.css` 6, `skill-preview.tsx` 256, `tool-preview.tsx` 64.

**URL.** Discovery: `category`, `intent`, `capabilities`. Detail: `#tab`, `?action=install`, `?view=settings&from=plugins`, and a one-shot `tryPrompt` that is removed from history after use. Settings: `?tab=advanced`. Older tab and discover links redirect.

**Discovery.** Hub tabs (plugins, skills, workshop, templates), grouped shelves, debounced search, filter menu, cursor load-more, plugin icons.

**Installed.** Inventory with search, enable, disable, uninstall and reload.

**Detail.** Readme, tools with allow or block, skills with preview, connected accounts for tool servers (sign in, sign out), credentials editor (literal, reference or environment value, reveal, stale handling), recommended prompts, and a schema-driven settings editor with groups, search and permissions.

**Install.** Consent dialog (capabilities, grants, provenance, trust, policy warnings), progress display with retry, removal confirmation.

**States.** Blocked reasons are shown separately: disconnected; admin required (different wording for a member and for a browser without scope); `mutationAllowed === false`. A running gateway update pauses installs. Losing read access clears the inventory. Escape closes layers in a fixed order.

**Methods.** `plugins.list` (read), `plugins.inspect` (read), `plugins.catalog.browse` (read), `plugins.catalog.categories` (read), `plugins.catalog.get` (read), `plugins.skills.read` (read), `tools.catalog` (read), `plugins.install` (admin), `plugins.uninstall` (admin), `plugins.reload` (admin), `plugins.setEnabled` (admin), `plugins.credentials.inspect` (admin), `mcp.authLogin` (admin), `mcp.authLogout` (admin), `models.authLogin` (admin), `openclaw.chat` (admin), `config.get` (read), `config.set` (admin), `config.patch` (admin), `sessions.create` (dynamic).

**Events.** `plugins.install.progress`. Refresh follows `snapshot.pluginCapabilities.generation`.

**Rewrite.** `plugins-page.ts` (820), `plugins-consent.ts` (659), `plugin-discovery.ts` (476), `plugins-detail-reads.ts` (237), `plugin-mcp-login.ts` (202).

**Security.** Consent and trust checks, credential values and policy warnings must behave exactly as today. Never put a credential value in a URL, log or toast. Error detail parsers are in the protocol package (`install-policy-warning-error-details`, `capability-consent-error-details`, `clawhub-trust-error-details`).

**Text keys.** `pluginsPage.*`, `pluginConsent.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/config-form-structured-draft.tsx`, `components/config-form.node.collection-map.tsx`, `components/config-form.node.tsx`, `components/confirm-dialog.ts`, `components/markdown-code-blocks.ts`, `components/markdown.ts`, `components/modal-dialog.tsx`, `components/promise-modal-host.ts`, `components/solid/catalog-discovery.tsx`, `components/solid/catalog-page-sentinel.tsx`, `components/solid/dialog-header.tsx`, `components/solid/header-search.tsx`, `components/solid/hub-page-header.tsx`, `components/solid/hub-tabs.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/loading-state.tsx`, `components/solid/menu-heading.tsx`, `components/solid/menu.tsx`, `components/solid/middle-truncated.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/panel-loading-skeleton.tsx`, `components/solid/popover.tsx`, `components/solid/refresh-button.tsx`, `components/solid/registry-category-icon.tsx`, `components/solid/sanitized-html.tsx`, `components/solid/select-picker.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/stroke-icon.tsx`, `components/solid/switch.tsx`, `components/solid/template-category-icon.tsx`, `components/wizard-login-controller.tsx`, `plugins/control-ui-manager.solid.tsx`.

**Tests** (54 files, 17161 lines, including helpers): `activity-icon-loader.browser.test.ts` 124, `catalog-detail.test.tsx` 283, `catalog-filter-menu.test.tsx` 225, `catalog-icon-controller.test.ts` 115, `catalog-results.browser.test.tsx` 751, `catalog-results.test-support.ts` 86, `catalog-results.test.tsx` 947, `catalog-retry.e2e.test.ts` 151, `consent-dialog.test.tsx` 319, `credential-editor.browser.test.tsx` 735, `credential-providers.test.ts` 32, `detail-tabs.test.ts` 18, `discovery-selection.test.ts` 115, `huggingface.e2e.test.ts` 111, `icon-loader.test.ts` 185, `install-policy-warning.test.ts` 59, `install-progress.e2e.test.ts` 413, `plugin-banners.e2e.test.ts` 96, `plugin-deprecated-sdk.e2e.test.ts` 103, `plugin-discovery-controller.test.ts` 683, `plugin-help.test.ts` 120, `plugin-overview.e2e.test.ts` 605, `plugin-removal-confirmation.test.ts` 157, `plugin-skills.e2e.test.ts` 270, `plugins-base-path.e2e.test.ts` 151, `plugins-catalog.e2e.test.ts` 445, `plugins-consent.test.ts` 453, `plugins-customize-sidebar.e2e.test.ts` 390, `plugins-hub-header.test.tsx` 130, `plugins-lifecycle.e2e.test.ts` 712, `plugins-page-model.test.ts` 30, `plugins-page.credentials.test.ts` 63, `plugins-page.generations.test.ts` 579, `plugins-page.icons.test.ts` 530, `plugins-page.lifecycle-test-support.ts` 72, `plugins-page.mcp-auth.test.ts` 234, `plugins-page.persisted-install.test.ts` 260, `plugins-page.test-support.ts` 589, `plugins-page.test.ts` 931, `plugins-runtime.e2e.test.ts` 202, `plugins.e2e.test-support.ts` 724, `plugins.e2e.test.ts` 1016, `recommended-prompts-layout.browser.test.tsx` 131, `recommended-prompts-theme.browser.test.tsx` 122, `recommended-prompts.e2e.test.ts` 982, `route-data.test.ts` 47, `settings-editor.browser.test.tsx` 632, `settings-editor.handlers.test.tsx` 187, `settings-lifecycle.browser.test.tsx` 85, `settings-lifecycle.test.tsx` 364, `settings-model.test.ts` 45, `skill-preview.browser.test.tsx` 66, `skill-preview.test.tsx` 81, `uninstall-catalog-receipt.e2e.test.ts` 205.

## 7. plugin (plugin tab host and Logbook)

**Difficulty L.** Route `/plugin?plugin={pluginId}&id={tabId}`, or the tab's own slug `/{slug}`. Parameters named `p.*` are passed to the plugin without the prefix.

**Source** `pages/plugin/`: 7 files, 1880 lines.

- Import unchanged (`N`): `logbook-types.ts` 63, `plugin-page-lifecycle.ts` 564.
- Rewrite or unblock: `logbook-actions.ts` 80, `logbook-state.ts` 387, `logbook-view.tsx` 482, `plugin-page.tsx` 246, `route.tsx` 58.

**Render modes**, chosen in this order: native contribution, bundled view (Logbook only), remote frame refused, framed page, loading, unavailable. A framed page that needs gateway auth can also be insecure (no secure context), pending or unavailable. A separate message covers custom plugin UI disabled in configuration.

**Frame security**, all in the neutral `plugin-page-lifecycle.ts`. Import it unchanged:

- The frame gets a sandbox value from `resolveEmbedSandbox`.
- A gateway-authenticated frame appears only after the configuration refresh returns a matching grant and a hidden probe frame answers with the right nonce. The probe times out after 5 s and the refresh after 10 s.
- Grants are refreshed at half their lifetime and the frame is rebuilt on expiry.
- A frame may ask to open a session only if source window, origin, message shape, path, grant age and read access all pass.

The Angular host must not add another way to set the frame's `src`, must bind it to the exact descriptor path, and needs an explicit and narrow trusted-URL decision, because Angular sanitises frame URLs.

**Native contributions are a blocker to decide.** A native plugin page renders through the Solid contribution system (`components` slot plus `context.plugins.registrations("pages")`). Existing plugin bundles ship Solid components. Angular can only host them as opaque elements with their own runtime, or drop them. This needs a decision by the owner of the plugin system, not by a page agent.

**Logbook.** Day navigation, today, refresh, capture pause and resume, analyse now; status chips (capturing, paused, disabled, node, pending frames, analysing, capture error, batch error, model missing); expandable timeline cards with a key frame image and distractions; day statistics; standup generation; ask form. Silent refresh every 30 s while visible.

**Methods** (extension logbook). `logbook.status`, `logbook.timeline`, `logbook.frame`, `logbook.standup`, `logbook.ask`, `logbook.capture.set`, `logbook.analyze.now`. In `extensions/logbook/index.ts` timeline is registered as a read method; frame, standup, ask, capture and analyse are registered as write methods.

**Text keys.** `pluginTabs.*`, `logbook.*`, `login.failure.*`.

**Solid shared imports** (besides `lib/reactive/*`): `app/shell-layout-traits-solid.tsx`, `components/markdown.ts`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/loading-state.tsx`, `components/solid/refresh-button.tsx`, `components/solid/sanitized-html.tsx`, `lib/solid-bridge.ts`, `plugins/control-ui-disabled.solid.tsx`, `plugins/control-ui-view.solid.tsx`.

**Tests** (12 files, 2184 lines, including helpers): `logbook-actions.test.tsx` 283, `logbook-keyframe.test.tsx` 142, `logbook-recovery.e2e.test.ts` 160, `logbook-view.browser.test.tsx` 99, `logbook-view.readiness.test.tsx` 113, `logbook-view.test.tsx` 500, `logbook.test-support.ts` 55, `plugin-page.session-navigation.browser.test.tsx` 251, `plugin-page.test-support.tsx` 72, `plugin-page.test.tsx` 430, `session-navigation.test-fixture.html` 11, `tab-slugs.test.ts` 68.

## 8. skills

**Difficulty XL.** Routes `/skills` (discovery) and `/settings/skills` (inventory). Each has detail pages for an installed skill and, under `/skills`, for a registry skill.

**Source** `pages/skills/`: 26 files, 5800 lines.

- Import unchanged (`N`), except `route.ts`, which is blocked by its lazy import of `skills-page.tsx` (AP12 owns it): `library-file-text.ts` 14, `route-location.ts` 44, `route.ts` 77, `skills-page-state.ts` 28, `view-types.ts` 99.
- Rewrite or unblock: `clawhub-skill-page.tsx` 359, `discovery-view.tsx` 590, `library-detail.tsx` 89, `library-dialog-content.tsx` 487, `library-dialog.tsx` 72, `library-state.ts` 694, `library-toolbar.tsx` 174, `library-view.tsx` 238, `mutation-presentation.ts` 125, `skill-detail.tsx` 651, `skill-dialog-boundary.tsx` 55, `skill-markdown.tsx` 25, `skill-page-boundary.tsx` 58, `skill-page-parts.tsx` 114, `skill-page-route.ts` 174, `skill-page-shell.tsx` 87, `skill-status.tsx` 196, `skills-discovery-request.ts` 122, `skills-header.tsx` 36, `skills-page.tsx` 740, `view.tsx` 452.

**URL.** `?agent=` selects the agent. `?clawhub=` is an old link and redirects to the registry skill's path. Build paths with `pathForInstalledSkill`, `pathForClawHubSkill` and `skillPageFromPath`.

**Discovery.** Search, category chips with an installed filter, shelves by category, uncategorised rows, load more, add with progress, security verdict per row. Search and category failures each have their own retry.

**Inventory.** Text filter, status filter with counts (all, ready, needs setup, disabled, missing files), collapsible groups, rows with verdict and owner.

**Installed skill page.** Enable switch; reasons it is not ready; requirements (binary with install action, API key with save and link, environment, configuration, operating system); missing files with "fix in chat"; skill card rendered as Markdown with retry; security check and audit link; package facts. API keys may come from the environment or a secret reference, in which case editing is locked.

**Registry skill page.** Owner, official badge, add, already-installed and unknown-inventory states, skill card, changelog, security, version, licence, platforms.

**Library.** Personal and team skills: views (workspace, mine, team, all), create, edit files (text, binary, executable flag, add, delete with undo), slug, revisions, sharing, and remove and transfer behind confirmation, import from files, a folder or a registry skill. States: read only, sign-in required, conflict, connection changed, bundle too large, uploads disabled, unsaved changes confirmation.

**States.** Disconnected, loading, error with retry, no matches, empty, update requires admin.

**Methods.** `skills.status` (read), `skills.search` (read), `skills.categories` (read), `skills.detail` (read), `skills.skillCard` (read), `skills.securityVerdicts` (read), `skills.update` (admin), `skills.install` (admin), `skills.library.list` (read), `skills.library.read` (read), `skills.library.save` (write), `skills.library.mutate` (write), `skills.library.upload` (write), `skills.library.import` (write), `sessions.create` (dynamic), `chat.send` (write). Transfer is offered only with admin scope; remove and transfer ask for confirmation.

**Events.** `skills.changed`.

**Rewrite.** `lib/skills/index.ts` (the shared skills state, uses Solid), `library-state.ts` (694), `skills-discovery-request.ts`, `skill-page-route.ts`, `mutation-presentation.ts`. `lib/skills-shared.ts`, `lib/skills-grouping.ts` and `lib/skills/status-report.ts` are neutral.

**Limits.** `packages/gateway-protocol/src/skill-library-limits.ts`.

**Text keys.** `skillsPage.*`, `skillLibrary.*`, `skillDiscovery.*`, `skillStatus.*`, `skillGroups.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/confirm-dialog.ts`, `components/markdown-code-blocks.ts`, `components/markdown.ts`, `components/modal-dialog.tsx`, `components/solid/catalog-discovery.tsx`, `components/solid/catalog-page-sentinel.tsx`, `components/solid/checkbox.tsx`, `components/solid/dialog-header.tsx`, `components/solid/floating-header-actions.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/menu.tsx`, `components/solid/middle-truncated.tsx`, `components/solid/refresh-button.tsx`, `components/solid/registry-category-icon.tsx`, `components/solid/sanitized-html.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-select.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/solid/switch.tsx`, `lib/skills/index.ts`, `pages/plugins/catalog-grid.tsx`, `pages/plugins/catalog-skeleton.tsx`, `pages/plugins/detail-loading-hero.tsx`, `pages/plugins/detail-shell.tsx`, `pages/plugins/plugin-card.tsx`, `pages/plugins/plugins-hub-header.tsx`.

**Tests** (13 files, 3635 lines, including helpers): `discovery.test.ts` 526, `library-detail.test.tsx` 69, `library-uploads.test.tsx` 572, `skill-dialog-boundary.test.tsx` 96, `skill-page.browser.test.tsx` 220, `skills-page.mutation.test.tsx` 355, `skills-page.route.test.tsx` 203, `skills-page.test-support.tsx` 178, `skills.test-support.ts` 61, `view.clawhub.browser.test.ts` 262, `view.solid.test-support.tsx` 30, `view.test-support.ts` 134, `view.test.tsx` 929.

## 9. skill-workshop

**Difficulty L.** Route `/skills/workshop`, with `?skill={name}` or `?draft={id}`.

**Source** `pages/skill-workshop/`: 17 files, 3308 lines.

- Import unchanged (`N`): `access.ts` 31, `api.ts` 47, `learning-prompt.ts` 9, `mode.ts` 49, `page-location.ts` 21.
- Rewrite or unblock: `action-presentation.ts` 85, `detail.tsx` 459, `diff.tsx` 144, `draft-detail.tsx` 210, `history.tsx` 229, `learning-control.tsx` 85, `plugin-availability.ts` 141 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `route.ts` 5 (blocked by `app-route-types.tsx`), `skill-workshop-page.tsx` 694, `start-page.tsx` 562, `view-shared.tsx` 252, `view.tsx` 285.

**Features.** Start page with drafts, skills and history views; agent scope; search, active or archived filter and sort (uses, recent, name); an "unused" badge after 30 days; draft review with apply, discard, diff against the live skill, line counts and previous or next in the queue; skill detail with instructions, files and history tabs, version preview, compare, restore and undo; archive and restore; learning mode (off, propose, auto) and a one-time "learn from past conversations" session.

**Plugin state.** The page depends on the `skill-workshop` plugin: checking, off (enable), enabling, missing, failed, reload needed, check failed, plugins disabled globally, needs admin. After enabling, it waits up to 15 s for the method to appear before asking for a reload.

**States.** Loading, load error with retry, empty (per view), missing skill or draft, no differences, diff too large.

**Methods.** The `skills.workshop.*` methods belong to `extensions/skill-workshop/src/gateway-methods.ts`. `skills.workshop.list` (read), `skills.workshop.changes` (read), `skills.workshop.read` (read), `skills.workshop.archive` (admin), `skills.workshop.restore` (admin), `skills.workshop.applyDraft` (admin), `skills.workshop.discardDraft` (admin), `plugins.list` (read), `plugins.setEnabled` (admin), `config.patch` (admin), `sessions.create` (dynamic).

**Rewrite.** `skill-workshop-page.tsx` holds a class with the page state; `action-presentation.ts` uses Solid actions.

**Text keys.** `skillWorkshop.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/agent-scope-control.tsx`, `components/solid/catalog-discovery.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/markdown-html.tsx`, `components/solid/popover.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `pages/plugins/detail-shell.tsx`, `pages/plugins/plugins-hub-header.tsx`.

**Tests** (6 files, 1668 lines, including helpers): `apply-navigation.browser.test.tsx` 101, `learning-session.test.tsx` 120, `live-files.browser.test.tsx` 194, `skill-workshop-layout.browser.test.tsx` 214, `skill-workshop-page.test-support.ts` 105, `skill-workshop-page.test.tsx` 934.

## 10. custodian

**Difficulty XL.** Route `/custodian`, with `?intent=new-agent` or `?onboarding=1` (also `true`, `yes`, `on`). The conversation surface is also used in a side panel, so build it as a component that does not depend on the page.

**Source** `pages/custodian/`: 24 files, 3949 lines.

- Import unchanged (`N`), except `custodian-auto-setup.ts` and `custodian-session-store.ts`, which are blocked by a lazy import until `components/native-link-menu.runtime.ts` has a substitute: `custodian-alert-store.ts` 59, `custodian-auto-setup.ts` 270, `custodian-input-drafts.ts` 48, `custodian-navigation.ts` 87, `custodian-session-identity.ts` 27, `custodian-session-owner.ts` 17, `custodian-session-store.ts` 772, `custodian-session-variant.ts` 1, `custodian-wizard-step.ts` 51, `event-nudge.ts` 209, `plugin-help-state.ts` 76, `plugin-help-value.ts` 43, `plugin-help.ts` 147, `session-lifecycle.ts` 62, `structured-question.ts` 41, `transcript.ts` 293.
- Rewrite or unblock: `custodian-actions.ts` 122, `custodian-alert-card.tsx` 77, `custodian-history.tsx` 129, `custodian-nudge.tsx` 97, `custodian-page.tsx` 388, `custodian-setup-card.tsx` 262, `custodian-surface.tsx` 645, `route.tsx` 26.

**Conversation.** Variants: caretaker, new agent, onboarding. Transcript with earlier history, thinking indicator, structured question cards, wizard steps with cancel, sensitive input (masked field, masked transcript text), plugin help introduction with suggested questions, retry, reconnecting notice when a turn's outcome is unknown.

**Setup card** (onboarding). Automatic model setup: connecting, verifying, using, needs sign-in, failed attempts, alternatives, unavailable, separate sign-in, native application actions, dismiss.

**Page extras.** Change history panel (`openclaw.changes.list`, cursor load-more, invalid and opaque edits), alert card with facts and an action, event nudges (configuration reload, channel auth, disconnected, degraded), channel onboarding nudge, exit setup.

**Handoffs.** A reply can hand off to an agent's chat, the first-run welcome chat, model setup, or model accounts. See `custodian-navigation.ts`.

**Timing.** Chat requests time out after 190 s and transcript reads after 15 s. The automatic setup request has no timeout.

**Methods.** `openclaw.chat` (admin), `openclaw.chat.history` (admin), `openclaw.changes.list` (admin), `openclaw.setup.auto` (admin), `openclaw.setup.activate` (admin), `openclaw.setup.auth.start` (admin), `update.run` (admin), `health` (read).

**Events.** `health`, `tick`.

**Reuse.** The hardest logic, `custodian-session-store.ts` (772 lines), `custodian-auto-setup.ts` and `transcript.ts`, has no Solid of its own. The first two need the `native-link-menu.runtime.ts` substitute before they can be imported. Adapt their change callbacks to signals; do not rewrite them. `custodianSessionStore` and `custodianAlertStore` are module singletons, so tests must reset them.

**Security.** Text typed in sensitive mode must not reach the transcript, drafts, logs or URLs.

**Text keys.** `custodian.*`, `modelSetup.*`, `optionCard.*`.

**Solid shared imports** (besides `lib/reactive/*`): `app/shell-layout-owner.ts`, `app/update-confirmation.ts`, `components/markdown-blocks-owner.ts`, `components/markdown-code-blocks.ts`, `components/markdown-tables.ts`, `components/openclaw-mascot.tsx`, `components/option-card.tsx`, `components/sidebar-attention.tsx`, `components/solid/icon.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/panel-refresh-status.tsx`, `components/solid/settings-ui.tsx`, `components/wizard-step-controls.tsx`, `lib/solid-bridge.ts`, `pages/chat/components/chat-composer-dom.ts`, `pages/chat/components/chat-divider.tsx`, `pages/chat/components/chat-message-group-view.tsx`.

**Tests** (17 files, 4425 lines, including helpers): `custodian-actions.test.ts` 49, `custodian-alert-card.test.ts` 76, `custodian-alert-store.test.ts` 74, `custodian-auto-setup.test.ts` 425, `custodian-history.test.ts` 138, `custodian-page-agent-create.test.ts` 111, `custodian-page.nudges.test.ts` 429, `custodian-page.receipts.test.ts` 100, `custodian-page.test-harness.ts` 288, `custodian-page.test.ts` 1059, `custodian-plugin-help.test.ts` 171, `custodian-session-store.test.ts` 816, `custodian-surface.receipts.test.tsx` 217, `custodian-transcript-status.test.ts` 258, `custodian-wizard-step.test.ts` 59, `route.test.ts` 86, `structured-question.test.ts` 69.

## 11. memory-import

**Difficulty M.** Route `/memory-import`, alias `/settings/memory-import`, with `?agent=`.

**Source** `pages/memory-import/`: 9 files, 1813 lines.

- Import unchanged (`N`): `destination.ts` 36, `memory-import-state.ts` 35, `view-types.ts` 70.
- Rewrite or unblock: `backfill-notices.tsx` 16, `collection-reader-history.ts` 63, `import-file-label.tsx` 19, `memory-import-page.tsx` 811, `route.ts` 5 (blocked by `app-route-types.tsx`), `view.tsx` 758.

**Import.** Choose an agent; toggle "replace existing"; a section per provider with source, destination and collections; per-collection selection and an expandable file list (ready, existing, conflict reason); confirmation; result with counts, issues and report location.

**Session backfill.** Date range, preview (candidates per day with samples), apply, progress, roll back with confirmation.

**Rules.** Admin only. Backfill is shown as unavailable when its method is not advertised. The import carries an idempotency key and the plan fingerprint, and an attempted import survives a reconnect so the same key is reused. Changing a date clears backfill results. An explicit but unknown `?agent=` selects nothing rather than falling back.

**States.** No permission, loading, load error, provider error, provider not found, nothing to import, importing, import incomplete.

**Methods.** `migrations.memory.plan` (admin), `migrations.memory.apply` (admin), and `memory.sessionBackfill.preview.markdown`, `memory.sessionBackfill.apply.markdown`, `memory.sessionBackfill.rollback.markdown` (extension memory-core, `session-backfill-gateway.ts`; preview is registered as read, apply and rollback as admin, but the UI gates the whole page on admin).

**Rewrite.** `memory-import-page.tsx` (811) mixes state and view. `collection-reader-history.ts` keeps open and scroll state per history entry and is optional behaviour.

**Text keys.** `memoryImport.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/agent-select-registration.ts`, `components/modal-dialog.tsx`, `components/solid/checkbox.tsx`, `components/solid/dialog-header.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/refresh-button.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`.

**Tests** (2 files, 1442 lines, including helpers): `memory-import-page.test.tsx` 1063, `view.test.tsx` 379.

## 12. channels

**Difficulty XL.** Route `/settings/channels`, alias `/channels`, with `?channel=` to open a detail.

**Source** `pages/channels/`: 19 files, 4653 lines.

- Import unchanged (`N`): `channel-config-draft.ts` 302, `channel-link.ts` 19, `detail-presentation.ts` 22, `hub-meta.ts` 3, `view.types.ts` 82, `wizard-runner.ts` 253.
- Rewrite or unblock: `channel-config-navigation.ts` 42 (blocked by `components/confirm-dialog.ts>components/confirm-dialog-loading.tsx`), `channel-settings-presentation.tsx` 499, `channels-page.tsx` 761, `pairing-link.ts` 64 (blocked by `lib/reactive/projection.ts`), `plugin-presentation-loader.ts` 143, `route.ts` 23 (blocked by `app-route-types.tsx`), `view.config.tsx` 270, `view.detail.tsx` 365, `view.pairing.tsx` 433, `view.shared.tsx` 206, `view.tsx` 665, `whatsapp-setup.tsx` 334, `wizard-setup.ts` 167.

**Hub.** Connected channels with health, last activity and issues; available channels with set up; browse all; stale, partial and refreshing notices; pairing queue.

**Detail dialog.** Health, probe, problem, accounts, facts, pairing accounts, configuration, docs link, run setup. Bundled channels take extra facts from `extensions/*/control-ui.channel-detail.json` through `import.meta.glob`, which the Angular build does not provide; generate a static module instead.

**Configuration.** Schema form with advanced toggle, save, discard, unsaved badge, save error, interrupted save, and a conflict choice between reload and overwrite. Leaving with unsaved edits offers save, discard or keep editing. Stored secrets are kept as redacted sentinels; `channel-config-draft.ts` prevents overwriting them.

**Pairing.** Filter by channel and account, sender details, approve or dismiss, notify requester, make command owner, link to a person. Polls every 30 s while visible.

**Setup wizard.** Steps with external links, restart-safe cancel, 120 s step timeout, session-expired state. It is blocked while configuration edits are unsaved.

**WhatsApp.** QR code, waiting, expired, ended, new code, connected, first message with allow, open chat. Polls every 2 s for the first message.

**Plugin-provided settings.** `channel-settings-presentation.tsx` mounts plugin UI through `plugins/control-ui-settings-components.solid.tsx`. This has the same open question as native plugin pages in section 7. Its path and method allow-list checks are security relevant.

**Methods.** `channels.status` (read), `channels.pairing.list` (pairing), `channels.pairing.approve` (dynamic), `channels.pairing.dismiss` (pairing), `channels.logout` (admin), `channels.start` (admin), `channels.stop` (admin), `web.login.start` (admin), `web.login.wait` (admin), `wizard.start` (admin), `wizard.next` (admin), `wizard.cancel` (admin), `plugins.list` (read), `config.get` (read), `config.schema` (read), `config.patch` (admin), `users.list` (read).

**Reuse.** `lib/channels/index.ts` (shared channel state), `channel-config-draft.ts` and `wizard-runner.ts` are neutral.

**Text keys.** `channels.*`, `common.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/config-form.node.tsx`, `components/config-form.render.tsx`, `components/confirm-dialog.ts`, `components/modal-dialog.tsx`, `components/openclaw-mascot.tsx`, `components/select-picker.ts`, `components/solid/channel-icon.tsx`, `components/solid/channel-picker.tsx`, `components/solid/checkbox.tsx`, `components/solid/dialog-header.tsx`, `components/solid/icon-button.tsx`, `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/loading-state.tsx`, `components/solid/refresh-button.tsx`, `components/solid/settings-disclosure.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`, `components/wizard-step-controls.tsx`, `plugins/control-ui-settings-components.solid.tsx`.

**Tests** (20 files, 4421 lines, including helpers): `channel-config-draft.test.ts` 294, `channel-settings-presentation.transport.node.test.tsx` 268, `channels-page.save.test.ts` 332, `channels-page.test-support.ts` 98, `detail-presentation.node.test.ts` 80, `pairing.test-support.ts` 39, `plugin-presentation-loader.test.ts` 147, `route.test.ts` 45, `view.detail.browser.test.tsx` 160, `view.pairing.test.tsx` 353, `view.status-async.test.tsx` 284, `view.test-support.ts` 158, `view.test.tsx` 885, `wizard-controller.cancel.test.ts` 86, `wizard-controller.test-support.ts` 28, `wizard-controller.test.ts` 410, `wizard-host.test.ts` 101, `wizard-view.busy.test.tsx` 147, `wizard-view.test-support.ts` 135, `wizard-view.test.tsx` 371.

## 13. roles

**Difficulty L.** Route `/settings/roles`, with `?role={name}`.

**Source** `pages/roles/`: 11 files, 2705 lines.

- Import unchanged (`N`): `role-catalog.ts` 350.
- Rewrite or unblock: `role-dialogs.tsx` 870, `role-editor.tsx` 652, `role-list.tsx` 144, `role-make-permanent-modal.tsx` 29, `role-person.tsx` 91, `role-summary.tsx` 133, `roles-page.tsx` 125, `roles-writer.ts` 99 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `route.tsx` 19, `use-roles.ts` 193.

**List.** Default role, GitHub mapping count, badges, people count, unsaved marker, create.

**Editor.** Summary, people, access to others' sessions, sandbox, agents, invited access, permission and tools, scopes, delete. A persistent bar appears while there are unsaved changes; a role changed elsewhere raises a conflict.

**Dialogs.** Create from preset (guest, operator, admin, blank), duplicate and optionally move people, assign, delete with move and warnings, enable default role, make permanent (also used outside this page).

**States.** Admin only, loading, load failed with retry, people failed with retry, missing role, empty.

**Methods.** `config.get` (read), `config.patch` (admin), `users.list` (read), `users.setRole` (admin).

**Text keys.** `rolesPage.*`, `rolesOptions.*`, `rolesTools.*`, `rolesScopes.*`.

**Solid shared imports** (besides `lib/reactive/*`): `app/shell-layout-traits-solid.tsx`, `components/modal-dialog.tsx`, `components/solid/checkbox.tsx`, `components/solid/dialog-header.tsx`, `components/solid/icon.tsx`, `components/solid/identity-avatar-image.tsx`, `components/solid/identity-avatar-view.ts`, `components/solid/inline-alert.tsx`, `components/solid/settings-select.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`.

**Tests** (3 files, 515 lines, including helpers): `role-catalog.test.ts` 278, `role-editor.test.tsx` 141, `role-make-permanent-dialog.test.tsx` 96.

## 14. access

**Difficulty XL**, mainly for security. Route `/access`, with `?member=`, `?device=`, `?request=member:{id}` or `?request=node:{id}`. The retired plugin URL `/plugin?plugin=openclaw-id-access&id=access&p.*` must keep redirecting.

**Source** `pages/access/`: 31 files, 5369 lines.

- Import unchanged (`N`): `access-host.ts` 149, `access-location.ts` 52, `code-mode-switch.ts` 46, `invites.ts` 150, `node-commands.ts` 20, `nodes.ts` 106, `owner-signing.ts` 42, `people-error.ts` 120, `people-refresh.ts` 97, `types.ts` 169.
- Rewrite or unblock: `access-page.css` 901, `access-page.tsx` 13, `access-text.ts` 8 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `code-mode-role-notice.tsx` 160, `invite-form.tsx` 262, `member-devices.tsx` 156, `membership-panel.tsx` 680, `node-dialog.tsx` 304, `node-section.tsx` 237, `people-avatar.tsx` 30, `people-format.ts` 145 (blocked by `lib/reactive/i18n.ts>lib/reactive/projection.ts`), `people-motion.ts` 178, `people-operation-error.tsx` 22, `people-page.tsx` 539, `people-roles.ts` 88 (blocked by `pages/access/access-text.ts>lib/reactive/i18n.ts>lib/reactive/projection.ts`), `people-sections.tsx` 439, `recovery-uses.tsx` 70, `role-picker.tsx` 29, `route.tsx` 24, `sandbox-role-notice.tsx` 74, `sandbox-setup.ts` 59 (blocked by `pages/access/people-format.ts>lib/reactive/i18n.ts>lib/reactive/projection.ts`).

**Two flows.** Owner-signed changes need the owner's local device key. The membership flow uses the server's membership method. `access-page` picks one through `usesMembership`.

**Features.** Invite form (email, role, existing profile, admin confirmation, copy link); pending requests with key fingerprint; members with devices and removal; recovery kit; node invites with a countdown, install commands and a verification code to compare, then approve or deny; sandbox and code-mode notices, including asking an agent to set up the sandbox.

**States.** ID off, not linked, not the owner, member role, read error with retry.

**Methods.** `openclawId.status` (read), `openclawId.people` (admin), `openclawId.authority` (admin), `openclawId.enrollment.approve` and `openclawId.membership` (both `operator.sessions.read`), `config.patch` (admin), `chat.send` (write).

**Events.** `openclawId.people.changed`, which is not in `GATEWAY_EVENTS`. Refreshes are debounced by 250 ms.

**Rules for the port.** Import signing, invite and fingerprint code unchanged. Keep every confirmation. Do not shorten a fingerprint or verification code. Many strings are hardcoded English in the source; keep the same words and list them for later translation.

**Text keys.** `openclawId.*`, plus `roleText` from the neutral modules.

**Solid shared imports** (besides `lib/reactive/*`): `components/approval-agent.tsx`, `components/modal-dialog.tsx`, `components/solid/select-picker.tsx`.

**Tests** (17 files, 3016 lines, including helpers): `access-host.test.ts` 27, `code-mode-role-notice.test.tsx` 210, `membership-panel.test.tsx` 385, `node-commands.test.ts` 39, `node-dialog.test.tsx` 192, `nodes.test.ts` 124, `owner-devices.test.tsx` 139, `owner-signing.test.ts` 101, `people-error.test.ts` 145, `people-format.test.ts` 109, `people-page.recovery.test.tsx` 138, `people-page.test-support.tsx` 151, `people-page.test.tsx` 959, `people-roles.test.ts` 57, `role-picker.test-support.tsx` 31, `sandbox-role-notice.test.tsx` 146, `sandbox-setup.test.ts` 63.

## 15. approvals, approval and question

### 15.1 approvals

**Difficulty M.** Route `/settings/approvals`.

**Source** `pages/approvals/`: 5 files, 779 lines.

- Import unchanged (`N`): none.
- Rewrite or unblock: `approval-error-notice.tsx` 37, `approval-history-row.tsx` 149, `approvals-page.tsx` 532, `route.ts` 5 (blocked by `app-route-types.tsx`), `standing-grant-row.tsx` 56.

Standing grants with revoke and an error per row; approval history in pages of 50 with load more and expandable rows; automatic refresh on resolved events. States: offline, missing approvals scope, loading, error with retry, empty.

**Methods.** `approval.history` (approvals), `exec.approval.grants.list` (approvals), `exec.approval.grants.revoke` (approvals). **Events.** `exec.approval.resolved`, `plugin.approval.resolved`, `openclaw.approval.resolved`. **Text keys.** `approvalHistory.*`, `standingGrants.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/solid/icon.tsx`, `components/solid/inline-alert.tsx`, `components/solid/settings-ui.tsx`, `components/solid/settings-workspace.tsx`.

**Tests** (1 files, 593 lines, including helpers): `approvals-page.test.tsx` 593.

### 15.2 approval

**Difficulty L.** Document route `/approve/{id}`. Today a custom element `openclaw-approval-page` with attribute `approval-id`.

**Source** `pages/approval/`: 2 files, 1155 lines.

- Import unchanged (`N`): none.
- Rewrite or unblock: `approval-page.tsx` 742, `approval-presentation.tsx` 413.

States: loading, missing scope, unavailable, connection problem, pending, and terminal (decided here, decided elsewhere, expired). Polls every 2 s, never below 250 ms, stops at the deadline and only while visible. Moves focus to the heading and sets the document title.

**Security.** For a system-agent approval, Allow stays disabled until its evidence has loaded. The command text is sanitised by `src/infra/exec-approval-text-sanitize.ts`. Keep both.

**Methods.** `approval.get` (approvals), `approval.resolve` (approvals), `openclaw.approval.list` (approvals). **Text keys.** `approvalPage.*`, `execApproval.*`.

**Solid shared imports** (besides `lib/reactive/*`): `components/solid/gateway-connection-view.tsx`, `lib/solid-bridge.ts`.

**Tests** (3 files, 1321 lines, including helpers): `approval-page.test.ts` 1155, `approval-presentation.browser.test.tsx` 88, `approval-session-grant-labels.test.tsx` 78.

### 15.3 question

**Difficulty M.** Document route `/ask/{id}`. Today a custom element `openclaw-question-page` with attribute `question-id`.

**Source** `pages/question/`: 1 files, 406 lines.

- Import unchanged (`N`): none.
- Rewrite or unblock: `question-page.tsx` 406.

States: loading, connection problem, load error with retry, unavailable, pending, answered, cancelled, expired. Has a link back to the session. Needs the structured question card shared with chat.

**Methods.** `question.get` (questions), `question.list` (questions), `question.resolve` (questions). **Events.** `question.requested`, `question.resolved`. **Text keys.** `chat.questions.*`.

**Solid shared imports** (besides `lib/reactive/*`): `lib/solid-bridge.ts`, `pages/chat/components/chat-question-card-view.tsx`, `pages/chat/components/chat-question-card.ts`, `pages/chat/components/chat-question-summary.tsx`.

**Tests** (1 files, 223 lines, including helpers): `question-page.test.ts` 223.

## 16. Open decisions

1. Native plugin pages and plugin-provided channel settings are Solid components today (sections 7 and 12). Host as opaque elements, define a new contract, or drop?
2. Settled: `lib/reactive/projection.ts` has an Angular substitute (section 2.1).
3. A generated replacement for `import.meta.glob` (section 12).
4. Which Carbon components serve the needs in section 2.6. Waits for the Carbon MCP.

## 17. What was not read

Do not treat silence in this spec as evidence that something does not exist.

- **Test bodies.** Only names and line counts were collected. No test was run.
- **CSS.** No stylesheet was read, including `access-page.css` (901 lines) and the shared page styles.
- **Most `.tsx` views** in agents, agents-home, plugins, plugin, skills, skill-workshop, custodian, memory-import and channels: only lines with requests, conditions, labels and handlers were read. Layout, focus handling and animation details are therefore incomplete.
- **Stores read only in outline:** `custodian-session-store.ts`, `custodian-auto-setup.ts`, `transcript.ts`, `event-nudge.ts`, `library-state.ts`, `logbook-state.ts`, `channel-config-draft.ts`, `wizard-runner.ts`, `memory-import-page.tsx`, `channels-page.tsx`, `skills-page.tsx`, `skill-workshop-page.tsx`.
- **plugins:** activity icon loader, theme artwork, tool and server previews, preview identity, SVG rasteriser, credential provider picker, reasoned disabled control.
- **agents:** `avatar-image.ts`. **agents-home:** template artwork, `template-automation-*`, `template-plugin-*`. **templates:** creator internals beyond an outline.
- **roles:** `role-person.tsx`, `role-make-permanent-modal.tsx`. **access:** member device internals, motion helpers, `owner-signing.ts`, `people-roles.ts`, `people-format.ts`, `sandbox-setup.ts`.
- **Shared components and libraries:** identified by import only. Their source was not read, apart from the gateway, permission and routing modules named in section 2.
- **Server handlers:** only method names and scopes were checked.

## 18. Work units

Targets are under `ui-angular/src/app`. No two units share a folder. A unit writes only in its own folder. Requests for shared changes go to the owner of the dependency.

Routes: each page unit exports a `routes` constant from its folder. The owner of `app.routes.ts` wires them, so page agents do not edit a common file.

Assembly: where a page is split, the shell or state unit comes first and publishes its state contract and named outlets with placeholders. Later units export a component that takes that contract. The shell's owner then replaces the placeholders in a short follow-up, so the shell never depends on its children.

### Prerequisites (not owned by this spec)

These are named so that dependencies are explicit. `config-models.md`, written in parallel, already plans some of them; its unit and folder win. Units `U02` to `U06` below are from that file as of this writing.

| ID | Need | Suggested folder |
| --- | --- | --- |
| F1 | Application context, gateway binding as signals, permissions, visible polling, i18n shim | `core/` |
| F2 | Settings scaffold, alerts, dialogs, menus, form controls, toast | `shared/settings-kit` (U02), `shared/dialogs` (U03); the rest `shared/ui/` |
| F3 | Markdown view, file preview, text diff | `shared/content/` |
| F4 | Schema-driven configuration form | `shared/config-form` (U04) |
| F5 | Catalogue parts | no folder of its own: page sentinel, category and plugin icons in `shared/cards` (S18), search field in `shared/settings-kit` (S10), grid and results in `pages/plugins/discovery` (AP34) |
| F6 | Identity avatar and emoji picker | `shared/identity/` |
| F7 | Wizard step controls | `shared/step-dialog` (U05) |
| F8 | Chat message group and structured question card | owned by the chat spec |
| F9 | Plugin contribution host (blocked by decision 1) | `shared/plugin-host/`, unit X-PLUGIN in `INDEX.md` |

`config-models.md` also plans `shared/credential-editor` (U06), a provider key editor used by search and plugins. AP35 must reuse it and build only the plugin parts around it. `ops.md` names the plugin page host as a need of its workboard (S11); AP31 provides that.

### Ordered units

| Order | Unit | Target folder | Main sources | Depends on | Size |
| --- | --- | --- | --- | --- | --- |
| AP01 | Approval history and standing grants | `pages/approvals/` | `pages/approvals/*` | F1, F2 only | M |
| AP02 | Approval document page | `pages/approval/` | `pages/approval/*` | F1, F2 only | L |
| AP03 | Question document page | `pages/question/` | `pages/question/*` | F8 | M |
| AP04 | Memory import and session backfill | `pages/memory-import/` | `pages/memory-import/*` | F1, F2 only | M |
| AP05 | Agents shell: route, agent choice, menu, page state | `pages/agents/shell/` | `agents-page*`, `view.tsx`, `route*.ts`, `selection-drafts.ts`, `agent-config-actions.ts`, `lib/agents/delete-agent.ts` | F1, F2 only | L |
| AP06 | Agent overview: identity, avatar, model settings | `pages/agents/overview/` | `panels-overview.tsx`, `avatar-picker.tsx`, `agent-identity-editor.ts`, `identity-actions.ts`, `agent-model-*` | AP05, F6 | L |
| AP07 | Plugins state, inventory and hub header | `pages/plugins/state/` | `plugins-page.ts`, `plugins-inventory-read.ts`, `plugins-page-model.ts`, `plugins-hub.ts`, `route-data.ts` | F5 | L |
| AP08 | Agent files | `pages/agents/files/` | `files.ts`, `panels-files.tsx`, `agent-file-preview.tsx` | AP05, F3 | M |
| AP09 | Agent tools and access diagnostics | `pages/agents/tools/` | `tools.ts`, `panels-tools-skills.tsx`, `tools-preview.tsx`, `tool-access-diagnostics.tsx` | AP05 | L |
| AP10 | Agent skills, channels and cron panels | `pages/agents/status-panels/` | `skills.ts`, `panels-skills.tsx`, `panels-status-files.tsx`, `panel-cron.tsx`, `agent-cron-presenter.ts` | AP05 | M |
| AP11 | Agent memory panel | `pages/agents/memory/` | `agents/memory/*` | AP05, F3 | M |
| AP12 | Skills shell: shared skills state, routes, actions | `pages/skills/state/` | `skills-page.tsx`, `skill-page-route.ts`, `skills-page-state.ts`, `mutation-presentation.ts`, `lib/skills/index.ts` | F1, F2 only | L |
| AP13 | Skills inventory and installed skill page | `pages/skills/installed/` | `view.tsx`, `skill-detail.tsx`, `skill-status.tsx`, `skill-page-parts.tsx` | AP12, F3 | L |
| AP14 | Skills discovery and registry skill page | `pages/skills/discovery/` | `discovery-view.tsx`, `skills-discovery-request.ts`, `clawhub-skill-page.tsx` | AP12, AP13 (status parts), F3, F5 | M |
| AP15 | Skills library | `pages/skills/library/` | `library-*` | AP12, F3 | L |
| AP16 | Skill workshop | `pages/skill-workshop/` | `pages/skill-workshop/*` | F3 | L |
| AP17 | Roles | `pages/roles/` | `pages/roles/*` | F6 | L |
| AP18 | Access state and owner-signed members flow | `pages/access/people/` | `access-page`, `access-host.ts`, `access-location.ts`, `invites.ts`, `owner-signing.ts`, `people-*` | F6 | L |
| AP19 | Access membership flow | `pages/access/membership/` | the membership panel and its parts in `pages/access/` | AP18 | M |
| AP20 | Access nodes, sandbox and code-mode notices | `pages/access/nodes/` | `nodes.ts`, `node-commands.ts`, `sandbox-setup.ts`, `code-mode-switch.ts` and their views | AP18 | M |
| AP21 | Template catalogue, detail and preview | `pages/templates/catalog/` | `agents-home/templates-catalog-*`, preview and artwork files, `templates/page.tsx`, `availability.ts` | F3, F5, F6 | L |
| AP22 | Template add and archive import | `pages/templates/import/` | `agents-home/templates-add-*`, `template-import-*` | AP21 | L |
| AP23 | Template creator review, sign-in and publish | `pages/templates/creator/` | `templates/creator-*`, `draft-navigation.ts`, `template-package-preview.ts` | AP21, F8 (inline variant) | L |
| AP24 | Conversation surface and session adapter | `pages/custodian/surface/` | `custodian-surface.tsx`, `custodian-actions.ts`, adapters for the neutral stores | F7, F8 | L |
| AP25 | Channels state, hub and detail | `pages/channels/hub/` | `channels-page.tsx`, `view.tsx`, `view.detail.tsx`, `view.shared.tsx`, `plugin-presentation-loader.ts` | F1, F2 only | L |
| AP26 | Custodian page: setup card, history, alerts, nudges | `pages/custodian/page/` | `custodian-page.tsx`, `custodian-setup-card.tsx`, `custodian-history.tsx`, `custodian-nudge.tsx`, `custodian-alert-card.tsx` | AP24, F7 | L |
| AP27 | Channel pairing | `pages/channels/pairing/` | `view.pairing.tsx`, `pairing-link.ts` | AP25 | M |
| AP28 | Logbook | `pages/plugin/logbook/` | `logbook-*` | F1, F2 only | M |
| AP29 | Channel setup wizard and WhatsApp | `pages/channels/setup/` | `wizard-setup.ts`, `whatsapp-setup.tsx`, wizard dialog in `view.tsx` | AP25, AP27, F7 | L |
| AP30 | Channel configuration editor | `pages/channels/config/` | `view.config.tsx`, `channel-config-navigation.ts`, `channel-config-draft.ts` adapter | AP25, F4 | M |
| AP31 | Plugin tab host: framed pages | `pages/plugin/host/` | `route.tsx`, `plugin-page.tsx`, adapter for `plugin-page-lifecycle.ts` | AP28 | L |
| AP32 | Plugin-provided pages and channel settings | `pages/plugin/contributions/` | `channel-settings-presentation.tsx`, native mode of `plugin-page.tsx` | AP30, AP31, F9, decision 1 | L |
| AP33 | Plugin install, consent and removal | `pages/plugins/lifecycle/` | `plugins-consent.ts`, `install-progress.ts`, `plugin-removal*`, their views | AP07 | L |
| AP34 | Plugin discovery | `pages/plugins/discovery/` | `plugin-discovery.ts`, `discovery-selection.ts`, catalogue views and icons | AP07, AP33, F5 | L |
| AP35 | Plugin account sign-in | `pages/plugins/credentials/` | `plugin-mcp-login.ts`, on top of the editor from U06 | AP07, F7, U06 | S |
| AP36 | Plugin detail, previews and prompts | `pages/plugins/detail/` | `plugins-detail-reads.ts`, `detail-tabs.ts`, `catalog-detail.tsx`, `plugin-help.ts`, `recommended-prompts.tsx`, `skill-preview.tsx` | AP07, AP33, AP35, F3 | L |
| AP37 | Plugin settings editor | `pages/plugins/settings/` | `settings-editor.tsx`, `settings-advanced.tsx`, `settings-model.ts` | AP07, AP33, AP35, F4 | M |

### Who rewrites which file

The table above lists main sources. This one is complete: every page file that is not `N` has exactly one owner. A unit may read any file. It imports `N` files unchanged. `route.ts` files become route definitions; CSS files are reference only.

| Unit | Lines to rewrite | Files under `pages/` |
| --- | --- | --- |
| AP01 | 779 | `approvals/`: `approval-error-notice.tsx`, `approval-history-row.tsx`, `approvals-page.tsx`, `route.ts`, `standing-grant-row.tsx` |
| AP02 | 1155 | `approval/`: `approval-page.tsx`, `approval-presentation.tsx` |
| AP03 | 406 | `question/`: `question-page.tsx` |
| AP04 | 1672 | `memory-import/`: `backfill-notices.tsx`, `collection-reader-history.ts`, `import-file-label.tsx`, `memory-import-page.tsx`, `route.ts`, `view.tsx` |
| AP05 | 1493 | `agents/`: `agents-page-menu.tsx`, `agents-page-state.ts`, `agents-page.tsx`, `panel-ui.tsx`, `read-status.tsx`, `route.ts`, `view.tsx` |
| AP06 | 1454 | `agents/`: `agent-identity-editor.ts`, `agent-model-settings.tsx`, `avatar-picker.css`, `avatar-picker.tsx`, `panels-overview.tsx` |
| AP07 | 2644 | `plugins/`: `custom-elements.ts`, `plugin-row-message.tsx`, `plugins-hub-header.tsx`, `plugins-page-view.tsx`, `plugins-page.ts`, `plugins-page.tsx`, `reasoned-disabled-control.tsx`, `route.tsx`, `settings-inventory.tsx`, `settings-view.tsx` |
| AP08 | 806 | `agents/`: `agent-file-preview.tsx`, `panels-files.tsx` |
| AP09 | 1430 | `agents/`: `panels-tools-skills.tsx`, `tool-access-diagnostics.tsx`, `tools-preview.tsx`, `tools.ts` |
| AP10 | 869 | `agents/`: `panel-cron.tsx`, `panels-skills.tsx`, `panels-status-files.tsx` |
| AP11 | 1205 | `agents/`: `memory/memory-panel-state.ts`, `memory/memory-panel-view.tsx`, `memory/memory-panel.tsx`, `memory/view-shared.tsx`, `memory/view-wiki.tsx`, `memory/view.tsx` |
| AP12 | 1188 | `skills/`: `mutation-presentation.ts`, `skill-dialog-boundary.tsx`, `skill-page-boundary.tsx`, `skill-page-route.ts`, `skills-header.tsx`, `skills-page.tsx` |
| AP13 | 1525 | `skills/`: `skill-detail.tsx`, `skill-markdown.tsx`, `skill-page-parts.tsx`, `skill-page-shell.tsx`, `skill-status.tsx`, `view.tsx` |
| AP14 | 1071 | `skills/`: `clawhub-skill-page.tsx`, `discovery-view.tsx`, `skills-discovery-request.ts` |
| AP15 | 1754 | `skills/`: `library-detail.tsx`, `library-dialog-content.tsx`, `library-dialog.tsx`, `library-state.ts`, `library-toolbar.tsx`, `library-view.tsx` |
| AP16 | 3151 | `skill-workshop/`: `action-presentation.ts`, `detail.tsx`, `diff.tsx`, `draft-detail.tsx`, `history.tsx`, `learning-control.tsx`, `plugin-availability.ts`, `route.ts`, `skill-workshop-page.tsx`, `start-page.tsx`, `view-shared.tsx`, `view.tsx` |
| AP17 | 2355 | `roles/`: `role-dialogs.tsx`, `role-editor.tsx`, `role-list.tsx`, `role-make-permanent-modal.tsx`, `role-person.tsx`, `role-summary.tsx`, `roles-page.tsx`, `roles-writer.ts`, `route.tsx`, `use-roles.ts` |
| AP18 | 2904 | `access/`: `access-page.css`, `access-page.tsx`, `access-text.ts`, `invite-form.tsx`, `member-devices.tsx`, `people-avatar.tsx`, `people-format.ts`, `people-motion.ts`, `people-operation-error.tsx`, `people-page.tsx`, `people-roles.ts`, `people-sections.tsx`, `recovery-uses.tsx`, `role-picker.tsx`, `route.tsx` |
| AP19 | 680 | `access/`: `membership-panel.tsx` |
| AP20 | 834 | `access/`: `code-mode-role-notice.tsx`, `node-dialog.tsx`, `node-section.tsx`, `sandbox-role-notice.tsx`, `sandbox-setup.ts` |
| AP21 | 2676 | `agents-home/`: `template-artwork.tsx`, `template-automation-dialog.tsx`, `template-automation-summary.ts`, `template-plugin-dialog.tsx`, `template-plugin-icon.tsx`, `template-preview-view.tsx`, `templates-catalog-dialog.tsx`, `templates-catalog-view.tsx`, `templates-detail-view.tsx`, `templates-explore.tsx`, `templates-workspace-files.tsx`; `templates/`: `page.tsx`, `route.ts` |
| AP22 | 1141 | `agents-home/`: `template-import-review.tsx`, `template-package-consent.tsx`, `template-upload.tsx`, `templates-add-agent.ts`, `templates-add-observe.ts` |
| AP23 | 1826 | `templates/`: `creator-flow.ts`, `creator-inline-review.tsx`, `creator-item-details.tsx`, `creator-owner.ts`, `creator-review-view.tsx`, `creator-review.tsx`, `creator-sidebar-review.tsx`, `creator-sign-in-card.tsx`, `template-review-card.tsx` |
| AP24 | 767 | `custodian/`: `custodian-actions.ts`, `custodian-surface.tsx` |
| AP25 | 2163 | `channels/`: `channels-page.tsx`, `plugin-presentation-loader.ts`, `route.ts`, `view.detail.tsx`, `view.shared.tsx`, `view.tsx` |
| AP26 | 979 | `custodian/`: `custodian-alert-card.tsx`, `custodian-history.tsx`, `custodian-nudge.tsx`, `custodian-page.tsx`, `custodian-setup-card.tsx`, `route.tsx` |
| AP27 | 497 | `channels/`: `pairing-link.ts`, `view.pairing.tsx` |
| AP28 | 949 | `plugin/`: `logbook-actions.ts`, `logbook-state.ts`, `logbook-view.tsx` |
| AP29 | 501 | `channels/`: `whatsapp-setup.tsx`, `wizard-setup.ts` |
| AP30 | 312 | `channels/`: `channel-config-navigation.ts`, `view.config.tsx` |
| AP31 | 304 | `plugin/`: `plugin-page.tsx`, `route.tsx` |
| AP32 | 499 | `channels/`: `channel-settings-presentation.tsx` |
| AP33 | 2346 | `plugins/`: `capability-families.tsx`, `consent-dialog.tsx`, `install-action.css`, `install-action.tsx`, `install-progress.ts`, `plugin-removal-confirmation.ts`, `plugin-removal.ts`, `plugins-consent.ts`, `plugins-mutation-presentation.ts`, `settings-lifecycle.tsx` |
| AP34 | 2223 | `plugins/`: `catalog-category-icon.tsx`, `catalog-filter-menu.tsx`, `catalog-grid.tsx`, `catalog-results.tsx`, `catalog-skeleton.tsx`, `extension-icons.tsx`, `plugin-card.tsx`, `plugin-discovery.ts` |
| AP35 | 202 | `plugins/`: `plugin-mcp-login.ts` (`credential-editor.tsx`, `credential-editor.css`, `credential-presentation.ts` and `credential-provider-picker.tsx` belong to U06 in `config-models.md`) |
| AP36 | 2529 | `plugins/`: `catalog-detail.tsx`, `detail-loading-hero.tsx`, `detail-shell.tsx`, `mcp-preview.tsx`, `overview.tsx`, `plugin-help.ts`, `plugin-prompt-launch.ts`, `plugins-detail-reads.ts`, `presentation.tsx`, `preview-identity.tsx`, `recommended-prompts.tsx`, `skill-preview-document.tsx`, `skill-preview.css`, `skill-preview.tsx`, `tool-preview.tsx` |
| AP37 | 945 | `plugins/`: `settings-advanced.tsx`, `settings-editor.css`, `settings-editor.tsx`, `settings-read-status.tsx`, `settings-retry-error.tsx` |

Every unit also depends on F1 and F2. "Neutral parts" can start as soon as F1 exists, before any Carbon decision: state, routing, permission logic and their tests.

### Suggested waves

Order inside this spec. `INDEX.md` has the schedule across all specs, and it wins.

1. **Small and independent, to prove the pattern:** AP01, AP02, AP03, AP04.
2. **State owners and shells, which unblock the rest:** AP05, AP07, AP12, AP18, AP21, AP24, AP25, AP28.
3. **Everything else**, in parallel once its dependencies are done.
4. **Last, because of open decision 1:** AP32.

Each unit is done when its states from this spec are reachable, the behaviour in the listed tests has an Angular equivalent, and the unit reports which source tests it did not port.

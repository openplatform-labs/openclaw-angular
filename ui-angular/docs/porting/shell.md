# Porting spec: shell, navigation, sidebar and shared components

Scope: `ui/src/app/`, the top-level files of `ui/src/`, and `ui/src/components/` (976 source files, 188,949 lines, tests not counted). Pages have their own specs. UI needs are described without naming design-system components; those choices wait for the Carbon MCP.

## How to read this

- Paths are relative to `ui/src/`; `c/` means `components/`. A number after a file name is its line count.
- Every source file is in exactly one work unit and one class:
  - **F**: no Solid code anywhere in its value imports. Import it through the `@ui/*` path alias and do not copy it.
  - **P**: imports no Solid itself but reaches it through another module. Often `lib/reactive/projection.ts`, the route table or the promise modal host, sometimes a view. Import it once that module is mapped to an Angular version.
  - **S**: contains Solid. Rewrite it.
- Classes come from a static import graph of `ui/src`. Treat them as a strong hint: the type checker and the bundle are the proof.
- The current source is Solid 2, not React. Do not look for React patterns.

## Three modules decide how much can be reused

1. `lib/reactive/projection.ts` (174 lines). Most P files reach Solid only here. Replace it first, with the same exports.
2. `app-routes.ts` and `app-route-types.tsx`. They pull in every page, so bootstrap, navigation and shell state look like Solid code. Neutral code should use `app-route-paths.ts` for route ids.
3. `components/promise-modal-host.ts` and `confirm-dialog-loading.tsx`. They block the session operations.

The state lives in owner classes and factories with `subscribe()` and a snapshot; views are thin. Port the owner, expose it as signals, then write the template.

The sources also import from `../../../src/` and `../../../packages/`. The graph does not follow those imports. They need the path mapping in `ui-angular/tsconfig.json` and the same mapping in the bundler and the test runner.

### Reused files that still point at Solid files

The classes follow static value imports only. 23 F and P files also load Solid modules with `import()`, and 36 name a type from a Solid file.

- Lazy imports: the bundler follows them, so importing such a file pulls Solid sources into the Angular build. Map the target to the Angular component, or inject the loader.
- Type imports: they vanish at run time, but the type checker opens the `.tsx` file and everything it imports. The check then needs JSX settings for Solid, or a declaration mapped over that file. Through longer chains this affects 249 of the 468 F files.

Settle both in S01 with one mapping table that all units extend.

<details><summary>Files with lazy imports of Solid modules</summary>

- app/server-prefs-drain.ts -> app/server-prefs-profile-runtime.ts
- app/server-prefs-reconcile.ts -> app/server-prefs-profile-runtime.ts
- app/update-confirmation.ts -> app/update-confirmation.runtime.tsx
- app/update-failure-report-owner.ts -> app/update-failure-report.ts
- app/update-overlay-helpers.ts -> app/update-run-report.ts
- app/web-push.ts -> app/web-push.runtime.ts
- app-routes.ts -> pages/chat/route-loader.ts
- c/tooltip.ts -> c/solid/tooltip.tsx
- c/markdown-blocks-owner.ts -> c/markdown-mermaid.tsx
- c/markdown.ts -> c/template-reference-artwork.tsx
- c/sidebar-attention-store.ts -> c/sidebar-attention-items.ts, c/sidebar-attention-health.ts
- c/link-reader-hovercard-registration.ts -> c/link-reader-hovercard.ts
- app/app-root-focus.ts -> pages/chat/route-loader.ts
- app/native-link-routing.ts -> c/native-link-menu.runtime.ts
- app/native-startup.runtime.ts -> app/native-device-settings.ts
- app/app-shell-gateway.ts -> pages/templates/creator-owner.ts
- c/session-menu-move.ts -> c/session-placement.runtime.ts
- c/session-organizer-group-dialogs.runtime.ts -> c/session-organizer-operations.runtime.ts, c/input-dialog.tsx, c/session-group-defaults-dialog.tsx
- c/session-organizer.ts -> c/session-organizer-operations.runtime.ts
- c/session-placement.runtime.ts -> c/session-placement-move-dialog.tsx
- c/session-progress-hovercard-registration.ts -> c/session-progress-hovercard.runtime.tsx
- app/control-ui-favicon-artwork.runtime.ts -> c/lobster-favicon.ts
- main.ts -> main.runtime.ts

</details>

<details><summary>Files with direct type imports from Solid files</summary>

- app-routes.ts -> app-route-types.tsx
- c/app-sidebar-base.ts -> c/session-owner-filter.ts
- c/app-sidebar-personal-navigation.ts -> c/session-owner-filter.ts
- c/app-sidebar-session-navigation.ts -> c/app-sidebar-session-pr-indicators.ts, c/session-attention.ts, c/sidebar-menus.tsx
- c/app-sidebar-session-paging.ts -> c/app-sidebar-owner.tsx
- c/app-sidebar-session-render-types.ts -> lib/solid-bridge.ts, plugins/control-ui-contributions.solid.tsx, c/app-sidebar-session-pr-indicators.ts, c/sidebar-menus.tsx, c/solid/agent-avatar.tsx, c/solid/channel-avatar.tsx
- c/sidebar-attention-element.ts -> c/sidebar-attention.tsx
- c/sidebar-online-order.ts -> c/sidebar-people.ts
- c/sidebar-online-state.ts -> c/app-sidebar-render.tsx
- c/terminal/terminal-panel-session-types.ts -> c/terminal/terminal-panel-tabs.tsx, c/terminal/terminal-panel-upload.ts, c/terminal/terminal-restore-input.ts
- c/terminal/terminal-tab-readiness.ts -> c/terminal/terminal-panel-tabs.tsx
- c/desktop/desktop-panel-inputs.ts -> c/desktop-fullscreen.ts, c/desktop/desktop-app-launcher.ts, c/desktop/desktop-audio.ts, c/desktop/desktop-mobile-keyboard.ts, c/desktop/desktop-picture-in-picture.ts
- c/desktop/desktop-panel-owner.ts -> lib/solid-bridge.ts
- c/assistant-panel-controller.ts -> lib/solid-bridge.ts
- c/board/board-widget-cell-options.ts -> lib/solid-bridge.ts
- c/mcp-app-view-types.ts -> lib/solid-bridge.ts
- c/image-lightbox.types.ts -> lib/solid-bridge.ts
- c/lobster-pet-owner.ts -> c/lobster-pet-dismiss-menu.tsx
- c/command-palette-state.ts -> c/modal-dialog.tsx
- app/app-shell-chrome.ts -> c/exec-approval-solid.tsx
- app/app-shell-components.ts -> c/exec-approval-solid.tsx
- app/app-shell-view-state.ts -> c/settings-sidebar-lazy.tsx, app/app-shell-lazy-view.tsx, app/shell-layout-owner.ts
- app/navigation-surface.ts -> c/app-sidebar.tsx
- c/gateway-vitals.ts -> c/sparkline-tile.tsx
- c/session-menu-access.ts -> c/session-menu-solid.tsx
- c/session-menu-work.ts -> c/session-menu-solid.tsx
- c/session-organizer-menu.runtime.ts -> c/session-menu-solid.tsx
- c/session-organizer-operations.runtime.ts -> c/session-menu-solid.tsx
- c/session-placement.runtime.ts -> c/session-placement-move-dialog.tsx
- c/session-progress-hovercard-registration.ts -> c/session-progress-hovercard.runtime.tsx
- c/session-row-badge-presentation.ts -> c/app-sidebar-session-pr-indicators.ts
- c/agent-select-registration.ts -> c/agent-select.tsx
- c/solid/person-reference.runtime.ts -> c/portaled-hovercard.ts
- app/context-types.ts -> pages/chat/components/private-composer-recovery-dialog.tsx
- app/control-ui-favicon-status.runtime.ts -> pages/chat/chat-pane.tsx
- app/early-gateway.ts -> pages/chat/session-message-cache.ts

</details>

## Rules for every unit

- Server state wins. Show pending state, but do not invent results on the client.
- Cover all states: loading, empty, error with a named Retry, disconnected, no permission with the reason, gateway too old (method not advertised), stale build.
- Before a call, check that the method is advertised (`lib/gateway-methods.ts`) and that the scope allows it (`app/operator-access.ts`, `lib/session-method-access.ts`).
- Keep storage keys, window event names, `data-` attributes used by neutral code, and URL shapes.
- Use existing i18n keys. Register lazy English catalogs synchronously before the first render. Do not edit translations.
- Check layouts at 400, 820 and 1280 px. Controls must not move when state changes.
- Dialog actions: dismiss first, primary last. Ignore Enter during IME composition.

## Work units in order

| Unit | Folder under src/app | Size | Depends on | Lines F / P / S |
| --- | --- | --- | --- | --- |
| S01 | `core/adapters` | M | - | see text |
| S02 | `core/routing` | L | S01 | 1,397 / 641 / 28 |
| S03 | `core/capabilities` | M | S01 | 12,805 / 3,592 / 0 |
| S04 | `core/bootstrap` | L | S02, S03 | 6,092 / 1,332 / 101 |
| S05 | `shared/ui` | M | S01 | 2,128 / 23 / 2,248 |
| S06 | `shared/dialogs` | L | S05 | 681 / 1,169 / 1,209 |
| S07 | `shared/floating` | XL | S06 | 2,769 / 230 / 2,316 |
| S08 | `shared/select` | L | S07 | 113 / 69 / 2,125 |
| S09 | `shared/panel` | M | S07 | 713 / 51 / 867 |
| S10 | `shared/settings-kit` | L | S08 | 77 / 0 / 1,307 |
| S11 | `shared/lightbox` | M | S06, S09 | 219 / 0 / 1,425 |
| S12 | `shared/content` | L | S07, S11, S09 | 3,399 / 3,028 / 1,904 |
| S13 | `shared/brand` | M | S08 | 3,543 / 115 / 2,306 |
| S14 | `shared/identity` | L | S08, S13 | 172 / 312 / 2,300 |
| S15 | `shared/model` | M | S10 | 342 / 0 / 1,098 |
| S16 | `shared/step-dialog` | M | S10, S15 | 0 / 0 / 1,211 |
| S17 | `shared/config-form` | XL | S10 | 2,771 / 0 / 3,849 |
| S18 | `shared/cards` | M | S14, S12 | 74 / 0 / 1,599 |
| S19 | `shared/session-view` | XL | S14, S12 | 2,072 / 89 / 4,840 |
| S20 | `shell/outlet` | L | S02, S05 | 54 / 0 / 1,227 |
| S21 | `shell/root` | L | S04, S20, S06 | 126 / 0 / 1,354 |
| S22 | `shell/login` | L | S05, S03 | 0 / 424 / 880 |
| S23 | `shell/frame` | XL | S04, S20, S10, S09 | 2,243 / 1,769 / 3,099 |
| S24 | `shell/native` | M | S23 | 2,405 / 474 / 482 |
| S25 | `shell/settings-sidebar` | M | S23, S14, S18 | 0 / 0 / 1,541 |
| S26 | `shell/sidebar/session-data` | L | S03, S19 | 4,759 / 7,944 / 633 |
| S27 | `shared/session-actions` | XL | S26, S18, S15 | 1,935 / 3,196 / 2,916 |
| S28 | `shell/sidebar/frame` | XL | S23, S27 | 251 / 187 / 2,835 |
| S29 | `shell/sidebar/sessions` | XL | S28 | 0 / 0 / 3,266 |
| S30 | `shell/sidebar/catalogs` | L | S29 | 1,155 / 227 / 1,136 |
| S31 | `shell/sidebar/views` | L | S29 | 295 / 0 / 1,920 |
| S32 | `shell/approvals` | M | S14, S03 | 663 / 12 / 1,639 |
| S33 | `shell/updates` | M | S06, S03 | 0 / 0 / 927 |
| S34 | `shell/attention` | L | S23, S32, S33, S14 | 1,265 / 1,688 / 2,431 |
| S35 | `shell/sidebar/menus` | XL | S30, S31, S34 | 165 / 0 / 3,158 |
| S36 | `shell/pairing` | M | S06, S03 | 221 / 0 / 147 |
| S37 | `shell/command-palette` | XL | S23, S19, S15 | 973 / 1,040 / 1,750 |
| S38 | `shell/shortcuts` | S | S06 | 0 / 0 / 245 |
| S39 | `docks/terminal` | L | S09, S23 | 2,218 / 1,470 / 1,731 |
| S40 | `docks/browser` | L | S09, S23 | 4,002 / 2,048 / 1,335 |
| S41 | `docks/desktop` | L | S09, S23 | 1,741 / 854 / 3,168 |
| S42 | `docks/link-reader` | L | S09, S12, S23 | 1,370 / 1,690 / 2,499 |
| S43 | `docks/assistant` | L | S09, S14, S23 | 754 / 0 / 794 |
| S44 | `shared/mcp-app` | XL | S16 | 1,611 / 1,567 / 1,984 |
| S45 | `shared/board` | XL | S44, S12 | 169 / 0 / 4,173 |
| S46 | `features/openclaw-id/account` | L | S35 | 5 / 0 / 1,483 |
| S47 | `features/openclaw-id/people` | L | S46, S18 | 60 / 0 / 2,201 |
| S48 | `features/openclaw-id/setup` | XL | S47 | 101 / 36 / 3,257 |

Sizes are relative estimates, not measured: S is one or two views; M is a handful of views; L needs one agent for the whole unit; XL needs a checkpoint in the middle and can be split inside its own folder. F and P lines are reuse and not writing work.

Waves inside this spec (units in one wave do not depend on each other). `INDEX.md` has the schedule across all specs, and it wins:

1. S01 core/adapters
2. S02 core/routing, S03 core/capabilities, S05 shared/ui
3. S04 core/bootstrap, S06 shared/dialogs, S20 shell/outlet, S22 shell/login
4. S07 shared/floating, S21 shell/root, S33 shell/updates, S36 shell/pairing, S38 shell/shortcuts
5. S08 shared/select, S09 shared/panel
6. S10 shared/settings-kit, S11 shared/lightbox, S13 shared/brand
7. S12 shared/content, S14 shared/identity, S15 shared/model, S17 shared/config-form, S23 shell/frame
8. S16 shared/step-dialog, S18 shared/cards, S19 shared/session-view, S24 shell/native, S32 shell/approvals, S39 docks/terminal, S40 docks/browser, S41 docks/desktop, S42 docks/link-reader, S43 docks/assistant
9. S25 shell/settings-sidebar, S26 shell/sidebar/session-data, S34 shell/attention, S37 shell/command-palette, S44 shared/mcp-app
10. S27 shared/session-actions, S45 shared/board
11. S28 shell/sidebar/frame
12. S29 shell/sidebar/sessions
13. S30 shell/sidebar/catalogs, S31 shell/sidebar/views
14. S35 shell/sidebar/menus
15. S46 features/openclaw-id/account
16. S47 features/openclaw-id/people
17. S48 features/openclaw-id/setup

Shortest way to a usable shell: the four `core/` units, `shared/ui`, `shared/dialogs`, `shell/outlet`, `shell/login`, `shell/root`, then `shared/floating`, `shared/select`, `shared/panel`, `shared/settings-kit`, `shell/frame`. Pages can start as soon as `shared/settings-kit` exists. Units that need code from pages (palette compose, assistant content, focus dashboard) use a placeholder until that page is ported.

Declared dependencies were checked against the static imports of every S and P file. The old source still has these imports from an earlier unit to a later one. Turn each into a slot, an injected function or a lazy loader that the later unit registers:

- S02 core/routing uses S20 shell/outlet: app-host-route-state.ts -> router-outlet-presentation.ts
- S03 core/capabilities uses S06 shared/dialogs: update-failure-report.ts -> confirm-dialog.ts
- S04 core/bootstrap uses S21 shell/root: bootstrap.ts -> browser-auth-recovery.tsx; main.runtime.ts -> app-root.tsx
- S19 shared/session-view uses S28 shell/sidebar/frame: session-background-host.tsx -> sidebar-renderer-loader.tsx
- S23 shell/frame uses S43 docks/assistant: app-host.tsx -> assistant-panel-solid.tsx
- S23 shell/frame uses S37 shell/command-palette: app-shell-chrome.ts -> app-shell-command-palette-loading.ts; app-shell-lazy-view.tsx -> app-shell-command-palette-loading-view.tsx
- S23 shell/frame uses S25 shell/settings-sidebar: app-shell-view.tsx -> settings-sidebar-lazy.tsx
- S23 shell/frame uses S36 shell/pairing: app-shell-view.tsx -> app-shell-device-pair-setup.tsx
- S28 shell/sidebar/frame uses S35 shell/sidebar/menus: app-sidebar-owner.tsx -> app-sidebar-pages.tsx; app-sidebar-owner.tsx -> sidebar-menus.tsx; app-sidebar-owner.tsx -> sidebar-community-invite.tsx; app-sidebar-rail.tsx -> app-sidebar-pages.tsx
- S28 shell/sidebar/frame uses S34 shell/attention: app-sidebar-owner.tsx -> sidebar-attention.tsx; app-sidebar-render.tsx -> sidebar-attention.tsx
- S28 shell/sidebar/frame uses S29 shell/sidebar/sessions: app-sidebar-owner.tsx -> app-sidebar-session-filter-summary.tsx; app-sidebar-owner.tsx -> app-sidebar-session-list-render.tsx; app-sidebar.tsx -> app-sidebar-session-pr-indicators.ts

The assistant panel and the palette import chat pages, and chat imports shared components. Chat must not import from `docks/` or `shell/`; use the window events in `panel-toggle-contract.ts`.

### Folder names shared with the other specs

`config-models.md` and `agents-plugins.md` plan some of the same shared folders. This spec uses their names where they exist: `core/adapters` (U01), `shared/settings-kit` (U02), `shared/dialogs` (U03), `shared/config-form` (U04), `shared/step-dialog` (U05), `shared/ui`, `shared/content`, `shared/identity`. Build each folder once. `shared/catalog` (F5) takes `solid/catalog-discovery.tsx`, listed here under `shared/settings-kit`; give it to one of the two. `shared/credential-editor` and `shared/plugin-host` are not covered here.

## Shared components that pages need first

Rule used: imported by files of at least three page folders. 67 components qualify by direct import.

| Component (ui/src/components) | Lines | Page folders | Class | Built by |
| --- | --- | --- | --- | --- |
| solid/icon.tsx | 104 | 37 | S | S05 shared/ui |
| solid/settings-ui.tsx | 668 | 33 | S | S10 shared/settings-kit |
| solid/settings-workspace.tsx | 20 | 31 | S | S10 shared/settings-kit |
| solid/inline-alert.tsx | 85 | 27 | S | S05 shared/ui |
| solid/menu.tsx | 700 | 18 | S | S07 shared/floating |
| modal-dialog.tsx | 579 | 16 | S | S06 shared/dialogs |
| confirm-dialog.ts | 30 | 15 | P | S06 shared/dialogs |
| solid/icon-button.tsx | 71 | 15 | S | S05 shared/ui |
| solid/refresh-button.tsx | 23 | 13 | S | S05 shared/ui |
| solid/hub-page-header.tsx | 75 | 12 | S | S10 shared/settings-kit |
| solid/dialog-header.tsx | 40 | 11 | S | S06 shared/dialogs |
| solid/checkbox.tsx | 21 | 10 | S | S05 shared/ui |
| solid/switch.tsx | 112 | 10 | S | S05 shared/ui |
| tooltip.ts | 327 | 10 | F | S07 shared/floating |
| solid/popover.tsx | 124 | 9 | S | S07 shared/floating |
| solid/settings-select.tsx | 28 | 9 | S | S10 shared/settings-kit |
| solid/settings-disclosure.tsx | 109 | 8 | S | S10 shared/settings-kit |
| markdown.ts | 389 | 7 | P | S12 shared/content |
| solid/sanitized-html.tsx | 26 | 7 | S | S12 shared/content |
| markdown-code-blocks.ts | 313 | 6 | S | S12 shared/content |
| solid/floating-header-actions.tsx | 12 | 6 | S | S10 shared/settings-kit |
| solid/identity-avatar.tsx | 193 | 6 | S | S14 shared/identity |
| solid/loading-state.tsx | 22 | 6 | S | S05 shared/ui |
| solid/middle-truncated.tsx | 59 | 6 | S | S05 shared/ui |
| solid/catalog-discovery.tsx | 84 | 5 | S | S10 shared/settings-kit |
| solid/copy-button.tsx | 72 | 5 | S | S05 shared/ui |
| solid/lazy-view-error.tsx | 179 | 5 | S | S05 shared/ui |
| solid/menu-heading.tsx | 24 | 5 | S | S07 shared/floating |
| solid/panel-empty-state.tsx | 34 | 5 | S | S09 shared/panel |
| solid/select-picker.tsx | 19 | 5 | S | S08 shared/select |
| solid/session-owner-chip.tsx | 137 | 5 | S | S19 shared/session-view |
| solid/stroke-icon.tsx | 17 | 5 | S | S05 shared/ui |
| agent-scope-control.tsx | 106 | 4 | S | S14 shared/identity |
| config-error.tsx | 49 | 4 | S | S05 shared/ui |
| config-form.analyze.ts | 596 | 4 | F | S17 shared/config-form |
| config-form.node.tsx | 465 | 4 | S | S17 shared/config-form |
| config-form.shared.ts | 156 | 4 | F | S17 shared/config-form |
| copy-button-state.ts | 107 | 4 | F | S05 shared/ui |
| input-dialog.tsx | 204 | 4 | S | S06 shared/dialogs |
| lobster-pet-artwork.tsx | 572 | 4 | S | S13 shared/brand |
| lobster-pet-identity.ts | 238 | 4 | F | S13 shared/brand |
| lobster-pet-palettes.ts | 60 | 4 | F | S13 shared/brand |
| panel-refresh-status-state.ts | 42 | 4 | F | S09 shared/panel |
| panel-toggle-contract.ts | 86 | 4 | F | S09 shared/panel |
| provider-icon-data.ts | 218 | 4 | F | S15 shared/model |
| select-picker.ts | 61 | 4 | P | S08 shared/select |
| solid/header-search.tsx | 253 | 4 | S | S05 shared/ui |
| solid/hub-tabs.tsx | 115 | 4 | S | S10 shared/settings-kit |
| solid/markdown-html.tsx | 37 | 4 | S | S12 shared/content |
| solid/panel-refresh-status.tsx | 27 | 4 | S | S09 shared/panel |
| wizard-step-controls.tsx | 688 | 4 | S | S16 shared/step-dialog |
| agent-select-registration.ts | 30 | 3 | P | S14 shared/identity |
| lobster-pet-lore.ts | 217 | 3 | F | S13 shared/brand |
| openclaw-mascot.tsx | 174 | 3 | S | S13 shared/brand |
| overlay-registry.ts | 552 | 3 | F | S06 shared/dialogs |
| solid/identity-avatar-image.tsx | 110 | 3 | S | S14 shared/identity |
| solid/identity-avatar-view.ts | 41 | 3 | S | S14 shared/identity |
| solid/kbd.tsx | 127 | 3 | S | S05 shared/ui |
| solid/model-picker.tsx | 168 | 3 | S | S15 shared/model |
| solid/panel-loading-skeleton.tsx | 149 | 3 | S | S09 shared/panel |
| solid/phone-sheet.tsx | 151 | 3 | S | S08 shared/select |
| solid/provider-icon.tsx | 70 | 3 | S | S15 shared/model |
| solid/radio.tsx | 38 | 3 | S | S05 shared/ui |
| solid/tooltip.tsx | 129 | 3 | S | S07 shared/floating |
| solid/viewer-facepile.tsx | 323 | 3 | S | S14 shared/identity |
| theme-brand-icon.tsx | 38 | 3 | S | S05 shared/ui |
| wizard-login-controller.tsx | 224 | 3 | S | S16 shared/step-dialog |

A further 160 components are reached by three or more page folders only through another component. Format: name, lines, (direct/total page folders). They come with the units that own them and need no separate order.

<details><summary>Transitive list</summary>

icon-data-brand.ts 32 (0/42), icon-data-navigation.ts 422 (0/42), icon-data-neutral.ts 35 (0/42), icon-data-status.ts 9 (0/42), icon-data-tools.ts 475 (0/42), icon-data-types.ts 70 (0/42), icon-data.ts 700 (1/42), neutral-mark-geometry.ts 8 (0/42), overlay-anchor.ts 522 (2/42), overlay-lifecycle.ts 605 (2/42), solid/shadow-styles.ts 68 (0/42), tooltip-content.ts 81 (0/42), tooltip-mutations.ts 140 (0/42), tooltip-owner.ts 707 (0/42), focus-navigation.ts 48 (2/30), solid/modal-dialog.tsx 25 (0/29), scroll-state.ts 23 (1/28), solid/menu-form-controls.ts 28 (0/28), solid/menu-machine.ts 414 (1/28), solid/menu-navigation-error.tsx 17 (0/28), solid/menu-navigation.ts 87 (0/28), solid/menu-runtime-props.ts 36 (0/28), solid/menu-runtime.ts 701 (0/28), solid/overlay-control.ts 106 (0/28), menu-spacing.ts 73 (0/21), menu-shortcuts.ts 59 (1/20), solid/phone-sheet-layout.ts 8 (1/20), solid/scroll-state.ts 41 (1/20), select-picker-phone-sheet.tsx 51 (1/19), select-picker-presentation.tsx 95 (0/19), select-picker-search.ts 19 (0/19), select-picker-sheet-swipe.ts 21 (0/19), select-picker-view.tsx 721 (0/19), select-picker-window.tsx 139 (0/19), confirm-dialog-loading.tsx 31 (0/18), confirm-dialog-view.tsx 167 (0/18), promise-modal-host.ts 78 (2/18), lobster-hat-sprites.tsx 28 (0/17), lobster-pet-sprite.tsx 16 (0/17), plugin-theme-artwork.tsx 21 (0/17), hub-tabs-focus.ts 37 (0/16), solid/tabs.tsx 107 (1/16), agent-avatar-face.tsx 70 (0/15), agent-avatar-hat.ts 16 (0/15), theme-flair-artwork.tsx 82 (0/15), markdown-code-highlight-chunks.ts 54 (0/14), markdown-copy.ts 34 (0/14), markdown-highlight-runtime.ts 50 (0/14), markdown-json.ts 106 (2/14), markdown-render-options.ts 52 (1/14), markdown-text.ts 24 (1/14), github-link-eligibility.ts 61 (0/13), github-link-target.ts 36 (1/13), markdown-link-display.ts 189 (1/13), session-progress-hovercard-target.ts 39 (0/13), file-kind.ts 90 (1/12), markdown-assistant-transcript.ts 121 (0/12), markdown-block-presentation.ts 3 (0/12), markdown-details.ts 375 (0/12), markdown-file-links.ts 204 (1/12), markdown-github-refs.ts 125 (0/12), markdown-human-mentions.ts 154 (0/12), markdown-icon.ts 24 (1/12), markdown-link-boundary.ts 12 (0/12), markdown-math-element.ts 141 (1/12), markdown-math-sanitizer.ts 64 (0/12), markdown-math.runtime.ts 158 (0/12), markdown-math.ts 204 (0/12), markdown-parser.ts 681 (0/12), markdown-raw-content.ts 108 (0/12), markdown-sanitizer.ts 430 (0/12), markdown-session-links.ts 266 (1/12), markdown-streaming-state.ts 54 (0/12), markdown-table-dialog.ts 70 (0/12), markdown-tables.ts 384 (2/12), markdown-text-replacements.ts 67 (0/12), markdown-windows-paths.ts 26 (0/12), template-reference-artwork.tsx 30 (0/12), solid/loading-skeleton.tsx 135 (1/10), person-activity-link.ts 35 (2/8), solid/configured-provider-icon.tsx 79 (0/8), agent-select.tsx 243 (0/7), lobster-pet-moon.ts 10 (0/6), lobster-pet-sprites-wild.tsx 363 (0/6), lobster-pet-sprites.tsx 325 (0/6), menu-surface.ts 45 (1/6), config-form.array-items.ts 133 (0/5), config-form.constraints.ts 520 (0/5), config-form.label-context.ts 19 (0/5), config-form.labels.ts 137 (0/5), config-form.node.shared.ts 212 (1/5), config-form.numeric.ts 84 (0/5), config-form.search.ts 222 (2/5), file-preview-document.tsx 71 (2/5), solid/channel-icon.tsx 43 (1/5), solid/channel-picker.tsx 19 (2/5), config-form-collection-draft.tsx 315 (0/4), config-form-structured-draft.ts 37 (1/4), config-form-structured-draft.tsx 118 (1/4), config-form.help.ts 58 (0/4), config-form.node.collection-map.tsx 333 (1/4), config-form.node.collection.ts 275 (2/4), config-form.node.collection.tsx 632 (0/4), config-form.node.scalar.tsx 706 (0/4), config-form.node.shared.tsx 574 (0/4), config-form.scalar-edit.ts 64 (0/4), config-form.secret-field.tsx 286 (0/4), model-picker-options.ts 124 (0/4), sensitive-input.tsx 90 (0/4), wizard-sign-in.tsx 299 (1/4), app-sidebar-route-selection.ts 133 (0/3), app-sidebar-session-types.ts 661 (1/3), approval-agent.tsx 56 (1/3), cloud-profile-icon-data.ts 61 (1/3), command-palette-contract.ts 113 (2/3), desktop/desktop-focus-window.ts 15 (1/3), dock-layout-solid.tsx 34 (0/3), dock-layout.ts 311 (0/3), dock-panel-layout.ts 100 (0/3), dock-panel-styles.ts 7 (0/3), image-lightbox-content.tsx 818 (0/3), image-lightbox-context.ts 4 (0/3), image-lightbox-files.ts 82 (0/3), image-lightbox-gallery.ts 276 (0/3), image-lightbox-keyboard.ts 28 (0/3), image-lightbox-transition.ts 67 (0/3), image-lightbox-view.tsx 212 (0/3), image-lightbox.tsx 115 (2/3), mascot-animator.ts 482 (0/3), mascot-canvas.ts 375 (0/3), mascot-pose.ts 159 (0/3), mcp-app-bridge.ts 240 (0/3), mcp-app-confirm-solid.tsx 160 (0/3), mcp-app-confirm.ts 49 (0/3), mcp-app-frame.ts 152 (0/3), mcp-app-launch.ts 41 (1/3), mcp-app-pane-events.ts 35 (1/3), mcp-app-security.ts 250 (1/3), mcp-app-sidebar.ts 86 (0/3), mcp-app-theme.ts 67 (0/3), mcp-app-unmount.ts 99 (1/3), mcp-app-view-lazy.ts 5 (1/3), mcp-app-view-owner.ts 758 (0/3), mcp-app-view.tsx 115 (1/3), openclaw-id/claw-name.ts 5 (1/3), resizable-divider.ts 197 (1/3), sandbox-host.ts 65 (1/3), session-background-contrast.ts 114 (0/3), session-background-host.tsx 84 (1/3), session-background-image.ts 106 (1/3), session-background-opacity.ts 1 (0/3), session-background.tsx 397 (0/3), session-machine.ts 13 (1/3), sidebar-attention-dismissals.ts 282 (0/3), sidebar-renderer-loader.tsx 28 (1/3), solid/cloud-profile-icon.tsx 25 (1/3), solid/menu-trigger.tsx 18 (0/3), solid/panel-icon-button.tsx 29 (0/3), solid/radio-navigation.ts 33 (1/3), theme-brand-label.ts 7 (1/3)

</details>

Counts follow imports only. A page that uses a custom element tag without importing the module is not counted.

## Units in detail

### S01 `core/adapters` (M)

Depends on: nothing. Reading depth: partly read.

Angular replacement for `lib/reactive/*` and `lib/solid-bridge.ts` (those files live under `lib/`, so they are listed here and not in the generated block).
- Rewrite `lib/reactive/projection.ts` (174 lines) first, with the same exports and semantics: `projectOwner`, `projectMutableSource`, `projectSource` returning `{read, revision, subscribe, replaceSource, dispose}`. Subscribe lazily, keep the previous value when the equality says unchanged, use an Angular `signal` for revision. Class P files in this document become importable as soon as the bundler maps this one module to the Angular version. A path alias or resolver plugin in `ui-angular` does it; `ui/` stays untouched.
- Other lib/reactive modules that import Solid and need an Angular version: shadow-styles 12, document-title 15, parked-projection 20, pending-focus 20, live-checked 21, detached-root 22, live-value 25, element-ref 27, domain-github-identity 39, gateway-page 48, timers 48, progressive-list 52, stream-auto-follow 58, domain-keyed 62, visible-poll 64, native-draft 76, overlay-anchor 78, settings-target-arrival 90, layout-measurement 92, pointer-drag 93, context 114, platform 136, observers 209, scroll-state 230, keyed-list-motion 237.
- Importable unchanged once projection is mapped: agent-row-context, application, application-native, board-pins, callback-owner, composer-editor, control-ui-icon-previews, document-root-attributes, document-scroll, domain-capabilities, events-browser, font-loading, format, github-publication, i18n, keyboard-hints, listener, observe-state, participant-palette, presentation, session-snooze-wake, shared-application-projections, shared-owner-projection, theme-branding, theme, visible-clock, window-message, window-resize. provider-presentation.tsx (48) contains JSX and must be rewritten.
- i18n: `t` and `i18nRevision` must be read inside a template or computed signal so a locale change re-renders. A pure pipe is not enough without a revision input. English catalogs are lazy: the consumer calls `registerXxxEnglish()` synchronously before first render.
- Custom element bridge (`lib/solid-bridge.ts`, 341 lines): the old app uses tags such as `openclaw-app-sidebar` between features. In Angular use normal components. Keep a tag only where neutral code looks it up by name (`customElements.get("openclaw-assistant-panel-content")`, `openclaw-modal-dialog`, tooltip and lazy element helpers in `app/lazy-custom-element.ts`).
- Tests: projection.test.ts, i18n.test.ts, context.test.ts, listener.test.ts, timers.test.ts, shared-owner-projection.test.ts and the other `lib/reactive/*.test.ts*`.


### S02 `core/routing` (L)

Depends on: S01 core/adapters. Reading depth: main sources read.

Route table, path building, route matching, lazy pages.
- `app-route-paths.ts` (route ids, paths, aliases, plugin slugs) and `app-navigation.ts` (settings groups, visibility, titles, icons) are Solid-free and stay the only source of truth.
- `app-route-types.tsx` and `app-routes.ts` reach Solid because each `pages/*/route.ts(x)` holds the lazy `renderSolid`. Rebuild the table with the same route ids and loaders, and a lazy Angular component in place of `renderSolid`.
- Decided: the Angular Router. `src/app/app.routes.ts` matches with `routeIdFromPath` and maps every route id to a page folder; redirects are in `core/routing/canonical-location.ts` (`ui-angular/ARCHITECTURE.md`). `@openclaw/uirouter` is a dependency only because neutral `ui/src` modules import it.
- URL parameters: session routes `face`, `session`; plugin tabs `plugin`, `id`, `p.*`; `/new?agent=` and `draft`; settings targets in the hash. Base path is inferred from the location (`inferBasePathFromPathname`).
- Rules: `isSettingsNavigationRouteVisible`, `NON_ADMIN_SETTINGS_ROUTES`, device routes only with native device settings, updates only for admin or native; default settings route is `profile`.
- States: pending, success, error, not found, redirect to canonical session URL.

Source: 12 files, 2,066 lines (F 1,397, P 641, S 28).

- Import unchanged (F): app-navigation.ts 355, app-route-paths.ts 724, app-session-path-builder.ts 28, app-session-route-paths.ts 4, app/released-session-query.ts 51, app/route-transition.ts 97, local-storage.ts 34, sidebar-entries.ts 104
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): app-routes.ts 493, app/app-host-route-state.ts 67, app/native-route-memory.ts 81
- Rewrite (S): app-route-types.tsx 28
- Gateway methods named in these files: `terminal.open`
- i18n prefixes (key count): none
- Imports from pages/: about/route.ts, access/access-location.ts, access/route.tsx, activity/route.ts, agents/route.ts, approvals/route.ts, apps/route.tsx, channels/route.ts, chat/chat-history-events.ts, chat/route-loader.ts, chat/route.ts, cloud-workers/route.tsx, config/route.ts, connection/route.ts, cron/route.tsx, custodian/route.tsx, dashboards/route.ts, debug/route.ts, device/route.ts, devices/route.ts, labs/route.ts, lobsterdex/route.ts, logs/route.ts, meetings/route.tsx, memory-import/route.ts, model-providers/route.ts, model-setup/route.ts, new-session/route.ts, plugin/route.tsx, plugins/route-data.ts, plugins/route.tsx, portals/route.ts, profile/route.ts, projects/route.tsx, roles/route.tsx, search/route.ts, secrets/route.ts, sessions/route.ts, skill-workshop/route.ts, skills/route-location.ts, skills/route.ts, systems/route.ts, templates/route.ts, terminal/route.tsx, usage/route.tsx, workboard/route-location.ts, workboard/route.tsx, worktrees/route.tsx
- Tests (8, 1,475 lines): app-navigation-groups, app-navigation, app-route-paths, app-route-types, app-routes.remount, app-routes, app/native-route-memory, app/route-transition

### S03 `core/capabilities` (M)

Depends on: S01 core/adapters. Reading depth: partly read.

Non-visual application state: gateway store, overlays, server preferences, web push, questions, placement startup, chat submissions, theme catalog.
- Nothing here renders. The P files (overlays, update helpers, server preference controls and runtime, web push) reach Solid only through `projection.ts`.
- Work: Angular injection tokens and signal wrappers for every member of `ApplicationContext` (`app/context-types.ts`, 168 lines), one wrapper per capability, all built on `subscribe` and `snapshot`.
- Permissions: `operator-access.ts`. Admin, write and read count as allowed when the auth info is missing. Pairing and approvals count as denied. Device pair setup needs `operator.admin`; reviewing or granting approvals needs `operator.approvals`.
- Retry rules to keep: overlay refresh 1 to 4 s backoff.
- Storage keys must stay identical so a user can switch between the old and new UI: `openclaw.control.settings.v1`, `.token.v1`, `.currentGateway.v1:`, `.user.v1`, `.assistant.v1`, `.serverPrefs*.v1`, `.background.v1:`, `.notificationsAutoPrompt.v1`, `openclaw.guestWelcome.visited.v1:`.

Source: 94 files, 16,397 lines (F 12,805, P 3,592, S 0).

- Import unchanged (F): app/accent-contrast.ts 79, app/agent-main-chat.ts 40, app/agent-selection.ts 309, app/assistant-identity.ts 59, app/assistant-media.ts 35, app/chat-attachment-handoff.ts 313, app/chat-submissions.ts 238, app/connection-bootstrap.ts 416, app/create-agent.ts 134, app/custom-theme.ts 216, app/deleted-session-startup.ts 12, app/gateway-canvas-surface.ts 91, app/gateway-control-ui-reload.ts 40, app/gateway-message-bodies.ts 81, app/gateway-observers.ts 256, app/gateway-page-activation.ts 177, app/gateway-presence-activity.ts 60, app/gateway-presentation-scope.ts 64, app/gateway-readiness.ts 52, app/gateway-store.availability.ts 88, app/gateway-store.avatar-context.ts 19, app/gateway-store.connect-failure.ts 18, app/gateway-store.credentials.ts 121, app/gateway-store.deferred-intents.ts 179, app/gateway-store.device-credential.ts 58, app/gateway-store.presence.ts 195, app/gateway-store.self-profile.ts 202, app/gateway-store.ts 769, app/gateway.ts 117, app/guest-welcome-handle.ts 81, app/guest-welcome.ts 242, app/interaction-timing.ts 680, app/notifications-auto-prompt.ts 130, app/operator-access.ts 154, app/overlays-access.ts 78, app/overlays-pairing.ts 108, app/overlays-types.ts 76, app/plugin-capabilities.runtime.ts 59, app/plugin-capabilities.ts 25, app/plugin-recovery-storage.ts 22, app/question-prompt-client.ts 141, app/question-prompt-parse.ts 55, app/question-prompt-secret-store.ts 12, app/question-prompt-submission.ts 108, app/question-prompt.ts 559, app/server-prefs-confirmation.ts 49, app/server-prefs-drain.ts 483, app/server-prefs-intent.ts 139, app/server-prefs-profile.ts 100, app/server-prefs-reconcile.ts 540, app/server-prefs-state.ts 202, app/server-prefs-storage.ts 137, app/server-prefs-sync-contract.ts 22, app/server-prefs-write-batch.ts 135, app/server-prefs.ts 437, app/session-approval-access.ts 26, app/session-placement-initial-turn.ts 51, app/session-placement-startup.runtime.ts 489, app/session-placement-startup.ts 480, app/settings-background.ts 87, app/settings-contract.ts 242, app/settings.ts 664, app/terminal-font.ts 15, app/theme-background-artwork.ts 77, app/theme-branding.ts 19, app/theme-catalog.ts 317, app/theme-palette.ts 136, app/theme.ts 74, app/typography.ts 132, app/update-campaign-status-poller.ts 29, app/update-config-interlock.ts 21, app/update-failure-report-owner.ts 60, app/update-run-receipts.ts 39, app/update-schedule-projection.ts 190, app/update-triage.runtime.ts 70, app/update-triage.ts 20, app/user-identity.ts 73, app/user-prefs-cache.ts 60, app/user-prefs-request.ts 46, app/user-profile.ts 52, app/web-push-access.ts 20, app/web-push.ts 104
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): app/overlays-updates.ts 709, app/overlays.ts 536, app/server-prefs-controls.ts 231, app/server-prefs-profile-runtime.ts 222, app/update-confirmation.ts 92, app/update-failure-report.ts 45, app/update-guidance.ts 71, app/update-overlay-helpers.ts 359, app/update-run-projection.ts 323, app/update-run-report.ts 418, app/update-toast.ts 88, app/web-push.runtime.ts 498
- Gateway methods named in these files: `agents.create`, `config.patch`, `device.pair.list`, `node.list`, `openclaw.chat`, `plugins.uiDescriptors`, `presence.activity`, `push.web.preferences.get`, `push.web.preferences.set`, `push.web.subscribe`, `push.web.test`, `push.web.unsubscribe`, `push.web.vapidPublicKey`, `question.get`, `question.list`, `question.resolve`, `session.reactions.set`, `session.suggestions.add`, `session.suggestions.list`, `sessions.subscribe`, `themes.get`, `themes.list`, `themes.set`, `update.hold`, `update.report`, `update.run`, `update.runs.get`, `update.status`, `users.prefs.get`, `users.prefs.set`, `users.self`
- Gateway events named: `chat.metadata.changed`, `device.pair.requested`, `device.pair.resolved`, `device.pair.setup.completed`, `device.pair.setup.deliveryUncertain`, `gateway.suspension`, `models.snapshot`, `plugins.changed`, `plugins.controlUi.changed`, `question.requested`, `question.resolved`, `sessions.changed`, `users.prefs.changed`
- i18n prefixes (key count): updates 68, notificationErrors 10, chat 4, connection 3, newSession 3, quickSettings 2, agentChip 1, execApproval 1, sessionsView 1, lazyView 1, common 1. Lazy English catalogs: en-agent-creation, en-new-session-runtime, en-preferences, en-settings, en-update-actions, en-update-history, en-update-toast
- Imports from pages/: chat/attachment-payload-lifecycle.ts, chat/attachment-restoration.ts, chat/chat-bubble-mode.ts, chat/sidebar-layout-persistence.ts, chat/split-layout-persistence.ts, chat/user-message-content.ts, config/config-sections.ts, custodian/custodian-alert-store.ts, plugins/icon-loader.ts, profile/profile-avatar-url.ts
- Tests (92, 28,378 lines): app/accent-contrast, app/agent-selection, app/assistant-identity.node, app/chat-attachment-handoff, app/chat-submissions, app/connection-bootstrap-prompts, app/connection-bootstrap-reply, app/connection-bootstrap-scope, app/connection-bootstrap, app/core-tool-boot-boundary, app/create-agent, app/creator-boot-boundary, app/custom-theme, app/dev-gateway.node, app/gateway-page-activation, app/gateway-presence-activity, app/gateway-presentation-scope, app/gateway-readiness, app/gateway-store.auth, app/gateway-store.deferred-intents, app/gateway-store.device-credential, app/gateway-store.observers, app/gateway-store.plugins, app/gateway-store.presence.retry, app/gateway-store.presence, app/gateway-store.retention, app/gateway-store.self-profile, app/guest-welcome, app/interaction-timing, app/invalid-deep-link, app/mount-fallback, app/notifications-auto-prompt, app/operator-access, app/overlays-ocm-update, app/overlays-update-campaign, app/overlays-update-continuity, app/overlays-update-race, app/overlays-update-report, app/overlays-update-status-responses, app/overlays-update-triage, app/overlays, app/plugin-distributions.node, app/plugin-landing.browser, app/question-prompt-secret-store, app/question-prompt.shared-state, app/question-prompt, app/render-error-reload, app/server-prefs-write-batch.node, app/server-prefs.adoption, app/server-prefs.background-cas.node, app/server-prefs.background, app/server-prefs.navigation-intent, app/server-prefs.navigation, app/server-prefs.profile, app/server-prefs.retry, app/server-prefs.tab-icon, app/server-prefs, app/service-worker-cache, app/service-worker-history, app/service-worker-lifecycle, app/service-worker-refresh.runtime, app/session-placement-startup.cancel, app/session-placement-startup.delivery, app/session-placement-startup.stop, app/session-placement-startup, app/session-route-recovery, app/settings-background, app/settings.browser, app/settings.navigation-profile, app/settings.node, app/settings.stable-upgrade, app/terminal-font, app/theme-background-artwork, app/theme-catalog, app/theme-fonts, app/theme, app/update-config-interlock, app/update-failure-report-owner, app/update-failure-report, app/update-overlay-helpers, app/update-run-receipts, app/update-triage.runtime, app/user-identity, app/user-profile, app/vite-build.node, app/vite-config-cache.node, app/vite-config.node, app/vite-precompression.node, app/vite-solid.node, app/web-push.runtime, app/web-push, app/workspace-conflict-boot-boundary

### S04 `core/bootstrap` (L)

Depends on: S02 core/routing, S03 core/capabilities. Reading depth: main sources read.

Start-up order, before any page renders.
- Order in `main.ts` / `main.runtime.ts` / `bootstrap.ts`: OpenClaw ID callback path branch, unsupported browser check, `prepareApplicationStartup()`, `startEarlyApplicationGateway`, wait for `#openclaw-boot-styles` and `#openclaw-boot-theme`, mount on `<openclaw-app>`, register `sw.js?v=<buildId>`.
- `bootstrapApplication` returns the context plus `start, stop, setShell, documentMode, focusLocation, warmBoot, readOnlyConfig, pendingGatewayConnection, confirm/cancelPendingGatewayConnection, navigateAppLink`. First run redirects to `model-providers?firstRun=1`.
- URL parameters: `gatewayUrl` and `token` (query or hash; `password` is only removed from the URL), `bootstrapToken` and `nativeControlAuth` (hash only), `view=terminal`, `session-entry`, `v`, `onboarding=1|true|yes|on`, `openclaw_mount_recovery`. Token, password, address and bootstrap token are removed from the URL after reading.
- Keep: warm boot record `openclaw.control.bootRecord.v1:`, stale chunk and stylesheet reload (`stale-chunk-reload.ts`, one automatic reload per build id), boot composer (the user can type before the app mounts), readiness hook `window.openclawControlUi`.
- `bootstrap.ts`, `bootstrap-location.ts` and `main.runtime.ts` reach Solid only through the route table and projection; `control-ui-readiness-solid.ts` needs an Angular version.
- The HTML shell must carry the same boot elements and the `openclaw-navigation-preloads` meta tag, or the features that read them must be switched off on purpose.
- States: loading (static boot frame), unsupported browser, mount failure fallback, stale build reload.

Source: 48 files, 7,525 lines (F 6,092, P 1,332, S 101).

- Import unchanged (F): app/application-runtime.ts 25, app/boot-capabilities.ts 14, app/boot-composer.ts 100, app/boot-record.ts 346, app/bootstrap-connection.ts 153, app/bootstrap-navigation-preferences.ts 94, app/bootstrap-theme.ts 338, app/bootstrap-warm-boot.ts 228, app/browser-bootstrap.runtime.ts 109, app/browser-capabilities.ts 12, app/browser-http.ts 168, app/browser-telemetry.runtime.ts 700, app/browser-telemetry.ts 95, app/browser.ts 99, app/config.ts 336, app/context-types.ts 168, app/context.ts 12, app/control-ui-auth.ts 101, app/control-ui-document-head.ts 47, app/control-ui-environment-presentation.runtime.ts 405, app/control-ui-favicon-artwork.runtime.ts 230, app/control-ui-favicon-status.runtime.ts 207, app/control-ui-palette-style.ts 21, app/control-ui-presentation.ts 307, app/control-ui-readiness.ts 278, app/document-reload-guard.ts 18, app/early-gateway.ts 98, app/foreground-activity.ts 39, app/onboarding-mode.ts 4, app/openclaw-id-document.ts 12, app/public-assets.ts 37, app/remote-ingress.ts 16, app/stale-chunk-reload.ts 512, app/startup-lifecycle.ts 45, app/startup-settings.ts 279, app/sw-refresh.runtime.ts 143, app/sw-refresh.ts 7, app/unsupported-browser.ts 74, app/warm-boot-retirement.ts 11, build-info-normalizers.ts 61, build-info-types.ts 10, build-info.ts 39, dev-gateway.ts 62, main.ts 32
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): app/bootstrap-location.ts 465, app/bootstrap.ts 757, main.runtime.ts 110
- Rewrite (S): app/control-ui-readiness-solid.ts 101
- Gateway methods named in these files: `chat.send`, `chat.startup`, `question.list`, `sessions.resolve`
- i18n prefixes (key count): login 8, connection 2, common 1, lazyView 1. Lazy English catalogs: en-connection-recovery, en-login
- Imports from pages/: chat/chat-history-events.ts, chat/chat-history-request-params.ts, chat/chat-observer.ts, chat/chat-snapshot-prewarm.ts, chat/session-snapshot-invalidation.ts, chat/session-snapshot-key.ts, model-setup/first-run.ts, new-session/location.ts, plugins/icon-loader.ts
- Tests (38, 9,235 lines): app/boot-composer, app/boot-record, app/bootstrap-location, app/bootstrap-theme.palette, app/bootstrap.agent-selection, app/bootstrap.gateway-credentials, app/bootstrap.preferences, app/bootstrap.snapshot-prewarm, app/bootstrap, app/bootstrap.warm-boot, app/bootstrap.warm-document, app/browser-bootstrap, app/browser-capabilities, app/browser-link-routing, app/browser-telemetry.errors, app/browser-telemetry.runtime, app/browser-telemetry.spans, app/browser-telemetry, app/browser, app/config, app/context, app/control-ui-auth, app/control-ui-environment, app/control-ui-favicon-artwork, app/control-ui-favicon-status, app/control-ui-favicon.browser, app/control-ui-hover-guard.node, app/control-ui-isolated-desktop-runtime.node, app/control-ui-presentation, app/control-ui-readiness, app/control-ui-update-cache.node, app/document-reload-owners, app/early-gateway, app/openclaw-id-document, app/public-assets, app/stale-chunk-reload-listener, app/stale-chunk-reload, build-info
- Browser tests in src/e2e matched by name: approval-bootstrap, background-startup, boot-module-boundaries, bootstrap-ui-preferences, browser-bootstrap, browser-stream-startup, chat-boot-composer, chat-boot-optional-requests, chat-boot-render-storm, chat-cold-load-anchor, chat-flow.catalog-bootstrap, chat-menu-idle-warmup, chat-startup-priority, chat-startup-progress, chat-startup-wait, chat-swarm-describe-churn, chat-swarm-history, chat-swarm-lifecycle, chat-transcript-cold-resize, chat-warm-foreground, control-ui-boot-capture, dashboard-cold-load, gateway-startup-backoff, new-session-page.catalog-bootstrap, new-session-page.cloud-startup-failure, new-session-page.cloud-startup, new-session-page.cloud-startup.recovery, new-session-page.config-startup, service-worker-update, session-progress-startup, sidebar-boot-imports, team-scale-cold-load, theme-boot, theme-startup.real-gateway, warm-boot, warm-history-subscription, warm-join, workspace-panel-startup

### S05 `shared/ui` (M)

Depends on: S01 core/adapters. Reading depth: partly read.

Small leaf controls and state blocks used everywhere.
- Needs: icon by name (data files are Solid-free), brand and keyboard icon, icon-only button with accessible label and tooltip, copy button with copied and failed states, switch, checkbox, radio, keyboard shortcut hint, inline alert with tone, action and dismiss, loading state with status role, loading skeleton, refresh button with busy state, text truncated in the middle, relative and elapsed time, secret input with reveal, QR code, tab list, stroke icon, header search that collapses on small screens, error block for a view that failed to load (with a stale-build case), error details with raw text, theme brand icon, channel icon and avatar, sparkline tile.
- `shell-layout-owner.ts` and its traits provider are here because settings pages read them.
- States: disabled, busy, error; every icon-only control has a name; Retry buttons name what they retry.
- ui/AGENTS.md asks for zero layout shift at 400, 820 and 1280 px. Give busy and error states the same size as idle.

Source: 46 files, 4,399 lines (F 2,128, P 23, S 2,248).

- Import unchanged (F): c/copy-button-state.ts 107, c/error-presentation.ts 8, c/icon-data-brand.ts 32, c/icon-data-navigation.ts 422, c/icon-data-neutral.ts 35, c/icon-data-status.ts 9, c/icon-data-tools.ts 475, c/icon-data-types.ts 70, c/icon-data.ts 700, c/neutral-mark-geometry.ts 8, c/neutral-mark-svg.ts 7, c/scroll-state-observer.ts 124, c/scroll-state.ts 23, c/solid/radio-navigation.ts 33, c/solid/shadow-styles.ts 68, c/theme-brand-label.ts 7
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/solid/text-overflow.ts 23
- Rewrite (S): app/shell-layout-owner.ts 138, app/shell-layout-traits-solid.tsx 28, c/config-error.tsx 49, c/elapsed-time.tsx 36, c/plugin-theme-artwork.tsx 21, c/relative-time.tsx 40, c/sensitive-input.tsx 90, c/solid/channel-avatar.tsx 67, c/solid/channel-icon.tsx 43, c/solid/checkbox.tsx 21, c/solid/copy-button.tsx 72, c/solid/header-search.tsx 253, c/solid/icon-button.tsx 71, c/solid/icon.tsx 104, c/solid/inline-alert.tsx 85, c/solid/kbd.tsx 127, c/solid/lazy-view-error.tsx 179, c/solid/loading-skeleton.tsx 135, c/solid/loading-state.tsx 22, c/solid/middle-truncated.tsx 59, c/solid/qr-code.tsx 46, c/solid/radio.tsx 38, c/solid/refresh-button.tsx 23, c/solid/scroll-state.ts 41, c/solid/stroke-icon.tsx 17, c/solid/switch.tsx 112, c/solid/tabs.tsx 107, c/sparkline-tile.tsx 186, c/theme-brand-icon.tsx 38
- Gateway methods named in these files: none
- i18n prefixes (key count): common 7, lazyView 5, agentStartup 2, chat 1
- Imports from pages/: plugins/icon-loader.ts, plugins/presentation.tsx
- Tests (28, 3,404 lines): app/shell-layout-traits-solid, c/control-theme.browser, c/copy-button, c/elapsed-time, c/form-controls.browser, c/hand-icon.browser, c/lazy-entry-feedback, c/scroll-state-observer, c/sensitive-input, c/sessions-hub-tabs, c/shell-chrome, c/solid/channel-avatar, c/solid/copy-button, c/solid/icon, c/solid/kbd, c/solid/middle-truncated.browser, c/solid/middle-truncated, c/solid/palette-update-isolation.browser, c/solid/presentation-primitives, c/solid/retry-action, c/solid/shortcut-badges.browser, c/solid/stroke-icon, c/solid/tabs, c/solid/text-overflow.browser, c/theme-brand-icon.browser, c/theme-brand-icon, c/web-awesome-accessibility.node, c/web-awesome-migration.node

### S06 `shared/dialogs` (L)

Depends on: S05 shared/ui. Reading depth: partly read.

Modal dialog, confirm dialog, text input dialog, one-time secret dialog, toast host (`lib/toast.ts`, `lib/toast-host.tsx` also belong to this unit).
- Also rewrite `lib/toast-notice.tsx` 288, `lib/toast-view.tsx` 98 and `lib/toast-host.tsx` 99; the source list below omits them.
- Modal behaviour in `modal-dialog.tsx` (579 lines): initial focus callback, return focus target (dispatches `openclaw:restore-focus`), focus trap, background inert, scroll lock with gutter, stacking of several modals, cancel event that the owner may refuse, native browser view occlusion, `openclaw:native-modal-state` window event.
- API that neutral code calls: `showConfirmDialog`, `showConfirmChoiceDialog`, `showInputDialog`, `withPromiseModalHost`, `showToast`. Keep names, argument types and promise results. Mapping `promise-modal-host.ts` and `confirm-dialog-loading.tsx` frees more P files in shared/session-actions.
- Footer order: dismiss first, primary last. Toasts: severities success, info, warning, error, progress; lanes top-center, top-right and anchored; 3 visible at most; optional action and undo.

Source: 16 files, 3,059 lines (F 681, P 1,169, S 1,209).

- Import unchanged (F): c/confirm-dialog-types.ts 27, c/focus-navigation.ts 48, c/overlay-registry.ts 552, c/overlay-types.ts 54
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/confirm-cron-job-removal.ts 12, c/confirm-dialog.ts 30, c/overlay-anchor.ts 522, c/overlay-lifecycle.ts 605
- Rewrite (S): c/confirm-dialog-loading.tsx 31, c/confirm-dialog-view.tsx 167, c/input-dialog.tsx 204, c/modal-dialog.tsx 579, c/promise-modal-host.ts 78, c/secret-reveal-dialog.tsx 85, c/solid/dialog-header.tsx 40, c/solid/modal-dialog.tsx 25
- Gateway methods named in these files: none
- i18n prefixes (key count): common 5, cron 3
- Tests (11, 3,458 lines): c/confirm-dialog.browser, c/confirm-dialog, c/input-dialog, c/modal-dialog.browser, c/modal-dialog, c/modal-focus-visibility.browser, c/overlay-anchor.browser, c/overlay-lifecycle.browser, c/overlay-shadow.browser, c/promise-modal-host-loading, c/solid/modal-dialog

### S07 `shared/floating` (XL)

Depends on: S06 shared/dialogs. Reading depth: partly read.

Menus, popovers, tooltips, hover cards.
- The overlay registry, lifecycle rules, menu runtime, menu navigation and tooltip owner are mostly class F or P; the overlay registry and lifecycle come from the dialog unit. The Solid part is the rendering plus `menu-machine.ts` (zag adapter), `portaled-hovercard.ts` and `overlay-control.ts`.
- Menu needs: groups, headings, separators, submenus, checkbox and radio items, form controls inside the menu, items with links, detail text or custom content, danger items, disabled items that keep focus, inline navigation error, item shortcuts, context-menu position by point, phone sheet on small screens.
- Tooltip: hover and focus delay, Escape consumes the tooltip first, text taken from the title attribute.
- Hover card: hover intent, focus entry, keeps open while the pointer moves to it.
- Rule: nested overlays close in stack order and return focus to the trigger.
- Check first whether the chosen design-system menu can host this. If not, keep the neutral runtime and restyle.

Source: 29 files, 5,315 lines (F 2,769, P 230, S 2,316).

- Import unchanged (F): c/composer-menu.ts 53, c/lazy-hovercard-registration.ts 66, c/menu-shortcut-activation.ts 31, c/menu-shortcuts.ts 59, c/menu-spacing.ts 73, c/menu-surface.ts 45, c/solid/menu-form-controls.ts 28, c/solid/menu-navigation.ts 87, c/solid/menu-runtime-props.ts 36, c/solid/menu-runtime.ts 701, c/tooltip-content.ts 81, c/tooltip-mutations.ts 140, c/tooltip-owner.ts 707, c/tooltip-title.ts 310, c/tooltip.ts 327, c/transient-container.ts 25
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/textarea-token-anchor.ts 230
- Rewrite (S): c/app-sidebar-dropdown.tsx 125, c/menu-shortcut.tsx 19, c/portaled-hovercard-focus.ts 51, c/portaled-hovercard.ts 589, c/solid/menu-heading.tsx 24, c/solid/menu-machine.ts 414, c/solid/menu-navigation-error.tsx 17, c/solid/menu-trigger.tsx 18, c/solid/menu.tsx 700, c/solid/overlay-control.ts 106, c/solid/popover.tsx 124, c/solid/tooltip.tsx 129
- Gateway methods named in these files: none
- i18n prefixes (key count): lazyView 1
- Tests (26, 7,041 lines): c/composer-menu, c/menu-check-alignment.browser, c/menu-surface.browser, c/menu-surface, c/portaled-hovercard-focus, c/portaled-hovercard.browser, c/portaled-hovercard, c/solid/menu-focus-visibility.browser, c/solid/menu-frozen-contract.browser, c/solid/menu-machine.browser, c/solid/menu-native-contract.browser, c/solid/menu-navigation.browser, c/solid/menu-shadow.browser, c/solid/overlay-style.browser, c/solid/popover.browser, c/solid/textarea-token-anchor.browser, c/solid/tooltip-effect.browser, c/solid/tooltip, c/tooltip-content, c/tooltip-lazy, c/tooltip-loading, c/tooltip-title.browser, c/tooltip.browser, c/tooltip.escape-hover.browser, c/tooltip, c/transient-container.browser

### S08 `shared/select` (L)

Depends on: S07 shared/floating. Reading depth: partly read.

Select picker, multi-select, phone sheet, emoji search.
- Single select with search, groups, descriptions, leading artwork, disabled reasons, loading and error rows, clear action, windowed rendering for long lists (model lists from 500 entries); becomes a bottom sheet with swipe-to-close on phones.
- Multi-select with removable chips.

Source: 17 files, 2,307 lines (F 113, P 69, S 2,125).

- Import unchanged (F): c/select-picker-search.ts 19, c/select-picker-sheet-swipe.ts 21, c/select-picker-types.ts 52, c/session-icon-choices.ts 21
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/select-picker.ts 61, c/solid/phone-sheet-layout.ts 8
- Rewrite (S): c/emoji-search-panel.tsx 115, c/multi-select.tsx 334, c/select-picker-phone-sheet.tsx 51, c/select-picker-presentation.tsx 95, c/select-picker-view.tsx 721, c/select-picker-window.tsx 139, c/session-icon-glyph-solid.tsx 19, c/session-icon-picker-solid.tsx 462, c/solid/channel-picker.tsx 19, c/solid/phone-sheet.tsx 151, c/solid/select-picker.tsx 19
- Gateway methods named in these files: none
- i18n prefixes (key count): sessionsView 8, common 7. Lazy English catalogs: en-session-menu
- Tests (4, 1,869 lines): c/multi-select.browser, c/select-picker.behavior.browser, c/select-picker.browser, c/solid/phone-sheet.browser

### S09 `shared/panel` (M)

Depends on: S07 shared/floating. Reading depth: partly read.

Building blocks for docks and side panels.
- Dock layout (right, bottom, main; open state and size saved per panel), resizable divider by pointer and keyboard, closable and reorderable tab strip with overflow, panel empty state, panel skeleton, refresh status line.
- `panel-toggle-contract.ts` (window events) and `dock-panel-layout.ts` (storage keys `openclaw.<name>.panel.v1`) stay unchanged.

Source: 19 files, 1,631 lines (F 713, P 51, S 867).

- Import unchanged (F): c/details-section-motion-options.ts 4, c/details-section-motion.ts 22, c/dock-layout.ts 311, c/dock-panel-layout.ts 100, c/dock-panel-styles.ts 7, c/panel-hosted-tabs.ts 55, c/panel-presentation-lifecycle.ts 57, c/panel-refresh-status-state.ts 42, c/panel-tab-strip-styles.ts 11, c/panel-tab-strip-types.ts 18, c/panel-toggle-contract.ts 86
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/near-viewport-observer.ts 51
- Rewrite (S): c/dock-layout-solid.tsx 34, c/panel-tab-strip-solid.tsx 397, c/resizable-divider.ts 197, c/solid/panel-empty-state.tsx 34, c/solid/panel-icon-button.tsx 29, c/solid/panel-loading-skeleton.tsx 149, c/solid/panel-refresh-status.tsx 27
- Gateway methods named in these files: none
- i18n prefixes (key count): common 2
- Tests (9, 2,058 lines): c/dock-panel-layout, c/dock-panel-styles.browser, c/panel-loading-skeleton, c/panel-refresh-status, c/panel-tab-strip-solid, c/panel-tab-strip-styles.node, c/panel-tab-strip.browser, c/panel-tab-strip, c/resizable-divider

### S10 `shared/settings-kit` (L)

Depends on: S08 shared/select. Reading depth: partly read.

Page and settings layout pieces. This unit unlocks most pages (settings-ui is used by 33 page folders, settings-workspace by 31).
- Needs: page header with title, subtitle, docs link and actions; section with header; group; row with label, help, control and status; navigation row; toggle row; segmented choice; disclosure row; select row; secret input; empty, unavailable and skeleton blocks; retry action; hub header with tabs and floating actions; catalog discovery chips and sections; option card.
- A row carries a stable setting identity (`SettingsRowIdentity`) so search results and `#hash` links can scroll to and flash it. Keep the ids.
- States per row: saving, saved, error, read-only with a reason, modified.

Source: 12 files, 1,384 lines (F 77, P 0, S 1,307).

- Import unchanged (F): c/hub-tabs-focus.ts 37, c/solid/settings-ui.types.ts 40
- Rewrite (S): c/option-card.tsx 153, c/solid/catalog-discovery.tsx 84, c/solid/floating-header-actions.tsx 12, c/solid/hub-page-header.tsx 75, c/solid/hub-tabs.tsx 115, c/solid/settings-disclosure.tsx 109, c/solid/settings-section-help.tsx 43, c/solid/settings-select.tsx 28, c/solid/settings-ui.tsx 668, c/solid/settings-workspace.tsx 20
- Gateway methods named in these files: none
- i18n prefixes (key count): common 4, optionCard 2. Lazy English catalogs: en-route-subtitles
- Tests (9, 1,114 lines): c/hub-tabs.browser, c/hub-tabs, c/option-card, c/settings-ui.browser, c/solid/catalog-discovery, c/solid/floating-header-actions, c/solid/hub-tabs.browser, c/solid/settings-select, c/solid/settings-ui

### S11 `shared/lightbox` (M)

Depends on: S06 shared/dialogs, S09 shared/panel. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Image and video viewer.
- Zoom, pan, reset by keyboard and pointer, previous and next, download, open original; states loading detail, detail failed, load failed.

Source: 9 files, 1,644 lines (F 219, P 0, S 1,425).

- Import unchanged (F): c/image-lightbox-files.ts 82, c/image-lightbox-keyboard.ts 28, c/image-lightbox-transition.ts 67, c/image-lightbox.types.ts 42
- Rewrite (S): c/image-lightbox-content.tsx 818, c/image-lightbox-context.ts 4, c/image-lightbox-gallery.ts 276, c/image-lightbox-view.tsx 212, c/image-lightbox.tsx 115
- Gateway methods named in these files: none
- i18n prefixes (key count): chat 14, common 3. Lazy English catalogs: en-chat-media
- Tests (4, 1,309 lines): c/image-lightbox-gallery, c/image-lightbox-lazy, c/image-lightbox.browser, c/image-lightbox
- Browser tests in src/e2e matched by name: chat-image-lightbox

### S12 `shared/content` (L)

Depends on: S07 shared/floating, S11 shared/lightbox, S09 shared/panel. Reading depth: partly read.

Markdown, code and file preview.
- The parser, sanitizer and code block logic are neutral . Rewrite only the hosts: sanitized HTML host, markdown host with event delegation, expand table, diagram options.
- The host must insert already sanitized HTML. In Angular set it through one reviewed directive; do not bypass sanitization per page.
- Needs: copy code, copy path, JSON view toggle, expandable table, diagram with error fallback, external image shown only on request, truncated marker, GitHub and file link hover cards.
- File preview: searchable file list with count, read-only viewer, copy, empty and no-match states.
- States: streaming text (updates often, keep the selection), highlighter not loaded yet, stale chunk.

Source: 52 files, 8,331 lines (F 3,399, P 3,028, S 1,904).

- Import unchanged (F): c/code-language.ts 17, c/file-kind.ts 90, c/github-link-eligibility.ts 61, c/github-link-target.ts 36, c/markdown-assistant-transcript.ts 121, c/markdown-block-presentation.ts 3, c/markdown-code-highlight-chunks.ts 54, c/markdown-code-highlight.worker.ts 23, c/markdown-copy.ts 34, c/markdown-details.ts 375, c/markdown-emoji.ts 36, c/markdown-file-links.ts 204, c/markdown-file-tooltip.ts 91, c/markdown-github-refs.ts 125, c/markdown-highlight-runtime.ts 50, c/markdown-human-mentions.ts 154, c/markdown-icon.ts 24, c/markdown-json.ts 106, c/markdown-link-boundary.ts 12, c/markdown-link-display.ts 189, c/markdown-math-element.ts 141, c/markdown-math-sanitizer.ts 64, c/markdown-math.runtime.ts 158, c/markdown-math.ts 204, c/markdown-raw-content.ts 108, c/markdown-render-options.ts 52, c/markdown-sanitizer.ts 430, c/markdown-session-links.ts 266, c/markdown-streaming-state.ts 54, c/markdown-text-replacements.ts 67, c/markdown-text.ts 24, c/markdown-windows-paths.ts 26
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/markdown-blocks-owner.ts 250, c/markdown-code-highlight.ts 357, c/markdown-live.ts 156, c/markdown-parser.ts 681, c/markdown-streaming.ts 458, c/markdown-table-dialog.ts 70, c/markdown-tokens.ts 385, c/markdown-visible-text.ts 282, c/markdown.ts 389
- Rewrite (S): c/file-preview-document.tsx 71, c/file-preview-modal.tsx 481, c/markdown-code-blocks.ts 313, c/markdown-dom-ref.ts 123, c/markdown-element-refs-solid.ts 77, c/markdown-live-loader.ts 3, c/markdown-mermaid.tsx 375, c/markdown-tables.ts 384, c/solid/highlighted-json.tsx 14, c/solid/markdown-html.tsx 37, c/solid/sanitized-html.tsx 26
- Gateway methods named in these files: none
- i18n prefixes (key count): filePreview 14, chat 13, common 9, lazyView 2, sessionsView 1. Lazy English catalogs: en-chat-media, en-code-blocks, en-file-preview
- Tests (37, 7,538 lines): c/file-preview-modal.browser, c/file-preview-modal, c/github-link-target, c/markdown-audio-transcript, c/markdown-cjk-html, c/markdown-clipboard.browser, c/markdown-code-highlighting.browser, c/markdown-code-tools.browser, c/markdown-community-math, c/markdown-details, c/markdown-document, c/markdown-dom-ref, c/markdown-element-refs-solid, c/markdown-emoji, c/markdown-file-links, c/markdown-file-tooltip.browser, c/markdown-github-footer, c/markdown-hex-colors.browser, c/markdown-highlight, c/markdown-links, c/markdown-live-loading, c/markdown-math-budget, c/markdown-math.browser, c/markdown-math.node, c/markdown-mermaid-expansion.browser, c/markdown-mermaid-native.browser, c/markdown-mermaid.runtime.browser, c/markdown-mermaid, c/markdown-streaming-highlight, c/markdown-streaming-security.browser, c/markdown-streaming, c/markdown-tables.browser, c/markdown-tables, c/markdown-template-links, c/markdown.progress.node, c/markdown, c/solid/sanitized-html

### S13 `shared/brand` (M)

Depends on: S08 shared/select. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Mascot, animated pet, theme icon and artwork, rotating working phrase, appearance picker.
- Art, palettes, plans and lore are neutral data. Only the renderers are Solid.
- Motion stops with reduced motion and when the page is hidden. Storage: `openclaw.control.lobsterdex.v1` and `openclaw.control.lobsterpet.*`.
- Avatars use some of the art, so shared/identity needs it. The animated pet itself can wait.

Source: 31 files, 5,964 lines (F 3,543, P 115, S 2,306).

- Import unchanged (F): c/lobster-dex.ts 176, c/lobster-pet-audio.ts 44, c/lobster-pet-contract.ts 138, c/lobster-pet-identity.ts 238, c/lobster-pet-interactions.ts 113, c/lobster-pet-lore.ts 217, c/lobster-pet-moon.ts 10, c/lobster-pet-owner.ts 665, c/lobster-pet-palettes.ts 60, c/lobster-pet-plans.ts 367, c/lobster-pet-scene.ts 287, c/lobster-pet-timers.ts 30, c/lobster-pet-traffic.ts 182, c/mascot-animator.ts 482, c/mascot-canvas.ts 375, c/mascot-pose.ts 159
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/lobster-favicon.ts 12, c/lobster-image.ts 103
- Rewrite (S): c/appearance-picker.tsx 107, c/lobster-hat-sprites.tsx 28, c/lobster-pet-artwork.tsx 572, c/lobster-pet-dismiss-menu.tsx 78, c/lobster-pet-look.tsx 10, c/lobster-pet-scene-view.tsx 346, c/lobster-pet-sprite.tsx 16, c/lobster-pet-sprites-wild.tsx 363, c/lobster-pet-sprites.tsx 325, c/lobster-pet.tsx 107, c/openclaw-mascot.tsx 174, c/theme-flair-artwork.tsx 82, c/working-phrase-solid.tsx 98
- Gateway methods named in these files: none
- i18n prefixes (key count): common 2, quickSettings 1. Lazy English catalogs: en-chat-composer
- Tests (13, 1,968 lines): c/appearance-picker.browser, c/lobster-dex, c/lobster-favicon.browser, c/lobster-pet-geometry, c/lobster-pet-look.browser, c/lobster-pet-scene-view, c/lobster-pet-variants, c/lobster-pet-visitors, c/lobster-pet, c/mascot-animator, c/openclaw-mascot, c/theme-mode-toggle.browser, c/working-phrase

### S14 `shared/identity` (L)

Depends on: S08 shared/select, S13 shared/brand. Reading depth: partly read.

Avatars and people or agent references.
- Needs: agent and user avatar with image, emoji and initials fallback, load error fallback, status ring and hat; owner chip; stacked viewers with overflow count; agent select with creator tree; agent scope control (one agent or all); create agent dialog; emoji picker; person reference with hover card; person activity card.
- Permissions: creating an agent needs `operator.admin` and a gateway that advertises the method.

Source: 21 files, 2,784 lines (F 172, P 312, S 2,300).

- Import unchanged (F): c/agent-avatar-hat.ts 16, c/agent-select-types.ts 12, c/person-activity-data.ts 109, c/person-activity-link.ts 35
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/agent-select-registration.ts 30, c/solid/person-reference.runtime.ts 282
- Rewrite (S): c/agent-avatar-face.tsx 70, c/agent-create-dialog.tsx 248, c/agent-emoji-picker.tsx 107, c/agent-row-chip.tsx 47, c/agent-scope-control.tsx 106, c/agent-select.tsx 243, c/person-activity-card.tsx 429, c/person-activity-link-solid.tsx 45, c/solid/agent-avatar.tsx 52, c/solid/identity-avatar-image.tsx 110, c/solid/identity-avatar-view.ts 41, c/solid/identity-avatar.tsx 193, c/solid/person-reference-label.tsx 45, c/solid/person-reference.tsx 241, c/solid/viewer-facepile.tsx 323
- Gateway methods named in these files: `agents.avatar.generate`, `sessions.create`, `users.mentionable`
- i18n prefixes (key count): presence 10, agents 9, common 5, agentChip 3, agentScope 2, sessionHovercard 1. Lazy English catalogs: en-agent-creation, en-chat-composer, en-settings
- Imports from pages/: agents/avatar-image.ts, agents/avatar-picker.tsx, chat/chat-spawned-subagent.ts
- Tests (18, 3,618 lines): c/agent-avatar-face, c/agent-avatar-hat, c/agent-avatar-lifecycle, c/agent-create-dialog.browser, c/agent-create-dialog, c/agent-emoji-picker.browser, c/agent-row-chip, c/agent-scope-control, c/agent-select-opening.browser, c/agent-select, c/identity-avatar-view, c/person-activity-card, c/person-activity-data, c/person-activity-link-solid, c/solid/identity-avatar, c/solid/identity-components, c/solid/person-reference, c/viewer-facepile

### S15 `shared/model` (M)

Depends on: S10 shared/settings-kit. Reading depth: partly read.

Provider icon, configured provider icon, model picker.
- Model picker: grouped by provider, favourites, search, windowed above 500 entries, unavailable reasons.

Source: 8 files, 1,440 lines (F 342, P 0, S 1,098).

- Import unchanged (F): c/model-picker-options.ts 124, c/provider-icon-data.ts 218
- Rewrite (S): c/solid/configured-provider-icon.tsx 79, c/solid/decision-model-picker.tsx 17, c/solid/model-picker.tsx 168, c/solid/model-settings-rows.tsx 394, c/solid/provider-icon.tsx 70, c/solid/provider-usage.tsx 370
- Gateway methods named in these files: none
- i18n prefixes (key count): usage 13, modelProviders 12, quickSettings 2, chat 2, agents 1. Lazy English catalogs: en-model-controls, en-provider-usage, en-settings
- Tests (5, 1,172 lines): c/decision-model-picker.browser, c/provider-icon-data, c/solid/model-picker.browser, c/solid/provider-icon, c/solid/provider-usage

### S16 `shared/step-dialog` (M)

Depends on: S10 shared/settings-kit, S15 shared/model. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Step controls for gateway-driven wizards (model sign-in and setup).
- Step kinds: text, secret, select, multi-select, confirm, browser sign-in, device code with expiry countdown and copy, progress.
- States: starting, waiting, still waiting, expiring soon, expired, cancelled, cancel failed, tab did not open.
- Imports `pages/model-setup/state.ts` and `wizard-runner.ts` (check with the model-setup spec owner).

Source: 3 files, 1,211 lines (F 0, P 0, S 1,211).

- Rewrite (S): c/wizard-login-controller.tsx 224, c/wizard-sign-in.tsx 299, c/wizard-step-controls.tsx 688
- Gateway methods named in these files: none
- i18n prefixes (key count): modelSetup 25, common 3, modelProviders 1, chat 1. Lazy English catalogs: en-model-setup, en-settings
- Imports from pages/: model-setup/state.ts, model-setup/wizard-runner.ts, model-setup/wizard-view-solid.tsx
- Tests (2, 656 lines): c/wizard-login-controller, c/wizard-step-controls

### S17 `shared/config-form` (XL)

Depends on: S10 shared/settings-kit. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Schema-driven settings form.
- The analysis and rules are neutral (16 F files, 2,771 lines). Rewrite the node renderers (3,849 lines).
- Needs: text, number, boolean, enum with "auto", object, list with add and remove, map with key rename, secret with reveal and stored marker, JSON fallback editor, unsupported-type notice, advanced section toggle, search filter, per-field error and help.
- Rules: redacted secrets cannot be renamed or shown; invalid drafts stay in the field and are reported, never sent.
- If one agent cannot finish it, split inside the folder by scalar fields first, then collections.

Source: 25 files, 6,620 lines (F 2,771, P 0, S 3,849).

- Import unchanged (F): c/config-form-structured-draft.ts 37, c/config-form.analyze.ts 596, c/config-form.array-items.ts 133, c/config-form.constraints.ts 520, c/config-form.help.ts 58, c/config-form.label-context.ts 19, c/config-form.labels.ts 137, c/config-form.leaf-fields.ts 38, c/config-form.meta.ts 53, c/config-form.node.collection.ts 275, c/config-form.node.shared.ts 212, c/config-form.numeric.ts 84, c/config-form.scalar-edit.ts 64, c/config-form.search.ts 222, c/config-form.shared.ts 156, c/config-form.tiers.ts 167
- Rewrite (S): c/config-form-collection-draft.tsx 315, c/config-form-structured-draft.tsx 118, c/config-form.node.collection-map.tsx 333, c/config-form.node.collection.tsx 632, c/config-form.node.scalar.tsx 706, c/config-form.node.shared.tsx 574, c/config-form.node.tsx 465, c/config-form.render.tsx 420, c/config-form.secret-field.tsx 286
- Gateway methods named in these files: none
- i18n prefixes (key count): configForm 42, common 3, quickSettings 1, configView 1. Lazy English catalogs: en-settings
- Tests (30, 6,524 lines): c/config-form-array-drafts.browser, c/config-form-array-identity, c/config-form-array-integrity.browser, c/config-form-collection-defaults.browser, c/config-form-composition-integrity.browser, c/config-form-copy-on-write, c/config-form-draft-lifecycle, c/config-form-field-help.browser, c/config-form-inherited-defaults.browser, c/config-form-integrity.browser, c/config-form-map-integrity.browser, c/config-form-map-keys.browser, c/config-form-nested-array-integrity.browser, c/config-form-nested.browser, c/config-form-number-step-range.browser, c/config-form-number-step.browser, c/config-form-rejection-integrity.browser, c/config-form-required.browser, c/config-form-scalar-integrity.browser, c/config-form-scalar-validation.browser, c/config-form-stored-secret.browser, c/config-form-union-integrity.browser, c/config-form.browser, c/config-form.constraints, c/config-form.help.node, c/config-form.label-context.node, c/config-form.labels.node, c/config-form.search.node, c/config-form.secret-field, c/config-form.tiers

### S18 `shared/cards` (M)

Depends on: S14 shared/identity, S12 shared/content. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Domain tiles used by several pages: automation card and row menu, automation reset review, list "load more", plugin and template artwork, template reference, skill file hover card, workspace icon, registry category icon, capacity meters, build label.
- The automation row menu runs, clones, marks read and removes jobs (cron methods in the table below).

Source: 20 files, 1,673 lines (F 74, P 0, S 1,599).

- Import unchanged (F): c/sidebar-build-chip-format.ts 40, c/workspace-icon-source.ts 34
- Rewrite (S): c/automation-card.tsx 30, c/automation-reset-review.tsx 161, c/automation-row-menu.tsx 163, c/cron-jobs-pagination.tsx 35, c/plugin-artwork.tsx 57, c/sidebar-build-chip.tsx 172, c/skill-file-hovercard-content.tsx 109, c/skill-file-hovercard.tsx 260, c/solid/capacity-meter.tsx 54, c/solid/catalog-page-sentinel.tsx 30, c/solid/plugin-svg-icon.tsx 44, c/solid/registry-category-icon.tsx 104, c/solid/template-category-icon.tsx 10, c/solid/worker-capacity.tsx 54, c/template-reference-artwork.tsx 30, c/template-reference-surface.tsx 15, c/template-reference-view.tsx 198, c/workspace-icon.tsx 73
- Gateway methods named in these files: `cron.remove`, `skills.files.get`
- i18n prefixes (key count): cron 10, filePreview 9, aboutPage 6, templatesCatalog 5, openclawId 4, common 3, capacityMeter 3, attention 1, chat 1. Lazy English catalogs: en-chat-session-optional, en-cron, en-file-preview, en-openclaw-id-dialogs, en-sidebar-attention, en-templates, en-worker-capacity
- Imports from pages/: agents-home/template-artwork.tsx, agents-home/templates-catalog-client.ts, agents-home/templates-catalog-dialog.tsx, chat/components/chat-attachment-viewport.ts, plugins/plugin-icon-owner.ts
- Tests (5, 511 lines): c/capacity-meter, c/channel-picker, c/sidebar-build-chip.node, c/sidebar-build-chip, c/skill-file-hovercard

### S19 `shared/session-view` (XL)

Depends on: S14 shared/identity, S12 shared/content. Reading depth: partly read.

How one session looks everywhere: title, owner, state badges, colour, background, hover card, progress card.
- Hover card: agent, branch, pull requests with checks, machine and resource use, participants, linked channel, notes.
- Progress card: steps with state, note, refresh, dismiss and restore, delegated, queued, offline and waiting states.
- Attention state is computed by `session-attention.ts` and must match the sidebar.
- Import `session-lineage.ts`, `session-row-*` and `session-progress-card.ts` unchanged.

Source: 37 files, 7,001 lines (F 2,072, P 89, S 4,840).

- Import unchanged (F): c/session-attention-icon-registry.ts 11, c/session-attention-presentation.ts 59, c/session-background-contrast.ts 114, c/session-background-image.ts 106, c/session-background-opacity.ts 1, c/session-hovercard.ts 112, c/session-leading-indicator.ts 37, c/session-lineage.ts 628, c/session-machine.ts 13, c/session-mutation-scope.ts 110, c/session-panel-toggle-buffer.ts 81, c/session-progress-card.ts 218, c/session-progress-disclosure.ts 113, c/session-progress-hovercard-registration.ts 68, c/session-progress-hovercard-target.ts 39, c/session-row-badge-presentation.ts 233, c/session-row-subtitle.ts 129
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/session-run-visibility-controller.ts 89
- Rewrite (S): c/session-attention.ts 210, c/session-background-host.tsx 84, c/session-background-layout-context.tsx 34, c/session-background-view.tsx 38, c/session-background.tsx 397, c/session-color.tsx 21, c/session-details.ts 144, c/session-git-diff.tsx 50, c/session-hovercard-solid.tsx 630, c/session-owner-filter.ts 199, c/session-owner-menu.ts 88, c/session-progress-card-content.tsx 227, c/session-progress-card-solid.tsx 711, c/session-progress-card-view.tsx 137, c/session-progress-disclosure-binding.ts 530, c/session-progress-hovercard.runtime.tsx 625, c/solid/session-owner-chip.tsx 137, c/solid/session-presentation.tsx 563, c/solid/session-title-placeholder.tsx 15
- Gateway methods named in these files: `question.list`
- i18n prefixes (key count): sessionProgressCard 16, sessionHovercard 16, sessionsView 10, chat 5, common 3. Lazy English catalogs: en-github, en-session-progress
- Imports from pages/: chat/components/chat-transcript-scroll-events.ts
- Tests (26, 5,405 lines): c/session-attention, c/session-background.browser, c/session-background, c/session-channel-identity, c/session-glyph.browser, c/session-hovercard.locale, c/session-hovercard, c/session-owner-chip.browser, c/session-owner-chip, c/session-owner-filter, c/session-panel-toggle-buffer, c/session-people-search.browser, c/session-people-search, c/session-progress-card-projection, c/session-progress-card-refresh, c/session-progress-card-view, c/session-progress-card, c/session-progress-disclosure-controller, c/session-progress-disclosure, c/session-progress-hovercard-provider.browser, c/session-progress-hovercard-target, c/session-progress-hovercard.browser, c/session-row-badges, c/session-row-subtitle, c/session-row-visibility, c/session-title-target-registration
- Browser tests in src/e2e matched by name: session-progress-disclosure, session-progress-hovercard-catalog, session-progress-hovercard-commentary, session-progress-hovercard, session-progress-hovercard.navigation, session-progress-hovercard.real-gateway, session-progress-live-placement, session-progress-motion, session-progress-polish, session-progress-preference, session-progress-refresh, session-progress-runtime, session-progress-scroll, session-progress-startup, session-progress-submit, session-progress-widget

### S20 `shell/outlet` (L)

Depends on: S02 core/routing, S05 shared/ui. Reading depth: main sources read.

Renders the active route.
- Retained routes stay mounted (`retainOnNavigate`, `renderOwnerKey`); others are replaced. The previous page stays visible until the next is ready (`settlePresentation`).
- States: loading, agent database still starting (automatic retry), empty, not found with a link to chat, inline error, full error, stale chunk (offers reload), sign-in restored (automatic retry).
- MCP app pages can delay unmounting. Focus moves to the main region on a real navigation only.
- Move `selectRenderedRouteMatch` (pure) out of `router-outlet-presentation.ts`, because `app-host-route-state.ts` needs it.

Source: 7 files, 1,281 lines (F 54, P 0, S 1,227).

- Import unchanged (F): app/route-elements.ts 54
- Rewrite (S): app/app-shell-component-boundary.tsx 165, app/app-shell-loader.tsx 93, app/navigation-surface-view.tsx 93, app/route-element-ref.ts 10, app/router-outlet-presentation.ts 241, app/router-outlet.tsx 625
- Gateway methods named in these files: none
- i18n prefixes (key count): connection 3, routeNotFound 3, lazyView 2, attention 1
- Tests (9, 1,737 lines): app/navigation-surface-view.stale-build, app/navigation-surface-view, app/router-outlet-chat, app/router-outlet-legacy, app/router-outlet-presentation, app/router-outlet-solid, app/router-outlet-stale-render, app/router-outlet.browser, app/router-outlet
- Browser tests in src/e2e matched by name: browser-route-handoff, chat-open-stale-cache, chat-snapshot-route, chat-stale-busy-follow-up, clawrouter-pool, control-ui-route-readiness, control-ui-stale-build-reload, dynamic-route-loader-count, lazy-route-error-layout, phone-stale-build-recovery, route-asset-requests, route-css, session-link-not-found, stale-build-recovery, stale-build-recovery.production, unknown-route.real-gateway, update-stale-git-refresh-proof

### S21 `shell/root` (L)

Depends on: S04 core/bootstrap, S20 shell/outlet, S06 shared/dialogs. Reading depth: main sources read.

Top-level switch and full-page modes.
- Order: unsupported focus target, focus browser, focus terminal or desktop, focus dashboard, login gate, approval document (`/approve`), question document (`/ask`), no access, normal shell. The pending gateway URL confirmation sits on top.
- Login gate shows when not connected, except: remote ingress, sign-in recovery with a stored device token on `/connection`, first connect pending, reconnecting, reload required, automatic connect pending.
- No access: connected but without self-read, approvals and pairing scopes, and not on the connection route. Text plus a "gateway settings" button.
- Gateway URL confirmation: shows the new address from the link, confirm or cancel. Never connect before confirmation.
- Browser sign-in recovery: HEAD probe of the bootstrap config (5 s timeout, 30 s minimum gap), silent renewal in a hidden frame (10 s), then a dialog with sign in, check again and dismiss; states checking, unavailable, still required. It guards page reload while a sign-in is needed.
- Focus dashboard states: loading, not found, error, ambiguous (choose a session), session.

Source: 8 files, 1,480 lines (F 126, P 0, S 1,354).

- Import unchanged (F): app/app-root-focus.ts 88, app/app-root-lit.ts 38
- Rewrite (S): app/app-root-focus-view.tsx 111, app/app-root-no-access.tsx 21, app/app-root.tsx 729, app/browser-auth-recovery-dialog.tsx 66, app/browser-auth-recovery.tsx 276, c/solid/gateway-url-confirmation.tsx 151
- Gateway methods named in these files: none
- i18n prefixes (key count): connection 18, common 5, dashboardDocument 3, chat 3, login 2, focus 1. Lazy English catalogs: en-connection-recovery, en-login, en-session-navigation
- Imports from pages/: approval/approval-page.tsx, chat/route-loader.ts, chat/session-route-choices.tsx, question/question-page.tsx
- Tests (2, 1,279 lines): app/app-root.warm-boot, app/browser-auth-recovery
- Browser tests in src/e2e matched by name: browser-auth-recovery, chat-attachment-focus, chat-composer-accessory-focus, chat-composer-focus, chat-desktop-disconnect-focus, chat-model-favorites-focus, chat-session-companion-focus, chat-session-companion-manual-open-focus, chat-split-close-focus, chat-transcript-focus, cron-validation-focus, desktop-document-mode, focused-dashboard-retry, github-reader-focus, keyboard-shortcuts-focus, secret-reveal-focus, settings-search-focus, workboard-filter-reset-focus

### S22 `shell/login` (L)

Depends on: S05 shared/ui, S03 core/capabilities. Reading depth: main sources read.

Login gate.
- Gateway address, secret with show and hide, setup code hint, Enter submits (ignored during IME composition), collapsible connection details, raw error text with a docs link, help steps with copyable commands when there is no error, refresh-page action, settings button when a device token is stored.
- Feedback is a value from `login-gate-feedback.ts`: placement form or status, tone pending, warn or danger, kinds pairing required, rejected, expired and busy (with countdown).
- Browser pairing card: idle, starting, waiting (code), reconnecting, cancelling, cancel failed, already approved, cancelled, failed with a reason. Only for a same-origin gateway, not remote or embedded. Logic: `lib/browser-pair.ts`.
- Pure presentation: a good first page to prove the stack.

Source: 4 files, 1,304 lines (F 0, P 424, S 880).

- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/login-gate-feedback.ts 424
- Rewrite (S): c/login-gate-browser-pair.tsx 143, c/login-gate-solid.tsx 699, c/solid/connect-command.tsx 38
- Gateway methods named in these files: none
- i18n prefixes (key count): login 25, connection 7, common 4. Lazy English catalogs: en-login
- Tests (4, 1,517 lines): c/login-gate-browser-pair, c/login-gate-refresh, c/login-gate, c/solid/connect-command
- Browser tests in src/e2e matched by name: browser-pair-code.real-gateway, connection-settings, login-gate

### S23 `shell/frame` (XL)

Depends on: S04 core/bootstrap, S20 shell/outlet, S10 shared/settings-kit, S09 shared/panel. Reading depth: main sources read.

Application shell around the outlet.
- Regions: skip link, top bar (drawer toggle or Back, title, notice, brand and environment label, page actions, search), side navigation or settings navigation, resizable divider, main content, floating update and attention card, first-connection view, docks, global dialogs, toasts, spoken connection status.
- First-connection view states: connecting, reconnecting, offline (Try again), pausing, paused, reload required (Reload).
- Read-only configuration notice: dismissable, docs link. Settings save status.
- Navigation: collapsed rail 52 px, saved width between NAV_WIDTH_MIN and NAV_WIDTH_MAX, automatic collapse when the center gets below 600/632 px, modal drawer with focus trap and swipe on small screens. Small means: up to 768 px, up to 900 px portrait on touch, landscape up to 932x500, native window up to 600 px.
- Connection feedback timers: recovery 2 s, flag 4 s.
- Global features (palette, approvals, pairing, assistant, docks, settings navigation) are later units. Provide a named slot with a lazy loader for each and leave it empty.
- Shortcuts: palette, terminal, home panel, new session, shortcut help, debug overlay, appearance, toggle sidebar, Escape (drawer, then settings level).
- `ui.command` events drive the UI from the gateway: sidebar, panel, navigate, split, template review, agent GitHub settings.
- Lazy features load on request with loading, error, retry and close states. A pending action survives a reload in sessionStorage `openclaw:lazy-event`.
- Files dropped outside an input are blocked. Document title: `(n) context - Brand - env`.
- Port the owner classes nearly line by line (`app-shell-gateway.ts`, `-panels`, `-components`, `-metadata` import unchanged) and write new templates.
- Idle preloading (`app-shell-idle.runtime.ts`) depends on the old build manifest. Replace it with Angular preloading or leave it out and say so.

Source: 37 files, 7,111 lines (F 2,243, P 1,769, S 3,099).

- Import unchanged (F): app/app-shell-components.ts 90, app/app-shell-gateway.ts 789, app/app-shell-locale-recovery.ts 9, app/app-shell-metadata.ts 51, app/app-shell-new-session.ts 49, app/app-shell-panels.ts 215, app/chat-input-owner.ts 33, app/lazy-custom-element.ts 26, app/lazy-shell-action.ts 85, app/mobile-nav-layout.ts 107, app/nav-drawer-swipe-loader.ts 40, app/nav-drawer-swipe.runtime.ts 191, app/navigation-auto-collapse.ts 34, app/navigation-surface.ts 146, app/panel-availability.ts 62, app/shell-content-style.ts 22, app/shell-viewport.ts 252, c/gateway-status.ts 13, c/gateway-vitals.ts 29
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): app/app-shell-chrome.ts 806, app/app-shell-navigation.ts 387, app/app-shell-view-callbacks.ts 55, app/app-shell-view-state.ts 521
- Rewrite (S): app/app-host.tsx 653, app/app-shell-docks.tsx 119, app/app-shell-idle.runtime.ts 339, app/app-shell-lazy-view.tsx 135, app/app-shell-presentation.ts 232, app/app-shell-view.tsx 714, app/shell-assistant-toggles.tsx 26, c/app-topbar-solid.tsx 191, c/solid/gateway-connection-view.tsx 164, c/solid/gateway-status.tsx 88, c/solid/gateway-vitals.tsx 197, c/solid/mobile-header-notice.tsx 69, c/solid/mobile-nav-toggle.tsx 46, c/solid/new-session-link.tsx 126
- Gateway methods named in these files: `chat.history`, `desktop.observe`, `openclaw.chat`, `sessions.create`, `ui.command`
- Gateway events named: `agent.identity.changed`, `chat.metadata.changed`, `sessions.changed`, `ui.command`, `users.prefs.changed`
- i18n prefixes (key count): debug 20, nav 6, connection 5, common 5, chat 3, linkReader 1, sessionsView 1, shortcutsOverlay 1, palette 1, tabs 1, assistantPanel 1, agentChip 1. Lazy English catalogs: en-debug
- Imports from pages/: chat/chat-history-events.ts, chat/chat-menu-warmup.ts, chat/chat-pane-handoff-lifecycle.ts, debug/debug-overlay-frame.ts, debug/debug-overlay-state.ts, debug/debug-overlay.ts, model-providers/route.ts, new-session/location.ts, plugin/route.tsx, plugins/route-data.ts, templates/availability.ts, templates/creator-owner.ts
- Tests (35, 10,371 lines): app/app-host-lifecycle, app/app-host-native-shell, app/app-host-navigation-focus, app/app-host-navigation-preferences, app/app-host-navigation-registry, app/app-host-pairing-access, app/app-host-refresh-control-ui, app/app-host.chat-metadata, app/app-host.deleted-session-routing, app/app-host.deleted-session, app/app-host.dock-suppression, app/app-host.document-title, app/app-host.gateway-lineage, app/app-host.panel-toggles, app/app-host.server-prefs, app/app-host, app/app-shell-gateway-transport, app/app-shell-gateway.appearance-startup, app/app-shell-gateway, app/app-shell-gateway.ui-command, app/app-shell-navigation, app/app-shell-sidebar-navigation, app/app-shell-view, app/lazy-custom-element, app/lazy-shell-action, app/nav-drawer-swipe.runtime, app/navigation-auto-collapse, app/navigation-prefetch, app/navigation-preloads-build.node, app/navigation-surface.browser, app/shell-viewport, c/gateway-url-confirmation, c/gateway-vitals, c/solid/gateway-connection-view, c/solid/new-session-link
- Browser tests in src/e2e matched by name: access-join-invite-navigation, agent-identity-reconnect, chat-attachment-reconnect.real-gateway, chat-composer-reconnect, chat-details-panel-navigation, chat-flow.navigation-presentation, chat-reconnect-continuity.real-gateway, chat-saved-attempt-navigation, control-ui-shell-routing, device-token-reconnect, linked-session-navigation, mobile-shell-geometry, model-setup-reconnect, native-plugin-navigation, new-session-page.catalog-reconnect, new-session-page.incognito-navigation, new-session-page.provisional-navigation, plugin-navigation-icons, plugins-hub-navigation, session-link-reconnect, session-management.sidebar-reconnect, session-progress-hovercard.navigation, session-reconnect-existence, sessions-navigation-identity, settings-prefs-reconnect, shell-module-loading, shell-presentation, usage-reconnect

### S24 `shell/native` (M)

Depends on: S23 shell/frame. Reading depth: partly read.

Bridges for the macOS and other embedding hosts.
- Most files import unchanged (F or P). Rewrite: title bar controls, native chrome setup, native link menu.
- Not testable in a plain browser. Keep the message names (`openclaw:native-*`, `webkit.messageHandlers.*`) exactly.

Source: 27 files, 3,361 lines (F 2,405, P 474, S 482).

- Import unchanged (F): app/drag-preview-runtime.ts 141, app/drag-preview.ts 29, app/native-bridge.ts 66, app/native-browser-bridge.ts 253, app/native-browser-host.ts 20, app/native-chrome-setup.ts 50, app/native-conversation-bridge.ts 561, app/native-conversation-types.ts 11, app/native-editor-locality.runtime.ts 20, app/native-gateway-auth-contract.ts 25, app/native-gateway-auth.ts 148, app/native-gateway-authorization.runtime.ts 185, app/native-gateway-health.runtime.ts 30, app/native-gateways.runtime.ts 130, app/native-link-routing.ts 278, app/native-nav-state.ts 10, app/native-notifications.ts 137, app/native-setup.ts 49, app/native-startup.runtime.ts 77, app/native-web-chrome.ts 80, app/native-webkit-bridge.ts 45, app/native-window-drag.ts 60
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): app/native-device-settings.ts 473, c/native-link-menu.runtime.ts 1
- Rewrite (S): c/macos-titlebar-controls.runtime-solid.tsx 118, c/native-chrome-setup.tsx 198, c/native-link-menu.runtime.tsx 166
- Gateway methods named in these files: none
- i18n prefixes (key count): runtimeErrors 7, nav 2, nativeConversation 1, nativeDeviceEditError 1, custodian 1, chat 1, configPage 1, nativeLinkMenu 1. Lazy English catalogs: en-native-gateway, en-native-link-menu, en-settings
- Imports from pages/: chat/chat-history-events.ts, chat/components/native-session-menu.runtime.ts
- Tests (16, 3,438 lines): app/native-bridge, app/native-browser-bridge, app/native-command-boot.node, app/native-conversation-bridge, app/native-device-settings, app/native-gateway-auth.node, app/native-gateway-health, app/native-gateways, app/native-link-routing.lazy, app/native-link-routing, app/native-nav-state, app/native-notifications, app/native-web-chrome, app/native-window-drag, c/native-lazy-errors, c/native-link-menu

### S25 `shell/settings-sidebar` (M)

Depends on: S23 shell/frame, S14 shared/identity, S18 shared/cards. Reading depth: main sources read.

Settings navigation.
- Three presentations: sidebar, embedded list, embedded page.
- Back button, agent selector (disabled with one agent), search, grouped links, plugin tabs in the agents group, connection status or save status, version footer.
- Search matches page titles first, then setting blocks from the schema, then group names, then subtitles. States: loading, schema failed with Retry, no results with Clear. Escape clears, then leaves settings.
- Visibility: `visibleSettingsNavigationGroups(canAdmin, nativeDeviceSettings)`.
- Uses `pages/config/settings-search.ts`.

Source: 5 files, 1,541 lines (F 0, P 0, S 1,541).

- Rewrite (S): c/settings-agent-trigger.ts 51, c/settings-save-indicator.tsx 365, c/settings-sidebar-lazy.tsx 199, c/settings-sidebar-shell.tsx 209, c/settings-sidebar.tsx 717
- Gateway methods named in these files: none
- i18n prefixes (key count): configView 14, nav 7, common 5, agents 1, agentScope 1. Lazy English catalogs: en-route-subtitles, en-settings-sidebar
- Imports from pages/: config/settings-search.ts
- Tests (3, 1,569 lines): c/settings-save-indicator, c/settings-sidebar-shell, c/settings-sidebar
- Browser tests in src/e2e matched by name: settings-search-focus, settings-search-keyboard

### S26 `shell/sidebar/session-data` (L)

Depends on: S03 core/capabilities, S19 shared/session-view. Reading depth: partly read.

Session list data for the sidebar: loading, paging, live events, grouping, filters, unread, pins, child sessions, narration lines, snapshot cache.
- Nearly all of it is class F or P. Import, do not rewrite. The unit also holds the shared sidebar context and types that every other sidebar unit imports.
- Deliver one Angular service exposing sections, rows, counts, loading, errors and actions as signals, and prove it with the existing unit tests.
- Storage: `openclaw:sidebar:sessions:*` (grouping, collapsed-sections, show-cron, show-preview, project-groups, hidden-catalogs, catalog-grouping, hide-empty-groups), `openclaw.control.sidebarSessionOwnerFilter.v1:`, `openclaw.control.sidebarEmptyGroups.v1:`.
- Depends on neutral code in pages/chat (session snapshot store, keys and prewarm).

Source: 39 files, 13,336 lines (F 4,759, P 7,944, S 633).

- Import unchanged (F): c/app-sidebar-archive-exit.ts 80, c/app-sidebar-child-expansion.ts 133, c/app-sidebar-child-session-data.ts 750, c/app-sidebar-display-agent.ts 57, c/app-sidebar-narration-loader.ts 124, c/app-sidebar-narration-subscriptions.ts 275, c/app-sidebar-session-archive-visibility.ts 122, c/app-sidebar-session-narration.ts 353, c/app-sidebar-session-parent.ts 188, c/app-sidebar-session-render-types.ts 246, c/app-sidebar-session-snooze-visibility.ts 70, c/app-sidebar-session-tree.ts 419, c/app-sidebar-session-types.ts 661, c/sidebar-empty-groups.ts 75, c/sidebar-narration-line.ts 94, c/sidebar-projection-cache.ts 147, c/sidebar-snapshot-data.ts 295, c/sidebar-snapshot-model.ts 200, c/sidebar-snapshot.ts 419, c/sidebar-tool-activity.ts 51
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/app-sidebar-agent-session-rows.ts 1010, c/app-sidebar-base.ts 370, c/app-sidebar-personal-navigation.ts 609, c/app-sidebar-session-lookup.ts 85, c/app-sidebar-session-navigation-logic.ts 708, c/app-sidebar-session-navigation.ts 1021, c/app-sidebar-session-ownership.ts 139, c/app-sidebar-session-paging.ts 565, c/app-sidebar-session-projection.ts 855, c/session-data-catalog.ts 613, c/session-data.ts 931, c/sidebar-context-state.ts 35, c/sidebar-people.runtime.ts 350, c/sidebar-projection-memo.ts 653
- Rewrite (S): c/app-sidebar-nav-menus.tsx 74, c/app-sidebar-session-catalog-loader.ts 5, c/session-data-events.ts 226, c/sidebar-context-controller.ts 143, c/sidebar-people.ts 185
- Gateway methods named in these files: `sessions.catalog.archive`, `sessions.catalog.import`, `sessions.catalog.list`, `sessions.create`, `sessions.describe`, `sessions.groups.put`
- Gateway events named: `chat.metadata.changed`, `session.message`, `session.narration`, `session.observer`, `session.tool`, `sessions.changed`
- i18n prefixes (key count): presence 1
- Imports from pages/: chat/chat-history-events.ts, chat/session-snapshot-invalidation-events.ts, chat/session-snapshot-key.ts, chat/session-snapshot-prewarm.ts, chat/session-snapshot-store.ts
- Tests (13, 4,145 lines): c/app-sidebar-display-agent, c/app-sidebar-narration-import, c/app-sidebar-nav-menus, c/app-sidebar-session-archive-visibility, c/app-sidebar-session-narration-retry, c/app-sidebar-session-narration, c/app-sidebar-session-navigation-logic, c/app-sidebar-session-projection, c/app-sidebar-session-tree, c/app-sidebar-session-types, c/session-data-catalog-freshness, c/sidebar-context-controller, c/sidebar-context-state

### S27 `shared/session-actions` (XL)

Depends on: S26 shell/sidebar/session-data, S18 shared/cards, S15 shared/model. Reading depth: partly read.

What a user can do to one or many sessions.
- Session menu: rename, pin, snooze, icon and colour, move to group or project, assign owner, copy link and details, fork, open in editor or terminal, move to another machine, archive, delete; a compact form for multi-select.
- Dialogs: group defaults, placement move, snooze, archive tree and pause automations confirmation.
- Archive has undo and an exit hold. Bulk changes report partial failure.
- Permissions: each item asks `session-menu-access.ts` and shows the reason when disabled ("requires connection", "unavailable"). Do not hide them silently.
- Imports from pages/new-session: place browser, cloud target, device placement, model target.

Source: 34 files, 8,047 lines (F 1,935, P 3,196, S 2,916).

- Import unchanged (F): c/cloud-profile-icon-data.ts 61, c/cloud-worker-stop.runtime.ts 25, c/cloud-worker-stop.ts 33, c/session-archive-hold.ts 46, c/session-link-titling.ts 635, c/session-menu-access.ts 167, c/session-menu-compact.ts 27, c/session-menu-data.ts 40, c/session-menu-descendants.ts 42, c/session-menu-move.ts 55, c/session-menu-work.ts 77, c/session-organizer-group-dialogs.runtime.ts 174, c/session-organizer-menu.runtime.ts 385, c/session-organizer-types.ts 60, c/session-placement-action.ts 108
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/session-menu-actions.ts 326, c/session-organizer-archive.runtime.ts 583, c/session-organizer-batch-mutations.ts 304, c/session-organizer-catalog.ts 156, c/session-organizer-operations.runtime.ts 668, c/session-organizer-patch.runtime.ts 133, c/session-organizer.ts 604, c/session-placement.runtime.ts 341, c/session-workspace-recovery.runtime.ts 81
- Rewrite (S): c/session-automation-confirm.tsx 192, c/session-group-defaults-dialog.tsx 503, c/session-menu-details-solid.tsx 313, c/session-menu-settings.ts 106, c/session-menu-snooze.tsx 195, c/session-menu-solid.tsx 349, c/session-menu-view.tsx 501, c/session-placement-move-dialog.tsx 679, c/solid/cloud-profile-icon.tsx 25, c/solid/session-link.tsx 53
- Gateway methods named in these files: `controlUi.sessionPreview`, `cron.list`, `fs.listDir`, `sessions.assignOwner`, `sessions.create`, `sessions.delete`, `sessions.dispatch`, `sessions.groups.create`, `sessions.groups.delete`, `sessions.groups.put`, `sessions.groups.rename`, `sessions.groups.update`, `sessions.move`, `sessions.patch`, `sessions.patchMany`, `sessions.reclaim`, `sessions.resolve`, `sessions.setInvolvement`, `worktrees.branches`, `worktrees.list`, `worktrees.remove`
- i18n prefixes (key count): sessionsView 102, newSession 13, common 12, chat 2. Lazy English catalogs: en-new-session-setup, en-session-menu, en-session-menu-permissions, en-session-organization, en-session-organization-shared, en-session-people, en-session-placement
- Imports from pages/: chat/route-loader-short-cache.ts, new-session/cloud-target.ts, new-session/device-placement.ts, new-session/draft-cloud-machine-state.ts, new-session/model-target.ts, new-session/place-browser-state.ts, new-session/place-browser.tsx
- Tests (20, 5,325 lines): c/session-group-defaults-dialog.locale, c/session-group-defaults-dialog, c/session-link-presentation.browser, c/session-link-titling, c/session-menu-offline, c/session-menu-solid, c/session-menu-work, c/session-menu.browser, c/session-menu.communication, c/session-menu.involvement, c/session-menu, c/session-organizer-appearance, c/session-organizer-archive, c/session-organizer-batch-mutations, c/session-organizer-create-child, c/session-organizer-involvement, c/session-organizer-owner-assignment, c/session-placement-move-dialog-loading, c/session-placement-move-dialog, c/session-workspace-recovery
- Browser tests in src/e2e matched by name: cloud-session-placement-identity, mobile-chat-session-menu, mobile-sidebar-session-menu, session-placement.menu, session-placement.move

### S28 `shell/sidebar/frame` (XL)

Depends on: S23 shell/frame, S27 shared/session-actions. Reading depth: main sources read.

Sidebar container and rail.
- Provide slots for the session list, the other views, menus and the inbox. Later units fill them; do not import from them.
- Views: dashboards, automations, portals, customize, sessions, online, plugin.
- Rail: agent card, Sessions and People, pinned items (route, session, person, portal, plugin) with drag reorder, context menu and 500 ms touch long press; hover peek after 300 ms.
- Footer: search, new session, home, inbox, identity with a connection flag, build label.
- Agents mode chip or roster. Skeleton while the first connection is pending. Selecting several sessions clears with Escape or an outside click.
- `app-sidebar-owner.tsx` holds the logic with little markup. Port it as a class first.
- The large `app-sidebar*.test.ts` suites and `src/test-helpers/app-sidebar-*` describe the behaviour.

Source: 11 files, 3,273 lines (F 251, P 187, S 2,835).

- Import unchanged (F): c/app-sidebar-route-selection.ts 133, c/sidebar-owner-session-counts.ts 118
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/sidebar-snapshot-capture.ts 187
- Rewrite (S): c/app-sidebar-owner.tsx 694, c/app-sidebar-panel-headers.tsx 109, c/app-sidebar-rail.tsx 656, c/app-sidebar-render.tsx 700, c/app-sidebar.tsx 554, c/sidebar-collapse-toggle.tsx 26, c/sidebar-renderer-loader.tsx 28, c/sidebar-view-boundary.tsx 68
- Gateway methods named in these files: none
- i18n prefixes (key count): nav 5, agentChip 4, lazyView 2, presence 1, sessionsView 1, profilePage 1, chat 1, assistantPanel 1, common 1
- Tests (39, 12,996 lines): c/app-sidebar-embedder-gateways, c/app-sidebar-lazy-views, c/app-sidebar-native-gateways, c/app-sidebar-owner-avatar.browser, c/app-sidebar-pending-agent, c/app-sidebar-rail-marking, c/app-sidebar-rail-menus.browser, c/app-sidebar-rail, c/app-sidebar-row-identity.browser, c/app-sidebar-row-work.browser, c/app-sidebar.background-scope, c/app-sidebar.catalog-discovery, c/app-sidebar.catalog-events, c/app-sidebar.catalog-import, c/app-sidebar.catalog, c/app-sidebar.child-history-freshness, c/app-sidebar.child-snapshot-freshness, c/app-sidebar.dialog-preparation, c/app-sidebar.global-row-observation, c/app-sidebar.home-projection.browser, c/app-sidebar.interactions, c/app-sidebar.lineage-freshness, c/app-sidebar.lineage-successor, c/app-sidebar.live-pins, c/app-sidebar.owner-query, c/app-sidebar.people, c/app-sidebar.personal-agent-scope, c/app-sidebar.pin-clock, c/app-sidebar.pinned-agents, c/app-sidebar.projection-memo, c/app-sidebar.session-drafts, c/app-sidebar.session-feedback, c/app-sidebar.session-promotion, c/app-sidebar.session-status, c/app-sidebar.sessions, c/app-sidebar.stress.browser, c/sidebar-footer-layout.browser, c/sidebar-renderer-loader, c/sidebar-view-boundary
- Browser tests in src/e2e matched by name: sidebar-account-footer, sidebar-agent-first, sidebar-attention-auth-readiness, sidebar-attention-scope, sidebar-auto-collapse, sidebar-automation-menu, sidebar-boot-imports, sidebar-catalog-scope, sidebar-choice-pages, sidebar-complete-roster, sidebar-cron-inventory, sidebar-customization, sidebar-deletion-invalidation, sidebar-dev-branch, sidebar-flat-list, sidebar-gateway-health, sidebar-inbox-latency, sidebar-interactions, sidebar-involvement, sidebar-live-row-updates, sidebar-load-more, sidebar-mode-persistence, sidebar-name-marquee, sidebar-new-conversation, sidebar-outbox, sidebar-per-tab-visibility.capture, sidebar-pin-placement, sidebar-pin-priority, sidebar-pinned-agents-centering, sidebar-pinned-agents, sidebar-profileless-scope, sidebar-project-groups, sidebar-publication-tasks, sidebar-pull-requests, sidebar-rail-peek, sidebar-rail-toggles.capture, sidebar-rail, sidebar-refresh-availability, sidebar-roster, sidebar-running-counts.real-gateway, sidebar-selection-overflow, sidebar-session-stability, sidebar-settings, sidebar-sharing-stability, sidebar-shortcut-badges, sidebar-show-all, sidebar-transient-surfaces, sidebar-users-filter

### S29 `shell/sidebar/sessions` (XL)

Depends on: S28 shell/sidebar/frame. Reading depth: main sources read.

Session rows and sections.
- Row: icon or avatar, state indicator, title (skeleton while naming, scrolls when too long), channel or live subtitle, tool activity, badges, child toggle with count, pin, archive or restore, menu. Double-click renames in place.
- Drag a row into a group, onto a parent, or to the pinned area.
- Sections: pinned, groups, projects, persons, catalogs; collapse, show more, header menu; windowed list with `aria-posinset` and `aria-setsize`; automatic paging on scroll or a Load more button; focus is kept after loading.
- States: list error with Retry, child load error per parent, empty for personal filter, no archived sessions, outbox items, loading.
- Filters: owner, status (active or archived), grouping, sort.

Source: 16 files, 3,266 lines (F 0, P 0, S 3,266).

- Rewrite (S): c/app-sidebar-section-filter.tsx 146, c/app-sidebar-session-filter-summary.tsx 221, c/app-sidebar-session-indicators.tsx 227, c/app-sidebar-session-list-render.tsx 303, c/app-sidebar-session-pagination.tsx 83, c/app-sidebar-session-pr-indicators.ts 228, c/app-sidebar-session-row-render.tsx 619, c/app-sidebar-session-section-header.tsx 101, c/app-sidebar-session-section-render.tsx 474, c/sidebar-list-group.tsx 33, c/sidebar-rename-order.ts 37, c/sidebar-roster-window.tsx 94, c/sidebar-session-filter-popover.tsx 131, c/sidebar-session-rename.tsx 113, c/sidebar-session-window.tsx 334, c/solid/sidebar-owner-filter.tsx 122
- Gateway methods named in these files: `sessions.patch`
- i18n prefixes (key count): sessionsView 20, chat 14, common 3, agentStartup 1, usage 1, sessionHovercard 1, presence 1. Lazy English catalogs: en-session-menu
- Imports from pages/: chat/components/chat-pane-header-identity.tsx
- Tests (14, 5,495 lines): c/app-sidebar-archive-exit.browser, c/app-sidebar-session-filter.browser, c/app-sidebar-session-pr-indicators, c/app-sidebar-session-row-render, c/app-sidebar-session-tree.fuzz, c/app-sidebar-session-visibility.browser, c/session-data-controller-events, c/session-data-controller.event-refresh, c/session-data-controller.warm-boot, c/sidebar-empty-groups, c/sidebar-session-filter-popover, c/sidebar-session-window.browser, c/sidebar-snapshot-model, c/sidebar-snapshot

### S30 `shell/sidebar/catalogs` (L)

Depends on: S29 shell/sidebar/sessions. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Sessions from other tools and hosts shown as extra sections.
- Discovery help, per-host paging and errors, view options, open or import a session, continue in the terminal, delete with confirmation, original no longer available.
- Depends on the methods `sessions.catalog.*`.

Source: 9 files, 2,518 lines (F 1,155, P 227, S 1,136).

- Import unchanged (F): c/app-sidebar-session-catalog-live.ts 515, c/app-sidebar-session-catalog-pages.ts 166, c/app-sidebar-session-catalog-state.ts 252, c/app-sidebar-session-catalogs.ts 222
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/app-sidebar-session-catalog-row.ts 227
- Rewrite (S): c/app-sidebar-catalog-menu.runtime.tsx 198, c/app-sidebar-catalog-menu.tsx 120, c/app-sidebar-session-catalog-render.tsx 653, c/catalog-session-menu-solid.tsx 165
- Gateway methods named in these files: `sessions.catalog.import`, `sessions.catalog.list`
- i18n prefixes (key count): chat 15, sessionsView 4, common 3. Lazy English catalogs: en-session-navigation, en-session-organization-shared
- Tests (6, 774 lines): c/app-sidebar-catalog-animation.browser, c/app-sidebar-catalog-menu, c/app-sidebar-session-catalog-live, c/app-sidebar-session-catalog-pages, c/app-sidebar-session-catalog-state, c/app-sidebar-session-catalogs

### S31 `shell/sidebar/views` (L)

Depends on: S29 shell/sidebar/sessions. Reading depth: partly read.

The other sidebar views: automations (filter, sort, run state, unread, row menu), portals, customize (plugins and pages), people and online presence, plugin navigation, agent roster (pinned agents, working state, view sessions).
- Each view has loading, empty, error with Retry and a lazy boundary (`sidebar-view-boundary.tsx`).
- Permissions: automations need `cron.list`; write actions need the scopes in the method table.

Source: 14 files, 2,215 lines (F 295, P 0, S 1,920).

- Import unchanged (F): c/app-sidebar-presence.ts 102, c/sidebar-agent-menu-session-key.ts 37, c/sidebar-online-order.ts 102, c/sidebar-online-state.ts 54
- Rewrite (S): c/app-sidebar-automations-filter.tsx 138, c/app-sidebar-automations.tsx 451, c/app-sidebar-customize.tsx 212, c/app-sidebar-online.tsx 270, c/app-sidebar-people-filter-menu.tsx 83, c/app-sidebar-plugin-navigation-menu.tsx 67, c/app-sidebar-portal-entry.tsx 79, c/app-sidebar-portals.tsx 87, c/openclaw-id/access-navigation.tsx 36, c/sidebar-agent-roster.tsx 497
- Gateway methods named in these files: `cron.list`, `plugins.list`
- i18n prefixes (key count): cron 42, presence 16, common 5, agentsHome 5, chat 3, portalsPage 3, agentScope 2, nav 2, sessionsView 2, tabs 1, templatesDraft 1. Lazy English catalogs: en-agents-home, en-cron, en-portals, en-session-menu
- Imports from pages/: plugins/plugin-icon-owner.ts, plugins/presentation.tsx, portals/portals-route-search.ts, templates/creator-owner.ts, templates/draft-navigation.ts
- Tests (7, 1,292 lines): c/app-sidebar-automations, c/app-sidebar-online, c/app-sidebar-portal-entry, c/sidebar-agent-creation-access, c/sidebar-agent-creation-lifetime, c/sidebar-agent-roster-work.browser, c/sidebar-online-order

### S32 `shell/approvals` (M)

Depends on: S14 shared/identity, S03 core/capabilities. Reading depth: main sources read.

Approval dialog for command, plugin and system requests.
- Queue list with an active card, command and arguments, countdown to expiry, decisions allow once, allow always and deny with shortcuts, resolving and error states, return of focus.
- Review only when the user cannot grant (`canGrant` false).
- Used by `/approve` (pages/approval), so export the card without the dialog.

Source: 12 files, 2,314 lines (F 663, P 12, S 1,639).

- Import unchanged (F): app/approval-deep-link.ts 51, app/approval-presentation.ts 92, app/exec-approval.ts 520
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/sidebar-approval-decisions.ts 12
- Rewrite (S): c/approval-agent.tsx 56, c/approval-countdown.tsx 49, c/approval-decision-presentation.ts 22, c/exec-approval-card-solid.tsx 777, c/exec-approval-content.tsx 315, c/exec-approval-solid.tsx 322, c/plugin-approval-arguments.tsx 83, c/sidebar-attention-focus.ts 15
- Gateway methods named in these files: `approval.get`, `approval.resolve`, `exec.approval.list`, `openclaw.approval.list`, `plugin.approval.list`
- Gateway events named: `exec.approval.requested`, `exec.approval.resolved`, `openclaw.approval.requested`, `openclaw.approval.resolved`, `plugin.approval.requested`, `plugin.approval.resolved`
- i18n prefixes (key count): execApproval 41, approvalPage 1, sessionsView 1. Lazy English catalogs: en-approvals
- Tests (4, 1,803 lines): app/approval-deep-link, app/exec-approval, c/exec-approval-card, c/exec-approval
- Browser tests in src/e2e matched by name: approval-bootstrap, approval-flow, approval-page, approvals-grants, exec-approvals-dirty-target-switch

### S33 `shell/updates` (M)

Depends on: S06 shared/dialogs, S03 core/capabilities. Reading depth: main sources read.

Gateway update dialog and toast.
- Phases: confirm, working, run (live steps), failed. After 4 s without acceptance it reports "not started".
- Actions: confirm, check status, retry, review update, close. Disabled while disconnected.
- A native host can take over the update; falls back to the gateway when it refuses.
- Shows installed and available version, or git revisions. Only one dialog at a time; it closes when the target gateway changes.
- Permission: `operator.admin` for run and hold.

Source: 3 files, 927 lines (F 0, P 0, S 927).

- Rewrite (S): app/update-confirmation.runtime.tsx 582, c/solid/update-git-revisions.tsx 42, c/update-run-view.tsx 303
- Gateway methods named in these files: none
- i18n prefixes (key count): updates 31, common 2, chat 1. Lazy English catalogs: en-update-actions
- Tests (2, 2,130 lines): app/update-confirmation.runtime, c/update-run-view
- Browser tests in src/e2e matched by name: update-coalesced, update-confirmation-chunk-recovery, update-confirmation, update-git-revisions, update-lifecycle, update-native-authority, update-request-state, update-run, update-stale-git-refresh-proof, update-triage, updates-history, updates-settings

### S34 `shell/attention` (L)

Depends on: S23 shell/frame, S32 shell/approvals, S33 shell/updates, S14 shared/identity. Reading depth: main sources read.

Inbox button and panel.
- Button with a count (9+ cap). Popover on desktop, sheet on phones.
- Tabs from `ISSUE_TABS`. Items: approvals, mentions, updates, unsent messages, gateway health (nodes, overload, plugins, disk, file watcher), model sign-in expired, failed automations, script offers, OpenClaw ID.
- Item actions: open, dismiss, dismiss all shown, sign in, repair, investigate, update.
- States: empty per tab, loading, refreshing, error with Retry. Dismissals: `openclaw.control.sidebarAttention.v2:`.
- The store files are F or P. Unsent-message rows (`sidebar-outbox-item.tsx`) also appear in the session list.

Source: 20 files, 5,384 lines (F 1,265, P 1,688, S 2,431).

- Import unchanged (F): app/mentions.ts 312, app/sidebar-attention-store.ts 75, c/sidebar-attention-dismissals.ts 282, c/sidebar-attention-element.ts 13, c/sidebar-attention-entries.ts 141, c/sidebar-cron-failure-dismissals.ts 76, c/sidebar-gateway-health.ts 364, c/sidebar-issues-tabs.ts 2
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/sidebar-attention-auth-deadline.ts 72, c/sidebar-attention-health.ts 396, c/sidebar-attention-items.ts 206, c/sidebar-attention-store.ts 870, c/sidebar-attention-update.ts 144
- Rewrite (S): c/sidebar-attention-panel.runtime.tsx 744, c/sidebar-attention.tsx 253, c/sidebar-inbox-rows.ts 101, c/sidebar-issue-item.tsx 415, c/sidebar-notification-card.tsx 95, c/sidebar-outbox-item.tsx 137, c/sidebar-update-card.tsx 686
- Gateway methods named in these files: `chat.send`, `mentions.dismiss`, `mentions.list`, `sessions.create`, `system.info`, `update.hold`, `update.run`, `update.status`
- Gateway events named: `mentions.changed`, `mentions.failed`, `openclawId.people.changed`
- i18n prefixes (key count): attention 48, updates 16, openclawId 13, chat 4, connection 4, common 3, lazyView 2, routeTitles 1, browser 1. Lazy English catalogs: en-model-provider-auth, en-openclaw-id, en-sidebar-attention, en-update-actions
- Imports from pages/: custodian/custodian-alert-store.ts
- Tests (15, 6,636 lines): app/mentions, c/sidebar-attention-auth-deadline, c/sidebar-attention-cron-events, c/sidebar-attention-dismissals, c/sidebar-attention-items, c/sidebar-attention-layout.browser, c/sidebar-attention-lazy-failure, c/sidebar-attention-openclaw-id, c/sidebar-attention-plan-deadline, c/sidebar-attention-store, c/sidebar-attention-update, c/sidebar-attention, c/sidebar-issue-item, c/sidebar-outbox-item, c/sidebar-update-card
- Browser tests in src/e2e matched by name: chat-child-attention, cron-attention-details, home-attention, mobile-inbox-sheet, sidebar-attention-auth-readiness, sidebar-attention-scope, sidebar-inbox-latency

### S35 `shell/sidebar/menus` (XL)

Depends on: S30 shell/sidebar/catalogs, S31 shell/sidebar/views, S34 shell/attention. Reading depth: partly read.

All menus opened from the sidebar: agent, identity, pages, session, session group, session filter, catalog view, plugin navigation, rail pin; create-agent dialog; community invite.
- Identity menu: account, colour mode, connection state with Retry, gateways list (set primary, open settings), settings, apps, update badge, debug overlay. Sign-out is in the OpenClaw ID account menu, not here.
- Agent menu opens by click or hover intent and closes with a delay; it keeps the roster position.
- Every menu returns focus to its trigger. Reordering also works from the menu (move up, move down).
- Permissions: creating an agent needs admin, a connection and gateway support, each with its own message.

Source: 11 files, 3,323 lines (F 165, P 0, S 3,158).

- Import unchanged (F): c/community-invite-state.ts 54, c/sidebar-menus-types.ts 111
- Rewrite (S): c/app-sidebar-agent-menu.tsx 409, c/app-sidebar-identity-menu.tsx 500, c/app-sidebar-pages-menu.tsx 168, c/app-sidebar-pages.tsx 38, c/app-sidebar-session-menu-renderers.tsx 580, c/sidebar-identity-menu-links.tsx 71, c/sidebar-menus-render.tsx 632, c/sidebar-menus.tsx 667, c/solid/sidebar-community-invite.tsx 93
- Gateway methods named in these files: `agents.create`, `sessions.assignOwner`, `sessions.groups.create`, `sessions.groups.delete`, `sessions.groups.rename`, `sessions.groups.update`, `sessions.patchMany`
- i18n prefixes (key count): sessionsView 15, chat 14, agentChip 12, nav 12, common 8, communityInvite 5, updates 2, debug 1, connection 1, aboutPage 1, profilePage 1. Lazy English catalogs: en-agent-creation, en-session-menu, en-update-actions
- Imports from pages/: chat/pending-session-create-lazy.ts, config/route-data.ts, debug/debug-overlay-contract.ts, templates/creator-owner.ts, templates/draft-navigation.ts
- Tests (7, 1,241 lines): c/app-sidebar-agent-menu-scroll.browser, c/app-sidebar-agent-menu.browser, c/app-sidebar-identity-keyboard.browser, c/app-sidebar-pages-identity, c/community-invite-state, c/sidebar-menus, c/solid/sidebar-community-invite.browser

### S36 `shell/pairing` (M)

Depends on: S06 shared/dialogs, S03 core/capabilities. Reading depth: main sources read.

Pair a new device, and scope upgrade buttons.
- `app-shell-device-pair-setup.tsx` only wraps `pages/devices/view-pairing.tsx` (622 lines), which is the real view. `config-models.md` U35 owns that dialog, in `pages/devices/pairing`. This unit builds only the host that opens it, and publishes its inputs (open state, access choice, close callback) first. The next two points describe the dialog that U35 builds.
- Method choice: pairing or SSH. Access choice: full, limited, node.
- Lifecycle: selection, loading, waiting (QR code, setup code, expiry countdown), reconciling, success, delivery uncertain, expired, error (while creating or reading status). A loopback-only gateway shows secure access instructions with commands.
- Permission: `operator.admin`. Loading a new code can fail with a toast.

Source: 5 files, 368 lines (F 221, P 0, S 147).

- Import unchanged (F): app/device-scope-upgrade-availability.ts 33, app/device-scope-upgrade-owner.runtime.ts 130, app/device-scope-upgrade.ts 58
- Rewrite (S): app/app-shell-device-pair-setup.tsx 75, c/scope-upgrade-actions.tsx 72
- Gateway methods named in these files: `device.scopes.requestUpgrade`, `device.scopes.waitUpgrade`
- i18n prefixes (key count): connection 5, common 2, devices 1, profilePage 1. Lazy English catalogs: en-sidebar-attention
- Imports from pages/: devices/view-pairing.tsx
- Tests (1, 81 lines): app/device-scope-upgrade-owner.runtime
- Browser tests in src/e2e matched by name: channels-pairing-readiness, mobile-pairing

### S37 `shell/command-palette` (XL)

Depends on: S23 shell/frame, S19 shared/session-view, S15 shared/model. Reading depth: main sources read.

Search and quick compose.
- Search: filter all, sessions, messages with counts; grouped results; arrow keys; 200 ms debounce; 2 characters minimum; catalogs cached 30 s. Notices: offline, partial, indexing, more results, none recent, one failing source. Empty state.
- Compose (Tab switches, saved in `openclaw.command-palette.mode.v1`): starts a new session with mentions, images, model and controls. Automatic with 60 or more characters, a line break or an attachment.
- The loading view accepts typing before the code arrives and hands over the text.
- Depends on pages/new-session `palette-session-draft*` and the chat mention menu. Deliver search first; compose waits for those units.

Source: 15 files, 3,763 lines (F 973, P 1,040, S 1,750).

- Import unchanged (F): app/command-client-presentation.ts 26, c/command-palette-catalog-search.ts 382, c/command-palette-contract.ts 113, c/command-palette-mode.ts 85, c/command-palette-navigation.ts 82, c/command-palette-session-search.ts 285
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/command-palette-matches.ts 92, c/command-palette-mode-glide.ts 29, c/command-palette-state.ts 919
- Rewrite (S): app/app-shell-command-palette-loading-view.tsx 73, app/app-shell-command-palette-loading.ts 483, c/command-palette-input.tsx 209, c/command-palette-result.tsx 196, c/command-palette-view.tsx 675, c/command-palette.tsx 114
- Gateway methods named in these files: `cron.list`, `plugins.list`, `skills.status`
- Gateway events named: `chat.metadata.changed`
- i18n prefixes (key count): palette 27, newSession 1, tabs 1, subtitles 1, sessionsView 1. Lazy English catalogs: en-apps, en-command-palette, en-route-subtitles
- Imports from pages/: chat/components/chat-composer-dom.ts, chat/components/chat-composer-mention-menu-state.ts, chat/components/chat-composer-mention-menu.tsx, chat/components/chat-composer-selected-mentions.tsx, config/settings-targets.ts, new-session/palette-session-draft-view.tsx, new-session/palette-session-draft.ts, new-session/submission-action.ts, plugins/plugin-icon-owner.ts, plugins/presentation.tsx
- Tests (15, 4,162 lines): app/app-shell-command-palette-loading, app/command-client-presentation, c/command-palette-attachments, c/command-palette-catalog-search, c/command-palette-idle.browser, c/command-palette-input.browser, c/command-palette-input, c/command-palette-lifecycle, c/command-palette-mentions, c/command-palette-pending, c/command-palette-plugin-icons, c/command-palette-result, c/command-palette-session-search, c/command-palette-shortcuts, c/command-palette
- Browser tests in src/e2e matched by name: command-palette-avatars, command-palette-background-preview, command-palette-catalog.real-gateway, command-palette-composition, command-palette-create, command-palette-drop, command-palette-first-open, command-palette-images, command-palette-inventory, command-palette-mentions, command-palette-mode, command-palette-model, command-palette-scrollbar, command-palette-search.real-gateway, command-palette-shortcuts

### S38 `shell/shortcuts` (S)

Depends on: S06 shared/dialogs. Reading depth: main sources read.

Keyboard shortcut help.
- Sections general, chat, panels, sidebar, image viewer, approvals. Entries depend on platform (phone hides modified Enter), the send-key preference and the browser's new-session shortcut.
- Data from `lib/keyboard-shortcut-contract.ts` (neutral). It ends with a "new session" action when allowed.
- The debug overlay that the shell also loads lives in pages/debug and belongs to that spec.

Source: 1 files, 245 lines (F 0, P 0, S 245).

- Rewrite (S): c/keyboard-shortcuts-dialog.tsx 245
- Gateway methods named in these files: `sessions.create`
- i18n prefixes (key count): shortcutsOverlay 1. Lazy English catalogs: en-command-palette
- Tests (1, 155 lines): c/keyboard-shortcuts-dialog

### S39 `docks/terminal` (L)

Depends on: S09 shared/panel, S23 shell/frame. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Terminal panel and focus window.
- Tabs with owner marks, session list to attach, dock right, bottom or main, open in window, file upload with progress and retry, paste paths for the shell in use, touch input line.
- States: connecting, timed out, detached, exited (code or signal), delivery failed, input paused, refresh required, no sessions.
- Permission: `operator.admin`, method `terminal.open` and `terminalEnabled` in the config.
- The connection code is F or P. The renderer is a third-party terminal; wrap it, do not rewrite it.

Source: 26 files, 5,419 lines (F 2,218, P 1,470, S 1,731).

- Import unchanged (F): c/terminal/terminal-connection.ts 543, c/terminal/terminal-controller-lifecycle.ts 13, c/terminal/terminal-file-upload.ts 75, c/terminal/terminal-fonts.ts 51, c/terminal/terminal-panel-chrome.ts 19, c/terminal/terminal-panel-session-boot.ts 413, c/terminal/terminal-panel-session-rendering.ts 152, c/terminal/terminal-panel-session-types.ts 124, c/terminal/terminal-panel-view-types.ts 3, c/terminal/terminal-pending-actions.ts 452, c/terminal/terminal-runtime.ts 114, c/terminal/terminal-session-storage.ts 87, c/terminal/terminal-startup-input.ts 43, c/terminal/terminal-tab-readiness.ts 48, c/terminal/terminal-task-queue.ts 17, c/terminal/terminal-theme.ts 64
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/terminal/terminal-panel-session-controller.ts 655, c/terminal/terminal-panel-session-recovery.ts 236, c/terminal/terminal-panel.ts 579
- Rewrite (S): c/terminal/terminal-panel-registration.tsx 115, c/terminal/terminal-panel-tabs.tsx 63, c/terminal/terminal-panel-upload.ts 430, c/terminal/terminal-panel-view-chrome.tsx 464, c/terminal/terminal-panel-view.tsx 373, c/terminal/terminal-restore-input.ts 27, c/terminal/terminal-session-picker.ts 259
- Gateway methods named in these files: `sessions.catalog.startTerminal`, `terminal.attach`, `terminal.close`, `terminal.input`, `terminal.list`, `terminal.open`, `terminal.resize`, `terminal.upload`
- Gateway events named: `terminal.data`, `terminal.exit`
- i18n prefixes (key count): terminal 51, common 5, chat 2. Lazy English catalogs: en-terminal
- Tests (14, 5,114 lines): c/terminal/terminal-connection, c/terminal/terminal-controller-lifecycle, c/terminal/terminal-file-upload, c/terminal/terminal-panel-fonts, c/terminal/terminal-panel-handoff, c/terminal/terminal-panel-hosted-tabs, c/terminal/terminal-panel-reconnect, c/terminal/terminal-panel-resize, c/terminal/terminal-panel-restore, c/terminal/terminal-panel-suppression, c/terminal/terminal-panel-viewport.browser, c/terminal/terminal-panel, c/terminal/terminal-pending-actions, c/terminal/terminal-task-queue
- Browser tests in src/e2e matched by name: chat-continue-in-terminal, chat-terminal-error-reload, terminal-docking, terminal-embedded, terminal-fonts, terminal-page, terminal-panel-layout, terminal-repaint, terminal-restore-retry, terminal-runtime, terminal-upload

### S40 `docks/browser` (L)

Depends on: S09 shared/panel, S23 shell/frame. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Remote browser panel.
- Address bar, tabs, back, forward and reload, screenshot stream with mouse and keyboard input, take and hand back control, inspect element, draw annotations and send them to the chat, copy address, open outside.
- States: not running, loading, load failed, navigation blocked, input blocked by a page dialog, control released.
- 23 of 27 files are F or P; four render.
- Permission: `operator.admin` with `browser.request`; dashboards use `browser.dashboard.request`.

Source: 27 files, 7,385 lines (F 4,002, P 2,048, S 1,335).

- Import unchanged (F): c/browser/browser-annotation-event.ts 1, c/browser/browser-annotation.ts 232, c/browser/browser-client.ts 801, c/browser/browser-favicon-script.ts 79, c/browser/browser-inspect-script.ts 20, c/browser/browser-panel-control.ts 121, c/browser/browser-panel-download.ts 148, c/browser/browser-panel-input-owner.ts 739, c/browser/browser-panel-operation-ownership.ts 313, c/browser/browser-panel-pending-input.ts 80, c/browser/browser-panel-snapshot.ts 312, c/browser/browser-panel-state.ts 72, c/browser/browser-panel-stream.ts 571, c/browser/browser-panel-surface.ts 167, c/browser/browser-panel-tabs.ts 32, c/browser/browser-panel-viewport-owner.ts 148, c/browser/browser-session-tab-list.ts 66, c/browser/browser-target.ts 41, c/browser/browser-url.ts 59
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/browser/browser-panel-native-owner.ts 653, c/browser/browser-panel-owner.ts 1007, c/browser/browser-panel-presentation.ts 378, c/browser/browser-panel.ts 10
- Rewrite (S): c/browser/browser-document.tsx 91, c/browser/browser-panel-registration.tsx 127, c/browser/browser-panel-render.tsx 646, c/browser/browser-panel-toolbar.tsx 471
- Gateway methods named in these files: none
- i18n prefixes (key count): browser 70, common 4, chat 2. Lazy English catalogs: en-browser
- Imports from pages/: chat/link-favicon-cache.ts
- Tests (26, 8,152 lines): c/browser/browser-annotation.browser, c/browser/browser-annotation, c/browser/browser-client.browser, c/browser/browser-client, c/browser/browser-document, c/browser/browser-favicon-script, c/browser/browser-panel-control, c/browser/browser-panel-controller-annotation, c/browser/browser-panel-controller-input, c/browser/browser-panel-controller-viewport-sync, c/browser/browser-panel-controller, c/browser/browser-panel-dashboard, c/browser/browser-panel-download, c/browser/browser-panel-feedback, c/browser/browser-panel-native-lifecycle, c/browser/browser-panel-native, c/browser/browser-panel-operation-ownership, c/browser/browser-panel-route, c/browser/browser-panel-start, c/browser/browser-panel-stream, c/browser/browser-panel-surface, c/browser/browser-panel-toolbar, c/browser/browser-panel-touch-input, c/browser/browser-panel, c/browser/browser-screencast-client, c/browser/browser-url.browser
- Browser tests in src/e2e matched by name: browser-capabilities, browser-panel-width, browser-route-handoff, browser-screenshot-body-cancel, browser-tab-preview-urls

### S41 `docks/desktop` (L)

Depends on: S09 shared/panel, S23 shell/frame. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Remote desktop panel.
- Machine list, connect with credentials, view only or control, fit modes, full screen, picture in picture, audio, clipboard, touch controls, app launcher.
- States: empty, loading, unavailable, connecting, disconnected with a reason, control taken by someone else, machine locked.
- Permission: `operator.admin` with `desktop.observe`. Hidden on session routes and on the systems page.

Source: 28 files, 5,763 lines (F 1,741, P 854, S 3,168).

- Import unchanged (F): c/desktop/desktop-client.ts 481, c/desktop/desktop-focus-window.ts 15, c/desktop/desktop-panel-connection.ts 118, c/desktop/desktop-panel-credentials.ts 82, c/desktop/desktop-panel-inputs.ts 51, c/desktop/desktop-panel-layout.ts 11, c/desktop/desktop-panel-lifecycle.ts 136, c/desktop/desktop-panel-state.ts 9, c/desktop/desktop-panel-view-data.ts 155, c/desktop/desktop-session-owner.ts 344, c/desktop/desktop-socket.ts 18, c/desktop/desktop-source.ts 171, c/desktop/novnc-first-image.ts 150
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/desktop/desktop-panel-owner.ts 727, c/desktop/host-desktop-setup.ts 127
- Rewrite (S): c/desktop-fullscreen.ts 71, c/desktop/desktop-app-launcher.ts 67, c/desktop/desktop-attached-sessions.tsx 65, c/desktop/desktop-audio-view.tsx 117, c/desktop/desktop-audio.ts 353, c/desktop/desktop-document-view.tsx 124, c/desktop/desktop-mobile-keyboard.ts 161, c/desktop/desktop-panel-rail.tsx 572, c/desktop/desktop-panel-solid.tsx 519, c/desktop/desktop-panel-status.tsx 192, c/desktop/desktop-panel-view.tsx 680, c/desktop/desktop-picture-in-picture.ts 185, c/ip-location.tsx 62
- Gateway methods named in these files: `desktop.launch`, `desktop.observe`, `desktop.release`, `environments.list`, `environments.session.status`, `environments.status`
- Gateway events named: `node.pair.resolved`, `node.runnerInventory.changed`, `sessions.changed`
- i18n prefixes (key count): desktop 59, systems 1. Lazy English catalogs: en-desktop, en-systems
- Tests (19, 4,436 lines): c/desktop/desktop-audio, c/desktop/desktop-client, c/desktop/desktop-document-styles, c/desktop/desktop-focus-window, c/desktop/desktop-mobile-keyboard-retention, c/desktop/desktop-mobile-keyboard, c/desktop/desktop-panel-abandonment, c/desktop/desktop-panel-audio, c/desktop/desktop-panel-availability, c/desktop/desktop-panel-host-setup, c/desktop/desktop-panel-presentation, c/desktop/desktop-panel-session, c/desktop/desktop-panel-sizing, c/desktop/desktop-panel-status, c/desktop/desktop-panel-view, c/desktop/desktop-panel, c/desktop/desktop-picture-in-picture, c/desktop/desktop-sizing.browser, c/ip-location
- Browser tests in src/e2e matched by name: desktop-document-mode, desktop-keyboard, desktop-panel-abandonment, desktop-panel-credentials, desktop-panel-fullscreen, desktop-picture-in-picture, desktop-resize.real-gateway

### S42 `docks/link-reader` (L)

Depends on: S09 shared/panel, S12 shared/content, S23 shell/frame. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Reader for links such as pull requests and issues.
- Tabs (limited number), address field, overview, discussion, changed files with diffs, checks, open the original.
- States: loading, saved copy while refreshing, partial, revision changed, section failed, disconnected, unavailable, session required.
- The link opens here only when a reader is available (`link-reader-routing.ts`).

Source: 28 files, 5,559 lines (F 1,370, P 1,690, S 2,499).

- Import unchanged (F): app/link-reader-routing.ts 140, c/link-reader-hovercard-modifiers.ts 51, c/link-reader-hovercard-registration.ts 104, c/link-reader-hovercard.types.ts 36, c/link-reader-images.ts 90, c/link-reader-metadata.ts 112, c/link-reader-mutations.ts 109, c/link-reader-panel-lifecycle.ts 52, c/link-reader-panel-view.ts 160, c/link-reader-prefetch-owner.ts 269, c/link-reader-prefetch-request.ts 50, c/link-reader-response.ts 62, c/link-reader-target.ts 135
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/link-reader-error.ts 9, c/link-reader-hovercard-owner.ts 739, c/link-reader-hovercard.ts 80, c/link-reader-panel-owner.ts 719, c/link-reader-preview-cache.ts 143
- Rewrite (S): c/link-reader-checks.tsx 299, c/link-reader-content.tsx 689, c/link-reader-date-label.tsx 26, c/link-reader-external-action.tsx 22, c/link-reader-files.tsx 121, c/link-reader-markdown.tsx 249, c/link-reader-page-preview.tsx 106, c/link-reader-panel.tsx 453, c/link-reader-preview-root.tsx 55, c/link-reader-preview.tsx 479
- Gateway methods named in these files: `controlUi.linkPreview`
- i18n prefixes (key count): linkReader 51, browser 1. Lazy English catalogs: en-link-reader
- Tests (15, 5,205 lines): app/link-reader-catalog, app/link-reader-routing, c/link-reader-content, c/link-reader-hovercard-interactions, c/link-reader-hovercard-prefetch, c/link-reader-hovercard-seeds, c/link-reader-hovercard, c/link-reader-metadata, c/link-reader-mutations, c/link-reader-page-preview, c/link-reader-panel-images, c/link-reader-panel-lifecycle, c/link-reader-panel, c/link-reader-prefetch, c/link-reader-title-tooltip
- Browser tests in src/e2e matched by name: link-reader-checks, link-reader-loading, link-reader-refresh

### S43 `docks/assistant` (L)

Depends on: S09 shared/panel, S14 shared/identity, S23 shell/frame. Reading depth: main sources read.

Assistant side panel with Home, Ask and one opened session.
- Dock right or bottom; phone: collapse or expand. Widths 360 to 480 px, 400 default, saved per destination in `openclaw.custodian.panel.v1`.
- Not shown twice: when the page already shows the same conversation the panel hides, and Home opens as a page on narrow windows.
- Only one of page and dock owns the chat input (`chat-input-owner.ts`).
- States: waiting for the first chat to finish loading, loading, error with Retry, stale build.
- Permissions: Home `chat.history`, Ask `openclaw.chat` with `operator.admin`.
- The content is pages/chat and pages/custodian. Build the frame now, fill it when those exist.

Source: 9 files, 1,548 lines (F 754, P 0, S 794).

- Import unchanged (F): app/assistant-dock.ts 92, c/assistant-panel-controller.ts 646, c/custodian-alert-contract.ts 16
- Rewrite (S): c/assistant-panel-content-solid.tsx 143, c/assistant-panel-loading.tsx 34, c/assistant-panel-solid.tsx 68, c/assistant-panel-view.tsx 268, c/home-session-solid.tsx 241, c/home-session-unavailable.tsx 40
- Gateway methods named in these files: none
- i18n prefixes (key count): assistantPanel 12, chat 3, common 2. Lazy English catalogs: en-assistant-context, en-session-navigation
- Imports from pages/: chat/chat-history-events.ts, chat/chat-pane.tsx, chat/chat-work-context.ts, chat/components/chat-guest-welcome.tsx, custodian/custodian-session-store.ts, custodian/custodian-surface.tsx, custodian/plugin-help-state.ts, new-session/location.ts
- Tests (2, 1,054 lines): c/assistant-panel, c/home-session
- Browser tests in src/e2e matched by name: assistant-panel-context, custodian-panel-toggle, first-use-home-panel

### S44 `shared/mcp-app` (XL)

Depends on: S16 shared/step-dialog. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Sandboxed apps and widgets from MCP servers, server list form, context strip.
- The iframe bridge (messages `openclaw:widget-*`) is mostly F or P. Never loosen sandbox attributes, origin checks or the port handshake.
- States: loading, empty, unavailable, timed out, overloaded, navigated away, disconnected, relaunch.
- Server card: add, remove with confirmation, sign in, tool filter. Needs admin.

Source: 37 files, 5,162 lines (F 1,611, P 1,567, S 1,984). `mcp-servers-card.tsx` and `mcp-servers-form.tsx` moved to `config-models.md` U14, which is in the first release.

- Import unchanged (F): app/canvas-surface-lease.runtime.ts 158, app/mcp-app-link-routing.ts 46, app/mcp-app-routing.ts 14, c/canvas-widget-input.ts 78, c/canvas-widget-inspection.ts 121, c/canvas-widget-view-events.ts 20, c/canvas-widget-view-requests.ts 83, c/canvas-widget-view.types.ts 16, c/mcp-app-bridge.ts 240, c/mcp-app-confirm.ts 49, c/mcp-app-frame.ts 152, c/mcp-app-launch.ts 41, c/mcp-app-pane-events.ts 35, c/mcp-app-security.ts 250, c/mcp-app-theme.ts 67, c/mcp-app-unmount.ts 99, c/mcp-app-view-types.ts 70, c/mcp-server-form.ts 7, c/sandbox-host.ts 65
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/canvas-widget-view-owner.ts 723, c/mcp-app-sidebar.ts 86, c/mcp-app-view-owner.ts 758
- Rewrite (S): c/canvas-widget-frame.tsx 149, c/canvas-widget-view.tsx 173, c/mcp-app-catalog-view.tsx 330, c/mcp-app-catalog.tsx 92, c/mcp-app-confirm-solid.tsx 160, c/mcp-app-discovery-status.tsx 46, c/mcp-app-icon.tsx 45, c/mcp-app-retirement.tsx 24, c/mcp-app-view-lazy.ts 5, c/mcp-app-view.tsx 115, c/solid/mcp-app-context-strip-view.tsx 176, c/solid/mcp-app-context-strip.tsx 117, c/solid/mcp-app-operation-error.tsx 11, c/solid/mcp-app-panel.tsx 400, c/solid/mcp-app-settings.tsx 141
- Gateway methods named in these files: `canvas.document.view`, `mcp.app.callTool`, `mcp.app.launch`, `mcp.app.listResourceTemplates`, `mcp.app.listResources`, `mcp.app.listTools`, `mcp.app.modelContext`, `mcp.app.onboard`, `mcp.app.openFile`, `mcp.app.readResource`, `mcp.app.removeModelContext`, `mcp.app.settings`, `mcp.app.subscribeResource`, `mcp.app.unsubscribeResource`, `mcp.app.updateModelContext`, `mcp.app.view`, `mcp.app.writeResource`, `mcp.authLogin`, `plugin.surface.refresh`, `tools.effective`
- Gateway events named: `plugin.approval.requested`, `question.requested`, `session.message`
- i18n prefixes (key count): mcpServers 31, mcpApp 29, mcpPage 9, common 6, board 3. Lazy English catalogs: en-board, en-mcp-app, en-mcp-management
- Imports from pages/: chat/chat-scroll-input.ts, config/mcp-settings-auth.tsx
- Tests (25, 7,135 lines): app/canvas-surface-lease, app/mcp-app-routing, c/canvas-widget-view-layout, c/canvas-widget-view-reload, c/canvas-widget-view, c/mcp-app-bridge.cursor, c/mcp-app-bridge, c/mcp-app-catalog, c/mcp-app-confirm-solid, c/mcp-app-context-strip, c/mcp-app-frame, c/mcp-app-panel-settings, c/mcp-app-panel, c/mcp-app-resources, c/mcp-app-retirement, c/mcp-app-security, c/mcp-app-settings, c/mcp-app-theme, c/mcp-app-unmount, c/mcp-app-view-lifecycle, c/mcp-app-view-resize, c/mcp-app-view-sizing, c/mcp-app-view.browser, c/mcp-app-view, c/mcp-servers-card
- Browser tests in src/e2e matched by name: board-mcp-app, chat-canvas-detail-width, chat-canvas-unavailable, chat-mcp-app-fullscreen, chat-mcp-connect, mcp-app-conformance, mcp-app-resources, mcp-app-standalone-roundtrip, mcp-server-form

### S45 `shared/board` (XL)

Depends on: S44 shared/mcp-app, S12 shared/content. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Dashboard grid used by chat, dashboards and focus mode.
- Tabs with overflow, grid with drag, resize and keyboard moves (spoken announcements), widget menu, move to another tab, approve or reject widget permissions, live MCP widget, refresh of expiring frame tickets.
- States: empty board, loading, stale app, error with details, waiting for connection, rejected, plugin disabled.

Source: 14 files, 4,342 lines (F 169, P 0, S 4,173).

- Import unchanged (F): c/board/board-widget-cell-options.ts 91, c/board/board-widget-ticket-refresh.ts 78
- Rewrite (S): c/board/board-document.tsx 544, c/board/board-mcp-app-content.tsx 204, c/board/board-mcp-app-lifecycle.ts 301, c/board/board-tabs.tsx 229, c/board/board-view-state.ts 680, c/board/board-view.tsx 362, c/board/board-widget-capabilities.solid.tsx 147, c/board/board-widget-cell.solid.tsx 723, c/board/board-widget-error.tsx 60, c/board/board-widget-frame.tsx 723, c/board/board-widget-menu.tsx 110, c/board/core-board-widget.tsx 90
- Gateway methods named in these files: `board.get`, `board.update`, `board.widget.appView`, `board.widget.put`
- i18n prefixes (key count): board 49, dashboardDocument 5, common 2. Lazy English catalogs: en-board, en-board-document
- Tests (14, 5,367 lines): c/board/board-document, c/board/board-report-visibility, c/board/board-view-page-chrome, c/board/board-view-retention, c/board/board-view-sizing, c/board/board-view.browser, c/board/board-view, c/board/board-widget-cell-mcp-app, c/board/board-widget-cell-plugin, c/board/board-widget-frame.browser, c/board/board-widget-frame.resilience, c/board/board-widget-frame, c/board/board-widget-locale, c/board/core-board-widget
- Browser tests in src/e2e matched by name: board-fixture, board-mcp-app, board-sandbox-theme, board-split-transcript, chat-split-dashboard-face, dashboard-cold-load, dashboard-final-reply-recovery, dashboard-fullscreen, dashboard-gallery-return, dashboard-gallery, dashboard-presentation-defaults, dashboard-session-retention, dashboard-website, dashboard-widget-drop, dashboards-list-demand, focused-dashboard-retry, model-catalog-dashboard, session-dashboard-active-panel, session-dashboard, session-dashboard.grant-failure

### S46 `features/openclaw-id/account` (L)

Depends on: S35 shell/sidebar/menus. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Account menu, device sign-in, member welcome steps, join request prompt, profile notice.
- The callers check `openclawIdEnabled` in the config (`app-sidebar.tsx`, `app-sidebar-online.tsx`, `sidebar-attention-store.ts`). Keep that check at the call site.
- Uses `pages/access/*` and `pages/profile/*` helpers.

Source: 9 files, 1,488 lines (F 5, P 0, S 1,483).

- Import unchanged (F): c/openclaw-id/claw-name.ts 5
- Rewrite (S): c/openclaw-id/account-menu.tsx 741, c/openclaw-id/device-sign-in-dialog.tsx 139, c/openclaw-id/error-message.tsx 17, c/openclaw-id/join-request-prompt.tsx 179, c/openclaw-id/member-welcome-slot.tsx 59, c/openclaw-id/member-welcome-step.tsx 209, c/openclaw-id/notifications.tsx 51, c/openclaw-id/setup-profile-notice.tsx 88
- Gateway methods named in these files: `users.setAvatar`, `users.setDisplayName`
- i18n prefixes (key count): openclawId 59, common 3, profilePage 2. Lazy English catalogs: en-openclaw-id, en-openclaw-id-dialogs, en-profile
- Imports from pages/: access/access-location.ts, profile/avatar-processing.ts, profile/profile-avatar-url.ts
- Tests (2, 1,011 lines): c/openclaw-id/account-menu, c/openclaw-id/device-sign-in-dialog
- Browser tests in src/e2e matched by name: compact-identity-menu, openclaw-id-enrollment, openclaw-id-join-request, openclaw-id-member-device-menu, openclaw-id-member-welcome, openclaw-id-menu, openclaw-id-move-keys, openclaw-id-off, openclaw-id-popup, openclaw-id-reset, openclaw-id-upgrade

### S47 `features/openclaw-id/people` (L)

Depends on: S46 features/openclaw-id/account, S18 shared/cards. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Enrollment and owner approval dialogs, owner devices, join requests, mention invite, unlink, reset.
- States: waiting, compare codes, uncertain result, expired, owner only, needs key.
- These are security decisions. Keep the order of confirmations and the wording.

Source: 8 files, 2,261 lines (F 60, P 0, S 2,201).

- Import unchanged (F): c/openclaw-id/owner-alert-link.ts 60
- Rewrite (S): c/openclaw-id/enrollment-dialog.tsx 334, c/openclaw-id/mention-invite-dialog.tsx 524, c/openclaw-id/owner-approval-dialog.tsx 303, c/openclaw-id/owner-devices-dialog.tsx 358, c/openclaw-id/owner-dialog-motion.ts 124, c/openclaw-id/reset-dialog.tsx 356, c/openclaw-id/unlink-dialog.tsx 202
- Gateway methods named in these files: none
- Gateway events named: `openclawId.people.changed`
- i18n prefixes (key count): openclawId 77, chat 16, common 5. Lazy English catalogs: en-chat-mention-invite, en-openclaw-id, en-openclaw-id-dialogs
- Imports from pages/: access/access-location.ts, access/invites.ts, access/owner-signing.ts, access/people-error.ts, access/people-format.ts, access/people-refresh.ts, access/people-roles.ts, access/role-picker.tsx
- Tests (9, 2,132 lines): c/openclaw-id/enrollment-dialog, c/openclaw-id/mention-invite-dialog, c/openclaw-id/owner-alert-link, c/openclaw-id/owner-approval-dialog, c/openclaw-id/owner-devices-dialog.browser, c/openclaw-id/owner-devices-dialog, c/openclaw-id/owner-member-approval.browser, c/openclaw-id/reset-dialog, c/openclaw-id/unlink-dialog

### S48 `features/openclaw-id/setup` (XL)

Depends on: S47 features/openclaw-id/people. Reading depth: inventory, i18n keys and method use only; read the source before starting.

Remote access setup, recovery kit (download, print, password manager), move keys, reconnect people, remote banner, and the identity menu that opens them.
- `remote-setup-dialog.tsx` alone has 1,207 lines and many steps. Read its tests first.
- Never log or store recovery codes.

Source: 11 files, 3,394 lines (F 101, P 36, S 3,257).

- Import unchanged (F): c/openclaw-id/setup-motion.ts 101
- Import after the core/adapters or core/routing mapping, else copy and swap that import (P): c/openclaw-id/key-attention.ts 36
- Rewrite (S): c/openclaw-id/identity-menu.tsx 139, c/openclaw-id/make-reachable-dialog.tsx 682, c/openclaw-id/move-keys-dialog.tsx 312, c/openclaw-id/onepassword-kit-save.tsx 37, c/openclaw-id/reconnect-people.tsx 429, c/openclaw-id/recovery-kit-form.tsx 114, c/openclaw-id/recovery-kit-panel.tsx 122, c/openclaw-id/remote-setup-banner.tsx 215, c/openclaw-id/remote-setup-dialog.tsx 1207
- Gateway methods named in these files: none
- Gateway events named: `openclawId.people.changed`
- i18n prefixes (key count): openclawId 98, common 4. Lazy English catalogs: en-openclaw-id, en-openclaw-id-dialogs
- Imports from pages/: access/node-commands.ts, access/people-roles.ts
- Tests (8, 2,858 lines): c/openclaw-id/make-reachable-dialog.browser, c/openclaw-id/make-reachable-dialog, c/openclaw-id/move-keys-dialog, c/openclaw-id/onepassword-kit-save.browser, c/openclaw-id/recovery-kit-form.browser, c/openclaw-id/recovery-kit-form, c/openclaw-id/remote-setup-dialog, c/openclaw-id/setup-motion.browser

## Gateway methods used in this scope

117 methods. The scope is the third column of `src/gateway/methods/core-descriptors.ts`; `dynamic` means it depends on the parameters. A method counts when its name appears as a string in a file of the unit, so calls made inside `lib/` are not all listed here.

| Method | Scope | Parameter type (packages/gateway-protocol/src) | Units |
| --- | --- | --- | --- |
| agents.avatar.generate | operator.admin | `AgentsAvatarGenerateParams` in schema/agents-avatar-generate.ts | S14 |
| agents.create | operator.admin | `AgentsCreateParams` in schema/agents-create.ts | S03 S35 |
| approval.get | operator.approvals | `ApprovalGetParams` in schema/approvals.ts | S32 |
| approval.resolve | operator.approvals | `ApprovalResolveParams` in schema/approvals.ts | S32 |
| board.get | operator.read | `BoardGetParams` in schema/board.ts | S45 |
| board.update | operator.write | `BoardUpdateParams` in schema/board.ts | S45 |
| board.widget.appView | operator.read | `BoardWidgetAppViewParams` in schema/board.ts | S45 |
| board.widget.put | operator.write | `BoardWidgetPutParams` in schema/board.ts | S45 |
| canvas.document.view | operator.read | `CanvasDocumentViewParams` in schema/canvas.ts | S44 |
| chat.history | operator.read | `ChatHistoryParams` in schema/logs-chat.ts | S23 |
| chat.send | operator.write | `ChatSendParams` in schema/logs-chat.ts | S04 S34 |
| chat.startup | operator.read | `ChatStartupParams` in schema/logs-chat.ts | S04 |
| config.patch | operator.admin | `ConfigPatchParams` in schema/config.ts | S03 |
| controlUi.linkPreview | operator.read | no `*Params` found by name; handler src/gateway/server-methods/control-ui.ts | S42 |
| controlUi.sessionPreview | operator.read | no `*Params` found by name; handler src/gateway/server-methods/control-ui.ts | S27 |
| cron.list | operator.read | `CronListParams` in schema/cron.types.ts | S27 S31 S37 |
| cron.remove | operator.admin | `CronRemoveParams` in schema/cron.types.ts | S18 |
| desktop.launch | operator.admin | `DesktopLaunchParams` in schema/desktop.ts | S41 |
| desktop.observe | operator.admin | `DesktopObserveParams` in schema/desktop.ts | S23 S41 |
| desktop.release | operator.admin | `DesktopReleaseParams` in schema/desktop.ts | S41 |
| device.pair.list | operator.pairing | `DevicePairListParams` in schema/devices.ts | S03 |
| device.scopes.requestUpgrade | operator.read | no `*Params` found by name; handler src/gateway/server-methods/devices.ts | S36 |
| device.scopes.waitUpgrade | operator.read | no `*Params` found by name; handler src/gateway/server-methods/devices.ts | S36 |
| environments.list | dynamic | `EnvironmentsListParams` in schema/environments.ts | S41 |
| environments.session.status | operator.read | `EnvironmentsSessionStatusParams` in schema/environments-session.ts | S41 |
| environments.status | operator.read | `EnvironmentsStatusParams` in schema/environments.ts | S41 |
| exec.approval.list | operator.approvals | no `*Params` found by name | S32 |
| fs.listDir | dynamic | `FsListDirParams` in schema/fs.ts | S27 |
| mcp.app.callTool | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.launch | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app-extensions.ts | S44 |
| mcp.app.listResources | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.listResourceTemplates | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.listTools | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.modelContext | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.onboard | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app-onboarding.ts | S44 |
| mcp.app.openFile | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.readResource | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.removeModelContext | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.settings | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app-extensions.ts | S44 |
| mcp.app.subscribeResource | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.unsubscribeResource | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.updateModelContext | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.view | operator.read | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.app.writeResource | operator.write | no `*Params` found by name; handler src/gateway/server-methods/mcp-app.ts | S44 |
| mcp.authLogin | operator.admin | `McpAuthLoginParams` in schema/wizard.ts | S44 |
| mentions.dismiss | operator.read | `MentionsDismissParams` in schema/human-mentions.ts | S34 |
| mentions.list | operator.read | `MentionsListParams` in schema/human-mentions.ts | S34 |
| node.list | operator.read | `NodeListParams` in schema/nodes.ts | S03 |
| openclaw.approval.list | operator.approvals | no `*Params` found by name; handler src/gateway/server-methods/system-agent-approvals.ts | S32 |
| openclaw.chat | operator.admin | no `*Params` found by name; handler src/gateway/server-methods/system-agent.ts | S03 S23 |
| plugin.approval.list | operator.approvals | no `*Params` found by name | S32 |
| plugin.surface.refresh | operator.read | no `*Params` found by name; handler src/gateway/server-methods/nodes.ts | S44 |
| plugins.list | operator.read | `PluginsListParams` in schema/plugins.ts | S31 S37 |
| plugins.uiDescriptors | operator.read | `PluginsUiDescriptorsParams` in schema/plugins.ts | S03 |
| presence.activity | operator.sessions.read | `PresenceActivityParams` in schema/presence-schemas.ts | S03 |
| push.web.preferences.get | operator.read | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| push.web.preferences.set | operator.write | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| push.web.subscribe | operator.write | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| push.web.test | operator.write | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| push.web.unsubscribe | operator.write | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| push.web.vapidPublicKey | operator.write | no `*Params` found by name; handler src/gateway/server-methods/push.ts | S03 |
| question.get | operator.questions | `QuestionGetParams` in schema/questions.ts | S03 |
| question.list | operator.questions | `QuestionListParams` in schema/questions.ts | S03 S04 S19 |
| question.resolve | operator.questions | `QuestionResolveParams` in schema/questions.ts | S03 |
| session.reactions.set | operator.write | `SessionReactionsSetParams` in schema/sessions-reactions.ts | S03 |
| session.suggestions.add | operator.write | `SessionSuggestionsAddParams` in schema/sessions-suggestions.ts | S03 |
| session.suggestions.list | operator.read | `SessionSuggestionsListParams` in schema/sessions-suggestions.ts | S03 |
| sessions.assignOwner | operator.write | `SessionsAssignOwnerParams` in schema/sessions.ts | S27 S35 |
| sessions.catalog.archive | operator.write | `SessionsCatalogArchiveParams` in schema/sessions-catalog.ts | S26 |
| sessions.catalog.import | operator.write | `SessionsCatalogImportParams` in schema/sessions-catalog.ts | S26 S30 |
| sessions.catalog.list | operator.read | `SessionsCatalogListParams` in schema/sessions-catalog.ts | S26 S30 |
| sessions.catalog.startTerminal | operator.admin | `SessionsCatalogStartTerminalParams` in schema/sessions-catalog.ts | S39 |
| sessions.create | dynamic | `SessionsCreateParams` in schema/sessions-create.ts | S14 S23 S26 S27 S34 S38 |
| sessions.delete | dynamic | `SessionsDeleteParams` in schema/sessions-delete.ts | S27 |
| sessions.describe | operator.read | `SessionsDescribeParams` in schema/sessions.ts | S26 |
| sessions.dispatch | dynamic | `SessionsDispatchParams` in schema/session-placement.ts | S27 |
| sessions.groups.create | operator.write | `SessionsGroupsCreateParams` in schema/sessions.ts | S27 S35 |
| sessions.groups.delete | operator.write | `SessionsGroupsDeleteParams` in schema/sessions.ts | S27 S35 |
| sessions.groups.put | operator.write | `SessionsGroupsPutParams` in schema/sessions.ts | S26 S27 |
| sessions.groups.rename | operator.write | `SessionsGroupsRenameParams` in schema/sessions.ts | S27 S35 |
| sessions.groups.update | operator.write | `SessionsGroupsUpdateParams` in schema/sessions.ts | S27 S35 |
| sessions.move | dynamic | `SessionsMoveParams` in schema/session-placement.ts | S27 |
| sessions.patch | dynamic | `SessionsPatchParams` in schema/sessions-patch.ts | S27 S29 |
| sessions.patchMany | dynamic | `SessionsPatchManyParams` in schema/sessions-patch.ts | S27 S35 |
| sessions.reclaim | operator.write | `SessionsReclaimParams` in schema/session-placement.ts | S27 |
| sessions.resolve | operator.read | `SessionsResolveParams` in schema/sessions-resolve.ts | S04 S27 |
| sessions.setInvolvement | operator.read | `SessionsSetInvolvementParams` in schema/sessions-involvement.ts | S27 |
| sessions.subscribe | operator.read | `SessionsSubscribeParams` in schema/sessions-list.ts | S03 |
| skills.files.get | operator.read | no `*Params` found by name; handler src/gateway/server-methods/skills.ts | S18 |
| skills.status | operator.read | `SkillsStatusParams` in schema/agents-models-skills.ts | S37 |
| system.info | operator.read | `SystemInfoParams` in schema/system-info.ts | S34 |
| terminal.attach | operator.admin | `TerminalAttachParams` in schema/terminal.ts | S39 |
| terminal.close | operator.admin | `TerminalCloseParams` in schema/terminal.ts | S39 |
| terminal.input | operator.admin | `TerminalInputParams` in schema/terminal.ts | S39 |
| terminal.list | operator.admin | no `*Params` found by name; handler src/gateway/server-methods/terminal.ts | S39 |
| terminal.open | operator.admin | `TerminalOpenParams` in schema/terminal.ts | S02 S39 |
| terminal.resize | operator.admin | `TerminalResizeParams` in schema/terminal.ts | S39 |
| terminal.upload | operator.admin | `TerminalUploadParams` in schema/terminal.ts | S39 |
| themes.get | operator.read | `ThemesGetParams` in schema/themes.ts | S03 |
| themes.list | operator.read | `ThemesListParams` in schema/themes.ts | S03 |
| themes.set | operator.write | `ThemesSetParams` in schema/themes.ts | S03 |
| tools.effective | operator.read | `ToolsEffectiveParams` in schema/tools-catalog.ts | S44 |
| ui.command | operator.write | `UiCommandParams` in schema/ui-command.ts | S23 |
| update.hold | operator.admin | `UpdateHoldParams` in schema/config.ts | S03 S34 |
| update.report | operator.admin | `UpdateReportParams` in schema/config.ts | S03 |
| update.run | operator.admin | `UpdateRunParams` in schema/config.ts | S03 S34 |
| update.runs.get | operator.admin | `UpdateRunsGetParams` in schema/update-runs.ts | S03 |
| update.status | operator.admin | `UpdateStatusParams` in schema/config.ts | S03 S34 |
| users.mentionable | operator.read | `UsersMentionableParams` in schema/human-mentions.ts | S14 |
| users.prefs.get | operator.read | `UsersPrefsGetParams` in schema/users.ts | S03 |
| users.prefs.set | operator.read | `UsersPrefsSetParams` in schema/users.ts | S03 |
| users.self | operator.read | `UsersSelfParams` in schema/users.ts | S03 |
| users.setAvatar | operator.read | `UsersSetAvatarParams` in schema/users.ts | S46 |
| users.setDisplayName | operator.read | `UsersSetDisplayNameParams` in schema/users.ts | S46 |
| worktrees.branches | operator.write | `WorktreesBranchesParams` in schema/worktrees.ts | S27 |
| worktrees.list | operator.write | `WorktreesListParams` in schema/worktrees.ts | S27 |
| worktrees.remove | operator.admin | `WorktreesRemoveParams` in schema/worktrees.ts | S27 |

Not in the table above, but core methods too (`src/gateway/methods/core-descriptors.appended.ts`): cron.acknowledgeFailure read (S34), openclawId.status read (S31 S34 S47 S48), openclawId.people admin (S34 S47 S48), openclawId.authority admin (S47 S48), openclawId.account read, openclawId.enrollment.pending sessions.read (S34 S47 S48), openclawId.formerPeople admin (S48), openclawId.reset admin (S47 S48).

Plugin methods (`extensions/browser`), so check that they are advertised: browser.request `operator.admin` (S40), browser.dashboard.request `operator.write` (S23).

Events: agent.identity.changed (S23), chat.metadata.changed (S03 S23 S26 S37), device.pair.requested (S03), device.pair.resolved (S03), device.pair.setup.completed (S03), device.pair.setup.deliveryUncertain (S03), exec.approval.requested (S32), exec.approval.resolved (S32), gateway.suspension (S03), mentions.changed (S34), mentions.failed (S34), models.snapshot (S03), node.pair.resolved (S41), node.runnerInventory.changed (S41), openclaw.approval.requested (S32), openclaw.approval.resolved (S32), openclawId.people.changed (S34 S47 S48), plugin.approval.requested (S32 S44), plugin.approval.resolved (S32), plugins.changed (S03), plugins.controlUi.changed (S03), question.requested (S03 S44), question.resolved (S03), session.message (S26 S44), session.narration (S26), session.observer (S26), session.tool (S26), sessions.changed (S03 S23 S26 S41), terminal.data (S39), terminal.exit (S39), users.prefs.changed (S03 S23)

Event payload types: `packages/gateway-protocol/src/schema/` next to the methods of the same area; constants for update, OpenClaw ID, device pairing and node inventory events: `src/gateway/events.ts`. `ui.command`: `UiCommandParams` in `schema/ui-command.ts`.

Methods called in `lib/` on behalf of this scope (read there, import unchanged where class F):

- `lib/sessions`: sessions.list, .resolve, .create, .describe, .patch, .patchMany, .delete, .reset, .compact, .search, .usage, .diff, .subscribe, .assignOwner, .setInvolvement, .dispatch, .reclaim, .groups.\*, .github.\*, .catalog.route; openclaw.setup.welcome
- `lib/agents`: agents.list, .create, .update, .delete, .files.list, agent.identity.get, tools.effective
- `lib/config`: config.get, .set, .patch, .schema, .schema.lookup, .openFile
- `lib` top level: device.pair.setupCode, device.pair.setupStatus, models.list, models.authStatus, usage.status, users.list, projects.list, progressCard.\*, controlUi.linkPreview, mcp.app.discover, system.info, diagnostics.lanes, cron.add, cron.update
- `lib/openclaw-id`: openclawId.account, .authority, .membership, .people, .status

## URL parameters and storage

| Parameter | Where | Effect |
| --- | --- | --- |
| `gatewayUrl`, `token` | query or hash | connection from a link; a new address needs confirmation |
| `bootstrapToken`, `nativeControlAuth` | hash | one-time sign-in |
| `view=terminal` | query | terminal document mode |
| `onboarding` | query | first-use layout |
| `session-entry`, `v` | query | fast session entry, build id |
| `openclaw_mount_recovery` | query | one reload after a failed mount |
| `face`, `session` | query | old session links, turned into canonical paths |
| `agent`, `draft` | query on `/new` | preset agent, stored draft |
| `plugin`, `id`, `p.*` | query | plugin page |
| `firstRun=1` | query on model providers | first-run hint |

Local storage keys are listed in the units. All start with `openclaw.` or `openclaw:`.

## Solid code outside `app/` and `components/`

Found in review; no unit listed these files.

| Files | Owner |
| --- | --- |
| `lib/reactive/*`, `lib/solid/presentation.ts`, `lib/solid-bridge*`, `lib/solid-native-listener.ts` | S01, only where Angular code needs the behaviour |
| `lib/section-navigation.ts` 84 | S02 |
| `lib/tabs.ts` 221, `lib/hover-marquee.ts` 357, `lib/solid/hover-marquee.tsx` 29 | S05 |
| `lib/cron/automations-filter.ts` 43 | S31 |
| `lib/mcp-app-catalog.ts` 225, `lib/mcp-app-new-conversation.ts` 73, `lib/chat/canvas-frame-presentation.ts` 71 | S44 |
| `lib/board/*.ts` 641, `lib/board/widgets/*.tsx` 906 | S45 |
| `lib/openclaw-id/*` 1,684 | S46 |
| `plugins/control-ui-*` 4,312 | new unit X-PLUGIN, `shared/plugin-host` |
| `features/github-connections/*` 1,939 | new unit X-GITHUB, `features/github-connections` |

`pages/focus` in the Angular route table is `app/app-root-focus-view.tsx` (S21), and `pages/not-found` belongs to the outlet (S20). `solid-smoke/` is not ported.

## Not read, not checked

- Not read line by line: units marked "inventory". Their feature lists come from i18n keys, method names and file names.
- Partly read: units marked "partly read".
- `lib/` beyond `lib/reactive` exports and method names; `styles/` and component CSS; `lib/toast-host.tsx`; `pages/debug` overlay; repo code outside `ui/`, except the method, event and schema names.
- Test files were listed and counted, not read. No test was run. Browser tests were matched by file name.
- Files under `components/**/test-helpers` and similar support files are not listed.
- Parameter types were matched by name. Where a row says none was found, open the handler.
- The F class was checked on 2026-12-24 with `scripts/import-graph.mjs`, which also follows lazy imports. These 21 files are listed as F but are blocked, because a lazy import reaches a `.tsx` file. Use a substitute, or rewrite them in the unit that lists them:
  - `app/`: `boot-capabilities.ts`, `control-ui-favicon-artwork.runtime.ts`, `control-ui-favicon-status.runtime.ts`, `native-link-routing.ts`, `unsupported-browser.ts`, `update-failure-report-owner.ts`; and `main.ts`
  - `components/`: `app-sidebar-session-render-types.ts`, `link-reader-hovercard-registration.ts`, `link-reader-prefetch-owner.ts`, `link-reader-prefetch-request.ts`, `openclaw-id/owner-alert-link.ts`, `session-menu-move.ts`, `session-organizer-group-dialogs.runtime.ts`, `session-organizer-menu.runtime.ts`, `session-progress-hovercard-registration.ts`, `solid/menu-navigation.ts`, `solid/menu-runtime-props.ts`, `solid/menu-runtime.ts`, `tooltip-title.ts`, `tooltip.ts`
- Of the 100 P files, 22 can be imported now.


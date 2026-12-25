# Porting spec: chat components and voice

Scope: `ui/src/pages/chat/components/` and `ui/src/pages/chat/talk/`. The source is Solid 2 (`solid-js`, `@solidjs/web`), not React.

This spec names behaviour and files. It does not choose Carbon components: UI needs are described neutrally, and those choices wait for the Carbon MCP.

The route, chat state, history, send queue and stream reducers live in `ui/src/pages/chat/*.ts` and are outside this spec. Units here receive that state through typed inputs and callbacks.

## How to use this document

1. Finish the prerequisites (CF) below.
2. Take the lowest-numbered free slice in [Work order](#work-order) whose needs are done.
3. Write only inside that slice's target folder.
4. Port the behaviour in the unit section, and use its file list as the checklist.
5. Use the listed tests as the acceptance criteria. They render Solid, so port the assertions and not the harness.

There are 12 units and 29 slices. A unit is the ownership boundary. A slice is the size meant for one agent.

## Size

| Unit                                               | Files / lines | View files  | Neutral `.ts` | Blocked `.ts` | Tests in scope | Size |
| -------------------------------------------------- | ------------- | ----------- | ------------- | ------------- | -------------- | ---- |
| C01 Transcript engine and view                     | 64 / 13,526   | 14 / 2,570  | 24 / 4,243    | 26 / 6,713    | 46 / 15,517    | XL   |
| C02 Message rendering                              | 70 / 10,852   | 41 / 7,326  | 18 / 1,724    | 9 / 1,561     | 75 / 17,977    | L    |
| C03 Media and attachments in the transcript        | 67 / 10,603   | 24 / 6,022  | 33 / 3,749    | 9 / 698       | 40 / 9,916     | L    |
| C04 Tool cards, activity and rich cards            | 68 / 10,996   | 46 / 8,304  | 8 / 655       | 10 / 1,881    | 45 / 11,550    | L    |
| C05 Composer menus and attachment drafting         | 58 / 9,790    | 32 / 5,414  | 9 / 1,151     | 16 / 3,065    | 15 / 3,416     | L    |
| C06 Composer core                                  | 29 / 6,937    | 20 / 4,314  | 3 / 625       | 6 / 1,998     | 6 / 635        | XL   |
| C07 Model, effort, permission and context controls | 37 / 8,646    | 24 / 6,544  | 5 / 415       | 7 / 1,525     | 20 / 6,194     | L    |
| C08 Questions, approvals and delivery              | 48 / 9,566    | 32 / 7,101  | 10 / 1,253    | 4 / 408       | 26 / 6,731     | L    |
| C09 Side panel                                     | 75 / 19,555   | 40 / 12,947 | 15 / 1,596    | 14 / 3,767    | 36 / 10,309    | XL   |
| C10 Details panel, subagents and processes         | 63 / 13,646   | 37 / 10,042 | 6 / 488       | 6 / 366       | 19 / 6,622     | L    |
| C11 Pane header and sharing                        | 33 / 8,246    | 25 / 7,225  | 2 / 156       | 3 / 556       | 20 / 5,631     | L    |
| C12 Voice                                          | 40 / 7,911    | 5 / 653     | 26 / 6,444    | 6 / 814       | 36 / 10,550    | L    |
| Total                                              | 652 / 130,274 |             |               |               | 384 / 105,048  |      |

Non-code files (`.css`, `.flac`, `.png`) count as files; only `.css` counts as lines. `ui/src/styles/chat/` holds more CSS for these components and is not counted.

## File classes

Every source file has one class in the unit lists. It comes from a static walk of relative imports on 2026-12-24. The walk assumes that `@openclaw/*` packages are neutral.

| Class | Meaning                                                        | Action                                                          |
| ----- | -------------------------------------------------------------- | --------------------------------------------------------------- |
| N     | `.ts`, no runtime path to Solid                                | Import unchanged through `@ui/pages/chat/...`                   |
| N*    | As N, but a dynamic `import()` reaches Solid                   | Import unchanged only if the build replaces that dynamic import |
| T     | `.ts`, no Solid of its own, but a runtime import reaches Solid | Becomes N when its chokepoint is replaced                       |
| S     | `.ts` that imports Solid or a `.tsx` file directly             | Rewrite as an Angular service, signal store or directive        |
| V     | `.tsx`                                                         | Rewrite as an Angular component                                 |
| A     | Style or binary asset                                          | Restyle, or copy the binary                                     |

In the unit lists, a path without a prefix is relative to `ui/src/`, a bare file name is in the scope folders, and `@/` is the repository root. A number after a file name is its line count.

A `^` after a name means that a type-only import still reaches Solid or a `.tsx` file. There are 65 such files (11,293 lines) out of 159 N and N* files. They run without Solid, but the TypeScript program still loads the Solid types and JSX files.

## Prerequisites (CF)

These belong to the foundation work. No unit here may add them on its own.

1. **Module alias.** `ui-angular/tsconfig.json` already maps `@ui/*` to `../ui/src/*`.
2. **Generated validators.** Done: `pnpm prepare:ui` writes them under `generated/repo`.
3. **Type-only Solid imports.** Done: types come from the declarations in `generated/repo`. Types beyond three levels of server imports are `any`.
4. **Chokepoint replacements.** The mechanism is done: `scripts/substitutes.json` with `builders/repo-sources-plugin.mjs`, for code and types. `projection.ts`, `system-notice-kinds.ts`, `session-message-cache.ts` and `chat-field-projection.ts` are replaced. The others below are still open; `INDEX.md` ranks them.
   - `lib/reactive/projection.ts` (blocks 31 class T files), used by `lib/reactive/i18n.ts`. `i18n/index.ts` already has a neutral `t`.
   - `lib/reactive/observers.ts` (11), `lib/reactive/element-ref.ts`, `lib/reactive/platform.ts`.
   - `components/markdown-code-blocks.ts` (10) and `components/markdown-tables.ts` (9), which block `components/markdown.ts`.
   - `pages/chat/system-notice-kinds.ts` (7), `pages/chat/session-message-cache.ts`, `pages/chat/chat-field-projection.ts`, `pages/chat/chat-outbox-reload-recovery.ts`.
5. **Runtime packages** missing from `ui-angular/package.json`: `@tanstack/virtual-core`, `@codemirror/{state,view,commands,language}`, `@lezer/highlight`, `@google/genai`, `parse5`, and the markdown stack behind `components/markdown.ts` (`markdown-it`, `dompurify`, `highlight.js`, `katex`). Use the versions in `ui/package.json`, at least 7 days old. `mediabunny` is installed. One owner edits `package.json` (see `INDEX.md`).
6. **Shared UI.** Each unit lists the Solid components it uses from outside this scope. The most used are icon, icon button, menu, popover, modal dialog, copy button, panel loading skeleton, panel empty state, inline retry for a failed lazy view, switch, checkbox, tabs, tooltip, keyboard hint, identity avatar and markdown output.
7. **Contracts folder** `ui-angular/src/app/chat/contracts/`, one file per unit, owned by the chat-page integration agent. It holds input types, callback types and injection tokens. See the next section. `src/app/chat/` (this spec) and `src/app/pages/chat/` (`chat-core.md`) are different folders on purpose: the first holds components that new-session, custodian and the docks also use.

## Interfaces between units

The source units import each other in cycles. In Angular, a slice may import a later slice only through `chat/contracts/`. Class N files are not affected, because every slice imports them from `@ui`.

The edges below run against the work order. Each needs a token, an outlet or a projected slot in `chat/contracts/`, and the later slice supplies the implementation.

- **C01a**: C03a (`chat-transcript-attachments.ts` uses `chat-image-presentation.ts`, `chat-transcript-stream-source.ts` uses `chat-thread-media-gallery.ts`); C02a (`chat-transcript-attachments.ts` uses `chat-message-bubble-presentation.ts`, `chat-transcript-identity.ts` uses `chat-author-avatar.ts`, `chat-transcript-message-index.ts` uses `chat-message-markdown-view.tsx`, `chat-transcript-projection.ts` uses `chat-message-group-frame.ts`, `chat-transcript-projection.ts` uses `chat-reply-preview.ts`, `chat-transcript-row-prewarm.ts` uses `chat-message-bubble-presentation.ts`, `chat-transcript-row-prewarm.ts` uses `chat-message-media-markdown.ts`, `chat-transcript-stream-source.ts` uses `chat-message-markdown-view.tsx`); C04b (`chat-transcript-layout-solid.tsx` uses `chat-clawhub-card-updates.ts`); C01b (`chat-transcript-layout-solid.tsx` uses `chat-transcript-rows.ts`, `chat-transcript-message-index.ts` uses `chat-position-projection.ts`, `chat-transcript-projection.ts` uses `chat-thread-interactions.ts`, `chat-transcript-projection.ts` uses `chat-transcript-announcement.ts`, `chat-transcript-stream-source.ts` uses `chat-position-projection.ts`, `chat-transcript-virtualizer-host.ts` uses `chat-transcript-announcement.ts`); C04a (`chat-transcript-message-index.ts` uses `chat-activity-projection.ts`); C12b (`chat-transcript-projection.ts` uses `chat-realtime-controls.ts`)
- **C06b**: C05a (`chat-composer-state.ts` uses `chat-composer-emoji-state.ts`, `chat-composer-state.ts` uses `chat-composer-mention-menu-state.ts`, `chat-composer-state.ts` uses `chat-composer-skill-menu-state.ts`, `chat-composer-state.ts` uses `chat-composer-slash-menu-state.ts`, `chat-composer-textarea.tsx` uses `chat-composer-plugin-prompt-slot.tsx`); C06a (`chat-composer-width-edge.tsx` uses `chat-composer-width-ref.tsx`)
- **C07b**: C04a (`chat-context-panel.tsx` uses `chat-tool-row-presentation.ts`); C07a (`chat-picker-overlay.ts` uses `chat-model-picker-search.ts`)
- **C03a**: C05b (`chat-attachment-card-solid.tsx` uses `chat-attachment-admission-ref.ts`, `chat-pasted-text.tsx` uses `chat-attachment-preview-chip.tsx`); C09c (`chat-attachment-download.ts` uses `chat-detail-panel-operation-lifetime.ts`); C03b (`chat-message-attachments-solid.tsx` uses `chat-audio-player.tsx`, `chat-message-attachments-solid.tsx` uses `chat-video-player.tsx`); C03c (`chat-message-attachments-solid.tsx` uses `chat-svg-attachment.tsx`); C02c (`chat-message-attachments-solid.tsx` uses `chat-sent-comments.tsx`)
- **C05b**: C02c (`chat-attachment-preview-strip.tsx` uses `chat-selection-annotations.tsx`)
- **C03b**: C02a (`chat-read-aloud.tsx` uses `chat-message-action-button.tsx`)
- **C03c**: C09c (`chat-html-preview.ts` uses `chat-file-drafts.ts`)
- **C12b**: C05a (`chat-composer-device-picker.ts` uses `chat-composer-inline-slash.ts`); C06a (`direct-dictation-view.tsx` uses `chat-composer-controls.tsx`)
- **C05a**: C02a (`chat-composer-mention-menu-options.tsx` uses `chat-author-avatar.ts`, `chat-composer-selected-mentions.tsx` uses `chat-author-avatar.ts`); C06a (`chat-composer-selected-mentions.tsx` uses `chat-composer-content.tsx`, `chat-composer-skill-menu-options.tsx` uses `chat-composer-content.tsx`)
- **C04a**: C04b (`chat-message-activity-operation.tsx` uses `chat-tool-operation-copy-loader.ts`, `chat-message-activity-view.tsx` uses `chat-tool-operation-copy-loader.ts`, `chat-tool-cards.solid.tsx` uses `chat-tool-operation-copy-loader.ts`); C02b (`chat-message-activity-view.tsx` uses `chat-compaction-activity.tsx`, `chat-message-activity-view.tsx` uses `chat-status-note.tsx`); C01b (`chat-message-bubble-tools.tsx` uses `chat-message-deferred.tsx`, `chat-tool-card-row.solid.tsx` uses `chat-message-deferred.tsx`, `chat-tool-cards.solid.tsx` uses `chat-message-deferred.tsx`)
- **C04b**: C02a (`chat-agent-run-frame.tsx` uses `chat-message-group-view.tsx`, `chat-agent-run-frame.tsx` uses `chat-message-stream-view.tsx`, `chat-session-activity.solid.tsx` uses `chat-forwarded-attribution.tsx`, `chat-session-activity.solid.tsx` uses `chat-message-timestamp-view.tsx`, `chat-session-suggestions.solid.tsx` uses `chat-author-avatar.ts`)
- **C08a**: C01b (`chat-composer-questions.ts` uses `chat-thread-interactions.ts`)
- **C06a**: C02a (`chat-composer-queue.tsx` uses `chat-author-avatar.ts`, `chat-composer-reply-preview.tsx` uses `chat-author-avatar.ts`, `chat-composer-reply-preview.tsx` uses `chat-reply-preview.ts`); C10c (`chat-composer-view.tsx` uses `chat-activity-pills.tsx`)
- **C02b**: C01b (`chat-notice-view.tsx` uses `chat-divider.tsx`, `chat-system-events.tsx` uses `chat-divider.tsx`); C02a (`chat-typing-indicator.tsx` uses `chat-author-avatar.ts`)
- **C02a**: C01b (`chat-message-bubble-view.tsx` uses `chat-message-deferred.tsx`); C10c (`chat-message-bubble-view.tsx` uses `chat-workspace-conflict.tsx`)
- **C01b**: C11a (`chat-thread-interactions.ts` uses `chat-thread-menu.tsx`)
- **C09a**: C11a (`chat-sidebar-region-header.tsx` uses `chat-header-panel-actions.tsx`)
- **C09c**: C09b (`chat-detail-slot-view.tsx` uses `chat-session-workspace-state.ts`, `chat-detail-slot-view.tsx` uses `chat-session-workspace.ts`, `chat-sidebar-file-chrome.tsx` uses `chat-session-workspace-breadcrumb.tsx`); C09d (`chat-sidebar-content.tsx` uses `session-diff-panel.tsx`)
- **C11a**: C10a (`chat-pane-header.tsx` uses `chat-details.tsx`, `chat-pane-mobile-chrome.runtime.tsx` uses `chat-mobile-people-grid.tsx`, `chat-pane-mobile-composition.tsx` uses `chat-mobile-people.tsx`); C10c (`chat-pane-mobile-composition.tsx` uses `chat-machine.tsx`)
- **C10b**: C10a (`chat-details-processes.tsx` uses `chat-details-content-presence.ts`, `chat-details-processes.tsx` uses `chat-details-desktop-section.tsx`)
- **C10c**: C10a (`chat-details-environment-data.ts` uses `chat-details-content-presence.ts`, `chat-details-environment.tsx` uses `chat-details-desktop-section.tsx`, `chat-summary-automations.tsx` uses `chat-details-content-presence.ts`, `chat-summary-automations.tsx` uses `chat-details-desktop-section.tsx`)

Shared rules for these contracts:

- Reuse the source prop types where they are framework-neutral. Replace `JSX.Element`, `Element` and `Accessor` members with a template, a component type or a signal.
- `ChatView` (`pages/chat/chat-view.tsx`) composes the transcript and composer through the plugin surfaces `transcript` and `composer`. Tool results use the surface `tool-result`. Keep these three extension points.
- Native plugin views are Solid bundles. How Angular hosts them is undecided and is not part of any unit.
- Some source elements are custom elements that other code finds by tag, such as `openclaw-chat-camera-capture`, `openclaw-chat-question-panel`, `openclaw-chat-details-session` and `openclaw-chat-sidebar-region`. Search `ui/src` for the tag before you drop one.

## Rules for every unit

From `ui/AGENTS.md` and the source:

- The gateway owns shared state and authorization. The UI hides or disables, and the gateway still decides.
- Scope each request and cache by connection, agent and session. Check the owner and generation again before you publish a result.
- Block only on the first paint. Never replace loaded rows with a skeleton. A refresh error keeps the old data and shows a retry.
- Keep layout shift at zero, and keep row identity across updates.
- Per-reply usage comes only from the gateway.
- English catalogs `i18n/locales/en-*.ts` are lazy. Each consumer registers its own synchronously before first render.
- In dialogs, the secondary action comes first and the primary action last.
- Each Retry button has an accessible name that says what it retries.
- Use `isGatewayMethodAdvertised` for config and plugin gates, and `canCallGatewayMethod` or `readSessionMethodAccess` for scope checks.

## URL parameters

No component in scope reads the app route. The route modules `pages/chat/route*.ts` own `draft`, `message`, `transcript`, the session-face preference and the `#hit=` search hash. The files in scope only build links or external URLs:

| Where                                                                | Parameters                                                                             |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `chat-created-automations.tsx` (C04)                                 | Cron page: `job`, `tab=settings`                                                       |
| `chat-forwarded-attribution.tsx` (C02)                               | Cron page: `job`, `run`                                                                |
| `chat-summary-automations.tsx`, `chat-automation-mobile.tsx` (C10)   | Cron page: `job`                                                                       |
| `chat-clawhub-card.tsx` (C04)                                        | Plugin page: `agent`                                                                   |
| `chat-message-local-media.ts`, `chat-message-images-solid.tsx` (C03) | Media URLs: `v`, `width`, `variant=thumbnail`                                          |
| `chat-message-attachment-source.ts` (C03)                            | Media URLs: `mediaTicket`                                                              |
| `youtube-video-card.tsx` (C03)                                       | YouTube embed: `autoplay=1`                                                            |
| `session-discussion-panel.tsx` (C09)                                 | Discussion embed: reads `openclawHostTheme`, sets `theme`, `hostOrigin`, `themeTokens` |
| `talk/google-live-lifecycle.ts` (C12)                                | Provider WebSocket: `access_token`                                                     |

## Work order

Ordered list of independent work units. `Needs first` comes from the source imports, without class N files. Slices whose needs are done can run in parallel.

| Order | Slice | Content                                                         | Target under `ui-angular/src/app/chat/` | Files / lines | Size | Needs first                                                                 |
| ----- | ----- | --------------------------------------------------------------- | --------------------------------------- | ------------- | ---- | --------------------------------------------------------------------------- |
| 1     | C01a  | virtualized transcript engine, lazy boundary                    | `transcript/engine/`                    | 38 / 8,589    | XL   | CF                                                                          |
| 2     | C06b  | text editor, composer state, prediction, private draft recovery | `composer/editor/`                      | 11 / 2,731    | L    | CF                                                                          |
| 3     | C07b  | effort, permission, context, quota, picker overlay              | `model-controls/context/`               | 17 / 3,445    | M    | CF, C01a step 1                                                             |
| 4     | C07a  | model picker, favorites, accounts                               | `model-controls/model/`                 | 20 / 5,201    | L    | CF, C07b                                                                    |
| 5     | C03a  | attachment status, image and file rendering, lightbox           | `media/attachments/`                    | 39 / 6,101    | L    | CF, C01a step 1                                                             |
| 6     | C05b  | attachment admission, previews, camera                          | `composer-menus/attachments/`           | 18 / 2,595    | M    | CF, C01a step 1, C03a                                                       |
| 7     | C03b  | audio, video, read aloud, YouTube                               | `media/players/`                        | 9 / 1,863     | M    | CF, C01a step 1, C03a                                                       |
| 8     | C03c  | HTML, SVG, PDF, text and source previews                        | `media/previews/`                       | 19 / 2,639    | M    | CF, C01a step 1, C03a                                                       |
| 9     | C12a  | realtime sessions and transports                                | `voice/session/`                        | 31 / 6,910    | M    | CF                                                                          |
| 10    | C12b  | voice controls, microphone, recorder, dictation status          | `voice/controls/`                       | 9 / 1,001     | M    | CF, C01a step 1, C06b, C12a                                                 |
| 11    | C05a  | slash, mention, skill, emoji, plus menus                        | `composer-menus/menus/`                 | 40 / 7,195    | L    | CF, C01a step 1, C05b, C06b, C07b, C12b                                     |
| 12    | C04a  | tool card rows, expanded output, activity groups, diff render   | `tools/cards/`                          | 33 / 5,955    | L    | CF, C01a step 1, C03a                                                       |
| 13    | C04b  | widgets, ClawHub, MCP, subagent and automation cards            | `tools/rich-cards/`                     | 35 / 5,041    | L    | CF, C01a step 1, C03b, C03c, C04a                                           |
| 14    | C08a  | questions, goal, progress, permission cards, browser sign-in    | `questions-approvals/questions/`        | 28 / 4,452    | L    | CF, C01a step 1, C04a, C06b                                                 |
| 15    | C08b  | pull requests, CI, GitHub publication                           | `questions-approvals/delivery/`         | 20 / 5,114    | L    | CF, C01a step 1                                                             |
| 16    | C06a  | composer frame, controls, queue, status                         | `composer/shell/`                       | 18 / 4,206    | L    | CF, C01a step 1, C05a, C05b, C06b, C07b, C08a, C12b                         |
| 17    | C02c  | comments, annotations, selection popup                          | `messages/comments/`                    | 14 / 1,869    | M    | CF, C01a step 1, C03a, C05b                                                 |
| 18    | C02b  | failure, retry, working, typing, welcome notices                | `messages/notices/`                     | 18 / 2,000    | M    | CF, C01a step 1                                                             |
| 19    | C02a  | message groups, bubbles, reactions, forwards                    | `messages/bubble/`                      | 38 / 6,983    | L    | CF, C01a, C02b, C03a, C03b, C04a, C04b, C08a                                |
| 20    | C01b  | thread shell, row dispatch, search, position rail, dividers     | `transcript/view/`                      | 26 / 4,937    | L    | CF, C01a, C02a, C02b, C02c, C03a, C04a, C04b, C07b, C08a, C12b              |
| 21    | C09a  | panel region, tabs, dock, resize                                | `side-panel/region/`                    | 14 / 2,795    | L    | CF                                                                          |
| 22    | C09c  | detail viewers and file editor                                  | `side-panel/viewers/`                   | 20 / 5,479    | L    | CF, C01a step 1, C03a, C03b, C03c, C04a, C04b                               |
| 23    | C09b  | session files workspace, outputs                                | `side-panel/files/`                     | 27 / 7,640    | XL   | CF, C01a, C03a, C03c, C09c                                                  |
| 24    | C09d  | session diff, discussion                                        | `side-panel/diff/`                      | 14 / 3,641    | L    | CF, C03a, C04a, C09c                                                        |
| 25    | C11b  | sharing, public access, QR, members                             | `header/sharing/`                       | 11 / 2,619    | M    | CF, C08a                                                                    |
| 26    | C11a  | header, session menu, mobile composition, placement, branches   | `header/menu/`                          | 22 / 5,627    | L    | CF, C01a step 1, C04b, C08b, C11b                                           |
| 27    | C10b  | subagents and processes panels                                  | `details/agents-processes/`             | 21 / 5,032    | L    | CF, C04a, C09a                                                              |
| 28    | C10c  | environment, automations, activity pills, machine               | `details/environment/`                  | 20 / 3,523    | M    | CF, C01a step 1, C11a                                                       |
| 29    | C10a  | details shell, people, goal, progress                           | `details/shell/`                        | 22 / 5,091    | L    | CF, C01a step 1, C02a, C04b, C08a, C08b, C09a, C09b, C10b, C10c, C11a, C11b |

**C01a step 1** is five small files: `chat-lazy-boundary.tsx`, `chat-import-boundary.tsx`, `chat-row-display-context.ts`, `chat-transcript-media-lifecycle.ts` and `chat-transcript-layout.ts` (219 lines in all). Port them first, because most slices need only these from C01a. The full C01a is needed only where the table says `C01a`.

Slices that can start in parallel:

1. After CF: C01a, C06b, C09a, C12a.
2. After C01a step 1: C07b, C03a, C08b, C02b as well.
3. After that, follow the `Needs first` column.

## Units

The target folder of a unit is the parent folder of its slices. No two slices share a folder.

### C01 Transcript engine and view

Difficulty: XL. 64 source files, 13,526 lines; 46 test files in scope, 15,517 lines.

**Features and states**

- A long conversation renders as a virtualized list with variable row heights. It keeps the reading position when rows resize, when history is added above and when media loads.
- It follows the end of the conversation while output streams, and stops when the reader scrolls away.
- History states: loading, load error with retry, start of history, import boundary, dividers for pending input.
- Search inside the conversation: highlight in text and tables, next and previous match, return to the earlier position.
- Position rail: markers for turns with a preview on hover or focus.
- Row context menu, copy, rewind and text selection. The rewind confirmation can be skipped with the local preference `openclaw:skip-rewind-confirm`.
- Live-region announcements for new replies and run state.

**Permissions.** Dismissing a pending input needs `operator.sessions.write`, and steering one needs `operator.write`. Both come from upstream in `chat-pane-session-controls.ts`.

**Upstream methods through callbacks.** `chat.history`, `chat.startup`, `sessions.rewind`, `sessions.fork`.

**Interface.** Inputs `ChatThreadProps`; state per pane from `getTranscriptState(paneId)`; types in `chat-thread-interactions.ts`. C01b owns row dispatch (`chat-transcript-rows.ts`, `chat-message-deferred.tsx`) and gives C02, C03 and C04 a row outlet.

**Rewrite notes.** Keep the class N geometry, range, forecast and offset modules. Rewrite `chat-transcript-virtualizer-host.ts` and `chat-transcript-layout-solid.tsx` around `@tanstack/virtual-core`. Measure outside Angular change detection.

**UI needs.** Virtual scroller, search bar with counter, overview rail, context menu, separator with label, inline error with retry.

#### C01 gateway literals (scan)

| Method                       | Used in            | Parameter type source                                                                         |
| ---------------------------- | ------------------ | --------------------------------------------------------------------------------------------- |
| `chat.pendingInputs.dismiss` | `chat-divider.tsx` | `ChatPendingInputsDismissParamsSchema` in `packages/gateway-protocol/src/schema/logs-chat.ts` |

#### C01 i18n

Prefixes (use count): `chat.thread` 19, `chat.messages` 12, `chat.systemNotice` 3, `chat.attachments` 2.

Catalogs: `en-chat-composer`, `en-chat-message-metadata`, `en-chat-session`.

#### C01 dependencies found in source imports

- C02 messages: `chat-author-avatar.ts`, `chat-comment-pins.tsx`, `chat-message-action-elements.ts`, `chat-message-bubble-presentation.ts`, `chat-message-confirmation-view.tsx`, `chat-message-disclosure.ts`, `chat-message-group-frame.ts`, `chat-message-group-view.tsx`, `chat-message-markdown-view.tsx`, `chat-message-media-markdown.ts`, `chat-message-media-projection.ts`, `chat-message-media.ts`, `chat-message-sender.ts`, `chat-message-stream-view.tsx`, `chat-message-text-view.tsx`, `chat-notice-view.tsx`, `chat-reply-preview.ts`, `chat-selection-popup.tsx`, `chat-system-events.tsx`, `chat-typing-indicator.tsx`, `chat-welcome.ts`, `chat-working-indicator.tsx`
- C03 media: `chat-image-presentation.ts`, `chat-message-attachment-status.ts`, `chat-message-attachments-solid.tsx`, `chat-message-images-solid.tsx`, `chat-thread-media-gallery.ts`
- C04 tools: `chat-activity-projection.ts`, `chat-agent-run-frame.tsx`, `chat-clawhub-card-updates.ts`, `chat-clawhub-card.tsx`, `chat-created-automations.tsx`, `chat-plugin-notice-disclosure.tsx`, `chat-skill-learned-notice.tsx`, `chat-template-plugin-card.tsx`, `chat-tool-expanded.solid.tsx`, `chat-work-group-summary.tsx`, `widget-card-view.tsx`, `widget-comment-intent.ts`, `widget-preview-layout.ts`
- C07 model-controls: `chat-context-copy.ts`
- C08 questions-approvals: `chat-async-question-content.ts`, `chat-permission-card.tsx`
- C11 header: `chat-thread-menu.tsx`
- C12 voice: `chat-realtime-controls.ts`, `chat-realtime-controls.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x3, `components/solid/lazy-view-error.tsx` x2, `components/solid/provider-icon.tsx`, `components/solid/identity-avatar.tsx`, `components/solid/loading-state.tsx`, `components/solid/panel-loading-skeleton.tsx`, `components/template-reference-view.tsx`.

Neutral modules outside this scope, import unchanged: `lib/reactive/listener.ts`, `i18n/index.ts`, `pages/chat/chat-thread-items.ts`, `lib/layout-frame.ts`, `pages/chat/chat-assistant-reply.ts`, `pages/chat/chat-turn-boundary.ts`, `lib/chat/message-normalizer.ts`, `lib/chat/tool-cards.ts`, `pages/chat/chat-message-recovery.ts`, `lib/sessions/session-key.ts`, `app/browser-http.ts`, `app/stale-chunk-reload.ts`, `pages/chat/stream-causal-boundary.ts`, `lib/scroll-behavior.ts`, `lib/chat/message-display.ts`, `components/markdown-math-element.ts`, `pages/chat/chat-history-pagination.ts`, `pages/chat/yield-chat-task.ts`, `lib/chat/message-extract.ts`, `lib/chat/sender-label.ts`, `@/src/shared/fnv1a.ts`, `@/src/shared/model-fallback-notice.ts`, `components/mcp-app-unmount.ts`, `lib/sessions/session-archive-reason.ts`, `components/provider-icon-data.ts`, `lib/chat/model-ref.ts`, `lib/format.ts`, `lib/chat/youtube-video.ts`, `lib/reactive/font-loading.ts`, `lib/chat/message-visibility.ts`, `components/markdown-render-options.ts`, `lib/markdown-content.ts`, `components/copy-button-state.ts`, `app-route-paths.ts`, `components/markdown-file-links.ts`, `components/markdown-session-links.ts`, `lib/navigation-click.ts`, `pages/chat/chat-automation-projection-loader.ts`, `pages/chat/link-favicon-cache.ts`, `lib/chat/tool-call-grouping.ts`, `pages/chat/chat-progress.ts`, `pages/chat/chat-thread-run-identity.ts`, `lib/chat/message-normalizer-attachments.ts`, `pages/chat/chat-thread-item-identity.ts`, `@/src/shared/search-case.ts`, `lib/media-file-extension.ts`, `pages/chat/scroll.ts`, `@/src/sessions/classify-session-kind.ts`, `build-info.ts`, `lib/idle-import.ts`, `lib/presentation.ts`, `@/src/agents/mcp-connect-action.ts`, `lib/chat/history-message-identity.ts`, `lib/chat/message-derivations.ts`, `pages/chat/chat-system-event-grouping.ts`, `pages/chat/terminal-message-identity.ts`, `pages/chat/chat-scroll-input.ts`, `app/theme-branding.ts`, `lib/chat/channel-sender-avatar.ts`, `pages/chat/chat-context-growth.ts`, `pages/chat/chat-pending-input-display.ts`, `pages/chat/chat-question-placement.ts`, `pages/chat/chat-reasoning.ts`, `@/packages/gateway-protocol/src/schema/chat-history-constants.ts`, `lib/chat/private-command-display.ts`, `@/src/chat/message-client-source.ts`, `@/src/chat/tool-content.ts`, `components/markdown-json.ts`, `components/scroll-state.ts`, `components/tooltip.ts`, `@/src/shared/listeners.ts`, `pages/chat/sidebar-layout.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `pages/chat/chat-thread.ts`, `lib/reactive/element-ref.ts`, `pages/chat/chat-agent-run-grouping.ts`, `lib/reactive/projection.ts`, `components/markdown.ts`, `components/markdown-code-blocks.ts`, `components/markdown-tables.ts`, `lib/reactive/parked-projection.ts`, `pages/chat/system-notice-kinds.ts`, `lib/reactive/observers.ts`, `components/markdown-visible-text.ts`, `components/markdown-element-refs-solid.ts`, `lib/reactive/timers.ts`, `pages/chat/chat-pane-presentation.ts`, `lib/reactive/context.ts`, `lib/solid/presentation.ts`, `pages/chat/solid-render-lifecycle.ts`, `pages/chat/chat-sessions-yield.ts`, `pages/chat/chat-turn-presentation.ts`, `pages/chat/chat-subagent-history.ts`, `pages/chat/chat-subagent-wait.ts`, `pages/chat/chat-transcript-query.ts`, `lib/reactive/platform.ts`.

#### C01 file ownership

**C01a** target `ui-angular/src/app/chat/transcript/engine/`, 38 files, 8589 lines

- N (16): `chat-message-entry.ts`^ 128, `chat-message-reveal.ts`^ 146, `chat-transcript-end-anchor.ts` 243, `chat-transcript-forecast.ts`^ 179, `chat-transcript-geometry.ts` 299, `chat-transcript-header.ts` 43, `chat-transcript-initial-range.ts`^ 722, `chat-transcript-memo.ts` 18, `chat-transcript-offset-observer.ts`^ 609, `chat-transcript-position.ts` 37, `chat-transcript-range.ts`^ 74, `chat-transcript-reading-position.ts`^ 714, `chat-transcript-row-refs.ts` 76, `chat-transcript-scroll-events.ts` 87, `chat-transcript-scroll-restore.ts`^ 111, `chat-transcript-session.ts`^ 185
- T (9): `chat-transcript-activity.ts` 137, `chat-transcript-attachments.ts` 183, `chat-transcript-controller.ts` 119, `chat-transcript-identity.ts` 127, `chat-transcript-layout-owner.ts` 434, `chat-transcript-recovery.ts` 111, `chat-transcript-render-guard.ts` 213, `chat-transcript-row-prewarm.ts` 116, `chat-transcript-viewport-rect.ts` 133
- S (10): `chat-conversation-presentation.ts` 3, `chat-message-overflow.ts` 170, `chat-row-display-context.ts` 6, `chat-transcript-layout.ts` 44, `chat-transcript-media-lifecycle.ts` 3, `chat-transcript-message-elements.ts` 59, `chat-transcript-message-index.ts` 772, `chat-transcript-projection.ts` 777, `chat-transcript-stream-source.ts` 67, `chat-transcript-virtualizer-host.ts` 803
- V (3): `chat-import-boundary.tsx` 104, `chat-lazy-boundary.tsx` 62, `chat-transcript-layout-solid.tsx` 475

**C01b** target `ui-angular/src/app/chat/transcript/view/`, 26 files, 4937 lines

- N (8): `chat-divider.ts` 30, `chat-history-focus.ts` 19, `chat-search-highlight.ts`^ 50, `chat-search-highlight.types.ts` 21, `chat-search-table-pans.ts` 62, `chat-transcript-actions.ts`^ 161, `chat-transcript-search-return.ts`^ 165, `chat-transcript-search-state.ts`^ 64
- T (3): `chat-search-highlight-matcher.ts` 275, `chat-search-highlight-pane.ts` 271, `chat-transcript-announcement.ts` 235
- S (4): `chat-position-projection.ts` 136, `chat-position-rail-controller.ts` 697, `chat-thread-interactions.ts` 794, `chat-transcript-rows.ts` 28
- V (11): `chat-conversation-history-error.tsx` 55, `chat-conversation-loading.tsx` 48, `chat-divider.tsx` 378, `chat-history-boundary.tsx` 66, `chat-message-deferred.tsx` 159, `chat-position-rail-preview.tsx` 111, `chat-position-rail-solid.tsx` 8, `chat-position-rail-view.tsx` 191, `chat-thread-view.tsx` 689, `chat-transcript-search-content.tsx` 195, `chat-transcript-search.tsx` 29

#### C01 tests that describe behaviour

In scope (46): `chat-divider.browser.test.tsx`, `chat-divider.test.tsx`, `chat-lazy-boundary.test.tsx`, `chat-message-deferred.test.tsx`, `chat-message-entry.test.ts`, `chat-position-projection.test.ts`, `chat-position-rail-scroll.test.tsx`, `chat-position-rail-visibility.browser.test.tsx`, `chat-position-rail.test-support.ts`, `chat-position-rail.test.tsx`, `chat-search-highlight.browser.test.ts`, `chat-thread.test-support.ts`, `chat-transcript-board-refresh.test.ts`, `chat-transcript-duration.test.ts`, `chat-transcript-end-anchor.test.ts`, `chat-transcript-end-follow.browser.test.ts`, `chat-transcript-end-scheduling.test.tsx`, `chat-transcript-expansion.test.ts`, `chat-transcript-fixture.test-support.tsx`, `chat-transcript-follow-continuity.test.tsx`, `chat-transcript-forecast.browser.test.ts`, `chat-transcript-geometry-updates.browser.test.tsx`, `chat-transcript-geometry.test.tsx`, `chat-transcript-header.test.ts`, `chat-transcript-initial-range.test.ts`, `chat-transcript-invalidation.test.ts`, `chat-transcript-layout-owner.test.ts`, `chat-transcript-layout-retention.test.ts`, `chat-transcript-layout.test-support.ts`, `chat-transcript-lazy-rows.test.tsx`, `chat-transcript-media-handoff.test.tsx`, `chat-transcript-message-reveal.test.tsx`, `chat-transcript-offset-observer.browser.test.ts`, `chat-transcript-offset-observer.test.ts`, `chat-transcript-pr-handoff.test.ts`, `chat-transcript-prepared-rows.test.tsx`, `chat-transcript-projection-scale.test.ts`, `chat-transcript-reading-position.browser.test.ts`, `chat-transcript-recovery.test.ts`, `chat-transcript-replies.test.ts`, `chat-transcript-resize-delivery.test.tsx`, `chat-transcript-row-refs.test.ts`, `chat-transcript-scroll-ownership.test.tsx`, `chat-transcript-touch-prepend.test.tsx`, `chat-transcript-work-summary.test.ts`, `chat-transcript.test-support.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (25): `chat-background-run-lifecycle.test.ts`, `chat-composer-sizing.test.ts`, `chat-early-gateway.test.ts`, `chat-history-attachments.test.ts`, `chat-history.media.test.ts`, `chat-pane-connection-lifecycle.test.ts`, `chat-pane-embedded-panels.test.ts`, `chat-pane-history-continuation.test.tsx`, `chat-pane-history-loading.test.ts`, `chat-pane-history-maintenance.test.tsx`, `chat-pane-history-navigation-handoff.test.tsx`, `chat-pane-inline-output.browser.test.tsx`, `chat-pane-lifecycle.test.ts`, `chat-projection-run-id.test.ts`, `chat-queue-steer-lifecycle.test.ts`, `chat-sessions-yield.test.ts`, `chat-steer-order.test.ts`, `chat-talk-reconciliation.browser.test.ts`, `chat-view-notices.test.tsx`, `chat-view.async-questions.test.ts`, `chat-view.comment-pins.test.ts`, `chat-view.test.ts`, `chat-view.transcript-search.test.ts`, `message-derived-cache.test.ts`, `scroll.test.ts`.

### C02 Message rendering

Difficulty: L. 70 source files, 10,852 lines; 75 test files in scope, 17,977 lines.

**Features and states**

- Groups of messages by sender with avatar, name, time and reply connectors.
- Bubble content in order: text, reasoning (collapsible), voice transcript (collapsible), JSON, media, tool activity, forwarded source, submitted app context.
- A shortened message can expand to the full text. The fetch retries a limited number of times and then shows a retry.
- Send states: pending, queued, failed, interrupted, and a pending delivery marked busy for screen readers.
- Reactions: chips with counts, add and remove, people who reacted.
- Comments: select text or a point in an image or widget, add a comment, edit it, see pins, send comments with the next message.
- Run failure notice: title, description, details, related files and actions (retry now, scheduled retry with countdown and cancel, choose model, open model settings, start a new session, refresh, check status). A failure from an older run is shown as retired.
- Working indicator with elapsed time, typing indicator with people, compaction activity, system events, welcome screen with suggestions.

**Permissions.** Comment sending checks `chat.send` access. The welcome suggestions need write access. Reactions depend on upstream callbacks.

**Upstream methods through callbacks.** `session.reactions.set`, `session.reactions.list`, `chat.message.get`.

**Interface.** `RenderMessageGroupOptions` (`chat-message-group-options.ts`), `MessageRenderOptions` (`chat-message-bubble-options.ts`), and `ChatNoticeProps` with its `recovery` object for failures.

**Rewrite notes.** Message HTML comes from `components/markdown.ts`. Keep its sanitizer: do not pass raw message text to `innerHTML`. Enhancements run on the rendered DOM (code copy, tables, links), so they need a directive.

**UI needs.** Chat bubble, disclosure, reaction picker, anchored popover, inline notice with actions, countdown text, avatar with status.

#### C02 gateway literals (scan)

| Method      | Used in                         | Parameter type source                                                         |
| ----------- | ------------------------------- | ----------------------------------------------------------------------------- |
| `chat.send` | `chat-selection-popup-view.tsx` | `ChatSendParamsSchema` in `packages/gateway-protocol/src/schema/logs-chat.ts` |

#### C02 i18n

Prefixes (use count): `chat.messages` 59, `chat.recovery` 14, `chat.reactions` 11, `chat.queue` 9, `chat.welcome` 8, `chat.sessionSuggestions` 7, `chat.attachments` 4, `common.cancel` 3, `modelSetup.required` 3, `chat.compaction` 2, `chat.view` 2, `chat.pendingInputs` 2, `chat.toolCards` 2, `chat.systemNotice` 2, `chat.turnRecap` 2.

Catalogs: `en-chat-composer`, `en-chat-media`, `en-chat-message-metadata`, `en-chat-session`, `en-chat-session-sharing`, `en-chat-system-notice`, `en-chat-tool-labels`, `en-chat-welcome`, `en-mcp-app`.

#### C02 dependencies found in source imports

- C01 transcript: `chat-divider.tsx`, `chat-lazy-boundary.tsx`, `chat-message-deferred.tsx`, `chat-message-overflow.ts`, `chat-row-display-context.ts`, `chat-search-highlight.ts`, `chat-transcript-message-elements.ts`
- C03 media: `chat-attachment-href.ts`, `chat-attachment-text-reader.ts`, `chat-image-lightbox.ts`, `chat-message-attachment-admission-model.ts`, `chat-message-attachment-admission-solid.tsx`, `chat-message-attachment-status-solid.tsx`, `chat-message-attachments.ts`, `chat-message-image-open.ts`, `chat-message-images-solid.tsx`, `chat-pasted-text.ts`, `chat-read-aloud-status.tsx`, `chat-read-aloud.tsx`
- C04 tools: `chat-bubble-activity-view.tsx`, `chat-handoff-sessions.tsx`, `chat-message-activity-view.tsx`, `chat-message-bubble-tools.tsx`, `chat-session-activity.solid.tsx`, `chat-subagent-completion.tsx`
- C05 composer-menus: `chat-attachment-draft.ts`, `chat-attachment-preview-chip.tsx`, `chat-attachments.ts`, `chat-selection-attachment.ts`
- C08 questions-approvals: `chat-async-question-content.ts`, `chat-async-question-summary.tsx`, `chat-question-summary.tsx`
- C10 details: `chat-workspace-conflict.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x19, `components/solid/identity-avatar.tsx` x2, `components/solid/copy-button.tsx` x2, `components/solid/channel-avatar.tsx`, `components/solid/identity-avatar-image.tsx`, `components/solid/session-link.tsx`, `components/solid/person-reference.tsx`, `components/solid/checkbox.tsx`, `components/person-activity-link-solid.tsx`, `components/solid/menu.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/loading-state.tsx`, `components/solid/popover.tsx`, `components/solid/stroke-icon.tsx`, `components/emoji-search-panel.tsx`, `components/config-error.tsx`, `components/session-background-layout-context.tsx`, `components/openclaw-mascot.tsx`, `components/theme-brand-icon.tsx`, `components/elapsed-time.tsx`, `components/working-phrase-solid.tsx`.

Neutral modules outside this scope, import unchanged: `pages/chat/chat-thread-items.ts`, `lib/chat/message-normalizer.ts`, `lib/reactive/listener.ts`, `lib/sessions/session-key.ts`, `i18n/index.ts`, `lib/format.ts`, `lib/chat/message-display.ts`, `pages/chat/chat-assistant-reply.ts`, `lib/keyboard-shortcut-contract.ts`, `lib/chat/sender-label.ts`, `lib/identity-avatar.ts`, `components/tooltip.ts`, `lib/format-error.ts`, `@/src/shared/run-failure-notice.ts`, `pages/chat/chat-turn-boundary.ts`, `lib/chat/message-extract.ts`, `pages/chat/workspace-conflict.ts`, `lib/toast.ts`, `components/markdown-math-element.ts`, `@/src/shared/provider-run-failure-presentation.ts`, `@/src/shared/provider-run-failure-shape.ts`, `@/packages/gateway-protocol/src/schema/chat-history-constants.ts`, `@/src/chat/work-context.ts`, `lib/chat/message-client-source.ts`, `lib/agents/display.ts`, `app/user-identity.ts`, `lib/markdown-content.ts`, `app/operator-access.ts`, `lib/ime.ts`, `lib/chat/channel-sender-avatar.ts`, `pages/chat/attachment-payload-store.ts`, `lib/layout-frame.ts`, `@/src/shared/claude-cli-usage-limit.ts`, `pages/model-providers/navigation.ts`, `components/error-presentation.ts`, `app-route-paths.ts`, `@/src/agents/tool-display-call.ts`, `components/markdown-json.ts`, `lib/chat/tool-cards.ts`, `components/overlay-registry.ts`, `local-storage.ts`, `lib/gateway-client-kind.ts`, `pages/chat/stream-causal-boundary.ts`, `@/src/shared/subagent-completion.ts`, `components/person-activity-link.ts`, `lib/strip-thinking-tags.ts`, `pages/chat/chat-message-recovery.ts`, `lib/media-file-extension.ts`, `@/packages/gateway-protocol/src/reaction-emoji.ts`, `components/markdown-render-options.ts`, `lib/text-direction.ts`, `@/packages/agent-core/src/harness/session/transcript-model.ts`, `lib/format-duration.ts`, `lib/chat/history-message-identity.ts`, `lib/graphemes.ts`, `lib/session-method-access.ts`, `pages/chat/chat-page-navigation.ts`, `lib/avatar.ts`, `lib/identity-avatar-loader.ts`, `lib/session-display.ts`, `lib/sessions/navigation.ts`, `@/src/shared/fnv1a.ts`, `@/packages/gateway-protocol/src/chat-app-context.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/solid/presentation.ts`, `lib/reactive/visible-clock.ts`, `components/markdown.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/participant-palette.ts`, `pages/chat/chat-avatar.ts`, `lib/reactive/timers.ts`, `components/solid/identity-avatar-view.ts`, `lib/solid-bridge.ts`, `lib/reactive/scroll-state.ts`, `lib/reactive/context.ts`, `pages/chat/chat-pane-run-recovery.ts`, `lib/chat/skill-references.ts`, `pages/chat/chat-pane-presentation.ts`, `lib/reactive/platform.ts`, `pages/chat/chat-sessions-yield.ts`, `pages/chat/chat-subagent-wait.ts`, `pages/chat/chat-turn-presentation.ts`, `pages/chat/chat-send-presentation.ts`, `components/markdown-dom-ref.ts`, `components/markdown-live-loader.ts`, `pages/chat/link-favicon-loader.ts`, `lib/reactive/format.ts`, `pages/chat/chat-failed-reply-loader.ts`, `lib/reactive/observers.ts`, `pages/chat/chat-state-route.ts`, `pages/chat/run-lifecycle.ts`, `lib/reactive/theme-branding.ts`.

#### C02 file ownership

**C02a** target `ui-angular/src/app/chat/messages/bubble/`, 38 files, 6983 lines

- N (12): `chat-message-action-elements.ts` 49, `chat-message-bubble-options.ts`^ 107, `chat-message-disclosure.ts` 52, `chat-message-group-options.ts`^ 103, `chat-message-markdown.types.ts` 14, `chat-message-media-projection.ts`^ 312, `chat-message-media.ts`^ 442, `chat-message-reaction-model.ts` 43, `chat-message-sender.ts` 90, `chat-reply-attribution.ts`^ 183, `chat-reply-preview.types.ts`^ 16, `chat-response-bytes.ts` 50
- T (3): `chat-message-bubble-presentation.ts` 530, `chat-message-media-markdown.ts` 71, `chat-message-text-preparation.ts` 82
- S (3): `chat-author-avatar.ts` 8, `chat-message-group-frame.ts` 282, `chat-reply-preview.ts` 120
- V (18): `chat-author-avatar-view.tsx` 186, `chat-forwarded-attribution.tsx` 211, `chat-message-action-button.tsx` 31, `chat-message-bubble-view.tsx` 550, `chat-message-confirmation-view.tsx` 252, `chat-message-context-view.tsx` 47, `chat-message-group-view.tsx` 745, `chat-message-markdown-view.tsx` 224, `chat-message-plugin-actions.tsx` 70, `chat-message-reaction-chips-view.tsx` 110, `chat-message-reactions-view.tsx` 309, `chat-message-send-status-view.tsx` 170, `chat-message-stream-view.tsx` 251, `chat-message-text-view.tsx` 448, `chat-message-timestamp-view.tsx` 346, `chat-reply-attribution.tsx` 132, `chat-reply-connector.tsx` 59, `submitted-app-context.tsx` 47
- A (2): `chat-attribution.css` 19, `chat-message-reactions.css` 222

**C02b** target `ui-angular/src/app/chat/messages/notices/`, 18 files, 2000 lines

- N (1): `chat-working-indicator-surprise.ts` 32
- N* (1): `chat-welcome.ts`^ 108
- T (2): `chat-failure-presentation.ts` 60, `chat-failure-text.ts` 99
- V (14): `chat-compaction-activity.tsx` 40, `chat-compaction-details.tsx` 40, `chat-failed-reply.tsx` 356, `chat-notice-view.tsx` 65, `chat-retry-status.tsx` 21, `chat-run-failure-heading.tsx` 46, `chat-run-failure-notice.tsx` 158, `chat-scheduled-retry.tsx` 213, `chat-status-note.tsx` 20, `chat-system-events.tsx` 57, `chat-typing-indicator.tsx` 235, `chat-welcome.tsx` 172, `chat-working-indicator-branding.tsx` 26, `chat-working-indicator.tsx` 252

**C02c** target `ui-angular/src/app/chat/messages/comments/`, 14 files, 1869 lines

- N (4): `chat-comment-action.ts` 6, `chat-comment-anchor.ts` 75, `chat-comment-preview.ts` 32, `chat-sent-comments.ts`^ 10
- S (1): `chat-comment-actions.runtime.ts` 309
- V (9): `chat-annotation-editor.tsx` 242, `chat-comment-controller.tsx` 16, `chat-comment-pins.tsx` 238, `chat-comment-preview.tsx` 110, `chat-selection-annotation-rows.tsx` 90, `chat-selection-annotations.tsx` 17, `chat-selection-popup-view.tsx` 253, `chat-selection-popup.tsx` 194, `chat-sent-comments.tsx` 277

#### C02 tests that describe behaviour

In scope (75): `chat-activity-disclosure.test.ts`, `chat-activity-layout.browser.test.ts`, `chat-activity-summary-width.browser.test.tsx`, `chat-annotation-lazy.test.ts`, `chat-annotations.browser.test.tsx`, `chat-audio-preview.browser.test.tsx`, `chat-browser-tool-results.test.tsx`, `chat-cached-image.test.tsx`, `chat-comment-anchor.test.ts`, `chat-comment-controller.test.tsx`, `chat-comment-preview.test.ts`, `chat-compaction-activity.browser.test.tsx`, `chat-dashboard-menu.readiness.test.tsx`, `chat-disclosure.browser.test.tsx`, `chat-forwarded-attribution.test.ts`, `chat-forwarded-avatar.browser.test.ts`, `chat-forwarded-disclosure.browser.test.ts`, `chat-html-file.browser.test.ts`, `chat-imported-history.test.ts`, `chat-inline-tool-recovery.test.tsx`, `chat-json-text.test.ts`, `chat-loading-width.browser.test.tsx`, `chat-message-confirmation.test.ts`, `chat-message-context.node.test.tsx`, `chat-message-context.test.tsx`, `chat-message-copy.test.ts`, `chat-message-disclosure.test.ts`, `chat-message-embed-policy.test.ts`, `chat-message-group.solid.test.tsx`, `chat-message-inline-commands.test.tsx`, `chat-message-interruption.test.ts`, `chat-message-markdown.test.tsx`, `chat-message-media-solid.test.tsx`, `chat-message-media-spacing.browser.test.ts`, `chat-message-media.test-helpers.ts`, `chat-message-native.test-support.tsx`, `chat-message-qr-lifecycle.test.tsx`, `chat-message-reactions.browser.test.tsx`, `chat-message-reactions.test.ts`, `chat-message-registration.test.tsx`, `chat-message-render.test-support.tsx`, `chat-message-stream.solid.test.tsx`, `chat-message-streaming.browser.test.tsx`, `chat-message-timestamp-view.node.test.ts`, `chat-message.attachments.test.tsx`, `chat-message.forwarded-attribution.test.ts`, `chat-message.markdown.test.tsx`, `chat-message.mcp-app.test.ts`, `chat-message.subagent.test.ts`, `chat-message.test-support.ts`, `chat-message.test.tsx`, `chat-message.tools.test.tsx`, `chat-notice-content-loading.test.ts`, `chat-receipt-fanout.test.ts`, `chat-reply-attribution.browser.test.tsx`, `chat-reply-attribution.test.ts`, `chat-reply-preview.test.ts`, `chat-response-bytes.test.ts`, `chat-retry-status.test.ts`, `chat-rich-message-lazy.test.tsx`, `chat-run-failure-feedback.test.tsx`, `chat-run-failure-notice.browser.test.tsx`, `chat-run-failure-notice.test.ts`, `chat-scheduled-retry.browser.test.tsx`, `chat-selection-popup-lazy.test.ts`, `chat-selection-popup.test.ts`, `chat-status.test-support.ts`, `chat-timestamp-locale.test.tsx`, `chat-video-gallery-source.test.ts`, `chat-voice-note.test.ts`, `chat-welcome-avatar.browser.test.tsx`, `chat-welcome-suggestions.test.tsx`, `chat-working-indicator.test.ts`, `session-file-disclosures.browser.test.tsx`, `submitted-app-context.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (14): `attachment-payload-store.test.ts`, `chat-avatar.test.tsx`, `chat-content-column.browser.test.tsx`, `chat-history.media.test.ts`, `chat-pane-embedded-panels.test.ts`, `chat-pane-lifecycle.test.ts`, `chat-pane-snapshot-hydration.test.ts`, `chat-progress.test.ts`, `chat-provider-icon-lazy.test.tsx`, `chat-queue-steer-lifecycle.test.ts`, `chat-subagent-wait.test.ts`, `chat-view.comment-pins.test.ts`, `chat-view.plugin-identity.test.tsx`, `chat-view.test.ts`.

### C03 Media and attachments in the transcript

Difficulty: L. 67 source files, 10,603 lines; 40 test files in scope, 9,916 lines.

**Features and states**

- Attachment states: checking, available, unavailable. An unavailable file can be recoverable, can need an explicit retry, or can offer an allow action.
- Failure reasons: file not found, too large, unsupported format, invalid reference, delivery failed. An expired pairing QR code can be refreshed.
- Media links use tickets. They refresh 30 s before expiry, with at most 2 refresh retries, a 5 s retry for unavailable files and a 30 s metadata timeout.
- Images: size reserved before load, thumbnail first, open in a lightbox with copy and download.
- Audio: play, pause, mute, seek, download, waveform, and only one player at a time. Video: native or transcoded playback, poster, lightbox. YouTube loads only after a click.
- Previews: HTML in a sandboxed frame with session assets, SVG, PDF pages in a worker, text, pasted text and web source cards.
- Read aloud for a reply: hidden when text-to-speech is not configured, then idle, playing and error.

**Permissions.** Read aloud needs `tts.speak` with `operator.write`.

**Interface.** `MessageAttachment`, `AssistantAttachments`, a media open callback, and availability from `chat-message-attachment-availability.ts`. HTTP media goes through `app/browser-http.ts` and `app/assistant-media.ts`.

**Rewrite notes.** Keep the sandbox attributes and message checks of `chat-html-preview-element.tsx` exactly. Release `sessions.files.preview` leases and object URLs on destroy. Workers (`*.worker.ts`, `chat-pdf-worker.ts`) need an Angular build entry.

**UI needs.** File tile, media player controls, full-screen image viewer, sandboxed frame, status chip with retry.

#### C03 gateway literals (scan)

| Method                           | Used in                         | Parameter type source                                                                                 |
| -------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `canvas.document.preview`        | `chat-html-preview-element.tsx` | `CanvasDocumentPreviewParamsSchema` in `packages/gateway-protocol/src/schema/canvas.ts`               |
| `sessions.files.assets`          | `chat-html-preview-element.tsx` | `SessionsFilesAssetsParamsSchema` in `packages/gateway-protocol/src/schema/sessions-files.ts`         |
| `sessions.files.preview`         | `chat-html-preview-element.tsx` | `SessionsFilesPreviewParamsSchema` in `packages/gateway-protocol/src/schema/sessions-files.ts`        |
| `sessions.files.preview.release` | `chat-html-preview-element.tsx` | `SessionsFilesPreviewReleaseParamsSchema` in `packages/gateway-protocol/src/schema/sessions-files.ts` |
| `talk.catalog`                   | `chat-read-aloud-status.tsx`    | `TalkCatalogParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                       |
| `tts.speak`                      | `chat-read-aloud.tsx`           | `TtsSpeakParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                          |

#### C03 i18n

Prefixes (use count): `chat.attachments` 41, `chat.mediaPlayer` 14, `chat.imageLightbox` 13, `chat.messages` 9, `chat.youtube` 9, `chat.detailPanel` 7, `common.loading` 4, `common.retry` 4, `board.widget` 3, `chat.pairingQrExpired` 3, `chat.composer` 2, `chat.workspaceFiles` 2.

Catalogs: `en-board`, `en-chat-composer`, `en-chat-media`, `en-chat-message-metadata`, `en-chat-session-optional`, `en-file-preview`.

#### C03 dependencies found in source imports

- C01 transcript: `chat-import-boundary.tsx`, `chat-lazy-boundary.tsx`, `chat-row-display-context.ts`, `chat-transcript-media-lifecycle.ts`
- C02 messages: `chat-message-action-button.tsx`, `chat-message-media-projection.ts`, `chat-message-media.ts`, `chat-response-bytes.ts`, `chat-sent-comments.ts`, `chat-sent-comments.tsx`
- C05 composer-menus: `chat-attachment-admission-ref.ts`, `chat-attachment-context-copy.ts`, `chat-attachment-preview-chip.tsx`
- C09 side-panel: `chat-detail-panel-operation-lifetime.ts`, `chat-file-drafts.ts`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x12, `components/solid/icon-button.tsx`, `components/board/board-widget-error.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/panel-loading-skeleton.tsx`, `components/solid/menu.tsx`, `components/solid/popover.tsx`, `components/solid/copy-button.tsx`.

Neutral modules outside this scope, import unchanged: `lib/reactive/listener.ts`, `i18n/index.ts`, `app/browser-http.ts`, `lib/bytes-base64.ts`, `lib/format-error.ts`, `lib/agents/display.ts`, `app/stale-chunk-reload.ts`, `lib/open-external-url.ts`, `lib/download.ts`, `app/public-assets.ts`, `components/tooltip.ts`, `pages/chat/attachment-payload-store.ts`, `lib/toast.ts`, `components/markdown-file-links.ts`, `lib/chat/message-extract.ts`, `lib/format-duration.ts`, `lib/media-file-extension.ts`, `@/packages/gateway-protocol/src/canvas-limits.ts`, `lib/clipboard.ts`, `lib/sessions/session-key.ts`, `@/packages/gateway-protocol/src/session-limits.ts`, `@/src/shared/html-preview-assets.ts`, `components/sandbox-host.ts`, `lib/chat/canvas-widget-frame-generation.ts`, `lib/widget-sandbox-host.ts`, `lib/image-clipboard.ts`, `lib/image-download.ts`, `@/src/shared/listeners.ts`, `lib/chat/row-display-facts.ts`, `pages/chat/attachment-payload-lifecycle.ts`, `@/src/shared/chat-image-renditions.ts`, `app-route-paths.ts`, `app/assistant-media.ts`, `lib/media/video-poster.ts`, `pages/chat/pasted-text-card.ts`, `api/gateway-connect-errors.ts`, `pages/model-providers/navigation.ts`, `pages/chat/voice-api-key-navigation.ts`, `lib/config/config-state-model.ts`, `lib/gateway-methods.ts`, `lib/speech-playback.ts`, `pages/chat/link-favicon-cache.ts`, `lib/text-direction.ts`, `lib/chat/message-normalizer.ts`, `pages/chat/chat-turn-boundary.ts`, `@/src/chat/work-context.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/solid-bridge.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/observers.ts`, `lib/reactive/context.ts`, `lib/reactive/projection.ts`, `lib/reactive/application.ts`, `lib/solid/presentation.ts`, `lib/chat/pasted-text-excerpt.ts`, `lib/reactive/shared-application-projections.ts`, `components/markdown-blocks-owner.ts`, `components/markdown-dom-ref.ts`, `components/markdown.ts`, `components/solid/text-overflow.ts`, `pages/chat/chat-thread.ts`.

#### C03 file ownership

**C03a** target `ui-angular/src/app/chat/media/attachments/`, 39 files, 6101 lines

- N (15): `chat-attachment-file-icon.ts` 262, `chat-attachment-href.ts` 50, `chat-attachment-image.ts` 138, `chat-attachment-image.worker.ts` 46, `chat-attachment-video.ts` 89, `chat-attachment-video.worker.ts` 155, `chat-image-preview-size.ts` 30, `chat-image-rendition.ts` 10, `chat-media-playback.ts` 105, `chat-media-source.ts` 324, `chat-message-attachment-status.ts` 22, `chat-message-attachments.ts`^ 12, `chat-message-local-media.ts` 102, `chat-message-media-actions.ts` 17, `chat-pasted-text.ts`^ 14
- N* (5): `chat-attachment-card.ts`^ 94, `chat-message-attachment-admission-model.ts`^ 28, `chat-message-attachment-availability.ts`^ 489, `chat-message-attachment-source.ts`^ 492, `chat-message-image-loading.ts`^ 272
- T (6): `chat-attachment-viewport.ts` 35, `chat-image-lightbox.ts` 80, `chat-image-presentation.ts` 36, `chat-message-image-open.runtime.ts` 97, `chat-message-image-open.ts` 118, `chat-thread-media-gallery.ts` 61
- S (1): `chat-attachment-download.ts` 92
- V (12): `chat-attachment-card-solid.tsx` 260, `chat-attachment-file-icon-solid.tsx` 26, `chat-attachment-file.tsx` 168, `chat-image-actions.tsx` 117, `chat-image-frame.tsx` 185, `chat-message-attachment-admission-solid.tsx` 102, `chat-message-attachment-status-solid.tsx` 202, `chat-message-attachments-solid.tsx` 693, `chat-message-image-action.tsx` 65, `chat-message-images-solid.tsx` 759, `chat-message-video-preview-solid.tsx` 164, `chat-pasted-text.tsx` 90

**C03b** target `ui-angular/src/app/chat/media/players/`, 9 files, 1863 lines

- N (3): `chat-audio-coordinator.ts` 24, `chat-audio-waveform.ts` 155, `chat-video-lightbox-source.ts`^ 102
- V (5): `chat-audio-player.tsx` 758, `chat-read-aloud-status.tsx` 63, `chat-read-aloud.tsx` 196, `chat-video-player.tsx` 274, `youtube-video-card.tsx` 157
- A (1): `youtube-video-card.css` 134

**C03c** target `ui-angular/src/app/chat/media/previews/`, 19 files, 2639 lines

- N (10): `chat-attachment-text-reader.ts` 53, `chat-attachment-text.ts` 5, `chat-file-link-availability.ts`^ 140, `chat-file-reader-controls.ts`^ 68, `chat-file-scroll.ts` 46, `chat-html-preview-assets.ts` 185, `chat-html-preview-gateway-assets.ts` 43, `chat-html-preview-source.ts` 16, `chat-pdf-worker.ts` 133, `chat-work-context-attachment.ts`^ 28
- S (2): `chat-file-copy.ts` 62, `chat-html-preview.ts` 117
- V (7): `chat-file-download-button.tsx` 108, `chat-html-preview-element.tsx` 473, `chat-html-preview-view.tsx` 61, `chat-pdf-preview.tsx` 206, `chat-source-previews.tsx` 139, `chat-svg-attachment.tsx` 241, `chat-text-attachment.tsx` 515

#### C03 tests that describe behaviour

In scope (40): `chat-attachment-card-solid.test.tsx`, `chat-attachment-download-visibility.browser.test.tsx`, `chat-attachment-download.test.ts`, `chat-attachment-href.test.ts`, `chat-attachment-text-reader.test.ts`, `chat-attachment-video.test.ts`, `chat-attachment-video.worker.node.test.ts`, `chat-audio-player.test.ts`, `chat-audio-waveform.test.ts`, `chat-file-download-button.test.tsx`, `chat-file-link-availability.test.ts`, `chat-html-preview-assets.test.ts`, `chat-html-preview-element.test.ts`, `chat-html-preview-gateway-assets.test.ts`, `chat-html-preview-loading.test.tsx`, `chat-html-preview-solid.test.tsx`, `chat-image-loading.browser.test.tsx`, `chat-media-observer.test-support.ts`, `chat-media-playback.test.ts`, `chat-media-source.test.ts`, `chat-message-attachment-admission.browser.test.ts`, `chat-message-attachment-admission.test.ts`, `chat-message-attachment-lifetime.test.tsx`, `chat-message-attachment-source.test.ts`, `chat-message-attachments.test-support.ts`, `chat-message-attachments.test.tsx`, `chat-message-image-action.test.tsx`, `chat-message-image-admission.test.tsx`, `chat-message-image-gallery.test.ts`, `chat-pasted-text.test.tsx`, `chat-pdf-preview.browser.test.ts`, `chat-pdf-preview.test.ts`, `chat-pdf-worker.test.ts`, `chat-read-aloud.reconnect.test.tsx`, `chat-read-aloud.test.tsx`, `chat-source-previews.test.tsx`, `chat-text-attachment.browser.test.ts`, `chat-text-attachment.test.ts`, `chat-thread-media-gallery.test.ts`, `chat-video-player.test.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (7): `attachment-payload-store.test.ts`, `chat-history.media.test.ts`, `chat-pane-embedded-panels.test.ts`, `chat-recording-api-key.test.ts`, `chat-send-submit.test.ts`, `chat-state-lightbox.test.tsx`, `chat-view-attachment-previews.test.ts`.

### C04 Tool cards, activity and rich cards

Difficulty: L. 68 source files, 10,996 lines; 45 test files in scope, 11,550 lines.

**Features and states**

- A tool row shows icon, verb, target, diff size and outcome. Outcomes: running, succeeded, failed, blocked, interrupted, skipped, unknown, not recorded.
- Rows for files and subagents have a link and a separate expand control.
- Expanded content: command with output, diff (diff and raw tabs, raw rendered only after a visit), or arguments with a raw toggle. Long output opens in the side panel. Old output can be unavailable.
- Consecutive tool rows collapse into an activity group with a headline and a work summary.
- Widgets: sandboxed canvas with reported size, prompt offers, comments, menu, pin to dashboard, export as image.
- ClawHub, plugin template and MCP cards: install, update and connect, with progress and error.
- Subagent, handoff, session suggestion, created automation and learned skill cards. A learned skill can be undone.

**Permissions.** `skills.workshop.undo` and `mcp.authLogin` need `operator.admin`. ClawHub changes need admin access and details need read access.

**Events.** `session.observer`.

**Interface.** `ToolCardProps`, `ToolCardOptions`, `ToolRenderOptions` (`chat-tool-card-types.ts`, `chat-tool-render-model.ts`). `ToolPreview` and `AssistantViewPreview` render widgets.

**Rewrite notes.** Keep the widget `postMessage` protocol: `openclaw:widget-size`, `openclaw:widget-prompt`, `openclaw:widget-prompt-offer`, `openclaw:widget-prompt-host-ready`, `openclaw:widget-chat-host`, `openclaw:widget-snapshot-request`, `openclaw:widget-snapshot`. Check the frame source before you accept a message.

**UI needs.** Expandable row with nested link, tabs, code and diff view, key-value list, action card, sandboxed frame with menu.

#### C04 gateway literals (scan)

| Method                 | Used in                         | Parameter type source                                                                                                  |
| ---------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `mcp.authLogin`        | `chat-clawhub-card-body.tsx`    | `McpAuthLoginParamsSchema` in `packages/gateway-protocol/src/schema/wizard.ts`                                         |
| `plugins.inspect`      | `chat-clawhub-card-body.tsx`    | `PluginsInspectParamsSchema` in `packages/gateway-protocol/src/schema/plugins.ts`                                      |
| `skills.detail`        | `chat-clawhub-card-body.tsx`    | `SkillsDetailParamsSchema` in `packages/gateway-protocol/src/schema/agents-models-skills.ts`                           |
| `skills.workshop.undo` | `chat-skill-learned-notice.tsx` | plugin method: `extensions/skill-workshop/src/gateway-methods.ts`, `operator.admin`, params `{agentId?, runId}` checked by `validateSkillsWorkshopUndoParams` |

#### C04 i18n

Prefixes (use count): `chat.toolCards` 93, `chat.clawhub` 17, `chat.sessionAutomation` 8, `chat.skillLearned` 8, `sessionProgressCard.receipt` 6, `common.retry` 4, `chat.sessionSuggestions` 4, `pluginsPage.official` 3, `chat.sessionDetails` 3, `chat.sessionDiff` 3, `pluginsPage.installed` 2, `common.loading` 2, `cron.actions` 2, `common.failed` 2, `chat.catalogOutputTruncated` 2, `chat.workRun` 2.

Catalogs: `en-chat-composer`, `en-chat-details`, `en-chat-session`, `en-chat-session-optional`, `en-chat-session-sharing`, `en-chat-tool-content`, `en-chat-tool-labels`, `en-chat-tool-operations`, `en-chat-tool-widgets`, `en-cron`, `en-mcp-app`, `en-plugin-management`.

#### C04 dependencies found in source imports

- C01 transcript: `chat-import-boundary.tsx`, `chat-lazy-boundary.tsx`, `chat-message-deferred.tsx`, `chat-transcript-layout.ts`, `chat-transcript-memo.ts`
- C02 messages: `chat-author-avatar.ts`, `chat-compaction-activity.tsx`, `chat-forwarded-attribution.tsx`, `chat-message-group-options.ts`, `chat-message-group-view.tsx`, `chat-message-stream-view.tsx`, `chat-message-timestamp-view.tsx`, `chat-reply-attribution.ts`, `chat-status-note.tsx`
- C03 media: `chat-html-preview-element.tsx`, `chat-html-preview-view.tsx`, `chat-message-attachment-status-solid.tsx`, `chat-message-images-solid.tsx`, `chat-source-previews.tsx`, `youtube-video-card.tsx`
- C10 details: `chat-subagents-panel-desktop.css`, `chat-subagents-working.css`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x29, `components/solid/icon-button.tsx` x4, `components/solid/menu.tsx` x2, `components/solid/copy-button.tsx` x2, `components/canvas-widget-view.tsx`, `components/wizard-login-controller.tsx`, `components/automation-card.tsx`, `components/mcp-app-icon.tsx`, `components/solid/kbd.tsx`, `components/elapsed-time.tsx`, `components/solid/provider-icon.tsx`, `components/solid/tabs.tsx`, `components/mcp-app-view.tsx`.

Neutral modules outside this scope, import unchanged: `lib/chat/tool-cards.ts`, `@/src/agents/tool-display-call.ts`, `lib/chat/tool-display-identity.ts`, `lib/toast.ts`, `@/packages/gateway-protocol/src/node-permissions.ts`, `app-route-paths.ts`, `lib/format-error.ts`, `lib/reactive/listener.ts`, `@/src/shared/fnv1a.ts`, `lib/chat/tool-approval-reviews.ts`, `pages/chat/chat-thread-items.ts`, `lib/path-display.ts`, `lib/chat/tool-output-text.ts`, `lib/chat/tool-display-icon.ts`, `@/src/shared/subagent-completion.ts`, `lib/chat/tool-call-grouping.ts`, `pages/chat/chat-thread-run-identity.ts`, `pages/chat/chat-turn-boundary.ts`, `lib/gateway-methods.ts`, `lib/plugins/index.ts`, `lib/navigation-click.ts`, `lib/format-duration.ts`, `lib/sessions/session-key.ts`, `lib/chat/tool-display.ts`, `lib/chat/tool-output.ts`, `@/src/agents/tools/automations-tool-name.ts`, `lib/download.ts`, `@/src/chat/tool-call-grouping.ts`, `lib/chat/message-normalizer.ts`, `lib/chat/message-visibility.ts`, `app/operator-access.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/open-external-url.ts`, `lib/skills/status-report.ts`, `pages/plugins/plugin-icon-owner.ts`, `pages/plugins/plugins-page-model.ts`, `lib/config/config-mutation-runner.ts`, `pages/plugins/install-policy-warning.ts`, `@/src/agents/tool-display-exec-shell.ts`, `lib/cron/run-feedback.ts`, `lib/cron/watch-job-definition.ts`, `components/code-language.ts`, `lib/chat/session-diff-folds.ts`, `lib/chat/session-diff-split.ts`, `components/panel-hosted-tabs.ts`, `@/src/agents/mcp-connect-action.ts`, `lib/identity-avatar.ts`, `lib/chat/history-message-identity.ts`, `lib/composer-input.ts`, `lib/idle-import.ts`, `lib/observer-digest.ts`, `components/provider-icon-data.ts`, `@/packages/plugin-package-contract/src/catalog-route.ts`, `components/icon-data.ts`, `lib/chat/tool-live-output.ts`, `components/markdown-text.ts`, `components/tooltip.ts`, `lib/format.ts`, `@/src/agents/tool-display-web-search.ts`, `@/src/shared/text-truncate.ts`, `@/packages/gateway-protocol/src/schema/chat-history-constants.ts`, `lib/layout-frame.ts`, `components/mcp-app-security.ts`, `lib/board/provider.ts`, `lib/chat/canvas-embed-policy.ts`, `lib/chat/canvas-widget-frame-generation.ts`, `lib/chat/loader-frame.ts`, `lib/chat/youtube-video.ts`, `lib/widget-theme.ts`, `components/canvas-widget-inspection.ts`, `lib/image-clipboard.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `pages/chat/chat-spawned-subagent.ts`, `lib/reactive/context.ts`, `lib/chat/tool-call-input.ts`, `lib/solid/presentation.ts`, `pages/plugins/install-progress.ts`, `lib/chat/tool-call-view.ts`, `lib/reactive/timers.ts`, `pages/chat/chat-turn-presentation.ts`, `lib/chat/source-previews.ts`, `pages/chat/chat-agent-run-grouping.ts`, `pages/chat/chat-sessions-yield.ts`, `pages/plugins/plugin-mcp-login.ts`, `lib/cron/session-automation-schedule.ts`, `pages/chat/chat-activity-segments.ts`, `lib/reactive/shared-application-projections.ts`, `lib/reactive/participant-palette.ts`, `pages/chat/chat-avatar.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/application.ts`, `components/solid/text-overflow.ts`, `lib/reactive/parked-projection.ts`, `lib/reactive/projection.ts`, `lib/reactive/observers.ts`, `lib/chat/canvas-frame-presentation.ts`, `lib/reactive/board-pins.ts`.

#### C04 file ownership

**C04a** target `ui-angular/src/app/chat/tools/cards/`, 33 files, 5955 lines

- N (4): `chat-diff-highlight.runtime.ts` 148, `chat-tool-card-row-icon.ts`^ 189, `chat-tool-card-types.ts`^ 27, `chat-tool-render-model.ts`^ 75
- T (5): `chat-activity-headline-selection.ts` 77, `chat-activity-operations.ts` 180, `chat-activity-projection.ts` 565, `chat-tool-operation-copy.ts` 533, `chat-tool-row-presentation.ts` 146
- V (23): `chat-action-card.tsx` 29, `chat-activity-headline.solid.tsx` 168, `chat-bubble-activity-view.tsx` 19, `chat-command-highlight.solid.tsx` 85, `chat-diff-render.solid.tsx` 320, `chat-diff-stat.solid.tsx` 22, `chat-inline-command-presentation.tsx` 3, `chat-message-activity-operation.tsx` 352, `chat-message-activity-view.tsx` 592, `chat-message-bubble-tools.tsx` 251, `chat-subagent-avatar.tsx` 21, `chat-subagent-badge.tsx` 33, `chat-subagent-list-name.tsx` 30, `chat-subagent-model.tsx` 40, `chat-tool-card-chrome.tsx` 112, `chat-tool-card-row.solid.tsx` 636, `chat-tool-cards.solid.tsx` 325, `chat-tool-content.solid.tsx` 55, `chat-tool-expanded.solid.tsx` 508, `chat-tool-inline-preview.tsx` 81, `chat-tool-outcome-summary.solid.tsx` 53, `chat-tool-output-view.tsx` 178, `chat-work-group-summary.tsx` 79
- A (1): `chat-subagent-badge.css` 23

**C04b** target `ui-angular/src/app/chat/tools/rich-cards/`, 35 files, 5041 lines

- N (4): `chat-clawhub-card-status.ts` 22, `widget-comment-intent.ts` 9, `widget-export.ts` 141, `widget-preview-layout.ts`^ 44
- T (1): `chat-clawhub-card-install.ts` 38
- S (4): `chat-clawhub-card-updates.ts` 134, `chat-tool-operation-copy-loader.ts` 20, `widget-actions-placement.ts` 33, `widget-comment-interaction.ts` 155
- V (23): `canvas-widget-mount.tsx` 179, `chat-agent-run-frame.tsx` 506, `chat-clawhub-card-body.tsx` 843, `chat-clawhub-card-row.tsx` 25, `chat-clawhub-card.tsx` 87, `chat-created-automations.tsx` 230, `chat-handoff-sessions.tsx` 136, `chat-mcp-app-tab.tsx` 42, `chat-mcp-connect-card.tsx` 52, `chat-plugin-notice-disclosure.tsx` 75, `chat-quick-action.tsx` 92, `chat-session-activity.solid.tsx` 181, `chat-session-suggestions.solid.tsx` 189, `chat-skill-learned-notice.tsx` 172, `chat-subagent-activity-lazy.tsx` 18, `chat-subagent-activity-live.tsx` 115, `chat-subagent-activity.tsx` 118, `chat-subagent-completion.tsx` 125, `chat-template-plugin-card.tsx` 86, `loader-canvas-frame.tsx` 110, `widget-card-menu.tsx` 83, `widget-card-view.tsx` 752, `widget-pin-button.tsx` 96
- A (3): `chat-inter-session.css` 13, `chat-session-activity.css` 69, `chat-subagent-activity.css` 51

#### C04 tests that describe behaviour

In scope (45): `canvas-widget-mount.browser.test.tsx`, `canvas-widget-mount.test.tsx`, `chat-activity-headline.test.tsx`, `chat-bubble-activity.test.ts`, `chat-clawhub-card-lazy.test.tsx`, `chat-clawhub-card-reentry.test.tsx`, `chat-clawhub-card.e2e.test.ts`, `chat-clawhub-card.test.ts`, `chat-clawhub-display-path.node.test.tsx`, `chat-created-automations-placement.test.ts`, `chat-created-automations.browser.test.tsx`, `chat-created-automations.test-support.tsx`, `chat-created-automations.test.tsx`, `chat-diff-inline.test.ts`, `chat-handoff-sessions.browser.test.tsx`, `chat-session-activity.test.ts`, `chat-session-suggestions.browser.test.tsx`, `chat-session-suggestions.test.tsx`, `chat-skill-learned-notice.test.tsx`, `chat-subagent-activity-live.test.ts`, `chat-subagent-completion.browser.test.tsx`, `chat-subagent-model.test.tsx`, `chat-template-plugin-card.test.tsx`, `chat-tool-card-identity.browser.test.ts`, `chat-tool-card-row.accessibility.test.ts`, `chat-tool-cards.browser.test.tsx`, `chat-tool-cards.lifecycle.test.tsx`, `chat-tool-cards.messaging.test.tsx`, `chat-tool-cards.node.test.ts`, `chat-tool-cards.plugin.test.ts`, `chat-tool-cards.redaction.test.ts`, `chat-tool-cards.test-support.tsx`, `chat-tool-cards.test.tsx`, `chat-tool-expanded-lazy.test.tsx`, `chat-tool-icons.test.ts`, `chat-tool-operation-copy.node.test.ts`, `chat-tool-output.test.ts`, `chat-tool-purpose.test.ts`, `chat-tool-render.test-support.ts`, `chat-tool-row-lazy.test.tsx`, `chat-tool-sidebar.test.ts`, `widget-card.test.tsx`, `widget-export.test.ts`, `widget-registration.test.tsx`, `widget-theme.test.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (4): `chat-content-column.browser.test.tsx`, `chat-pane-lifecycle.test.ts`, `chat-spawned-subagent.test.ts`, `chat-subagent-wait.test.ts`.

### C05 Composer menus and attachment drafting

Difficulty: L. 58 source files, 9,790 lines; 15 test files in scope, 3,416 lines.

**Features and states**

- Slash menu with command groups, argument values and ranking. Mention menu for people and agents, with an invite when a person has no access. Skill menu, emoji menu.
- Each menu opens from typed text, filters as the user types, and works with arrow keys, Enter, Tab and Escape. States: loading, empty, error with retry.
- Plus menu views: root, microphone, skills, resources, connectors, libraries, one library, one plugin, session tools.
- Connector list states: ready, restricted, loading, unavailable. Changes can be blocked with a reason.
- Attachments: pick, drop, paste, long paste as text. Read states: reading, ready, error. Reads time out after 15 s.
- Limits come from the hello `policy.attachments`. Too-large and empty files show a toast. Large videos offer compression.
- Camera dialog: requesting, live preview, capturing, review, error. Errors: insecure page, unsupported, permission denied, not found, stopped, capture failed. Fallbacks: native camera and file upload.

**Permissions.** `plugins.list` and `tools.effective` need `operator.read`. Library writes need `operator.write`. Adding a server needs admin access. The menu data comes from `chat-composer-capability-host.tsx` upstream.

**Interface.** `ChatComposerPlusMenuProps`, `ChatComposerCapabilityMenuProps` (`pages/chat/composer-capability-types.ts`), `ChatAttachmentControlsProps`. The four menu states belong to `ChatComposerState`.

**Rewrite notes.** Slash, skill, mention and emoji state files are class S. Port them as signal stores that take the caret text and return options, and keep DOM work in the view.

**UI needs.** Caret-anchored listbox, nested menu with back navigation, attachment chips with progress, modal camera view, phone bottom sheet.

#### C05 gateway literals (scan)

| Method              | Used in                                                                   | Parameter type source                                                                      |
| ------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `mcp.app.mention`   | `chat-composer-resource-menu.tsx`                                         | src/gateway/server-methods/mcp-app-extensions.ts (no named ParamsSchema; core method, `operator.write`)                   |
| `plugins.list`      | `chat-composer-plugin-prompt.tsx`                                         | `PluginsListParamsSchema` in `packages/gateway-protocol/src/schema/plugins.ts`             |
| `users.mentionable` | `chat-composer-mention-invite.ts`, `chat-composer-mention-menu-engine.ts` | `UsersMentionableParamsSchema` in `packages/gateway-protocol/src/schema/human-mentions.ts` |

#### C05 i18n

Prefixes (use count): `chat.composer` 83, `chat.attachments` 22, `chat.camera` 21, `chat.mentions` 13, `common.loading` 6, `common.retry` 4, `chat.skills` 4, `chat.imageLightbox` 2, `common.cancel` 2, `mcpApp.resources` 2, `chat.commands` 2.

Catalogs: `en-chat-camera`, `en-chat-composer`, `en-chat-composer-menu`, `en-chat-media`, `en-mcp`.

#### C05 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`
- C02 messages: `chat-author-avatar.ts`, `chat-selection-annotations.tsx`
- C03 media: `chat-attachment-file.tsx`, `chat-attachment-image.ts`, `chat-attachment-text.ts`, `chat-attachment-video.ts`, `chat-pasted-text.tsx`
- C06 composer: `chat-composer-content.tsx`, `chat-composer-dom.ts`, `chat-composer-state.ts`, `composer-editor-atomic.ts`, `composer-editor-view.tsx`
- C07 model-controls: `chat-effort-picker.tsx`, `chat-model-catalog-presentation.ts`, `chat-picker-overlay.ts`
- C12 voice: `chat-composer-device-picker.ts`, `chat-composer-microphone-menu.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x16, `components/solid/menu-heading.tsx` x3, `components/solid/header-search.tsx` x2, `components/modal-dialog.tsx`, `components/mcp-servers-form.tsx`, `components/solid/settings-ui.tsx`, `components/openclaw-id/mention-invite-dialog.tsx`, `components/solid/switch.tsx`, `components/config-error.tsx`, `components/solid/inline-alert.tsx`, `components/plugin-artwork.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/menu.tsx`, `components/select-picker-phone-sheet.tsx`, `components/solid/icon-button.tsx`, `components/solid/person-reference-label.tsx`.

Neutral modules outside this scope, import unchanged: `lib/composer-input.ts`, `pages/chat/attachment-payload-store.ts`, `lib/uploads.ts`, `lib/reactive/listener.ts`, `lib/chat/human-mentions.ts`, `lib/sessions/tool-overrides.ts`, `components/composer-menu.ts`, `i18n/index.ts`, `lib/toast.ts`, `pages/chat/pasted-text-card.ts`, `app/stale-chunk-reload.ts`, `@/packages/markdown-core/src/markdown-code-regions.ts`, `app-route-paths.ts`, `lib/idle-import.ts`, `lib/config/mcp-server-status.ts`, `lib/chat/thinking.ts`, `@/src/shared/chat-attachment-frame-budget.ts`, `app/native-web-chrome.ts`, `lib/browser-platform.ts`, `components/tooltip.ts`, `lib/chat/emoji.ts`, `lib/native-overlay-occlusion.ts`, `api/gateway-connect-errors.ts`, `lib/gateway-methods.ts`, `lib/text-direction.ts`, `pages/plugins/plugin-icon-owner.ts`, `pages/chat/composer-capability-catalog.ts`, `app/gateway-presentation-scope.ts`, `lib/reactive/font-loading.ts`, `lib/chat/model-select-state.ts`, `lib/chat/human-mention-clipboard.ts`, `components/markdown-link-display.ts`, `components/markdown-icon.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/chat/commands.ts`, `lib/reactive/context.ts`, `components/solid/scroll-state.ts`, `lib/reactive/application.ts`, `lib/reactive/observers.ts`, `components/overlay-anchor.ts`, `lib/solid-bridge.ts`, `components/textarea-token-anchor.ts`, `components/overlay-lifecycle.ts`, `pages/chat/composer-library-session.ts`, `lib/reactive/layout-measurement.ts`, `components/solid/phone-sheet-layout.ts`, `lib/reactive/timers.ts`, `lib/reactive/element-ref.ts`, `components/markdown.ts`, `lib/chat/skill-references.ts`.

#### C05 file ownership

**C05a** target `ui-angular/src/app/chat/composer-menus/menus/`, 40 files, 7195 lines

- N (1): `chat-composer-plus-menu.types.ts`^ 84
- T (7): `chat-composer-emoji-engine.ts` 259, `chat-composer-inline-slash.ts` 95, `chat-composer-mention-menu-engine.ts` 386, `chat-composer-menu-inputs.ts` 127, `chat-composer-menus.ts` 77, `composer-editor-sessions.ts` 97, `composer-editor-skills.ts` 215
- S (7): `chat-composer-emoji-state.ts` 133, `chat-composer-mention-invite.ts` 67, `chat-composer-mention-menu-state.ts` 405, `chat-composer-skill-menu-state.ts` 275, `chat-composer-slash-menu-state.ts` 726, `chat-composer-slash-menu-values.ts` 82, `composer-editor-references.ts` 43
- V (25): `chat-composer-add-server-dialog.tsx` 77, `chat-composer-emoji-options.tsx` 27, `chat-composer-emoji.tsx` 86, `chat-composer-library-menu.tsx` 223, `chat-composer-mention-menu-options.tsx` 43, `chat-composer-mention-menu.tsx` 129, `chat-composer-menu-rows.tsx` 104, `chat-composer-menu.tsx` 155, `chat-composer-plugin-contributions.tsx` 59, `chat-composer-plugin-prompt-slot.tsx` 29, `chat-composer-plugin-prompt.tsx` 133, `chat-composer-plugins-menu.tsx` 271, `chat-composer-plus-menu-body.tsx` 440, `chat-composer-plus-menu-content.tsx` 93, `chat-composer-plus-menu-frame.tsx` 87, `chat-composer-plus-menu-subview.tsx` 559, `chat-composer-plus-menu.tsx` 237, `chat-composer-resource-menu.tsx` 303, `chat-composer-selected-mentions.tsx` 181, `chat-composer-skill-menu-options.tsx` 37, `chat-composer-skill-menu.tsx` 58, `chat-composer-slash-menu-dom.tsx` 45, `chat-composer-slash-menu-options.tsx` 111, `chat-composer-slash-menu.tsx` 184, `composer-editor-mentions.tsx` 453

**C05b** target `ui-angular/src/app/chat/composer-menus/attachments/`, 18 files, 2595 lines

- N (4): `chat-attachment-context-copy.ts` 13, `chat-attachment-controls.types.ts`^ 29, `chat-attachment-draft.ts`^ 16, `chat-attachment-picker-policy.ts` 23
- N* (4): `chat-attachment-admission.ts` 152, `chat-attachment-reads.ts` 426, `chat-attachments.ts`^ 337, `chat-selection-attachment.ts`^ 71
- T (1): `chat-attachment-inputs.ts` 66
- S (1): `chat-attachment-admission-ref.ts` 12
- V (7): `chat-attachment-inputs.tsx` 111, `chat-attachment-preview-chip.tsx` 74, `chat-attachment-preview-strip.tsx` 349, `chat-attachments.tsx` 69, `chat-camera-capture.tsx` 488, `chat-composer-attachment-menu.tsx` 83, `chat-composer-pasted-text.tsx` 116
- A (1): `chat-camera-capture.css` 160

#### C05 tests that describe behaviour

In scope (15): `chat-attachment-handoff.browser.test.tsx`, `chat-attachment-inputs.browser.test.ts`, `chat-attachment-inputs.test.tsx`, `chat-attachment-message-sources.test.ts`, `chat-attachment-picker-policy.test.ts`, `chat-attachment-preparation.test-support.ts`, `chat-attachment-resize.browser.test.ts`, `chat-attachments-lazy.test.tsx`, `chat-attachments.test.tsx`, `chat-camera-capture.test.ts`, `chat-composer-menu-invalidation.test.tsx`, `chat-composer-menu.test-support.ts`, `chat-composer-menu.test.tsx`, `chat-composer-plus-menu-loading.test.tsx`, `chat-composer-plus-menu-subview-error.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (22): `chat-composer-capability-host.test.ts`, `chat-composer-mentions-cache.test.ts`, `chat-composer-mobile.browser.test.tsx`, `chat-composer-overflow.browser.test.tsx`, `chat-composer-solid.test.tsx`, `chat-composer-suggestions.test.ts`, `chat-goal-replacement.test.ts`, `chat-history-composer.test.ts`, `chat-history-observation.test.ts`, `chat-history.test.ts`, `chat-pane-attachment-handoff.test.tsx`, `chat-pane-model-control.test.tsx`, `chat-pasted-text-sidebar.test.tsx`, `chat-send-pasted-text.test.ts`, `chat-view-attachment-previews.test.ts`, `chat-view.attachment-paste.test.ts`, `chat-view.test.ts`, `composer-editor-drag.browser.test.ts`, `composer-editor-skills.browser.test.ts`, `composer-editor.browser.test.ts`, `composer-native-drop.browser.test.ts`, `creation-composer-handoff.test.ts`.

### C06 Composer core

Difficulty: XL. 29 source files, 6,937 lines; 6 test files in scope, 635 lines.

**Features and states**

- Text editor with inline skill, session and mention tokens, spell check, IME support and reply preview. Prediction ghost text can be accepted.
- Composer states: ready, offline, dictating, submit queued, disabled, incognito, goal mode, suggestion only, member welcome, worktree unavailable. A banner can sit above the composer, cover the conversation or replace the composer.
- Send becomes steer or queue while a run is active, by `followUpMode`. A modified Enter does the other action. Stop ends the run.
- Queue: list, edit, reorder, remove, send now, and recovery after a conflict or reload.
- Status band with expandable reason and dismiss. Dictation recovery offers insert or dismiss.
- Dialog to recover private drafts before a reload.
- Screen-reader announcements for run state.

**When the user can send.** `canSend` is true; a model is chosen unless the command does not need one; `submitDisabledReason` is empty unless it is a control command; no attachment read is pending; mentions are not combined with a slash command or goal mode. Offline, only `/stop` works.

**Permissions.** `environments.list` is requested only with admin access. `mcp.app.discover` runs only if the gateway advertises it.

**Events.** `session.message`, `chat`.

**Upstream methods through callbacks.** `chat.send`, `chat.steerNow`, `chat.abort`, queue changes.

**Interface.** `ChatComposerProps` and `ChatComposerState` (`chat-composer-types.ts`), `getChatComposerState(paneId)`, `commitComposerDraft`. The draft key is agent id, a NUL character and session key. C06b must publish `ChatComposerState` before C05a starts.

**Rewrite notes.** Keep `suppressStaleSubmittedDraftReplay` and the draft ownership checks. They stop a sent draft from coming back. Keep the CodeMirror transactions in `composer-editor-atomic.ts`, and drive the editor imperatively rather than through a form control.

**UI needs.** Multi-line rich text field, split send button, reorderable list, status banner, modal dialog.

#### C06 gateway literals (scan)

| Method              | Used in                       | Parameter type source                                                                    |
| ------------------- | ----------------------------- | ---------------------------------------------------------------------------------------- |
| `chat.predict`      | `chat-composer-prediction.ts` | `ChatPredictParamsSchema` in `packages/gateway-protocol/src/schema/logs-chat.ts`         |
| `environments.list` | `chat-composer-frame.ts`      | `EnvironmentsListParamsSchema` in `packages/gateway-protocol/src/schema/environments.ts` |
| `mcp.app.discover`  | `chat-composer-view.tsx`      | src/gateway/server-methods/mcp-app-extensions.ts (no named ParamsSchema; core method, `operator.write`)                 |

#### C06 i18n

Prefixes (use count): `chat.composer` 36, `chat.queue` 26, `chat.privateDraftReload` 10, `chat.runControls` 6, `chat.messages` 4, `chat.sessionSharing` 3, `input.type` 3, `chat.sessionSuggestions` 2, `chat.mentions` 2, `chat.goals` 2, `input.complete` 2, `delete.backward` 2.

Catalogs: `en-chat-composer`, `en-chat-goals`, `en-chat-message-metadata`, `en-chat-session`, `en-session-navigation`.

#### C06 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`, `chat-transcript-scroll-events.ts`
- C02 messages: `chat-author-avatar.ts`, `chat-reply-attribution.ts`, `chat-reply-preview.ts`
- C05 composer-menus: `chat-attachment-inputs.ts`, `chat-attachment-inputs.tsx`, `chat-attachments.ts`, `chat-attachments.tsx`, `chat-composer-emoji-state.ts`, `chat-composer-emoji.tsx`, `chat-composer-mention-menu-state.ts`, `chat-composer-mention-menu.tsx`, `chat-composer-menus.ts`, `chat-composer-plugin-contributions.tsx`, `chat-composer-plugin-prompt-slot.tsx`, `chat-composer-plus-menu.tsx`, `chat-composer-skill-menu-state.ts`, `chat-composer-skill-menu.tsx`, `chat-composer-slash-menu-state.ts`, `chat-composer-slash-menu.tsx`
- C07 model-controls: `chat-composer-context.tsx`, `chat-permission-picker.tsx`
- C08 questions-approvals: `chat-composer-goal-mode-view.tsx`, `chat-composer-goal-mode.tsx`, `chat-composer-goal.tsx`, `chat-composer-progress-card.tsx`, `chat-composer-question.tsx`, `chat-composer-task-slot.tsx`, `chat-invite-access.tsx`
- C10 details: `chat-activity-pills-visibility.ts`, `chat-activity-pills.tsx`
- C12 voice: `chat-composer-dictation-options.ts`, `chat-composer-microphone-menu.tsx`, `chat-voice-activity.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x9, `components/solid/icon-button.tsx` x3, `components/solid/menu.tsx` x2, `components/solid/kbd.tsx`, `components/solid/person-reference-label.tsx`, `components/solid/stroke-icon.tsx`, `app/shell-layout-traits-solid.tsx`, `components/openclaw-id/member-welcome-slot.tsx`, `components/session-background-layout-context.tsx`, `components/solid/mcp-app-context-strip.tsx`, `components/mcp-app-catalog.tsx`, `components/modal-dialog.tsx`.

Neutral modules outside this scope, import unchanged: `lib/composer-input.ts`, `lib/reactive/listener.ts`, `lib/browser-platform.ts`, `lib/ime.ts`, `lib/chat/human-mentions.ts`, `lib/text-direction.ts`, `pages/chat/chat-run-working.ts`, `pages/chat/attachment-payload-store.ts`, `lib/keyboard-shortcut-contract.ts`, `lib/layout-frame.ts`, `app/operator-access.ts`, `app/settings.ts`, `i18n/index.ts`, `components/tooltip.ts`, `lib/session-run-state.ts`, `pages/chat/composer-draft.ts`, `components/overlay-registry.ts`, `lib/sessions/session-key.ts`, `lib/chat/chat-queue-order.ts`, `lib/chat/sender-label.ts`, `pages/chat/chat-progress.ts`, `pages/chat/chat-thread-items.ts`, `lib/chat/composer-tasks.ts`, `pages/chat/chat-fallback-speed.ts`, `lib/gateway-methods.ts`, `lib/navigation-click.ts`, `app/drag-preview.ts`, `pages/model-providers/navigation.ts`, `pages/chat/composer-dictation.ts`, `pages/chat/composer-microphone-picker.ts`, `pages/chat/voice-api-key-navigation.ts`, `lib/clipboard.ts`, `lib/download.ts`, `app/lazy-custom-element.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/chat/commands.ts`, `lib/reactive/projection.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/application.ts`, `pages/chat/chat-queue.ts`, `lib/reactive/live-value.ts`, `lib/reactive/context.ts`, `lib/reactive/observers.ts`, `pages/chat/chat-goals.ts`, `lib/reactive/platform.ts`, `components/solid/text-overflow.ts`, `lib/chat/skill-references.ts`, `pages/chat/chat-send-presentation.ts`, `lib/reactive/presentation.ts`, `lib/reactive/composer-editor.ts`, `lib/reactive/pointer-drag.ts`, `components/promise-modal-host.ts`.

#### C06 file ownership

**C06a** target `ui-angular/src/app/chat/composer/shell/`, 18 files, 4206 lines

- T (3): `chat-composer-frame.ts` 677, `chat-composer-keydown.ts` 277, `chat-composer-queued-submit.ts` 36
- V (15): `chat-composer-content.tsx` 13, `chat-composer-controls.tsx` 504, `chat-composer-disabled-banner.tsx` 105, `chat-composer-mobile-interaction.tsx` 316, `chat-composer-queue-copy.tsx` 15, `chat-composer-queue-text.tsx` 73, `chat-composer-queue.tsx` 735, `chat-composer-regions.tsx` 107, `chat-composer-reply-preview.tsx` 76, `chat-composer-status.tsx` 47, `chat-composer-view.tsx` 798, `chat-composer-width-ref.tsx` 84, `chat-composer.tsx` 264, `chat-guest-welcome-status.tsx` 60, `chat-guest-welcome.tsx` 19

**C06b** target `ui-angular/src/app/chat/composer/editor/`, 11 files, 2731 lines

- N (3): `chat-composer-types.ts`^ 297, `composer-editor-atomic.ts` 280, `composer-editor-theme.ts` 48
- T (1): `chat-composer-dom.ts` 614
- S (2): `chat-composer-prediction.ts` 202, `chat-composer-state.ts` 192
- V (5): `chat-composer-textarea.tsx` 168, `chat-composer-width-edge.tsx` 193, `composer-editor-view.tsx` 587, `private-composer-recovery-content.tsx` 105, `private-composer-recovery-dialog.tsx` 45

#### C06 tests that describe behaviour

In scope (6): `chat-composer-content.test.tsx`, `chat-composer-dom.test.ts`, `chat-composer-status.browser.test.tsx`, `chat-composer-status.test.tsx`, `chat-composer-width-ref.test.tsx`, `chat-guest-welcome.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (23): `chat-composer-actions.test.ts`, `chat-composer-context.browser.test.ts`, `chat-composer-layout.browser.test.tsx`, `chat-composer-overflow.browser.test.tsx`, `chat-composer-queue.browser.test.tsx`, `chat-composer-queue.test.ts`, `chat-composer-solid.test.tsx`, `chat-composer-subagent.test.ts`, `chat-composer.test.ts`, `chat-outbox-reload.test.ts`, `chat-pane-attachment-handoff.test.tsx`, `chat-pane-history.test.ts`, `chat-pane-keyboard-focus.test.tsx`, `chat-pane-lifecycle.test.ts`, `chat-pane-retained-presentation.test.ts`, `chat-pane-run-activity.test.ts`, `chat-pane-suspension.test.ts`, `chat-queue-images.browser.test.ts`, `chat-queue-steer-lifecycle.test.ts`, `chat-view.attachment-paste.test.ts`, `composer-dictation-playback.browser.test.ts`, `composer-dictation.test.ts`, `composer-editor.browser.test.ts`.

### C07 Model, effort, permission and context controls

Difficulty: L. 37 source files, 8,646 lines; 20 test files in scope, 6,194 lines.

**Features and states**

- Model picker: provider rail, search, favorites with reorder, model accounts, runtime choice, target groups and scope labels (session, agent, global).
- Catalog states: loading, ready, error, offline, retired, not initialized. A session can be locked, or limited by policy. A switch can show a warning first.
- Favorites save in the background with saving and retry states.
- Effort, speed, context window and access program controls.
- Permission picker: default, read only, guarded, workspace, full. Shortcuts 1 to 5, a pending state and a docs link.
- Context: usage ring, breakdown by source, compact action, report, quota metrics.

**Permissions**

- Favorites: `users.prefs.set` with `operator.write`.
- Participants can choose read only, and guarded unless the session is read only. Full needs `canSelectFull` (admin).
- The account list needs read access.

**Events.** `users.prefs.changed`.

**Upstream methods through callbacks.** `sessions.patch` for model, effort and permission; `sessions.compact`.

**Interface.** `ChatModelControlsProps` (`chat-model-controls.types.ts`), `ChatPermissionPickerProps`, `ChatEffortPickerParams`. `chat-picker-overlay.ts` moves here because C05, C07 and C11 share it.

**UI needs.** Large searchable picker with side rail and virtual list, single-choice list with descriptions, slider or segmented choice, usage meter, phone bottom sheet.

#### C07 gateway literals (scan)

| Method                    | Used in                         | Parameter type source                                                                   |
| ------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| `users.listModelAccounts` | `chat-model-account-control.ts` | `UsersListModelAccountsParamsSchema` in `packages/gateway-protocol/src/schema/users.ts` |
| `users.prefs.set`         | `chat-model-favorites.ts`       | `UsersPrefsSetParamsSchema` in `packages/gateway-protocol/src/schema/users.ts`          |

#### C07 i18n

Prefixes (use count): `chat.modelControls` 55, `chat.composer` 33, `chat.sessionDetails` 27, `chat.permissionControls` 13, `chat.selectors` 7, `chat.modelFavorites` 6, `common.retry` 5, `chat.modelAccounts` 4, `openclaw.control` 3, `usage.common` 2, `chat.messages` 2, `common.loading` 2, `modelSetup.candidates` 2, `modelSetup.required` 2.

Catalogs: `en-chat-composer`, `en-chat-details`, `en-chat-message-metadata`, `en-chat-session`, `en-chat-session-optional`, `en-model-account-list`, `en-model-controls`, `en-model-favorites`, `en-model-provider-auth`, `en-permission-picker`.

#### C07 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`
- C04 tools: `chat-tool-row-presentation.ts`
- C05 composer-menus: `chat-attachment-context-copy.ts`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x15, `components/solid/menu-heading.tsx` x3, `components/solid/provider-icon.tsx` x3, `components/solid/menu.tsx` x2, `components/solid/popover.tsx` x2, `components/solid/switch.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/stroke-icon.tsx`, `components/solid/icon-button.tsx`, `components/solid/lazy-view-error.tsx`.

Neutral modules outside this scope, import unchanged: `lib/format.ts`, `components/provider-icon-data.ts`, `i18n/index.ts`, `lib/chat/model-ref.ts`, `lib/model-auth.ts`, `components/tooltip.ts`, `@/src/shared/model-runtime-route.ts`, `lib/reactive/listener.ts`, `@/src/shared/context-budget-categories.ts`, `lib/toast.ts`, `lib/model-runtime-label.ts`, `lib/sessions/context-budget.ts`, `@/src/shared/prompt-cache-hit-rate.ts`, `app-route-paths.ts`, `@/src/shared/search-case.ts`, `lib/chat/tool-display.ts`, `pages/chat/chat-context-growth.ts`, `pages/chat/chat-history-pagination.ts`, `pages/chat/chat-thread-item-identity.ts`, `lib/format-error.ts`, `lib/chat/daybreak-access-program.ts`, `lib/chat/model-select-state.ts`, `lib/chat/thinking.ts`, `lib/model-runtime-choice.ts`, `app/user-prefs-cache.ts`, `app/user-prefs-request.ts`, `lib/gateway-methods.ts`, `lib/sessions/session-key.ts`, `lib/model-compact-name.ts`, `lib/format-duration.ts`, `components/menu-shortcuts.ts`, `lib/model-provider-auth-label.ts`, `lib/external-link.ts`, `components/overlay-registry.ts`, `lib/composer-input.ts`, `lib/native-overlay-occlusion.ts`, `local-storage.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/reactive/element-ref.ts`, `lib/reactive/visible-clock.ts`, `lib/reactive/platform.ts`, `components/overlay-lifecycle.ts`, `lib/provider-usage-format.ts`, `components/markdown-code-blocks.ts`, `components/markdown-tables.ts`, `lib/chat/tool-call-view.ts`, `lib/reactive/parked-projection.ts`, `lib/reactive/timers.ts`, `lib/solid-bridge.ts`, `lib/reactive/projection.ts`, `lib/session-context-report.ts`, `lib/reactive/live-value.ts`, `pages/chat/chat-field-projection.ts`, `lib/reactive/observers.ts`, `lib/reactive/application.ts`, `lib/reactive/context.ts`, `components/solid/scroll-state.ts`, `lib/reactive/layout-measurement.ts`, `lib/tabs.ts`, `components/overlay-anchor.ts`.

#### C07 file ownership

**C07a** target `ui-angular/src/app/chat/model-controls/model/`, 20 files, 5201 lines

- N (4): `chat-model-catalog-presentation.ts`^ 123, `chat-model-controls.types.ts`^ 71, `chat-model-picker-options.ts`^ 101, `model-provider-order.ts` 56
- T (1): `chat-model-account-control.ts` 255
- S (4): `chat-model-favorites.ts` 311, `chat-model-picker-search-view.ts` 356, `chat-model-picker-search.ts` 226, `chat-model-row-reorder.ts` 101
- V (11): `chat-model-account-control.tsx` 251, `chat-model-auth-state.tsx` 90, `chat-model-catalog-state.tsx` 109, `chat-model-controls.tsx` 684, `chat-model-picker-options.tsx` 761, `chat-model-picker-panel.tsx` 728, `chat-model-picker-window.tsx` 134, `chat-model-picker.tsx` 315, `chat-model-provider-heading.tsx` 129, `chat-model-provider-rail.tsx` 222, `chat-model-settings.tsx` 178

**C07b** target `ui-angular/src/app/chat/model-controls/context/`, 17 files, 3445 lines

- N* (1): `chat-composer-context-model.ts`^ 64
- T (1): `chat-context-copy.ts` 53
- S (1): `chat-picker-overlay.ts` 223
- V (13): `chat-access-program-control.tsx` 65, `chat-composer-context-panel.tsx` 342, `chat-composer-context.tsx` 194, `chat-composer-quota-metrics.tsx` 119, `chat-context-breakdown.tsx` 102, `chat-context-compact.tsx` 60, `chat-context-panel.tsx` 654, `chat-context-report.tsx` 109, `chat-context-window-control.tsx` 64, `chat-effort-picker-panel.tsx` 545, `chat-effort-picker.tsx` 258, `chat-permission-picker-content.tsx` 195, `chat-permission-picker.tsx` 236
- A (1): `chat-effort-picker-panel.css` 162

#### C07 tests that describe behaviour

In scope (20): `chat-composer-quota-metrics.test.tsx`, `chat-context-breakdown.test.tsx`, `chat-context-copy.test.ts`, `chat-context-window-control.test.tsx`, `chat-effort-picker.browser.test.tsx`, `chat-effort-picker.service-tiers.test.tsx`, `chat-model-availability.test.tsx`, `chat-model-catalog-state.test.tsx`, `chat-model-context-budget.test.tsx`, `chat-model-favorites.test.tsx`, `chat-model-picker-layout.browser.test.tsx`, `chat-model-picker-search.test.ts`, `chat-model-picker.browser.test.tsx`, `chat-model-picker.test-support.tsx`, `chat-model-picker.test.tsx`, `chat-model-policy.test.ts`, `chat-model-preferences.test.tsx`, `chat-permission-picker.lazy.test.tsx`, `chat-permission-picker.test.tsx`, `chat-picker-overlay.test.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (19): `chat-composer-context.browser.test.ts`, `chat-composer-context.palette.browser.test.ts`, `chat-composer-context.test.ts`, `chat-composer-emoji.test.ts`, `chat-composer-microphone.test.ts`, `chat-composer-submission-menus.test.ts`, `chat-composer-suggestions.test.ts`, `chat-composer.test.ts`, `chat-metadata-session-facts.test.ts`, `chat-model-controls-search.test.ts`, `chat-pane-model-control.test.tsx`, `chat-pane-permission-failure-ownership.test.ts`, `chat-pane-session-controls.permissions.node.test.ts`, `chat-pane-session-controls.test.tsx`, `chat-pane-unmaterialized-settings.test.ts`, `chat-provider-icon-lazy.test.tsx`, `chat-view-attachment-previews.test.ts`, `chat-view-notices.test.tsx`, `chat-view.test.ts`.

### C08 Questions, approvals and delivery

Difficulty: L. 48 source files, 9,566 lines; 26 test files in scope, 6,731 lines.

**Features and states**

- Questions from the gateway and async questions share one panel. A new gateway question takes focus. An async question stays collapsed while the user types.
- A question set has pages, options with number keys 1 to 9, arrow navigation, free text, secret fields with a store entry and allowed hosts, resource upload and preview, link and desktop actions.
- States: submitting, error, skipped, expired, answered elsewhere, summary after the answer. Async drafts persist under `questions:v1:`.
- Goal mode, goal card, progress card and the task slot above the composer.
- Device permission card: not determined, denied, restart required, stale grant, disabled in OpenClaw. When ready it sends a retry message. Without a local native device it tells the user to open the app.
- Browser sign-in card: open the view, submit username and password, cancel.
- Publication confirmations: pending ones first, 3 shown until expanded. Tool grants: list, revoke, make permanent after a confirmation.
- Pull requests: rows, checks, CI details, dismissed rows (local storage `openclaw.chat.dismissedPullRequests`), publish and status errors.
- CI automation: auto-fix, auto-merge, auto-archive. States: scheduler off, session required, read required, admin required, load failed, save failed.

**Approvals outside this scope.** `components/exec-approval-card-solid.tsx` draws the command approval card and `pages/chat/chat-footer-session-notices.tsx` places it. `pages/chat/session-approval-projection.ts` projects its state. The decision goes to `approval.resolve` through `app/exec-approval.ts`. `shell.md` in this folder lists that card file for porting; the chat page only needs an outlet for it.

**Permissions.** CI reads need `operator.read` and changes need `operator.admin`. Publication options need `operator.read`, publishing needs `operator.sessions.write`, and personal publishing also needs write access.

**Events.** `plugin.browser.login_requested`, `plugin.browser.login_view_changed`, `plugin.browser.login_ended`, `cron`, `sessions.changed`, `config.changed`. Upstream: `question.requested`, `question.resolved`, and the approval events in `app/exec-approval.ts`.

**Upstream methods.** `question.list`, `question.get`, `question.resolve` (`app/question-prompt*.ts`), `sessions.github.options`, `sessions.github.status`, `sessions.github.publish` (`lib/sessions/github-publication-owner.ts`).

**Interface.** `QuestionPanelProps`, `QuestionPanelViewModel` (`chat-question-types.ts`), `AsyncQuestionPresentation` (`chat-async-question.types.ts`).

**Rewrite notes.** The sign-in form reads the password from the field at submit and resets the form at once. Never keep it in a signal, a form model or a log. Keep the same rule for secret answers.

**UI needs.** Paged form with radio, checkbox, text, password and file fields; action card; status list with checks; confirmation dialog.

#### C08 gateway literals (scan)

| Method                                 | Used in                          | Parameter type source                                                      |
| -------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- |
| `browser.request`                      | `chat-browser-sign-in.tsx`       | extensions/browser/src/browser-gateway-contract.ts                         |
| `controlUi.sessionPullRequests.checks` | `chat-ci-details.tsx`            | src/gateway/control-ui-contract.ts                                         |
| `cron.add`                             | `chat-ci-automation-control.tsx` | `CronAddParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts`    |
| `cron.list`                            | `chat-ci-automation-control.tsx` | `CronListParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts`   |
| `cron.status`                          | `chat-ci-automation-control.tsx` | `CronStatusParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts` |
| `cron.update`                          | `chat-ci-automation-control.tsx` | `CronUpdateParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts` |
| `mcp.app.formResource`                 | `chat-question-resource.tsx`     | src/gateway/server-methods/mcp-app.ts (no named ParamsSchema; core method, `operator.write`)              |

#### C08 i18n

Prefixes (use count): `chat.pullRequests` 106, `chat.questions` 38, `chat.asyncQuestions` 20, `chat.composer` 18, `chat.goals` 17, `chat.permissions` 10, `chat.sessionSharing` 6, `common.loading` 5, `plugin.browser` 3, `githubPublication.statusUnavailable` 2, `chat.externalImage` 2.

Catalogs: `en-browser`, `en-chat-ci`, `en-chat-composer`, `en-chat-details`, `en-chat-goals`, `en-chat-goals-optional`, `en-chat-permissions`, `en-chat-question-panel`, `en-chat-questions`, `en-chat-session`, `en-chat-session-sharing`, `en-github`.

#### C08 dependencies found in source imports

- C01 transcript: `chat-import-boundary.tsx`, `chat-lazy-boundary.tsx`, `chat-thread-interactions.ts`
- C04 tools: `chat-action-card.tsx`
- C05 composer-menus: `chat-attachment-admission.ts`, `chat-attachment-draft.ts`
- C06 composer: `chat-composer-dom.ts`, `chat-composer-state.ts`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x16, `components/session-git-diff.tsx` x4, `components/solid/menu.tsx` x3, `components/solid/lazy-view-error.tsx` x2, `components/solid/checkbox.tsx`, `components/solid/switch.tsx`, `components/solid/stroke-icon.tsx`, `components/solid/icon-button.tsx`, `components/modal-dialog.tsx`, `components/solid/dialog-header.tsx`, `components/session-progress-card-solid.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/panel-loading-skeleton.tsx`, `components/solid/kbd.tsx`, `components/solid/radio.tsx`, `components/solid/markdown-html.tsx`, `components/solid/session-link.tsx`, `components/mcp-app-view.tsx`.

Neutral modules outside this scope, import unchanged: `lib/format-error.ts`, `lib/toast.ts`, `lib/session-pull-request-presentation.ts`, `lib/composer-input.ts`, `components/tooltip.ts`, `i18n/index.ts`, `components/panel-toggle-contract.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/reactive/listener.ts`, `components/github-link-target.ts`, `lib/chat/composer-draft-store.ts`, `lib/chat/outbox-store-draft-state.ts`, `@/src/shared/chat-message-content.ts`, `lib/chat/heartbeat-display.ts`, `lib/chat/message-extract.ts`, `pages/chat/chat-thread-run-identity.ts`, `pages/chat/stream-causal-boundary.ts`, `pages/chat/terminal-message-identity.ts`, `lib/chat/browser-tab-preview.ts`, `lib/gateway-availability.ts`, `lib/page-request.ts`, `lib/sessions/session-key.ts`, `lib/cron/inventory-connection.ts`, `lib/gateway-methods.ts`, `lib/session-pr-automation.ts`, `lib/format-duration.ts`, `lib/open-external-url.ts`, `pages/chat/input-history.ts`, `pages/chat/pasted-text-card.ts`, `@/src/shared/session-goal-display.ts`, `pages/chat/chat-run-working.ts`, `app-session-path-builder.ts`, `lib/identity-avatar.ts`, `lib/sessions/github-publication-owner.ts`, `lib/native-overlay-occlusion.ts`, `lib/clipboard.ts`, `local-storage.ts`, `app/stale-chunk-reload.ts`, `app/panel-availability.ts`, `components/solid/radio-navigation.ts`, `lib/external-link.ts`, `lib/format.ts`, `lib/programmatic-focus.ts`, `@/packages/gateway-protocol/src/question-media.ts`, `app/gateway-presentation-scope.ts`, `lib/bytes-base64.ts`, `lib/uploads.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/reactive/context.ts`, `lib/solid-bridge.ts`, `lib/reactive/presentation.ts`, `lib/reactive/application.ts`, `lib/solid/presentation.ts`, `lib/reactive/projection.ts`, `pages/chat/chat-goals.ts`, `components/solid/text-overflow.ts`, `pages/chat/chat-send-presentation.ts`, `lib/reactive/platform.ts`, `components/solid/scroll-state.ts`, `lib/reactive/visible-clock.ts`, `pages/chat/chat-progress-card-runtime.ts`, `lib/reactive/parked-projection.ts`, `lib/reactive/application-native.ts`, `components/overlay-anchor.ts`, `components/overlay-lifecycle.ts`, `lib/reactive/pending-focus.ts`.

#### C08 file ownership

**C08a** target `ui-angular/src/app/chat/questions-approvals/questions/`, 28 files, 4452 lines

- N (6): `chat-async-question-content.ts` 95, `chat-async-question-draft.ts` 159, `chat-async-question.types.ts` 37, `chat-question-answer-controls.ts` 36, `chat-question-types.ts` 55, `chat-session-tool-grants-data.ts` 36
- N* (1): `chat-async-question.ts`^ 603
- S (2): `chat-composer-questions.ts` 195, `chat-question-card.ts` 67
- V (18): `chat-async-question-summary.tsx` 136, `chat-browser-sign-in.tsx` 273, `chat-composer-goal-mode-view.tsx` 38, `chat-composer-goal-mode.tsx` 209, `chat-composer-goal.tsx` 350, `chat-composer-progress-card.tsx` 40, `chat-composer-question.tsx` 87, `chat-composer-task-card.tsx` 196, `chat-composer-task-slot.tsx` 32, `chat-invite-access.tsx` 78, `chat-permission-card.tsx` 168, `chat-question-answer-controls.tsx` 286, `chat-question-card-view.tsx` 51, `chat-question-message.tsx` 28, `chat-question-panel.tsx` 640, `chat-question-resource.tsx` 367, `chat-question-summary.tsx` 55, `chat-session-tool-grants.tsx` 85
- A (1): `chat-session-tool-grants.css` 50

**C08b** target `ui-angular/src/app/chat/questions-approvals/delivery/`, 20 files, 5114 lines

- N (3): `chat-ci-gateway-updates.ts` 81, `chat-pull-request-rows.ts`^ 32, `chat-pull-requests.ts`^ 119
- S (2): `chat-ci-disclosure.ts` 57, `chat-pull-request-copy.ts` 89
- V (14): `chat-ci-automation-control.tsx` 526, `chat-ci-automation.tsx` 205, `chat-ci-details.tsx` 563, `chat-ci-panels.tsx` 36, `chat-github-publication-menu.tsx` 144, `chat-github-publication-mobile.tsx` 158, `chat-github-publication.tsx` 647, `chat-publication-confirmations.tsx` 64, `chat-pull-request-actions.tsx` 468, `chat-pull-request-checks.tsx` 100, `chat-pull-request-mobile.tsx` 398, `chat-pull-request-shared.tsx` 125, `chat-pull-requests-content.tsx` 447, `chat-pull-requests.tsx` 101
- A (1): `chat-pull-request-presenters.css` 754

#### C08 tests that describe behaviour

In scope (26): `chat-async-question-draft.test.ts`, `chat-async-question-live-region.browser.test.tsx`, `chat-async-question-summary.test.ts`, `chat-async-question.test.tsx`, `chat-browser-sign-in.test.tsx`, `chat-ci-automation-control.test.ts`, `chat-ci-automation.test.tsx`, `chat-ci-details.test.ts`, `chat-github-publication-mobile.test.ts`, `chat-github-publication-readiness.test.tsx`, `chat-github-publication.test.ts`, `chat-github-references.test.tsx`, `chat-permission-card.test.tsx`, `chat-pull-request-copy.test.tsx`, `chat-pull-requests-loading.test.ts`, `chat-pull-requests.browser.test.tsx`, `chat-pull-requests.publication-discovery.test.ts`, `chat-pull-requests.test-support.ts`, `chat-pull-requests.test.ts`, `chat-question-autotype.test.ts`, `chat-question-card-loading.test.ts`, `chat-question-card.test-support.ts`, `chat-question-card.test.tsx`, `chat-question-keyboard-values.test.ts`, `chat-question-layout.browser.test.ts`, `chat-question-resource.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (13): `chat-composer-goal.test.tsx`, `chat-composer-overflow.browser.test.tsx`, `chat-input-scroll-ownership.test.ts`, `chat-pane-history.test.ts`, `chat-pane-identity.test.ts`, `chat-pane-transcript-mount.test.tsx`, `chat-question-actions.test.ts`, `chat-shared-publication.test.ts`, `chat-thread.question.test.ts`, `chat-view.async-questions.test.ts`, `chat-view.comment-pins.test.ts`, `chat-view.plugin-identity.test.tsx`, `chat-view.plugin-questions.test.ts`.

### C09 Side panel

Difficulty: XL. 75 source files, 19,555 lines; 36 test files in scope, 10,309 lines.

**Features and states**

- Region: side or bottom dock, resize, expand, tab reorder, new-tab launcher and a phone launcher. Hidden panels stay mounted but inert.
- Panel slots: browser, link reader, companion, context, conversation, dashboard, desktop, detail, discussion, portal, processes, subagents, terminal, workspace, and plugin panels. Panel states: loading skeleton, empty, unavailable.
- Files: directory tree loaded on demand, search with a 160 ms delay, filters (all, changed, read, artifacts), preview and pinned tabs, breadcrumb, reveal, download. Errors: outside the session boundary, too large, unsupported.
- Viewers: MCP app, tool output, markdown, canvas, image, attachment, file, session diff, plus loading and unavailable (with a permission reason).
- File editor: conflict on save offers overwrite or reload. Unsaved drafts block a reload and can be reviewed.
- Session diff: scopes all, uncommitted and commit; auto, split and unified layouts; wrap; word diff; file tree; search; gap expansion; sync command; open in editor. While the result is `computing` and visible, it polls every 500 ms.
- Discussion: open or create, then an external embed.

**Permissions**

- File edit needs `sessions.files.set` advertised, admin access, a text hash and uniform line endings.
- Diff and file reads need self-read access and the method advertised.
- `session.discussion.info` needs `operator.read` and `session.discussion.open` needs `operator.write`.

**Methods through shared modules.** `sessions.files.list`, `sessions.files.get`, `sessions.files.stat`, `sessions.files.set` in `lib/sessions/session-scoped-operations.ts`; `sessions.files.reveal`; `session.discussion.info`, `session.discussion.open`; `chat.message.get`. Parameter types: `schema/sessions-files.ts` and `schema/session-discussion.ts` in `packages/gateway-protocol/src`.

**Interface.** `RegionProps`, `RegionMethods`, `SidebarPanelDefinition`, `SidebarRegionCallbacks` (`chat-sidebar-region-types.ts`); `SidebarContent`, `SidebarSelection`, `SessionDiffProps` (`chat-sidebar-content-types.ts`); `SessionWorkspaceState`, `SessionWorkspaceHost` (`chat-session-workspace-types.ts`); layout in `pages/chat/sidebar-layout-types.ts`.

**Rewrite notes.** `chat-file-drafts.ts` blocks 8 files only because of the recovery dialog import. Inject the dialog opener and they become neutral. Never move a panel in the DOM while it holds a frame, because a move reloads it. An embed on the app's own origin is refused; keep that check.

**UI needs.** Resizable split region, reorderable closable tabs, tree with lazy nodes, code editor, side-by-side diff, search field, unsaved-changes dialog.

#### C09 gateway literals (scan)

| Method               | Used in                                     | Parameter type source                                                                      |
| -------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `artifacts.list`     | `chat-session-workspace-state.ts`           | `ArtifactsListParamsSchema` in `packages/gateway-protocol/src/schema/artifacts.ts`         |
| `sessions.diff`      | `chat-session-workspace-diff.ts`            | `SessionsDiffParamsSchema` in `packages/gateway-protocol/src/schema/sessions.ts`           |
| `sessions.files.get` | `chat-session-workspace-diff.ts`            | `SessionsFilesGetParamsSchema` in `packages/gateway-protocol/src/schema/sessions-files.ts` |
| `sessions.files.set` | `chat-session-workspace-content.runtime.ts` | `SessionsFilesSetParamsSchema` in `packages/gateway-protocol/src/schema/sessions-files.ts` |

#### C09 i18n

Prefixes (use count): `chat.sessionDiff` 103, `chat.detailPanel` 79, `chat.workspaceFiles` 66, `chat.sidePanel` 25, `chat.attachments` 9, `chat.imageLightbox` 7, `chat.sessionDiscussion` 6, `common.retry` 5, `common.loading` 4, `common.copied` 4, `chat.codeBlock` 4, `common.save` 3, `common.copyFailed` 3, `browser.closeTab` 2, `common.saving` 2, `common.search` 2, `openclaw.control` 2, `chat.sessionHeader` 2.

Catalogs: `en-chat-composer`, `en-chat-media`, `en-chat-outputs`, `en-chat-session`, `en-chat-session-optional`, `en-chat-tool-labels`, `en-code-blocks`, `en-file-preview`.

#### C09 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`, `chat-transcript-attachments.ts`
- C02 messages: `chat-message-media.ts`, `chat-response-bytes.ts`
- C03 media: `chat-attachment-card-solid.tsx`, `chat-attachment-download.ts`, `chat-attachment-file-icon-solid.tsx`, `chat-attachment-file-icon.ts`, `chat-attachment-href.ts`, `chat-attachment-text-reader.ts`, `chat-audio-player.tsx`, `chat-file-copy.ts`, `chat-file-download-button.tsx`, `chat-file-link-availability.ts`, `chat-file-scroll.ts`, `chat-html-preview-view.tsx`, `chat-html-preview.ts`, `chat-image-lightbox.ts`, `chat-image-presentation.ts`, `chat-message-attachment-availability.ts`, `chat-message-attachment-source.ts`, `chat-message-attachments-solid.tsx`, `chat-message-image-action.tsx`, `chat-message-image-loading.ts`, `chat-pdf-preview.tsx`, `chat-text-attachment.tsx`, `chat-video-player.tsx`
- C04 tools: `chat-diff-render.solid.tsx`, `chat-diff-stat.solid.tsx`, `chat-mcp-app-tab.tsx`, `chat-tool-output-view.tsx`, `loader-canvas-frame.tsx`
- C05 composer-menus: `chat-attachments.ts`
- C11 header: `chat-header-panel-actions.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x28, `components/solid/menu.tsx` x10, `components/solid/panel-loading-skeleton.tsx` x7, `components/solid/panel-empty-state.tsx` x7, `components/solid/stroke-icon.tsx` x4, `components/solid/copy-button.tsx` x4, `components/solid/inline-alert.tsx` x3, `components/panel-tab-strip-solid.tsx` x2, `components/mcp-app-catalog.tsx` x2, `components/mcp-app-icon.tsx`, `components/solid/middle-truncated.tsx`, `components/solid/plugin-svg-icon.tsx`, `components/solid/lazy-view-error.tsx`, `components/solid/mcp-app-panel.tsx`, `components/solid/identity-avatar.tsx`, `components/solid/kbd.tsx`, `components/solid/icon-button.tsx`, `components/solid/header-search.tsx`.

Neutral modules outside this scope, import unchanged: `lib/format-error.ts`, `i18n/index.ts`, `components/tooltip.ts`, `pages/chat/sidebar-layout.ts`, `lib/reactive/listener.ts`, `lib/toast.ts`, `lib/editor-links.ts`, `app/native-editor-locality.runtime.ts`, `app/stale-chunk-reload.ts`, `lib/sessions/workspace.ts`, `lib/ime.ts`, `lib/media-file-extension.ts`, `components/panel-hosted-tabs.ts`, `@/src/shared/search-case.ts`, `api/gateway-connect-errors.ts`, `lib/asset-preview.ts`, `lib/format.ts`, `app/settings-contract.ts`, `app/native-gateways.runtime.ts`, `api/artifact-download-url.ts`, `@/src/shared/markdown-code.ts`, `app/operator-access.ts`, `lib/blob-data-url.ts`, `lib/gateway-methods.ts`, `lib/path-display.ts`, `lib/session-display.ts`, `lib/sessions/session-key.ts`, `local-storage.ts`, `lib/clipboard.ts`, `lib/layout-frame.ts`, `lib/chat/session-diff-split.ts`, `app/document-reload-guard.ts`, `app/browser-http.ts`, `lib/uploads.ts`, `components/mcp-app-unmount.ts`, `pages/chat/link-favicon-cache.ts`, `@/src/shared/browser-image-mime-types.ts`, `api/artifact-download.ts`, `api/session-file-download.ts`, `lib/bytes-base64.ts`, `components/file-kind.ts`, `lib/sessions/navigation.ts`, `app/settings.ts`, `@/src/shared/listeners.ts`, `@/src/gateway/managed-outgoing-artifact-id.ts`, `@/packages/gateway-protocol/src/artifact-download.ts`, `components/markdown-file-links.ts`, `components/markdown-session-links.ts`, `lib/chat/canvas-embed-policy.ts`, `lib/chat/loader-frame.ts`, `lib/navigation-click.ts`, `lib/text-direction.ts`, `lib/image-clipboard.ts`, `pages/new-session/path.ts`, `lib/presentation.ts`, `app/native-window-drag.ts`, `components/panel-toggle-contract.ts`, `components/overlay-registry.ts`, `lib/download.ts`, `components/code-language.ts`, `components/copy-button-state.ts`, `lib/chat/session-diff-gaps.ts`, `lib/chat/session-diff.ts`, `lib/widget-theme.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `components/solid/text-overflow.ts`, `lib/solid-bridge.ts`, `lib/reactive/element-ref.ts`, `lib/solid/presentation.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/scroll-state.ts`, `lib/reactive/projection.ts`, `lib/solid-native-listener.ts`, `lib/tabs.ts`, `lib/reactive/observers.ts`, `lib/reactive/live-value.ts`, `components/markdown-dom-ref.ts`, `components/markdown.ts`, `pages/chat/solid-render-lifecycle.ts`, `pages/chat/chat-state-route.ts`, `components/resizable-divider.ts`, `lib/reactive/context.ts`, `lib/reactive/pending-focus.ts`, `components/confirm-dialog.ts`, `components/markdown-code-blocks.ts`, `components/markdown-element-refs-solid.ts`, `lib/chat/canvas-frame-presentation.ts`, `lib/reactive/timers.ts`, `pages/chat/chat-pane-embedded-panels.ts`, `lib/reactive/platform.ts`, `components/promise-modal-host.ts`, `components/overlay-anchor.ts`, `lib/reactive/visible-poll.ts`.

#### C09 file ownership

**C09a** target `ui-angular/src/app/chat/side-panel/region/`, 14 files, 2795 lines

- N (5): `chat-sidebar-content-types.ts`^ 360, `chat-sidebar-panel-host.ts` 6, `chat-sidebar-region-geometry.ts`^ 66, `chat-sidebar-region-types.ts`^ 121, `chat-sidebar-view-types.ts`^ 107
- V (7): `chat-panel-icon.tsx` 43, `chat-panel-launcher-mobile.tsx` 104, `chat-session-panel.tsx` 131, `chat-sidebar-desktop-frame-controls.tsx` 193, `chat-sidebar-region-divider.tsx` 94, `chat-sidebar-region-header.tsx` 684, `chat-sidebar-region.runtime.tsx` 683
- A (2): `chat-panel-launcher-mobile.css` 89, `chat-session-panels.css` 114

**C09b** target `ui-angular/src/app/chat/side-panel/files/`, 27 files, 7640 lines

- N (5): `chat-outputs-data.ts`^ 43, `chat-session-workspace-catalog.ts`^ 300, `chat-session-workspace-file-content.ts` 24, `chat-session-workspace-model.ts`^ 55, `chat-session-workspace-types.ts`^ 80
- T (9): `chat-session-workspace-content.runtime.ts` 686, `chat-session-workspace-diff.ts` 158, `chat-session-workspace-panel.ts` 173, `chat-session-workspace-preview.runtime.ts` 118, `chat-session-workspace-preview.ts` 257, `chat-session-workspace-reader.ts` 184, `chat-session-workspace-session-files.ts` 65, `chat-session-workspace-state.ts` 552, `chat-session-workspace.ts` 489
- S (1): `chat-session-workspace-read.ts` 32
- V (9): `chat-files-panel.tsx` 476, `chat-outputs.tsx` 315, `chat-session-workspace-attachments.tsx` 377, `chat-session-workspace-breadcrumb.tsx` 217, `chat-session-workspace-desktop.tsx` 636, `chat-session-workspace-menus.tsx` 132, `chat-session-workspace-mobile-adapter.tsx` 698, `chat-session-workspace-rail-solid.tsx` 21, `chat-session-workspace-row.tsx` 683
- A (3): `chat-outputs.css` 148, `chat-session-workspace-desktop.css` 402, `chat-session-workspace-mobile.css` 319

**C09c** target `ui-angular/src/app/chat/side-panel/viewers/`, 20 files, 5479 lines

- N (2): `file-editor-view.ts` 260, `file-line-separator.ts` 4
- S (4): `chat-detail-file-presentation.ts` 568, `chat-detail-panel-operation-lifetime.ts` 90, `chat-file-drafts.ts` 131, `chat-file-session-attachment.ts` 264
- V (13): `chat-detail-panel.tsx` 727, `chat-detail-slot-view.tsx` 213, `chat-file-session-menu.tsx` 49, `chat-sidebar-attachment.tsx` 415, `chat-sidebar-content.tsx` 665, `chat-sidebar-editor-menu.tsx` 46, `chat-sidebar-file-chrome.tsx` 477, `chat-sidebar-file-mobile.tsx` 379, `chat-sidebar-file-view.tsx` 350, `chat-sidebar-image-view.tsx` 349, `file-disclosure.tsx` 140, `file-draft-recovery-dialog-loading.tsx` 25, `file-draft-recovery-dialog-view.tsx` 154
- A (1): `chat-sidebar-file-mobile.css` 173

**C09d** target `ui-angular/src/app/chat/side-panel/diff/`, 14 files, 3641 lines

- N (3): `session-diff-preferences.ts` 51, `session-diff-presentation.ts`^ 100, `session-diff-types.ts`^ 19
- V (11): `session-diff-chrome.tsx` 401, `session-diff-copy.tsx` 69, `session-diff-file-view.tsx` 384, `session-diff-icons.tsx` 82, `session-diff-menus.tsx` 700, `session-diff-panel.tsx` 694, `session-diff-render.tsx` 138, `session-diff-result-view.tsx` 375, `session-diff-sync-mobile.tsx` 116, `session-diff-tree.tsx` 196, `session-discussion-panel.tsx` 316

#### C09 tests that describe behaviour

In scope (36): `chat-detail-slot-view.test.tsx`, `chat-file-drafts.browser.test.ts`, `chat-file-session-attachment-lifetime.test.tsx`, `chat-file-session-attachment.test.tsx`, `chat-file-view-request.browser.test.tsx`, `chat-files-panel-inputs.test.ts`, `chat-files-panel.test.ts`, `chat-outputs.test.tsx`, `chat-session-workspace-artifacts.test.ts`, `chat-session-workspace-attachments.test.tsx`, `chat-session-workspace-default.test.tsx`, `chat-session-workspace-host.test-support.ts`, `chat-session-workspace-loading.test.ts`, `chat-session-workspace-rail.browser.test.tsx`, `chat-session-workspace-rail.test-support.ts`, `chat-session-workspace-reference.test.ts`, `chat-session-workspace-session-files.test.ts`, `chat-session-workspace.test-support.ts`, `chat-sidebar-editor-menu.test.tsx`, `chat-sidebar-file-view.browser.test.ts`, `chat-sidebar-mcp-app.test.ts`, `chat-sidebar-region-hosted-tabs.test.ts`, `chat-sidebar-region.test.ts`, `chat-sidebar-rtl.browser.test.ts`, `chat-sidebar-scroll.browser.test.ts`, `chat-sidebar-workspace-audio.test.ts`, `chat-sidebar.test-support.ts`, `chat-sidebar.test.ts`, `file-draft-recovery-dialog.test.ts`, `session-diff-panel.browser.test.ts`, `session-diff-panel.test-support.tsx`, `session-diff-panel.test.ts`, `session-diff-readiness.test.tsx`, `session-discussion-panel.open-flow.test.ts`, `session-discussion-panel.test-support.ts`, `session-discussion-panel.test.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (15): `chat-browser-panel-load.test.tsx`, `chat-details-outputs-binding.test.tsx`, `chat-dialog-preparation.test.tsx`, `chat-pane-attachment-catalog.test.ts`, `chat-pane-connection-lifecycle.test.ts`, `chat-pane-embedded-panels.test.ts`, `chat-pane-mcp-app.test.ts`, `chat-pane-retained-presentation.test.ts`, `chat-pane-session-panel-toggle.test.tsx`, `chat-pane-session-presentation.test.ts`, `chat-pane-sidebar-layout.test.tsx`, `chat-pane.session-discussion.test.tsx`, `chat-pane.test.ts`, `chat-review-file-actions.test.tsx`, `chat-state-resource-layout.test.ts`.

### C10 Details panel, subagents and processes

Difficulty: L. 63 source files, 13,646 lines; 19 test files in scope, 6,622 lines.

**Features and states**

- The details panel docks when the pane is at least `DETAILS_DOCK_MIN_WIDTH` wide. Otherwise it is a popover, or a page on a phone.
- Sections: people, goal, progress, environment, context, pull requests, automations, subagents, processes, outputs. A cached snapshot shows while data refreshes.
- Subagents: list with state, model and elapsed time; open a session; stop.
- Processes: rows, a note when the list is cut, output tail, stop with a stopping state. Error kinds: read, access, action.
- Activity pills above the composer for running work.
- Automations: list, pause and resume, link to the cron page. Workspace conflict message. Stop dialog for a worker session.

**Permissions**

- Process list: `operator.read`.
- Automation list: `operator.read`. Pause and resume: `operator.write`. This differs from the CI automation in C08, which needs admin.

**Events.** `sessions.processes.changed`; `sessions.changed` with the reasons delete, reset, sharing, profile identity and placement; `cron`. The process list also refreshes every 60 s while visible.

**Methods through shared modules.** `sessions.processes.stop` (`schema/session-processes.ts`), `sessions.goal.update`, `sessions.goal.clear` (`schema/sessions-goal.ts`).

**Interface.** `ChatDetailsProps` (`chat-details-types.ts`), the `ChatDetails` handle (`open`, `close`, `focusReturnedProcess`, `focusTrigger`), `ChatActivityPillsProps` (`chat-activity-pills-types.ts`).

**Rewrite notes.** Several views share one process observation per session. Port it as one service with a visibility-aware subscription count, not one request per view. C10a supplies the section wrapper that C10b and C10c need, so agree on its contract first.

**UI needs.** Dockable panel that becomes a popover or page, collapsible sections, list rows with state and menu, log output block, compact status pills.

#### C10 gateway literals (scan)

| Method                    | Used in                            | Parameter type source                                                                              |
| ------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| `cron.list`               | `session-automation-inventory.tsx` | `CronListParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts`                           |
| `cron.update`             | `session-automation-inventory.tsx` | `CronUpdateParamsSchema` in `packages/gateway-protocol/src/schema/cron.ts`                         |
| `sessions.processes.list` | `chat-processes-presentation.ts`   | `SessionsProcessesListParamsSchema` in `packages/gateway-protocol/src/schema/session-processes.ts` |

#### C10 i18n

Prefixes (use count): `chat.sessionDetails` 56, `chat.activityPills` 41, `chat.subagentsPanel` 37, `chat.processesPanel` 32, `chat.goals` 11, `common.retry` 10, `chat.sessionAutomation` 9, `chat.sessionHeader` 6, `common.running` 5, `common.loading` 5, `chat.workspaceConflict` 5, `sessionProgressCard.runtime` 3, `common.cancel` 3, `sessionProgressCard.widgetAccessDenied` 3, `common.queued` 3, `common.failed` 3, `chat.runControls` 3, `common.completed` 2.

Catalogs: `en-chat-details`, `en-chat-goals-optional`, `en-chat-session`, `en-chat-session-optional`, `en-cron`, `en-github`, `en-processes`, `en-session-machine-details`, `en-session-organization`, `en-session-progress`.

#### C10 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`
- C02 messages: `chat-author-avatar-view.tsx`, `chat-author-avatar.ts`
- C04 tools: `chat-subagent-activity-lazy.tsx`, `chat-subagent-avatar.tsx`, `chat-subagent-badge.tsx`, `chat-subagent-list-name.tsx`, `chat-subagent-model.tsx`
- C08 questions-approvals: `chat-composer-goal.tsx`, `chat-github-publication-mobile.tsx`, `chat-pull-request-mobile.tsx`, `chat-pull-requests.ts`, `chat-pull-requests.tsx`, `chat-session-tool-grants-data.ts`, `chat-session-tool-grants.tsx`
- C09 side-panel: `chat-outputs-data.ts`, `chat-outputs.tsx`, `chat-session-panel.tsx`, `chat-session-panels.css`
- C11 header: `chat-branch-actions.tsx`, `chat-pane-placement.tsx`, `chat-session-sharing-mobile.tsx`, `chat-session-sharing-options.tsx`, `chat-session-sharing-shared.tsx`, `chat-session-versions-mobile.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x27, `components/solid/panel-empty-state.tsx` x6, `components/solid/panel-loading-skeleton.tsx` x6, `components/elapsed-time.tsx` x5, `components/session-git-diff.tsx`, `components/session-progress-card-content.tsx`, `components/solid/popover.tsx`, `components/solid/viewer-facepile.tsx`, `components/session-progress-card-solid.tsx`, `components/solid/menu.tsx`, `components/solid/switch.tsx`, `components/solid/tooltip.tsx`, `components/solid/dialog-header.tsx`.

Neutral modules outside this scope, import unchanged: `lib/sessions/session-key.ts`, `lib/reactive/listener.ts`, `components/session-progress-card.ts`, `lib/format-error.ts`, `pages/chat/processes-panel-data.ts`, `pages/chat/chat-mobile-people.ts`, `app-route-paths.ts`, `lib/navigation-click.ts`, `lib/layout-frame.ts`, `lib/chat/sender-label.ts`, `lib/gateway-methods.ts`, `lib/session-display.ts`, `lib/session-run-state.ts`, `app/gateway-presentation-scope.ts`, `@/src/shared/fnv1a.ts`, `components/scroll-state-observer.ts`, `lib/open-external-url.ts`, `lib/idle-import.ts`, `components/details-section-motion.ts`, `components/person-activity-link.ts`, `pages/chat/session-cache.ts`, `lib/format-duration.ts`, `pages/chat/workspace-conflict.ts`, `lib/cron/human-owner.ts`, `lib/cron/inventory-connection.ts`, `lib/cron/inventory-source.ts`, `lib/cron/job-definition.ts`, `lib/cron/jobs.ts`, `lib/cron/state.ts`, `lib/gateway-connection-lifecycle.ts`, `lib/gateway-retry.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/reactive/element-ref.ts`, `components/solid/text-overflow.ts`, `pages/chat/chat-details-snapshot.ts`, `pages/chat/chat-spawned-subagent.ts`, `lib/reactive/context.ts`, `components/solid/scroll-state.ts`, `lib/reactive/scroll-state.ts`, `pages/chat/chat-progress-card-runtime.ts`, `lib/cron/session-automation-schedule-loader.ts`, `pages/chat/chat-subagent-wait.ts`, `lib/reactive/layout-measurement.ts`, `lib/reactive/platform.ts`, `lib/solid-bridge.ts`, `lib/reactive/observers.ts`, `pages/chat/chat-goals.ts`, `components/promise-modal-host.ts`, `lib/reactive/keyed-list-motion.ts`, `lib/reactive/application.ts`, `lib/reactive/pending-focus.ts`, `components/markdown.ts`, `lib/reactive/projection.ts`, `pages/chat/chat-pane-presentation.ts`, `components/confirm-dialog.ts`, `pages/chat/subagents-panel-data.ts`, `lib/cron/session-automation-schedule-non-cron.ts`.

#### C10 file ownership

**C10a** target `ui-angular/src/app/chat/details/shell/`, 22 files, 5091 lines

- N (2): `chat-details-geometry.ts` 185, `chat-details-types.ts`^ 124
- N* (1): `chat-details-desktop-loader.ts` 12
- T (1): `chat-details-people-data.ts` 58
- S (1): `chat-details-content-presence.ts` 44
- V (15): `chat-details-background.tsx` 414, `chat-details-desktop-body.tsx` 69, `chat-details-desktop-section.tsx` 216, `chat-details-goal.tsx` 314, `chat-details-loading.tsx` 20, `chat-details-mobile-content.tsx` 451, `chat-details-mobile-root.tsx` 334, `chat-details-observers.tsx` 178, `chat-details-people-list.tsx` 105, `chat-details-people.tsx` 198, `chat-details-progress.tsx` 334, `chat-details-session.tsx` 779, `chat-details.tsx` 800, `chat-mobile-people-grid.tsx` 47, `chat-mobile-people.tsx` 180
- A (2): `chat-details-people.css` 121, `chat-mobile-people-grid.css` 108

**C10b** target `ui-angular/src/app/chat/details/agents-processes/`, 21 files, 5032 lines

- S (3): `chat-details-processes-presentation.ts` 6, `chat-processes-presentation.ts` 115, `chat-subagents-presentation.ts` 78
- V (11): `chat-details-mobile-processes.tsx` 104, `chat-details-process-return.tsx` 37, `chat-details-process-row.tsx` 105, `chat-details-processes.tsx` 264, `chat-details-subagents.tsx` 203, `chat-processes-panel.tsx` 665, `chat-subagent-mobile-header.tsx` 129, `chat-subagents-mobile.tsx` 225, `chat-subagents-native.tsx` 46, `chat-subagents-panel-desktop.tsx` 490, `chat-subagents-panel.tsx` 686
- A (7): `chat-details-processes.css` 201, `chat-details-subagents.css` 233, `chat-processes-panel.css` 596, `chat-subagents-mobile.css` 296, `chat-subagents-panel-desktop.css` 351, `chat-subagents-panel.css` 197, `chat-subagents-working.css` 5

**C10c** target `ui-angular/src/app/chat/details/environment/`, 20 files, 3523 lines

- N (3): `chat-activity-pills-types.ts`^ 41, `chat-activity-pills-visibility.ts`^ 28, `session-automation-pauses.ts` 98
- T (1): `chat-details-environment-data.ts` 65
- V (11): `chat-activity-pills.tsx` 731, `chat-automation-mobile.tsx` 164, `chat-details-environment-body.tsx` 145, `chat-details-environment-mobile.tsx` 116, `chat-details-environment.tsx` 168, `chat-environment-content.tsx` 40, `chat-machine.tsx` 110, `chat-summary-automations.tsx` 448, `chat-workspace-conflict.tsx` 71, `session-automation-inventory.tsx` 523, `session-worker-stop-dialog.tsx` 133
- A (5): `chat-activity-pills-atlas.png`, `chat-activity-pills.css` 337, `chat-details-environment-desktop.css` 111, `chat-machine.css` 167, `session-worker-stop-dialog.css` 27

#### C10 tests that describe behaviour

In scope (19): `chat-activity-pills.test.tsx`, `chat-automation-mobile.test.tsx`, `chat-details-arrival.test.tsx`, `chat-details-desktop-body.browser.test.tsx`, `chat-details-desktop-section.browser.test.tsx`, `chat-details-geometry.test.ts`, `chat-details-goal.test.tsx`, `chat-details-mobile-content.test.tsx`, `chat-details-mobile-host.browser.test.tsx`, `chat-details-output-intent.test.tsx`, `chat-details-people.browser.test.tsx`, `chat-details-people.test.tsx`, `chat-details-session.test.ts`, `chat-details-subagents.test.tsx`, `chat-details.browser.test.ts`, `chat-processes-panel.test.ts`, `chat-subagents-panel.test.ts`, `chat-workspace-conflict.test.ts`, `session-worker-stop-dialog.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (4): `chat-dialog-preparation.test.tsx`, `chat-mobile-people.test.tsx`, `chat-pane-placement-stop.test.ts`, `session-snapshot-prewarm.test.ts`.

### C11 Pane header and sharing

Difficulty: L. 33 source files, 8,246 lines; 20 test files in scope, 5,631 lines.

**Features and states**

- Header: agent and session title, rename in place, incognito label, workspace and branch, parent session link, people present, owner, run stop, panel toggles.
- Session menu: view toggles (reasoning, tool calls, commentary, inline commands), versions, copy path or branch, reveal, continue in terminal, move to project, assign owner.
- Branch switcher with a disabled reason. Placement: current machine, move, stop, progress and errors.
- Sharing: shared, read only, suggest, draft. Members with read, suggest or send access. People search, copy link.
- Public access: confirmation, public link, QR code, indicator in the header.
- Each action can be disabled with its own reason. A phone layout exists for header, menu, versions and sharing.

**Permissions**

- Sharing changes need an admin or owner `sharingRole` and `operator.write`. Sharing reads need `operator.read`.
- Assign owner and placement need `operator.write`.

**Methods through callbacks.** `session.visibility.set`, `session.publicShare.set`, `session.members.*`, `session.suggestions.*`, `session.typing`, `sessions.dispatch`, `sessions.reclaim`, `sessions.branches.switch`. Parameter types: `schema/sessions-sharing.ts`, `schema/sessions-suggestions.ts`, `schema/session-placement.ts` in `packages/gateway-protocol/src`. `session.members.*` had no parameter schema that the scan could match by name; the handler is `src/gateway/server-methods/sessions-sharing.ts`.

**Interface.** `ChatPaneHeaderProps` (`chat-pane-header.types.ts`), `ChatSessionSharingProps` (sharing files). The header mounts the C10 details control through a slot.

**Rewrite notes.** `ChatPaneHeaderProps` takes its menu types from the custom element `openclaw-chat-header-session-menu`. Replace them with plain interfaces in `chat/contracts/`.

**UI needs.** Toolbar with overflow, in-place text edit, nested menu with toggles, people picker with role select, confirmation dialog, QR image.

#### C11 gateway literals (scan)

| Method                        | Used in                                | Parameter type source                                                                                       |
| ----------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `projects.moveSession`        | `move-to-project-dialog.tsx`           | `ProjectsMoveSessionParamsSchema` in `packages/gateway-protocol/src/schema/projects-session-move.ts`        |
| `projects.moveSessionOptions` | `move-to-project-dialog.tsx`           | `ProjectsMoveSessionOptionsParamsSchema` in `packages/gateway-protocol/src/schema/projects-session-move.ts` |
| `sessions.assignOwner`        | `chat-header-session-menu-content.tsx` | `SessionsAssignOwnerParamsSchema` in `packages/gateway-protocol/src/schema/sessions.ts`                     |

#### C11 i18n

Prefixes (use count): `chat.sessionSharing` 59, `chat.sessionHeader` 53, `chat.sidePanel` 19, `common.loading` 13, `chat.view` 6, `chat.pullRequests` 5, `chat.splitView` 5, `common.retry` 4, `chat.publicQr` 3, `chat.sessionDetails` 2, `common.back` 2, `pluginUi.dashboardTitle` 2, `sessionsView.placementFactMachine` 2, `agentChip.namedSettings` 2, `sessionsView.actionUnavailable` 2, `chat.details` 2, `sessionsView.incognitoDescriptionTooltip` 2, `sessionsView.incognitoLabel` 2.

Catalogs: `en-chat-move-to-project`, `en-chat-public-qr`, `en-chat-session`, `en-chat-session-optional`, `en-chat-session-sharing`, `en-session-machine`, `en-session-menu`, `en-session-people`.

#### C11 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`
- C04 tools: `chat-quick-action.tsx`
- C08 questions-approvals: `chat-github-publication-menu.tsx`, `chat-github-publication.tsx`, `chat-pull-request-presenters.css`, `chat-pull-request-shared.tsx`, `chat-session-tool-grants-data.ts`, `chat-session-tool-grants.tsx`
- C10 details: `chat-details.tsx`, `chat-machine.tsx`, `chat-mobile-people-grid.tsx`, `chat-mobile-people.tsx`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/icon.tsx` x18, `components/solid/menu.tsx` x9, `components/person-activity-link-solid.tsx` x5, `components/solid/lazy-view-error.tsx` x4, `components/solid/panel-loading-skeleton.tsx` x4, `components/solid/session-owner-chip.tsx` x4, `components/board/board-widget-capabilities.solid.tsx` x2, `components/board/board-widget-menu.tsx` x2, `components/solid/switch.tsx` x2, `components/solid/icon-button.tsx` x2, `components/solid/session-title-placeholder.tsx` x2, `components/solid/mobile-nav-toggle.tsx` x2, `components/solid/stroke-icon.tsx` x2, `components/solid/mobile-header-notice.tsx` x2, `components/solid/menu-heading.tsx`, `components/session-menu-view.tsx`, `components/session-color.tsx`, `components/solid/gateway-status.tsx`, `components/solid/identity-avatar.tsx`, `components/workspace-icon.tsx`, `components/solid/kbd.tsx`, `components/solid/session-presentation.tsx`, `components/elapsed-time.tsx`, `components/solid/qr-code.tsx`, `components/solid/header-search.tsx`, `components/solid/settings-ui.tsx`, `components/solid/panel-empty-state.tsx`, `components/solid/radio.tsx`, `components/solid/connect-command.tsx`, `components/modal-dialog.tsx`, `components/solid/dialog-header.tsx`, `components/solid/inline-alert.tsx`.

Neutral modules outside this scope, import unchanged: `lib/reactive/listener.ts`, `components/person-activity-link.ts`, `lib/format.ts`, `pages/chat/chat-pane-placement.ts`, `@/src/shared/search-case.ts`, `lib/format-error.ts`, `pages/chat/sidebar-layout.ts`, `components/session-menu-data.ts`, `components/session-placement-action.ts`, `@/src/shared/incognito-session-key.ts`, `components/tooltip.ts`, `@/packages/gateway-protocol/src/schema/sessions-sharing-constants.ts`, `lib/sessions/github-publication-owner.ts`, `components/board/board-widget-cell-options.ts`, `app-navigation.ts`, `app/native-editor-locality.runtime.ts`, `components/app-sidebar-session-parent.ts`, `components/menu-shortcut-activation.ts`, `components/session-menu-access.ts`, `components/session-menu-compact.ts`, `lib/session-method-access.ts`, `lib/sessions/grouping.ts`, `lib/sessions/session-key.ts`, `lib/sessions/session-menu-navigation.ts`, `pages/chat/chat-bubble-mode.ts`, `pages/chat/chat-pane-header-memo.ts`, `pages/chat/continue-in-terminal-command.ts`, `lib/ime.ts`, `lib/session-display.ts`, `app/native-window-drag.ts`, `components/gateway-status.ts`, `lib/chat/sender-label.ts`, `lib/connection-hints.ts`, `lib/keyboard-shortcut-contract.ts`, `pages/chat/chat-mobile-people.ts`, `app/stale-chunk-reload.ts`, `components/cloud-worker-stop.ts`, `lib/agents/display.ts`, `lib/public-share-qr.ts`, `components/solid/radio-navigation.ts`, `i18n/index.ts`, `lib/toast.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `components/solid/scroll-state.ts`, `lib/solid/presentation.ts`, `lib/reactive/element-ref.ts`, `components/session-menu-actions.ts`, `components/session-owner-menu.ts`, `pages/chat/chat-pane-native-session-actions.ts`, `pages/chat/chat-pane-session-menu-actions.ts`, `lib/reactive/pending-focus.ts`, `lib/reactive/parked-projection.ts`, `lib/solid-bridge.ts`, `lib/solid-native-listener.ts`, `lib/reactive/platform.ts`, `pages/chat/chat-pane-presentation.ts`, `lib/reactive/observers.ts`, `components/promise-modal-host.ts`, `components/select-picker.ts`.

#### C11 file ownership

**C11a** target `ui-angular/src/app/chat/header/menu/`, 22 files, 5627 lines

- N (2): `chat-pane-header.types.ts`^ 111, `native-session-menu.runtime.ts` 45
- S (1): `chat-header-session-menu.ts` 1
- V (16): `chat-branch-actions.tsx` 250, `chat-header-panel-actions.tsx` 399, `chat-header-panel-menu-content.tsx` 267, `chat-header-session-menu-content.tsx` 760, `chat-header-session-menu-mobile.tsx` 697, `chat-header-session-menu.tsx` 337, `chat-pane-header-identity.tsx` 382, `chat-pane-header.tsx` 526, `chat-pane-mobile-chrome.runtime.tsx` 100, `chat-pane-mobile-composition.tsx` 469, `chat-pane-mobile-header.tsx` 115, `chat-pane-placement.tsx` 365, `chat-session-versions-mobile.tsx` 175, `chat-thread-menu.tsx` 74, `continue-in-terminal-dialog.tsx` 35, `move-to-project-dialog.tsx` 210
- A (3): `chat-pane-mobile-composition.css` 53, `chat-pane-mobile-header.css` 147, `chat-session-versions-mobile.css` 109

**C11b** target `ui-angular/src/app/chat/header/sharing/`, 11 files, 2619 lines

- S (2): `chat-session-sharing-mobile-adapter.ts` 287, `chat-session-sharing-presentation.ts` 268
- V (9): `chat-session-public-qr.tsx` 63, `chat-session-sharing-content.tsx` 647, `chat-session-sharing-error.tsx` 35, `chat-session-sharing-menu.tsx` 385, `chat-session-sharing-mobile.tsx` 473, `chat-session-sharing-modes.tsx` 25, `chat-session-sharing-options.tsx` 48, `chat-session-sharing-shared.tsx` 133, `chat-session-sharing.solid.tsx` 255

#### C11 tests that describe behaviour

In scope (20): `chat-header-move-to-project.test.ts`, `chat-header-session-menu-loading.test.tsx`, `chat-header-session-menu-mobile.test.tsx`, `chat-header-session-menu.test.ts`, `chat-pane-header-agent.test.ts`, `chat-pane-header-details.test.tsx`, `chat-pane-header-identity.test.ts`, `chat-pane-header-workspace-icon.test.tsx`, `chat-pane-header-workspace.test.ts`, `chat-pane-header.browser.test.tsx`, `chat-pane-header.test-support.ts`, `chat-pane-header.test.tsx`, `chat-pane-mobile-composition.test.tsx`, `chat-pane-placement.test.ts`, `chat-pane-versions.test.ts`, `chat-session-public-qr.browser.test.tsx`, `chat-session-sharing-mobile.test.tsx`, `chat-session-sharing.test.tsx`, `chat-thread-menu.test.ts`, `continue-in-terminal-dialog.test.tsx`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (1): `chat-pane-placement-stop.test.ts`.

### C12 Voice

Difficulty: L. 40 source files, 7,911 lines; 36 test files in scope, 10,550 lines.

**Features and states**

- Voice states: idle, connecting, listening, thinking, error with detail. Start is offered only with an empty draft.
- Transports: WebRTC, provider WebSocket (Google Live), gateway relay. A managed room is reported as unsupported.
- Start order: play the chime, choose split transport or provider, open the microphone, then create the session. `talk.client.create` is tried first; the fallback is `talk.config` and `talk.session.create` with the gateway relay.
- Camera frames are sent only if the provider in the catalog has `supportsVideoFrames`. The camera can be switched.
- Transcript items arrive out of order and are placed by order number.
- Microphone choice. If the chosen microphone fails, it retries with the system default. The level meter respects reduced motion.
- Dictation status and audio recording. Recording needs `audioRecordingsEnabled`, uploads enabled and model support.
- A relay that does not acknowledge within 30 s ends with an error.

**Permissions.** Dictation requests `operator.talk` (`composer-direct-dictation.ts`). Saving the microphone choice requests `operator.sessions.write` (`composer-microphone-picker.ts`). Both files are upstream.

**Events.** `talk.event`, `talk.voice.change`, `chat`.

**Interface.** `RealtimeTalkSession` (`talk/session.ts`), `RealtimeTalkCallbacks`, `RealtimeTalkTransport` (`talk/shared.ts`), `ChatRealtimeView` (`chat-realtime.ts` upstream).

**Rewrite notes.** Nearly all of `talk/` can be imported unchanged. Only `talk/microphone-meter.ts` and `talk/split.ts` are blocked, by `observers.ts` and `projection.ts`. C12a is a thin Angular service around `RealtimeTalkSession` that turns callbacks into signals. Stop every media track on destroy, and keep the generation checks. Copy the three `.flac` chimes as assets.

**UI needs.** Voice button with state, level meter, device menu, camera preview, error notice.

#### C12 gateway literals (scan)

| Method                          | Used in                                         | Parameter type source                                                                            |
| ------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `agent.wait`                    | `talk/shared.ts`                                | `AgentWaitParamsSchema` in `packages/gateway-protocol/src/schema/agent.ts`                       |
| `chat.abort`                    | `talk/shared.ts`, `talk/split.ts`               | `ChatAbortParamsSchema` in `packages/gateway-protocol/src/schema/logs-chat.ts`                   |
| `talk.catalog`                  | `talk/gateway-relay.ts`, `talk/session.ts`      | `TalkCatalogParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                  |
| `talk.client.close`             | `talk/session.ts`                               | `TalkClientCloseParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`              |
| `talk.client.create`            | `talk/session.ts`                               | `TalkClientCreateParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`             |
| `talk.client.steer`             | `talk/shared.ts`                                | `TalkClientSteerParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`              |
| `talk.client.toolCall`          | `talk/shared.ts`                                | `TalkClientToolCallParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`           |
| `talk.client.transcript`        | `talk/session.ts`                               | `TalkClientTranscriptParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`         |
| `talk.config`                   | `talk/session.ts`                               | `TalkConfigParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                   |
| `talk.session.acknowledgeMark`  | `talk/gateway-relay.ts`                         | `TalkSessionAcknowledgeMarkParamsSchema` in `packages/gateway-protocol/src/schema/talk-marks.ts` |
| `talk.session.appendAudio`      | `talk/gateway-relay.ts`                         | `TalkSessionAppendAudioParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`       |
| `talk.session.cancelOutput`     | `talk/gateway-relay.ts`                         | `TalkSessionCancelOutputParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`      |
| `talk.session.close`            | `talk/gateway-relay.ts`, `talk/session.ts`      | `TalkSessionCloseParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`             |
| `talk.session.create`           | `talk/session.ts`                               | `TalkSessionCreateParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`            |
| `talk.session.steer`            | `talk/shared.ts`                                | `TalkSessionSteerParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`             |
| `talk.session.submitToolResult` | `talk/gateway-relay.ts`                         | `TalkSessionSubmitToolResultParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`  |
| `talk.speak`                    | `talk/chat-actions-runtime.ts`, `talk/split.ts` | `TalkSpeakParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                    |
| `talk.voice.complete`           | `talk/voice-selection.ts`                       | `TalkVoiceCompleteParamsSchema` in `packages/gateway-protocol/src/schema/talk-voice.ts`          |
| `tts.speak`                     | `talk/chat-actions-runtime.ts`, `talk/split.ts` | `TtsSpeakParamsSchema` in `packages/gateway-protocol/src/schema/channels.ts`                     |

#### C12 i18n

Prefixes (use count): `chat.composer` 51, `chat.voice` 11, `conversation.item` 8, `session.closed` 7, `session.ready` 6, `output.transcript` 3, `chat.commands` 2, `response.cancelled` 2, `response.output_text` 2, `response.audio_transcript` 2, `response.output_audio_transcript` 2, `response.function_call_arguments` 2.

Catalogs: `en-chat-composer`, `en-chat-session`, `en-chat-talk-relay`.

#### C12 dependencies found in source imports

- C01 transcript: `chat-lazy-boundary.tsx`, `chat-transcript-memo.ts`
- C05 composer-menus: `chat-attachment-admission.ts`, `chat-attachment-draft.ts`, `chat-attachments.ts`, `chat-composer-inline-slash.ts`
- C06 composer: `chat-composer-controls.tsx`, `chat-composer-dom.ts`, `chat-composer-state.ts`

Shared UI components used from outside this scope (all are Solid, need an Angular counterpart): `components/solid/inline-alert.tsx` x2, `components/solid/icon.tsx`, `components/solid/menu-heading.tsx`.

Neutral modules outside this scope, import unchanged: `lib/reactive/listener.ts`, `i18n/index.ts`, `lib/format-error.ts`, `app/stale-chunk-reload.ts`, `lib/bytes-base64.ts`, `app/settings.ts`, `pages/chat/chat-thread-items.ts`, `@/src/talk/describe-view-tool.ts`, `@/src/talk/voice-transcript.ts`, `lib/pcm-wav.ts`, `lib/toast.ts`, `lib/composer-input.ts`, `@/packages/gateway-protocol/src/index.ts`, `lib/reactive/document-root-attributes.ts`, `@/src/talk/talk-session-controller.ts`, `@/src/talk/agent-consult-tool.ts`, `@/src/talk/agent-run-control-shared.ts`, `pages/chat/chat-send-ack.ts`, `@/src/shared/deferred.ts`, `@/src/shared/weak-owner-map.ts`, `@/packages/gateway-protocol/src/talk-voice-limits.ts`, `@/src/talk/provider-types.ts`, `lib/response-body.ts`.

Non-view modules outside this scope that reach Solid and need a neutral replacement: `lib/reactive/i18n.ts`, `lib/reactive/platform.ts`, `lib/reactive/parked-projection.ts`, `lib/reactive/presentation.ts`, `lib/reactive/observers.ts`, `pages/chat/composer-dictation-session.ts`.

#### C12 file ownership

**C12a** target `ui-angular/src/app/chat/voice/session/`, 31 files, 6910 lines

- N (15): `talk/audio-input-budget.ts` 33, `talk/audio.ts` 332, `talk/camera-frames.ts` 84, `talk/chimes-gesture.ts` 17, `talk/chimes.ts` 112, `talk/conversation-state.ts` 39, `talk/conversation.ts` 380, `talk/gateway-relay-types.ts` 16, `talk/google-live-lifecycle.ts` 30, `talk/input.ts` 173, `talk/level.ts` 28, `talk/transcript-owner.ts` 313, `talk/video.ts` 67, `talk/voice-selection.ts` 191, `talk/webrtc-support.ts` 279
- N* (11): `talk/camera-owner.ts` 123, `talk/capture.ts` 182, `talk/chat-actions-runtime.ts`^ 415, `talk/gateway-relay.ts` 713, `talk/google-duplex.ts` 431, `talk/google-live-tools.ts` 181, `talk/google-live.ts` 510, `talk/session.ts`^ 713, `talk/shared.ts` 468, `talk/transport.runtime.ts` 32, `talk/webrtc.ts` 582
- T (2): `talk/microphone-meter.ts` 207, `talk/split.ts` 259
- A (3): `talk/chime_bye.flac`, `talk/chime_follow.flac`, `talk/chime_wake.flac`

**C12b** target `ui-angular/src/app/chat/voice/controls/`, 9 files, 1001 lines

- T (3): `chat-audio-recorder.ts` 135, `chat-composer-device-picker.ts` 54, `chat-composer-dictation-options.ts` 109
- S (1): `chat-realtime-controls.ts` 50
- V (5): `chat-composer-microphone-menu.tsx` 291, `chat-realtime-controls.tsx` 57, `chat-voice-activity.tsx` 191, `composer-dictation-status.tsx` 75, `direct-dictation-view.tsx` 39

#### C12 tests that describe behaviour

In scope (36): `chat-audio-recorder.test.ts`, `chat-realtime-controls.test.tsx`, `talk/audio.test.ts`, `talk/chimes.test.ts`, `talk/consult.test-support.ts`, `talk/consult.test.ts`, `talk/conversation.test.ts`, `talk/gateway-relay-lifecycle.test.ts`, `talk/gateway-relay.test-support.ts`, `talk/gateway-relay.test.ts`, `talk/google-duplex.test.ts`, `talk/google-live-control.test.ts`, `talk/google-live-timeout.test.ts`, `talk/google-live-transcripts.test.ts`, `talk/google-live-video.test.ts`, `talk/google-live.test-support.ts`, `talk/google-live.test.ts`, `talk/input.test-support.ts`, `talk/input.test.ts`, `talk/lifecycle.test.ts`, `talk/microphone-meter-canvas.test.tsx`, `talk/microphone-meter.test.ts`, `talk/ordering.test.ts`, `talk/session-runtime-loading.test.ts`, `talk/session.test-support.ts`, `talk/session.test.ts`, `talk/shared.browser-import.test.ts`, `talk/split.test.ts`, `talk/startup-input.test.ts`, `talk/transcript-queue.test.ts`, `talk/voice-selection.test.ts`, `talk/webrtc-control.test.ts`, `talk/webrtc-support.test.ts`, `talk/webrtc-video.test.ts`, `talk/webrtc.test-support.ts`, `talk/webrtc.test.ts`.

In the parent folder `ui/src/pages/chat/`, importing this unit directly (7): `chat-composer-microphone.test.ts`, `chat-composer.test.ts`, `chat-realtime-handoff.test.ts`, `chat-realtime.test.ts`, `chat-view.test.ts`, `composer-direct-dictation.test.tsx`, `composer-microphone-picker.test.ts`.

## What was not read

- **Test bodies.** No test file was read. Tests are listed by name and by import.
- **Most source bodies.** About 130,000 lines are in scope. About 60 files were read in full or in part. All other files were scanned for imports, gateway literals, i18n keys and size only.
- **CSS.** Neither the CSS in scope nor `ui/src/styles/chat/` was read.
- **End-to-end tests.** `ui/src/e2e/` has a large set of `chat-*.e2e.test.ts` files. Only their names were seen.
- **Upstream state.** `ui/src/pages/chat/*.ts` was read only where a component needed it.

Read in full or in large part: the `*-types.ts` and `*.types.ts` files, `chat-composer-state.ts`, `chat-permission-card.tsx`, `chat-publication-confirmations.tsx`, `chat-session-tool-grants.tsx`, `chat-attachment-admission.ts`, `chat-message-attachment-status.ts`, `chat-attachment-picker-policy.ts`, `chat-voice-activity.tsx`, `chat-session-sharing-shared.tsx`, `chat-file-drafts.ts`, `chat-browser-sign-in.tsx`.

Read in part: `chat-composer-view.tsx`, `chat-composer-frame.ts`, `chat-composer-controls.tsx`, `chat-thread-view.tsx`, `chat-thread-interactions.ts`, `chat-attachment-reads.ts`, `chat-message-attachment-availability.ts`, `chat-message-group-view.tsx`, `chat-message-bubble-view.tsx`, `chat-failed-reply.tsx`, `chat-camera-capture.tsx`, `chat-tool-card-row.solid.tsx`, `chat-tool-expanded.solid.tsx`, `chat-question-panel.tsx`, `chat-composer-questions.ts`, `chat-async-question.ts`, `chat-permission-picker-content.tsx`, `chat-model-picker-panel.tsx`, `chat-model-controls.tsx`, `chat-sidebar-region.runtime.tsx`, `chat-session-workspace.ts`, `chat-session-workspace-content.runtime.ts`, `session-diff-panel.tsx`, `session-discussion-panel.tsx`, `chat-session-sharing-content.tsx`, `chat-header-session-menu-content.tsx`, `chat-details.tsx`, `chat-ci-automation-control.tsx`, `talk/session.ts`, `talk/shared.ts`.

Before you port a file that is in neither list, read it and its tests in full. The behaviour text above is not a substitute.

## Known limits of the scan

- Gateway tables list string literals in scope. Methods called by an upstream module are in the unit text where they were found, and others can exist.
- A type was matched to a method by name, not by reading the handler. `browser.request`, `mcp.app.*` and `controlUi.*` point to a source file only.
- i18n prefixes come from string literals. Keys built at run time are missing.
- `skills.workshop.undo` is a plugin method (`extensions/skill-workshop/src/gateway-methods.ts`), so the core schema does not list it.

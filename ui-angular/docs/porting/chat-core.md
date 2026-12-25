# Chat core porting spec

Scope: the top-level files of `ui/src/pages/chat`. That is 398 source files with 89,930 lines, and 523 test and test-support files. `components/` (971 files) and `talk/` (65 files) are covered only where a core file calls them.

UI needs are described neutrally. No Carbon component is chosen here. That waits for the Carbon MCP.

## 1. Foundation decisions (settled, checked 2026-12-24)

These three points used to block U02 to U10. The foundation has settled them; `ui-angular/ARCHITECTURE.md` describes the result.

1. **Type graph.** `pnpm prepare:ui` emits declarations into `generated/repo`. Server imports are followed 3 levels deep; types beyond that become `any`. Check a type when it matters.
2. **Barrier replacement.** The esbuild plugin (`builders/repo-sources-plugin.mjs`) bundles the original `ui/src` files and swaps the modules listed in `scripts/substitutes.json`. Angular's `fileReplacements` is not used.
3. **Generated modules.** The protocol validators and `compiled/sender-identity.js` exist under `generated/repo`. `mediabunny` and `@noble/*` are in `ui-angular/package.json`.

Check any module with `pnpm check:imports --explain <module>`. A lazy `import()` that reaches a `.tsx` file blocks a module too; a type-only import does not.

## 2. How the source is built

- A pane owns one large mutable state object (`ChatPageHost`, `ChatState`). Other modules attach side state to it through WeakMaps, for example `chatHistoryRequests(state)` and `chatRunPresentation(state)`.
- Solid enters at a few places that turn this state into signals. Most files that depend on Solid only reach it through those places.
- Keep the state object and the plain functions. Wrap them in Angular signals at the edge. Do not redesign the state.

Every file has one of these classes:

| Class | Files | Lines |
| --- | ---: | ---: |
| import | 191 | 25,609 |
| import-R1 | 103 | 32,017 |
| import-R2 | 14 | 3,513 |
| port-copy | 30 | 13,076 |
| rewrite | 60 | 15,715 |

- **import**: no Solid in the static runtime imports. Use unchanged. Exception: `chat-pane-session-operations.ts` is blocked by a lazy import (`session-organizer-operations.runtime.ts` to `input-dialog.tsx`).
- **import-R1**: unchanged once the first replacements exist (section 3).
- **import-R2**: unchanged once the second replacements exist.
- **port-copy**: no direct Solid import, but it reaches Solid through more modules, mostly transcript and composer components. Move it with changed imports, or import it once those components are ported.
- **rewrite**: imports Solid directly. Some need only a few lines changed: `session-message-cache.ts`, `chat-viewer-presence.ts`, `input-history-request.ts`, `system-notice-kinds.ts`, `chat-field-projection.ts`.

The classes come from an import analysis, not from a build. Type-only and lazy imports can still reach Solid files.

## 3. Replacements

First set. Done in `scripts/substitutes.json`, except the two marked **open**, which belong to the shared-component owner (shell S12 and S06):

- `ui/src/lib/reactive/projection.ts`
- `ui/src/pages/chat/system-notice-kinds.ts`
- `ui/src/pages/chat/session-message-cache.ts`
- `ui/src/pages/chat/chat-field-projection.ts`
- `ui/src/pages/chat/components/private-composer-recovery-dialog.tsx`
- `ui/src/components/markdown-live-loader.ts` (**open**, S12)
- `ui/src/components/confirm-dialog-loading.tsx` (**open**, S06; replace its importer `components/confirm-dialog.ts` instead, which frees more modules)
- `ui/src/pages/chat/chat-inline-command-presentation.ts`
- `ui/src/pages/chat/chat-failed-reply-loader.ts`
- `ui/src/pages/chat/pending-session-create-lazy.ts`

Second set, owned by the unit or spec that holds the visible part:

- `ui/src/pages/chat/chat-avatar-view.tsx`
- `ui/src/pages/chat/components/file-draft-recovery-dialog-loading.tsx`
- `ui/src/lib/reactive/detached-root.ts`
- `ui/src/lib/reactive/element-ref.ts`
- `ui/src/lib/reactive/observers.ts`
- `ui/src/pages/chat/chat-browser-panel-load.ts`
- `ui/src/pages/chat/chat-details-output-icons.tsx`
- `ui/src/components/input-dialog.tsx`
- `ui/src/components/move-to-project-dialog.tsx`
- `ui/src/components/session-worker-stop-dialog.tsx`

`ui/src/lib/reactive/i18n.ts` works once `projection.ts` is replaced. New code should call `t` from `ui/src/i18n/index.ts` together with an Angular locale signal.

## 4. Rules for all units

- The Gateway owns shared state and authorization. The UI hides or explains; it never grants.
- Check connection, agent, session and generation before publishing an async result.
- Block only the first paint. Later loads keep the current content visible.
- UI and Gateway ship together. Use method advertisement only for config or plugin gates, not for versions.
- Register lazy English catalogs before the first `t` call: `en-chat-composer`, `en-chat-goals`, `en-chat-session`, `en-chat-session-optional`, `en-chat-notice-content`, `en-new-session-runtime`, `en-mcp`, `en-session-navigation`, `en-session-not-found`.
- Main i18n prefix: `chat.*`. Also used: `common.*`, `lazyView.*`, `newSession.*`, `mcpServers.*`, `sessionsView.*`, `connection.*`.
- Section 5 lists the Gateway scope of each method. The UI check can differ: it often asks for the narrower `operator.sessions.write` scope or for session membership. Reuse the check in the source file; do not derive a new one from the table.

## 5. Gateway methods

Schema files are in `packages/gateway-protocol/src/schema/`, found by type name. "Not located by name" means the name search missed; look in `sessions-sharing.ts`, `session-github-publication.ts` or `openclaw.ts`. The scope comes from `src/gateway/methods/core-descriptors.ts`; `dynamic` means the Gateway decides per request. The list of methods comes from method names written in these files, checked against the Gateway source. Calls made through `ui/src/lib/sessions/` are not all visible here: `sessions.messages.subscribe`, for example, goes through `subscribeMessages`.

| Method | Schema file | Gateway scope | Files that name it |
| --- | --- | --- | --- |
| `agents.list` | `agents-list-session-placement.ts` | `operator.read` | U03: chat-command-executor |
| `board.get` | `board.ts` | `operator.read` | U09: chat-pane-board |
| `board.update` | `board.ts` | `operator.write` | U09: chat-pane-board |
| `board.widget.appView` | `board.ts` | `operator.read` | U09: chat-pane-board |
| `board.widget.put` | `board.ts` | `operator.write` | U09: chat-pane-board |
| `chat.abort` | `logs-chat.ts` | `operator.write` | U03: chat-abort-request; U01: chat-session-action-access |
| `chat.history` | `logs-chat.ts` | `operator.read` | U03: chat-outbox-readiness, chat-pending-inputs.runtime; U08: chat-export; U09: subagents-panel-data; U06: session-prefetch-history; U02: chat-history-hydration, chat-history-request-params, chat-history-request, chat-history-retry, chat-history; U07: chat-pane-history |
| `chat.message.get` | `logs-chat.ts` | `operator.read` | U09: chat-pane-sidebar-layout |
| `chat.pendingInputs.dismiss` | `logs-chat.ts` | `operator.write` | U03: chat-pending-inputs.runtime; U08: chat-pane-session-controls |
| `chat.send` | `logs-chat.ts` | `operator.write` | U03: chat-command-executor, chat-commands, chat-send-request; U08: chat-pane-session-controls; U07: chat-pane-session-creation |
| `chat.startup` | `logs-chat.ts` | `operator.read` | U02: chat-history-hydration, chat-history-request-params, chat-history-request, chat-history-retry, chat-history-subscription, chat-history |
| `chat.steerNow` | `logs-chat.ts` | `operator.write` | U03: chat-pending-inputs.runtime, chat-send-actions; U08: chat-pane-session-controls |
| `config.get` | `config.ts` | `operator.read` | U03: chat-native-runtime-recovery |
| `environments.list` | `environments.ts` | `dynamic` | U08: chat-pane-header |
| `openclaw.setup.welcome.start` | no schema of that name; handler `src/gateway/server-methods/first-run-welcome.ts` | `operator.write` | U08: chat-welcome-start |
| `plugins.list` | `plugins.ts` | `operator.read` | U09: chat-tool-icon-controller |
| `session.discussion.info` | `session-discussion.ts` | `operator.read` | U09: chat-pane-discussion-panel, chat-pane-discussion |
| `session.discussion.open` | `session-discussion.ts` | `operator.write` | U09: chat-pane-discussion-panel, chat-pane-discussion |
| `session.members.add` | no schema of that name; handler in `src/gateway/server-methods/sessions-sharing.ts` | `operator.write` | U08: chat-pane-sharing-actions |
| `session.members.listEvidence` | `sessions-sharing.ts` | `operator.read` | U08: chat-pane-sharing-actions, chat-pane-sharing |
| `session.members.remove` | no schema of that name; handler in `src/gateway/server-methods/sessions-sharing.ts` | `operator.write` | U08: chat-pane-sharing-actions |
| `session.publicShare.set` | `sessions-sharing.ts` | `operator.write` | U08: chat-pane-sharing-actions, chat-pane-sharing-operations |
| `session.reactions.list` | `sessions-reactions.ts` | `operator.read` | U08: chat-pane-reactions |
| `session.reactions.set` | `sessions-reactions.ts` | `operator.write` | U08: chat-pane-reactions |
| `session.suggestions.add` | `sessions-suggestions.ts` | `operator.write` | U08: chat-pane-sharing |
| `session.suggestions.list` | `sessions-suggestions.ts` | `operator.read` | U08: chat-pane-sharing |
| `session.suggestions.resolve` | `sessions-suggestions.ts` | `operator.write` | U08: chat-pane-sharing |
| `session.typing` | `sessions-suggestions.ts` | `operator.write` | U08: chat-pane-sharing; U07: chat-pane-lifecycle, chat-pane-render |
| `session.visibility.set` | `sessions-sharing.ts` | `operator.write` | U08: chat-pane-sharing-actions |
| `sessions.abort` | `sessions.ts` | `operator.write` | U03: chat-abort-request; U01: chat-session-action-access |
| `sessions.branches.switch` | `sessions.ts` | `operator.admin` | U01: chat-session-action-access |
| `sessions.compact` | `sessions.ts` | `operator.admin` | U03: chat-command-executor; U01: chat-session-action-access |
| `sessions.create` | `sessions-create.ts` | `dynamic` | U09: chat-pane-panel-shortcuts; U07: chat-pane-run-recovery, chat-pane-session-creation |
| `sessions.describe` | `sessions.ts` | `operator.read` | U03: chat-outbox-drain; U09: subagents-panel-data |
| `sessions.dispatch` | `session-placement.ts` | `dynamic` | U08: chat-pane-placement |
| `sessions.files.list` | `sessions-files.ts` | `operator.read` | U07: chat-pane-render |
| `sessions.files.reveal` | `sessions-files.ts` | `operator.admin` | U08: chat-pane-header, chat-pane-session-menu-actions |
| `sessions.fork` | `sessions.ts` | `operator.write` | U01: chat-session-action-access |
| `sessions.github.options` | types in `session-github-publication.ts` | `operator.read` | U08: chat-pane-publication |
| `sessions.github.publish` | types in `session-github-publication.ts` | `operator.sessions.write` | U08: chat-pane-publication |
| `sessions.goal.clear` | `sessions-goal.ts` | `operator.write` | U04: chat-goal-operations.runtime |
| `sessions.goal.update` | `sessions-goal.ts` | `operator.write` | U04: chat-goal-operations.runtime |
| `sessions.groups.create` | `sessions.ts` | `operator.write` | U07: chat-pane-context |
| `sessions.messages.subscribe` | `sessions.ts` | `operator.read` | U02: chat-history-retry, chat-history-subscription |
| `sessions.observer.visibility` | `sessions.ts` | `operator.read` | U08: chat-observer |
| `sessions.patch` | `sessions-patch.ts` | `dynamic` | U04: chat-composer-capability-host; U03: chat-command-executor; U08: chat-pane-header-access, chat-pane-session-controls, chat-pane-session-menu, chat-pane-session-operations; U09: chat-pane-board; U07: chat-pane-context, chat-pane-session, chat-session; U01: chat-session-state-snapshot |
| `sessions.patchMany` | `sessions-patch.ts` | `dynamic` | U07: chat-pane-session |
| `sessions.processes.list` | `session-processes.ts` | `operator.read` | U09: processes-panel-data |
| `sessions.processes.stop` | `session-processes.ts` | `operator.write` | U09: processes-panel-data |
| `sessions.providerReview.continue` | `sessions-provider-review.ts` | `operator.write` | U08: chat-provider-review-controller |
| `sessions.reclaim` | `session-placement.ts` | `operator.write` | U08: chat-pane-native-session-actions, chat-pane-placement |
| `sessions.reset` | `sessions.ts` | `operator.admin` | U07: chat-pane-session-creation; U01: chat-session-action-access |
| `sessions.resolve` | `sessions-resolve.ts` | `operator.read` | U09: subagents-panel-selection; U06: route-loader-session-reference, route-loader-short-resolve |
| `sessions.rewind` | `sessions.ts` | `operator.admin` | U01: chat-session-action-access |
| `sessions.usage` | `sessions.ts` | `operator.read` | U07: chat-pane-render |
| `skills.library.activate` | `skill-library-schemas.ts` | `operator.write` | U04: chat-composer-capability-host, composer-library-session |
| `skills.library.list` | `skill-library-schemas.ts` | `operator.read` | U04: composer-library-session |
| `skills.library.read` | `skill-library-schemas.ts` | `operator.read` | U04: composer-library-session |
| `talk.catalog` | `channels.ts` | `operator.read` | U04: composer-microphone-picker |
| `talk.config` | `channels.ts` | `dynamic` | U04: composer-microphone-picker; U07: chat-realtime |
| `talk.dictation.recovery` | `channels.ts` | `operator.talk` | U04: composer-dictation-recovery; U07: chat-pane-render |
| `talk.session.appendAudio` | `channels.ts` | `operator.talk` | U04: composer-dictation-session |
| `talk.session.close` | `channels.ts` | `operator.talk` | U04: composer-dictation-session |
| `talk.session.create` | `channels.ts` | `operator.talk` | U04: composer-dictation-session |
| `tools.effective` | `tools-catalog.ts` | `operator.read` | U04: chat-composer-capability-host; U09: chat-tool-icon-controller |
| `worktrees.branches` | `worktrees.ts` | `operator.write` | U08: chat-pane-session-menu-actions |
| `worktrees.list` | `worktrees.ts` | `operator.write` | U08: chat-pane-session-menu-actions |

`chat.pendingInputs.own` is used by `chat-pending-inputs.runtime.ts` (U03) and is gated by advertisement.

## 6. Pane composition contract

**Done on 2026-12-25.** The ports are in `src/app/chat/contracts`: `PaneCore` (U07), `PanePanels` (U09) and `PaneSessionFeatures` (U08). They are created in this order, so U09 uses nothing of U08. Where the contracts and the lists below differ, the contracts are right:

- `captureConnectionScope`, `isConnectionScopeCurrent`, `ownsHeaderOutcomeScope`, `publishHeaderError` and `resolveHeaderSessionTitle` (now `title`) belong to U07.
- U09 builds the layout, the panel definitions and the callbacks of the side region. It also owns the child roster, the discussion state, the board lease, the launch of MCP apps, the opener of the processes and the details handle.

In `ui/src` the pane is a chain of abstract classes that passes through U07, U08 and U09. The lists are the members each side reads from the other (`this.member`).

- U07 classes use from U08 (36): `addCurrentSessionSuggestion`, `cacheSessionReactions`, `canReactToCurrentSession`, `cancelHeaderRename`, `captureConnectionScope`, `clearTypingActorForSessionMessage`, `clearTypingActors`, `configureHeaderPanelPresentation`, `forkConversation`, `handleArchiveSessionShortcut`, `handleMessageReaction`, `handleSessionReactionEvent`, `handleSessionSuggestionEvent`, `handleSessionTypingEvent`, `hasMultipleIdentities`, `headerDetailsRef`, `invalidateSessionSharing`, `isConnectionScopeCurrent`, `loadHeaderPlatform`, `mobileChatActivities`, `ownsHeaderOutcomeScope`, `processesOpener`, `pruneTypingActors`, `publishHeaderError`, `refreshSessionSuggestions`, `renderHeaderDetails`, `renderPaneHeader`, `resetSessionReactions`, `resetSessionSuggestions`, `resolveHeaderSessionTitle`, `returnToProcessDetails`, `sendTypingState`, `sessionMentionInvitationProps`, `sessionSuggestionChatProps`, `syncSessionReactions`, `syncSessionSuggestionTarget`
- U07 classes use from U09 (38): `boardPanelSource`, `commitSidebarLayout`, `commitSidebarPanelResize`, `companionIntents`, `forgetMobilePresentation`, `handleBoardCommand`, `initializeBrowserSidebarLayout`, `isBoardPanelAvailable`, `isSlotShown`, `layoutRails`, `matchesSessionPresentation`, `mobileHost`, `navigateMobileHost`, `onSidebarPanelOpened`, `openContextPanel`, `openSessionCompanion`, `presentSidebarLayout`, `probeSessionDiscussion`, `refreshSwarmRoster`, `registerBrowserAnnotationFocus`, `releaseBoardProviderLease`, `removeBrowserAnnotation`, `renewPresentedChatBranches`, `resolveBoardConversation`, `resolveBoardProvider`, `resolveBoardView`, `restorePaneSidebarLayout`, `restoreReviewReturn`, `sessionDiscussionSource`, `sessionPresentation`, `setChatSidePanelOpen`, `showDashboard`, `showSubagents`, `sidebarRegionElement`, `sidebarRegionView`, `syncRetainedBoardSession`, `takeReviewReturn`, `usesMobileHost`
- U08 classes use from U07 (60): `active`, `cacheSessionState`, `cachedSessionState`, `cachedSessionStatePending`, `captureDetailsOutputs`, `changeHeaderPlacement`, `collaboration`, `compact`, `connectedClient`, `connectionGeneration`, `detailsProgressCardError`, `detailsProgressCardInitialLoading`, `detailsProgressCardPresentation`, `displayedParentSession`, `getHumanMentionAccess`, `headerCopiedTimer`, `headerOutcomeOwner`, `headerPresentation`, `headerRenameInitialValue`, `headerSessionDraftAbortController`, `headerSessionMutationAbortController`, `history`, `isConnected`, `isCurrentSessionArchived`, `onClosePane`, `onPaneSessionChange`, `onSplitDown`, `onSplitRight`, `onboarding`, `ownsChatSnapshot`, `ownsHeaderOutcome`, `paneId`, `presence`, `presentationId`, `presented`, `projectChildRoster`, `registerHeaderElement`, `repository`, `requestSessionDetails`, `resolveChatReadTarget`, `resourceSessionObservation`, `routeResolutionPending`, `sessionDetailsDeferred`, `sessionKey`, `sessionSharingHydrationTargets`, `sessionSuggestionTargetSignature`, `sessionSuggestionsRefreshPromise`, `sessionSuggestionsRefreshQueued`, `sessionSuggestionsRefreshVersion`, `sessionSuggestionsRequestVersion`, `showTaskProgress`, `state`, `subagentReader`, `switchToBranch`, `transcriptHydrationPending`, `transcriptSessionProps`, `typingActors`, `typingTimers`, `viewport`, `visibleDetailsPullRequests`
- U08 classes use from U09 (19): `dashboardDefaultMenuAction`, `isBoardPanelAvailable`, `isSlotShown`, `mobileHost`, `navigateMobileHost`, `onHeaderVersionsOpenChange`, `openSessionCompanion`, `openSessionDiscussionSlot`, `pageBoardWidgetMenu`, `requestBackgroundPanel`, `resolveBoardView`, `resolveSessionDiscussionAction`, `reviewReturn`, `sessionPresentation`, `setChatSidePanelOpen`, `showDashboard`, `showSubagents`, `toggleConversationPanel`, `usesMobileHost`
- U09 classes use from U07 (34): `awaitDomCommit`, `boardProvider`, `boardProviderLease`, `boardProviderLifecycleConnected`, `chatState`, `compact`, `composerShell`, `connectionGeneration`, `dashboardExpanded`, `dashboardPresentationActivation`, `headerOutcomeOwner`, `isConnected`, `mergedChrome`, `observedBoardPresence`, `onFaceChange`, `onPaneSessionChange`, `paneId`, `paneLabel`, `paneWidth`, `presentationId`, `presented`, `requestSessionDetails`, `resolveChatReadTarget`, `routeFace`, `sessionDetailsDeferred`, `sessionDiscussion`, `sessionDiscussionProbes`, `sessionKey`, `sessionParticipationTracker`, `stagedAttachmentGatewayOwner`, `state`, `subagentReader`, `swarm`, `visuallyPresented`
- U09 classes use from U08 (3): `captureConnectionScope`, `ownsHeaderOutcomeScope`, `publishHeaderError`

## 7. Work units

| Unit | Target folder | Files / lines | Unchanged | Port-copy | Rewrite | Size | Depends on |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| U01 | `ui-angular/src/app/pages/chat/platform` | 33 / 3,587 | 2,574 | 0 | 1,013 | L | foundation only (section 3) |
| U02 | `ui-angular/src/app/pages/chat/run-engine` | 50 / 12,533 | 12,533 | 0 | 0 | L | U01 |
| U03 | `ui-angular/src/app/pages/chat/send-engine` | 52 / 12,706 | 12,065 | 0 | 641 | L | U01; U02 for tests that settle runs |
| U04 | `ui-angular/src/app/pages/chat/composer-state` | 34 / 7,442 | 6,713 | 0 | 729 | L | U01; U03 for submit |
| U05 | `ui-angular/src/app/pages/chat/thread-model` | 36 / 9,496 | 9,347 | 149 | 0 | M | U01 |
| U06 | `ui-angular/src/app/pages/chat/route-page` | 39 / 6,319 | 3,603 | 9 | 2,707 | L | U01; `ChatPaneInputs` and `ChatPaneHandle` from U07 (use a stub first) |
| U07 | `ui-angular/src/app/pages/chat/pane` | 38 / 14,672 | 4,533 | 7,023 | 3,116 | XL | U01 to U05; ports from U08 and U09 |
| U08 | `ui-angular/src/app/pages/chat/session-features` | 53 / 9,431 | 3,460 | 4,058 | 1,913 | XL | U01; `PaneCore` from U07; panel port from U09 |
| U09 | `ui-angular/src/app/pages/chat/panels` | 56 / 11,038 | 6,311 | 1,837 | 2,890 | XL | U01; `PaneCore` from U07 |
| U10 | `ui-angular/src/app/pages/chat/view` | 7 / 2,706 | 0 | 0 | 2,706 | L | U05 item types, U07 props; transcript, composer and search components from the components spec |

"Unchanged" sums import, import-R1 and import-R2. Each source file belongs to exactly one unit. A unit writes only in its target folder. Unchanged files stay in `ui/src`; the owner is responsible for its Angular adapter and for porting the tests. Interface names below are proposals unless a source file is named.

### U01 Platform adapters, session cache and snapshot store

- Target folder: `ui-angular/src/app/pages/chat/platform/`
- Difficulty: L. Depends on: foundation only (section 3).
- Scope: Angular replacements for the barrier modules, the in-memory message cache, the IndexedDB snapshot store, and the small shared state helpers. Every other unit waits for this one.

User-visible features and states:

- Warm open: a previously seen session paints from the in-memory cache or the IndexedDB snapshot before the Gateway answers.
- Snapshots are dropped when the Gateway reports session deletion, reset or a changed identity, so another account never sees them.
- No own screen. Errors from storage must degrade to a cold load, not to an error page.

Interface to provide:

```ts
// replacements keep the exact export names and types of the file they replace
projectSource<S, T>(source: S, contract: { read; subscribe; equality }): SourceProjection<S, T>;
projectOwner<S extends { subscribe(notify: () => void): () => void }, T>(source: S, read: (s: S) => T, equality?);
projectMutableSource<S, T>(source: S, read: (s: S) => T); // adds publish()
projectChatFields(...)   // defines signal-backed accessors on the mutable pane state
createChatWidgetLayout() // one row-revision signal, rest of session-message-cache.ts unchanged
preloadPrivateComposerRecovery(): ...;
reviewPrivateComposerDraft(params: PrivateComposerDraft): Promise<boolean>;
class AngularRenderLifecycle implements RenderLifecycle {} // invalidate, afterCommit
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (23 files, 2,248 lines): `chat-agent-id.ts` 42, `chat-connection-owner.ts` 12, `chat-error-state.ts` 83, `chat-message-reactions-snapshot.ts` 17, `chat-session-action-access.ts` 35, `chat-session-archive.ts` 15, `chat-session-state-snapshot.ts` 78, `chat-transcript-metadata.ts` 39, `connect-error.ts` 95, `continue-in-terminal-command.ts` 42, `performance.ts` 42, `render-lifecycle.ts` 15, `session-cache.ts` 35, `session-details-snapshot-schema.ts` 136, `session-sidebar-snapshot.ts` 97, `session-snapshot-database.ts` 258, `session-snapshot-invalidation-events.ts` 98, `session-snapshot-invalidation.runtime.ts` 14, `session-snapshot-invalidation.ts` 25, `session-snapshot-key.ts` 85, `session-snapshot-record.ts` 295, `session-snapshot-store.ts` 668, `yield-chat-task.ts` 22
- **import-R1** (3 files, 326 lines): `chat-board-snapshot.ts` 65, `chat-composer-snapshot.ts` 132, `chat-details-snapshot.ts` 129
- **rewrite** (7 files, 1,013 lines): `chat-failed-reply-loader.ts` 16, `chat-field-projection.ts` 35, `chat-inline-command-presentation.ts` 19, `pending-session-create-lazy.ts` 5, `session-message-cache.ts` 764, `solid-render-lifecycle.ts` 142, `system-notice-kinds.ts` 32

- Gateway method names present in these files: `chat.abort`, `sessions.abort`, `sessions.branches.switch`, `sessions.compact`, `sessions.fork`, `sessions.patch`, `sessions.reset`, `sessions.rewind`. Parameter types: section 5.
- Permission checks present: `operator.admin`, `operator.write`, `readChatSessionActionAccess`, `readSessionMethodAccess`.
- `components/` modules imported by value (owned by the chat components spec): `chat-failed-reply.tsx`, `chat-inline-command-presentation.tsx`, `chat-transcript-memo.ts`.
- Shared UI needed: none, except a port for the private-draft review dialog (confirm / cancel); its markup belongs to the components spec.

- `projection.ts` must stay lazy-connected and support `replaceSource`, `subscribe` and `dispose`. Copy its semantics, not only its signature. Read `ui/src/lib/reactive/` tests before writing it.
- Solid `getObserver()` branches can go: reading an Angular signal outside a reactive context is safe. Signal writes inside `computed` throw, so a projection read must never write.
- `afterCommit` maps to `afterNextRender`; check ordering against `solid-render-lifecycle.test.*`.
- WeakMap side state is keyed by the pane state object. A replacement module must therefore be a single instance in the bundle. Do not also import the original.

Tests that describe behaviour (21): `chat-composer-context-retention.test.tsx`, `chat-field-projection.test.ts`, `chat-host.test.ts`, `chat-pane-bridge.test.tsx`, `chat-pane-native-history.test.ts`, `chat-pane-typing.test.ts`, `chat-pane-warm-reload.test.ts`, `chat-session-action-access.test.ts`, `connect-error.node.test.ts`, `connect-error.test.ts`, `continue-in-terminal-command.test.ts`, `route-snapshot.test.ts`, `session-message-cache-retention.test.ts`, `session-message-cache.test.ts`, `session-snapshot-database.test.ts`, `session-snapshot-invalidation.test.ts`, `session-snapshot-store-retention.test.ts`, `session-snapshot-store.test.ts`, `session-snapshot-write.test.ts`, `sidebar-snapshot-store.test.ts`, `solid-render-lifecycle.test.tsx`

### U02 History, live events and run lifecycle

- Target folder: `ui-angular/src/app/pages/chat/run-engine/`
- Difficulty: L. Depends on: U01.
- Scope: History load, hydration, paging, branches, live subscription, streaming reducer, tool stream, terminal reconciliation. Mostly unchanged imports behind one Angular service.

User-visible features and states:

- First paint: skeleton or cached transcript, then `chat.startup`; later refreshes use `chat.history` with a delta cursor.
- History phases: idle, pending-connection, pending-presentation, in-flight, committed, failed (message plus retryable flag).
- Missing `operator.read`: the transcript is cleared and the failed state carries the formatted missing-scope message.
- Older messages prepend in pages, keep the reader position, and expose a retryable "earlier messages interrupted" error.
- Streaming: status, delta, final, aborted, error; startup label, retry countdown, model fallback, compaction, plan and tool progress.
- Terminal errors keep separate meanings: auth refresh, state contention, business and consumer usage limits, rate limit, stop.
- Rewind, fork, branch list and branch switch, reset with outcomes not-started, uncertain and completed.

Interface to provide:

```ts
interface ChatRunView {
  readonly load: Signal<ChatHistoryLoadState>;
  readonly run: Signal<unknown>;       // ChatRunPresentation.subscribe
  readonly nonText: Signal<unknown>;   // subscribeNonText
  toolMessage(id: string): Signal<unknown>; // subscribeToolMessage
  // replace unknown with the snapshot types exported by chat-run-presentation.ts
}
interface ChatHistoryActions { load; loadOlder; retry; rewind; fork; switchBranch; reset }
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (30 files, 5,530 lines): `chat-assistant-reply.ts` 135, `chat-failure-evidence.ts` 108, `chat-failure-history-persistence.runtime.ts` 53, `chat-history-events.ts` 9, `chat-history-live-stream.ts` 69, `chat-history-page-visibility.ts` 3, `chat-history-pagination.ts` 84, `chat-history-progress.ts` 77, `chat-history-request-params.ts` 43, `chat-history-retry.ts` 111, `chat-live-tool-output-demand.ts` 68, `chat-live-tools.ts` 3, `chat-reconnect-reply.ts` 234, `chat-run-failure-streaks.ts` 37, `chat-run-presentation.ts` 258, `chat-run-startup.ts` 192, `chat-run-working.ts` 52, `history-merge.ts` 1042, `session-message-apply.ts` 189, `stream-causal-boundary.ts` 161, `stream-reconciliation.ts` 367, `stream-segment-pruning.ts` 222, `terminal-message-identity.ts` 144, `tool-stream-contract.ts` 157, `tool-stream-identity.ts` 171, `tool-stream-preamble.ts` 112, `tool-stream-snapshot.ts` 81, `tool-stream-state.ts` 249, `tool-stream-status.ts` 415, `tool-stream.ts` 684
- **import-R1** (19 files, 6,535 lines): `chat-gateway.ts` 711, `chat-history-actions.ts` 317, `chat-history-branches.ts` 165, `chat-history-clear.runtime.ts` 140, `chat-history-held-gap.ts` 349, `chat-history-hydration.ts` 675, `chat-history-request.ts` 393, `chat-history-snapshot.ts` 199, `chat-history-state.ts` 600, `chat-history-stream.ts` 250, `chat-history-subscription.ts` 467, `chat-history.ts` 302, `chat-live-events.ts` 127, `chat-older-history-page.ts` 462, `chat-older-history-reload.ts` 14, `chat-quiet-run.runtime.ts` 98, `chat-reconnect-reply-render.ts` 106, `run-lifecycle.ts` 807, `session-approval-projection.ts` 353
- **import-R2** (1 files, 468 lines): `chat-live-events.runtime.ts` 468

- Gateway method names present in these files: `chat.history`, `chat.startup`, `sessions.messages.subscribe`. Parameter types: section 5.
- Gateway events: `chat`, `agent`, `session.tool`, `session.operation`, `session.observer`, `session.approval`, `session.message`, `sessions.changed`, `models.snapshot`. Payload types: `ChatEventPayload` in `chat-history.ts`; protocol schemas in `logs-chat.ts` and `sessions.ts`.
- Permission checks present: `hasOperatorSelfReadAccess`, `readChatSessionActionAccess`. Rewind, reset, compact and branch switch need `operator.admin`; fork and abort need `operator.write` in the session scope.
- `components/` modules imported by value (owned by the chat components spec): `chat-message-media-projection.ts`, `chat-session-workspace.ts`, `chat-transcript-memo.ts`.
- i18n prefixes (static uses): `chat.startupStatus`, `chat.thread`, `chat.historyRequestTimedOut`, `chat.recovery`, `chat.providerAccessRemoved`, `chat.agentDatabaseWarming`, `chat.historySessionChanged`, `lazyView.staleSubtitle`, `connection.reconnecting`, `newSession.starting`, `chat.questions`.
- Shared UI needed: none. U07 and U10 render the state.

- Keep the three update granularities (all, non-text, one tool message). A single signal for the whole run re-renders the transcript on every token.
- Agent, tool, operation and delta updates publish once per animation frame; everything else publishes at once. This lives in `chat-run-presentation.ts`, which has no Solid import.
- Limits to preserve: 80 rows (8 compact), tool result 2000 characters (512 compact), 256 KiB; older pages 1000 rows and 3 MiB; 60 s retry window.
- Every async result checks connection owner, session, agent and generation before it publishes. Do not wrap these calls in something that drops the owner check.

Tests that describe behaviour (72): `chat-accepted-history.test.ts`, `chat-branch-freshness.test.ts`, `chat-early-gateway.test.ts`, `chat-gateway.auth-refresh.test.ts`, `chat-gateway.contention.test.ts`, `chat-gateway.model-wait.test.ts`, `chat-gateway.test.ts`, `chat-history-attachments.test.ts`, `chat-history-composer.test.ts`, `chat-history-cursor.test.ts`, `chat-history-first-publication.test.ts`, `chat-history-live-echo.test.ts`, `chat-history-mid-snapshot.node.test.ts`, `chat-history-observation.test.ts`, `chat-history-recovery-state.test.ts`, `chat-history-retry.test.ts`, `chat-history-subscription-admission.test.ts`, `chat-history-subscription-errors.test.ts`, `chat-history-terminal-recovery.test.ts`, `chat-history.inflight.test.ts`, `chat-history.media.test.ts`, `chat-history.recovery-status.test.ts`, `chat-history.test.ts`, `chat-incognito-expired.test.ts`, `chat-initial-submission-lifecycle.test.ts`, `chat-input-scroll-ownership.test.ts`, `chat-live-events.test.ts`, `chat-live-output-recovery.test.ts`, `chat-main-session-absent.test.ts`, `chat-pane-connection-lifecycle.test.ts`, `chat-pane-hidden-run-ack.test.ts`, `chat-pane-identity.test.ts`, `chat-pane-inline-output.browser.test.tsx`, `chat-pane-progress-history.test.ts`, `chat-pane-pull-requests.test.ts`, `chat-pane-read-admission.test.ts`, `chat-pane-read-retirement.test.ts`, `chat-pane-reconnect-dispatch.test.ts`, `chat-pane-recovery.test.ts`, `chat-pane-reply-invalidation.test.ts`, `chat-pane-retention.test.ts`, `chat-pane-retired-event.test.ts`, `chat-pane-run-settlement.test.ts`, `chat-pane-runner-placement.test.ts`, `chat-pane-search-history-visibility.test.ts`, `chat-pane-successor-event.test.ts`, `chat-pane-transcript-loading.test.ts`, `chat-pane-unidentified-successor.test.ts`, `chat-read-reconciliation.test.ts`, `chat-reconnect-reply-scope.test.ts`, `chat-reconnect-reply.test.ts`, `chat-run-failure-streaks.test.ts`, `chat-run-publication.test.ts`, `chat-send-mentions.test.ts`, `chat-state-terminal-recovery.test.ts`, `chat-state.test.ts`, `chat-steer-order.test.ts`, `chat-view-history-recovery.test.ts`, `composer-late-action-baseline.test.ts`, `history-merge.test.ts`, `run-lifecycle.abort.test.ts`, `run-lifecycle.test.ts`, `session-approval-projection.test.ts`, `session-message-apply.test.ts`, `stream-reconciliation.test.ts`, `tool-stream-fallback.node.test.ts`, `tool-stream-finalizing.node.test.ts`, `tool-stream-preamble.commentary-dedupe.node.test.ts`, `tool-stream.node.test.ts`, `tool-stream.provider-policy.node.test.ts`, `tool-stream.usage.node.test.ts`, `tool-stream.widget-input.node.test.ts`

### U03 Send pipeline, outbox, queue and slash commands

- Target folder: `ui-angular/src/app/pages/chat/send-engine/`
- Difficulty: L. Depends on: U01; U02 for tests that settle runs.
- Scope: Submit admission, `chat.send`, acknowledgement, durable outbox, reconnect drain, queue actions, pending inputs, slash command execution, and the outbox recovery panel.

User-visible features and states:

- A send appears at once, survives reload and reconnect, and is sent once (idempotency key equals run id).
- Queue rows show waiting for idle, reconnect or model, submitting, sending, executing command, held, failed.
- Queue actions: retry, steer now, edit, reorder, remove, pause, resume, clear, discard.
- Leaving the page is guarded while a message exists only in memory.
- Slash commands: stop, btw, approve, steer, redirect, fork, export-session, model, reset, goal and catalog commands, with result notices.
- Recovery panel for stored messages whose destination changed: restore, delete, conflict, storage failure, empty.
- Offline: sends queue instead of failing. No permission: the send is refused with a reason before a request is made.

Interface to provide:

```ts
interface ChatSendActions {
  submit(message?: string, options?: ...): Promise<...>; // handleSendChat
  abort(options?: ...): Promise<void>;                    // handleAbortChat
  queue: { retry; steer; move; edit; update; submit; cancelEdit; remove; pause; resume; clear };
  dismissPendingInput(id: string): void;
}
interface ChatOutboxView { readonly queue: Signal<readonly ChatQueueItem[]>; readonly parked: Signal<...> }
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (18 files, 1,753 lines): `chat-abort-request.ts` 120, `chat-fallback-speed.ts` 24, `chat-message-recovery.ts` 74, `chat-outbox-admissions.ts` 95, `chat-outbox-owner.projection.ts` 172, `chat-outbox-queue.ts` 27, `chat-outbox-recovery-contract.ts` 31, `chat-outbox-retry.ts` 124, `chat-pending-input-display.ts` 223, `chat-pending-inputs.types.ts` 34, `chat-question-actions.ts` 79, `chat-question-placement.ts` 36, `chat-send-ack.ts` 83, `chat-send-contract.ts` 53, `chat-settings-patches.ts` 255, `chat-work-context.ts` 87, `outbox-payloads.runtime.ts` 98, `outbox-payloads.ts` 138
- **import-R1** (32 files, 10,312 lines): `chat-command-dispatch.runtime.ts` 510, `chat-command-executor.ts` 775, `chat-commands.ts` 226, `chat-model-recovery.runtime.ts` 192, `chat-native-runtime-recovery.ts` 104, `chat-outbox-drain.ts` 867, `chat-outbox-owner.ts` 1041, `chat-outbox-readiness.ts` 548, `chat-outbox-reload-recovery.ts` 152, `chat-outbox-resume.ts` 34, `chat-outbox-scopes.ts` 147, `chat-pending-input-presentation.ts` 25, `chat-pending-inputs.runtime.ts` 219, `chat-pending-inputs.ts` 372, `chat-queue-pause.ts` 96, `chat-queue-reconnect.ts` 261, `chat-queue.ts` 207, `chat-send-actions.ts` 309, `chat-send-composer.ts` 364, `chat-send-delivery.runtime.ts` 775, `chat-send-delivery.ts` 340, `chat-send-detached-command.ts` 65, `chat-send-eligibility.ts` 65, `chat-send-presentation.ts` 35, `chat-send-queue-runtime.ts` 274, `chat-send-queue-state.ts` 526, `chat-send-request.ts` 241, `chat-send-state.ts` 22, `chat-send-submit.ts` 836, `chat-send-support.ts` 444, `chat-session-commands.ts` 72, `chat-submit-guard.ts` 168
- **rewrite** (2 files, 641 lines): `chat-outbox-recovery-content.tsx` 315, `chat-outbox-recovery.tsx` 326

- Gateway method names present in these files: `agents.list`, `chat.abort`, `chat.history`, `chat.pendingInputs.dismiss`, `chat.send`, `chat.steerNow`, `config.get`, `sessions.abort`, `sessions.compact`, `sessions.describe`, `sessions.patch`. Parameter types: section 5.
- Gateway events: `session.message` and `sessions.changed` wake stored outboxes; `sessions.changed` reasons `agent.input.*` settle pending inputs.
- Permission checks present: `hasOperatorAdminAccess`, `invitedSessionAccess`, `isGatewayMethodAdvertised`, `operator.admin`, `readChatSessionActionAccess`, `readSessionMethodAccess`. Send, steer and abort need `operator.write` for the session; an invited participant with send access is allowed. The UI checks pending-input dismissal with `operator.sessions.write`.
- `components/` modules imported by value (owned by the chat components spec): `chat-attachment-admission.ts`, `chat-lazy-boundary.tsx`, `chat-transcript-memo.ts`, `private-composer-recovery-dialog.tsx`.
- i18n prefixes (static uses): `chat.commandResults`, `chat.queue`, `chat.sendErrors`, `chat.nativeRuntimeRecovery`, `chat.goals`, `chat.outboxRecoveryConflict`, `chat.outboxRecoveryStorageFailed`, `chat.pendingInputs`, `chat.outboxRecoveryAttachments`, `chat.providerReview`, `chat.composer`, `chat.outboxRecoveryDelete`, `chat.outboxRecoveryRestore`, `chat.outboxRecoveryGoal`.
- Shared UI needed: recovery list with per-item expand, restore and delete; destructive confirm; inline error text.

- Only `chat-outbox-recovery.tsx` and `chat-outbox-recovery-content.tsx` need new Angular code. Do not reimplement the drain or owner logic.
- `chat-outbox-owner.ts` allows several panes on one Gateway owner. Provide the owner per Gateway client, never per component.
- Error codes to keep visible: `active-leaf-changed`, storage full, payload missing, destination mismatch.

Tests that describe behaviour (61): `chat-command-executor.failures.test.ts`, `chat-command-executor.test.ts`, `chat-commands.test.ts`, `chat-composer-queue.browser.test.tsx`, `chat-composer-queue.test.ts`, `chat-foreground-dispatch.test.ts`, `chat-model-restriction-recovery.test.ts`, `chat-outbox-command-loading.test.ts`, `chat-outbox-loading.test.ts`, `chat-outbox-projection.test.tsx`, `chat-outbox-reconnect.test.ts`, `chat-outbox-recovery-import-failure.test.ts`, `chat-outbox-recovery-loading.test.ts`, `chat-outbox-recovery-owner.test.ts`, `chat-outbox-recovery-preload.test.ts`, `chat-outbox-recovery-scope.test.ts`, `chat-outbox-recovery.test.ts`, `chat-outbox-reload.test.ts`, `chat-outbox-transient-recovery.test.ts`, `chat-outbox-volatile-custody.test.ts`, `chat-pane-archive-shortcuts.test.ts`, `chat-pane-projection-scale.test.ts`, `chat-pane-startup-admission.test.ts`, `chat-pending-input-display.test.ts`, `chat-pending-inputs-dismiss.test.ts`, `chat-pending-inputs.pagination.test.ts`, `chat-pending-inputs.test.ts`, `chat-question-actions.test.ts`, `chat-queue-images.browser.test.ts`, `chat-queue-reorder.test.ts`, `chat-queue-steer-lifecycle.test.ts`, `chat-reconnect-turn.test.ts`, `chat-restart-input.test.ts`, `chat-retry-cursor.test.ts`, `chat-route-write-readiness.test.ts`, `chat-send-abort.test.ts`, `chat-send-access.test.ts`, `chat-send-attachment-admission.test.ts`, `chat-send-attachment-retirement.test.ts`, `chat-send-deadline.test.ts`, `chat-send-detached-deadline.test.ts`, `chat-send-detached-recovery.node.test.ts`, `chat-send-handoff.test.ts`, `chat-send-history-handoff.test.ts`, `chat-send-preparation.test.ts`, `chat-send-settings.test.ts`, `chat-send-stale-busy.test.ts`, `chat-send-state.test.ts`, `chat-send-steer-session-run.test.ts`, `chat-send-submit.annotations.test.ts`, `chat-send-submit.test.ts`, `chat-send.test.ts`, `chat-settings-patches.test.ts`, `chat-submit-handoff.test.ts`, `chat-upload-policy.test.ts`, `chat-work-context.test.ts`, `outbox-identity.test.ts`, `outbox-legacy-account.test.ts`, `outbox-payloads.loading.test.ts`, `outbox-payloads.test.ts`, `outbox-pending-defaults.test.ts`

### U04 Composer state, drafts, attachments and dictation

- Target folder: `ui-angular/src/app/pages/chat/composer-state/`
- Difficulty: L. Depends on: U01; U03 for submit.
- Scope: Composer data only: draft and attachment persistence, restore, input history, goal state, dictation sessions, capability host. The visible composer is in `components/` and is not part of this unit.

User-visible features and states:

- Drafts, mentions, reply target, goal mode and attachments restore per session and per account, also after reload.
- Private or unverified drafts ask for review before they restore.
- Input history: earlier and later entries, with older entries loaded from the Gateway and a retry on failure.
- Dictation: idle, starting, recording, deferred, disconnected, failed, recovery of an unfinished recording; microphone choice.
- Capability menu: tool access, MCP servers and skills for the session, with offline, saving and admin-blocked reasons.
- Goal create, replace, edit and clear with busy, offline, changed and unknown-outcome messages.

Interface to provide:

```ts
interface ChatComposerState {
  readonly draft: Signal<string>; readonly attachments: Signal<readonly ChatAttachment[]>;
  readonly replyTarget: Signal<ChatReplyTarget | null>; readonly goalMode: Signal<...>;
  readonly restored: Signal<boolean>; readonly dictation: Signal<ComposerDictationSnapshot>; // name to confirm
  setDraft(text: string): void; historyKey(event: KeyboardEvent): boolean;
  persistNow(): void; flushForRouteSwitch(): void;
}
interface ComposerElementPort { focus(): boolean; readonly textarea: HTMLTextAreaElement | null }
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (21 files, 4,086 lines): `attachment-api.ts` 51, `attachment-payload-lifecycle.ts` 43, `attachment-payload-store.ts` 179, `attachment-restoration.ts` 50, `chat-composer-memory-fallback.ts` 200, `composer-capability-catalog.ts` 138, `composer-capability-types.ts` 52, `composer-dictation-recovery.ts` 143, `composer-dictation.ts` 473, `composer-draft-storage.ts` 272, `composer-draft.ts` 50, `composer-microphone-picker.ts` 293, `composer-persistence-feedback.ts` 20, `composer-persistence-snapshot.ts` 87, `composer-persistence-state.ts` 155, `composer-persistence.ts` 881, `composer-queue-persistence.ts` 309, `durable-composer-persistence.ts` 310, `initial-turn-handoff.ts` 60, `input-history.ts` 262, `pasted-text-card.ts` 58
- **import-R1** (9 files, 2,150 lines): `chat-goal-operations.runtime.ts` 180, `chat-goals.ts` 379, `composer-dictation-session.ts` 693, `composer-library-session.ts` 257, `creation-composer-handoff.ts` 219, `creation-composer-recovery.ts` 58, `initial-turn-handoff-admission.ts` 108, `private-draft-review.ts` 47, `queued-message-edit.ts` 209
- **import-R2** (2 files, 477 lines): `composer-direct-dictation.ts` 220, `input-history-older.ts` 257
- **rewrite** (2 files, 729 lines): `chat-composer-capability-host.tsx` 650, `input-history-request.ts` 79

- Gateway method names present in these files: `sessions.goal.clear`, `sessions.goal.update`, `sessions.patch`, `skills.library.activate`, `skills.library.list`, `skills.library.read`, `talk.catalog`, `talk.config`, `talk.dictation.recovery`, `talk.session.appendAudio`, `talk.session.close`, `talk.session.create`, `tools.effective`. Parameter types: section 5.
- Gateway events: `talk.event` for dictation audio sessions.
- Permission checks present: `canCallGatewayMethod`, `canPresentGatewayMethod`, `hasOperatorReadAccess`, `operator.read`, `operator.sessions.write`, `operator.talk`, `operator.write`, `readSessionMethodAccess`. Dictation needs `operator.talk`; saving microphone settings needs `operator.sessions.write`; reading tool access needs `operator.read`.
- `components/` modules imported by value (owned by the chat components spec): `chat-audio-recorder.ts`, `chat-composer-add-server-dialog.tsx`, `chat-composer-dom.ts`, `chat-lazy-boundary.tsx`, `private-composer-recovery-dialog.tsx`.
- `talk/` modules imported by value (owned by the talk spec): `audio.ts`, `capture.ts`, `input.ts`, `level.ts`.
- i18n prefixes (static uses): `chat.composer`, `chat.goals`, `common.loading`, `mcpServers.sessionChanged`, `chat.thread`, `chat.dictation`, `chat.sendErrors`, `mcpServers.sessionUnavailable`, `mcpServers.nameInvalid`, `mcpServers.targetInvalid`, `mcpServers.sessionEnableFailed`, `skillLibrary.session`, `chat.queue`, `chat.outboxRecoveryStorageFailed`.
- Shared UI needed: capability dialogs opened by the host (selectable list, confirm); everything else belongs to the composer component.

- `chat-composer-capability-host.tsx` is the only large rewrite here. Split its state from its dialogs.
- The live textarea is authoritative while focused. Do not two-way bind draft text through a signal on each key without keeping the IME checks.
- The boot composer hands over text typed before the bundle loads (`chat-pane-boot-composer.ts`, U07).

Tests that describe behaviour (71): `attachment-api.test.ts`, `attachment-payload-store.test.ts`, `attachment-video-poster-loading.test.ts`, `browser-annotation-removal.test.ts`, `chat-composer-actions.test.ts`, `chat-composer-capability-dialogs.test.tsx`, `chat-composer-capability-host.test.ts`, `chat-composer-context.browser.test.ts`, `chat-composer-context.palette.browser.test.ts`, `chat-composer-context.test.ts`, `chat-composer-disabled-banner.test.ts`, `chat-composer-emoji.test.ts`, `chat-composer-goal.test.tsx`, `chat-composer-ime.test.ts`, `chat-composer-layout.browser.test.tsx`, `chat-composer-memory-fallback.test.ts`, `chat-composer-mentions-cache.test.ts`, `chat-composer-mentions.test.ts`, `chat-composer-microphone.test.ts`, `chat-composer-mobile.browser.test.tsx`, `chat-composer-mobile.test.ts`, `chat-composer-optional-question.test.ts`, `chat-composer-overflow.browser.test.tsx`, `chat-composer-pointer-activation.test.ts`, `chat-composer-prediction.test.tsx`, `chat-composer-progress-refresh.test.ts`, `chat-composer-question.test.ts`, `chat-composer-shift-enter.browser.test.tsx`, `chat-composer-sizing.test.ts`, `chat-composer-solid.test.tsx`, `chat-composer-submission-menus.test.ts`, `chat-composer-suggestion-attachments.test.tsx`, `chat-composer-suggestions.test.ts`, `chat-composer-video.test.ts`, `chat-composer.realtime-input-notice.test.ts`, `chat-composer.test.ts`, `chat-goal-replacement.test.ts`, `chat-goals.test.ts`, `chat-outbox-attention.test.ts`, `chat-pane-account-handoff.test.ts`, `chat-pane-composer-file-drop.browser.test.ts`, `chat-pane-subscriptions.test.ts`, `chat-pane-suspension.test.ts`, `chat-pasted-text-sidebar.test.tsx`, `chat-send-command-recovery.test.ts`, `chat-send-pasted-text.test.ts`, `chat-view-attachment-previews.test.ts`, `composer-dictation-playback.browser.test.ts`, `composer-dictation.test.ts`, `composer-direct-dictation.test.tsx`, `composer-editor-callers.browser.test.ts`, `composer-editor-drag.browser.test.ts`, `composer-editor-skills.browser.test.ts`, `composer-editor.browser.test.ts`, `composer-interrupted-readiness.test.ts`, `composer-library-session.test.ts`, `composer-microphone-picker.test.ts`, `composer-native-drop.browser.test.ts`, `composer-persistence-restore.test.ts`, `composer-private-initialization.test.ts`, `composer-unverified-boundaries.test.ts`, `composer-unverified-client-transition.test.ts`, `composer-unverified-cold-owner.test.ts`, `composer-unverified-owner.test.ts`, `composer-unverified-replacement.test.ts`, `composer-unverified-route.test.ts`, `creation-composer-handoff.test.ts`, `input-history-ownership.test.ts`, `input-history.test.ts`, `outbox-blob-recovery.test.ts`, `queued-message-edit.test.ts`

### U05 Transcript view model

- Target folder: `ui-angular/src/app/pages/chat/thread-model/`
- Difficulty: M. Depends on: U01.
- Scope: Pure projection from messages, streams, queue and pending inputs to render items, plus grouping, search query and scroll rules. No markup.

User-visible features and states:

- Stable ordering of user turns, assistant replies, tool activity, notices, subagent results and queued rows.
- Collapsed activity groups with headline, duration and failure state.
- System notices and forwarded or automated message labels.
- Transcript search matches; follow-to-end only while the reader is at the end; saved scroll position per session.

Interface to provide:

```ts
interface ChatThreadModel {
  readonly items: Signal<readonly RenderChatItem[]>; // buildCachedChatItems
  readonly generation: Signal<number>;               // getChatItemsGeneration
  toggleToolCard(key: string): void; toggleActivity(key: string): void;
}
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (19 files, 3,184 lines): `chat-context-growth.ts` 81, `chat-reasoning.ts` 128, `chat-scroll-input.ts` 229, `chat-system-event-grouping.ts` 30, `chat-thread-build.types.ts` 36, `chat-thread-canvas.ts` 241, `chat-thread-duplicates.ts` 149, `chat-thread-facts.ts` 46, `chat-thread-grouping-data.ts` 515, `chat-thread-grouping.ts` 35, `chat-thread-input-match.ts` 83, `chat-thread-item-identity.ts` 88, `chat-thread-items.ts` 504, `chat-thread-run-identity.ts` 287, `chat-thread-stream-projection.ts` 61, `chat-turn-boundary.ts` 161, `scroll.ts` 262, `user-message-content.ts` 161, `workspace-conflict.ts` 87
- **import-R1** (16 files, 6,163 lines): `chat-activity-segments.ts` 14, `chat-agent-run-grouping.ts` 370, `chat-failure-retirement.ts` 109, `chat-sessions-yield.ts` 431, `chat-spawned-subagent.ts` 380, `chat-subagent-completions.ts` 384, `chat-subagent-history.ts` 100, `chat-subagent-wait.ts` 373, `chat-system-notice.ts` 376, `chat-thread-build.ts` 913, `chat-thread-display.ts` 108, `chat-thread-inputs.ts` 365, `chat-thread-prepend.ts` 220, `chat-thread.ts` 749, `chat-tool-activity-coalesce.ts` 650, `chat-turn-presentation.ts` 621
- **port-copy** (1 files, 149 lines): `chat-transcript-query.ts` 149

- Gateway method names present in these files: none. Parameter types: section 5.
- `components/` modules imported by value (owned by the chat components spec): `chat-activity-operations.ts`, `chat-activity-projection.ts`, `chat-failure-text.ts`, `chat-message-sender.ts`, `chat-search-highlight-matcher.ts`, `chat-transcript-memo.ts`, `chat-transcript-scroll-events.ts`.
- i18n prefixes (static uses): `chat.systemNotice`, `chat.toolCards`, `chat.pendingInputs`, `chat.messages`, `chat.composer`.
- Shared UI needed: none.

- Item keys and object identity are the contract with the view: `track` must use the item key. New arrays with equal items must keep the item objects.
- `chat-transcript-query.ts` still reaches the markdown code-block and table modules. Import it only after the components spec has replaced those two.
- `resetChatThreadState(paneId)` holds module-level state. Call it when a pane is destroyed.

Tests that describe behaviour (36): `chat-activity-grouping.test.ts`, `chat-agent-run-grouping.test.ts`, `chat-background-run-lifecycle.test.ts`, `chat-compaction-activity.test.ts`, `chat-content-column.browser.test.tsx`, `chat-context-growth.test.ts`, `chat-pane-child-roster.test.ts`, `chat-projection-run-id.test.ts`, `chat-reasoning.test.ts`, `chat-sessions-yield.test.ts`, `chat-silent-turn-activity.node.test.ts`, `chat-spawned-subagent.test.ts`, `chat-subagent-wait.test.ts`, `chat-system-notice.test.ts`, `chat-thread-grouping.test.ts`, `chat-thread-handoff.test.ts`, `chat-thread-incremental.test.ts`, `chat-thread-inline-view.test.ts`, `chat-thread-inline.test.ts`, `chat-thread-input-order.test.ts`, `chat-thread-live-final.test.ts`, `chat-thread-onset.test.ts`, `chat-thread-permissions.test.ts`, `chat-thread-queued-input.test.ts`, `chat-thread-reply-attribution.test.ts`, `chat-thread-retention.test.ts`, `chat-thread-search.test.ts`, `chat-thread-tool-coalescing.test.ts`, `chat-thread.commentary.test.ts`, `chat-thread.question.test.ts`, `chat-thread.test.ts`, `chat-tool-activity-coalesce.test.ts`, `chat-tool-output-identity.test.ts`, `message-derived-cache.test.ts`, `scroll.test.ts`, `user-message-content.test.ts`

### U06 Route resolution, page shell and split layout

- Target folder: `ui-angular/src/app/pages/chat/route-page/`
- Difficulty: L. Depends on: U01; `ChatPaneInputs` and `ChatPaneHandle` from U07 (use a stub first).
- Scope: Both routes (`chat` and `dashboard` faces of one component), session reference resolution, terminal route views, split panes, retained sessions, prefetch.

User-visible features and states:

- Session link opens by main, full key, short id or slug; the URL is replaced with the canonical form.
- Ambiguous link: list of matching sessions to choose from.
- Missing session: explanation with "go to main" and "view sessions". Unavailable home and route error: alert.
- Shared catalog link: resolves the source or shows invalid or unavailable.
- Loading: route skeleton; a pending new session shows its creation progress, retry and discard.
- Text typed in the boot composer stays available for copying when the route ends in a terminal view.
- Split view: split right or down, resize, close, drag a session onto a pane edge. Below 1100 px only one pane is shown.
- Up to three recent sessions per pane stay mounted but hidden.

Interface to provide:

```ts
type ChatRouteData = ...; // unchanged from route-loader.ts, discriminated by kind
resolveChatRoute(context, location): Promise<ChatRouteData>;
class ChatPageComponent {}
// commands through UI_COMMAND_EVENT: navigate, split, focus, close-pane
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (24 files, 2,653 lines): `catalog-message-id.ts` 6, `chat-canonical-location.ts` 32, `chat-header-viewers-snapshot.ts` 26, `chat-page-close-focus.ts` 79, `chat-page-navigation.ts` 121, `chat-page-retained-sessions.ts` 532, `chat-page-types.ts` 13, `chat-snapshot-prewarm.ts` 120, `chat-typing-presence.ts` 57, `route-draft-focus-handoff.ts` 147, `route-draft.ts` 44, `route-loader-ambiguous.ts` 90, `route-loader-catalog-share.runtime.ts` 326, `route-loader-catalog-share.ts` 37, `route-loader-context.ts` 13, `route-loader-session-reference.ts` 113, `route-loader-short-cache.ts` 149, `route-loader-short-resolve.ts` 161, `session-route-data.ts` 48, `session-snapshot-prewarm.ts` 125, `split-drop-zone.ts` 20, `split-layout-persistence.ts` 118, `split-layout-types.ts` 17, `split-layout.ts` 259
- **import-R1** (3 files, 950 lines): `route-loader.ts` 640, `route.ts` 88, `session-prefetch-history.ts` 222
- **port-copy** (1 files, 9 lines): `route-entry.ts` 9
- **rewrite** (11 files, 2,707 lines): `chat-drop-preview.tsx` 73, `chat-page-drop-indicator.ts` 147, `chat-page-pane-render.tsx` 431, `chat-page-state.ts` 794, `chat-page.tsx` 47, `chat-viewer-presence.ts` 39, `pending-session-create.tsx` 359, `route-view.tsx` 153, `session-prefetch.ts` 511, `session-route-choices.tsx` 112, `template-setup-composer.tsx` 41

- Gateway method names present in these files: `chat.history`, `sessions.resolve`. Parameter types: section 5.
- Gateway events: `models.snapshot` and session changes through the prefetch owner; reconnect re-runs `verifyChatSessionRoute`.
- URL parameters: `draft`, `message`, and the parameters named by `SESSION_COMPOSER_FOCUS_PARAM` (value `1`), `SESSION_DASHBOARD_EXPANDED_PARAM` (value `expanded`), `SESSION_FACE_PREFERENCE_PARAM` (value `1`), `SESSION_NAVIGATION_KEY_PARAM` in `ui/src/lib/sessions/route-navigation.ts`; `INTERNAL_SESSION_PATH_PARAM` in `ui/src/app-route-paths.ts`; the catalog key from `ui/src/lib/sessions/catalog-key.ts`. Draft and focus are removed from the URL once consumed.
- `components/` modules imported by value (owned by the chat components spec): `chat-composer-questions.ts`, `chat-composer.tsx`, `chat-details-desktop-loader.ts`, `chat-lazy-boundary.tsx`, `chat-pane-header.tsx`, `chat-pane-mobile-header.tsx`, `chat-working-indicator.tsx`.
- i18n prefixes (static uses): `chat.sessionRoute`, `chat.splitView`, `nav.resize`, `newSession.tryAgain`, `newSession.discardUnsavedAndReload`, `common.retry`, `connection.reconnecting`, `agentChip.creatingAgent`, `newSession.starting`, `newSession.title`, `newSession.createFailed`, `newSession.placementCancelled`, `chat.queue`, `agentChip.newAgent`.
- Shared UI needed: choice list, empty state with two actions, alert, page skeleton, resizable split container, drop-zone overlay, creation progress panel.

- The loader key is Gateway presentation scope, bridged path and search. An Angular resolver must rerun on the same three inputs and must not remount the page on a replace-only canonical redirect.
- Keep `route-draft-focus-handoff.ts` and `chat-page-retained-sessions.ts` unchanged; both are free of Solid.
- Never destroy a pane that still holds a queued-message edit, staged attachments or an open MCP app: call the handle first.

Tests that describe behaviour (23): `chat-page-close-route.test.ts`, `chat-page-navigation.test.ts`, `chat-page-pending-retention.test.ts`, `chat-page-retained-sessions.test.ts`, `chat-page-session-refresh.test.ts`, `chat-page.test.ts`, `composer-editor-focus-drop.browser.test.ts`, `route-loader-catalog-share.test.ts`, `route-pending-create.test.ts`, `route-prepared-identity.test.ts`, `route-resolution-handoff.test.ts`, `route-resolution-identity.test.ts`, `route-resolution.test.ts`, `route-subscription-preload.test.ts`, `route-warm-boot.test.ts`, `route.test.ts`, `session-prefetch-lifecycle.test.ts`, `session-prefetch-retirement.test.ts`, `session-prefetch.test.ts`, `session-snapshot-prewarm.test.ts`, `split-drop-zone.test.ts`, `split-layout.test.ts`, `template-setup-composer.test.ts`

### U07 Pane state owner and lifecycle

- Target folder: `ui-angular/src/app/pages/chat/pane/`
- Difficulty: XL. Depends on: U01 to U05; ports from U08 and U09.
- Scope: One pane: creates the state host, wires Gateway events, session switching, retained presentation, catalog sessions, model and talk state, and assembles the props for the view. This is the critical path.

User-visible features and states:

- Session switch without losing the draft; hidden panes pause reads and resume when presented.
- Read-only reasons: archived, view-only catalog session, subagent session, no participation, missing scope, provider paused.
- Restart recovery and quiet-run check (5 s poll while visible); relative times refresh every 60 s.
- Session read acknowledgement, pull request list, branch dismissal, restore of an archived session.
- Real-time talk start and stop, including errors.

Interface to provide:

```ts
interface ChatPaneInputs { paneId; sessionKey; agentId; presented; visuallyPresented; active; draft;
  routeMessageId; focusComposer; ownsRouteComposer; dashboardExpanded; routeFace; compact; onboarding;
  chatMessagesBySession; sessionSnapshotStore; /* full list: chat-pane-inputs.ts */ }
interface ChatPaneHandle { adoptPrefetchedHistory; prepareForEviction; discardStagedAttachments;
  resumeStagedAttachments; captureNavigationFace; focusComposerInput; stageSelectionComment; startRealtimeTalk;
  readonly transcriptLoading; transcriptReady; historyRecovering; conversationPresented; hasQueuedMessageEdit;
  runActivity; composerReady; composerElement; composerRestored; headerElement; updateComplete }
interface PaneCore { /* the U07 members listed in section 6, exposed to U08 and U09 */ }
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (8 files, 1,214 lines): `chat-bubble-mode.ts` 62, `chat-pane-active-resources.ts` 422, `chat-pane-elements.ts` 47, `chat-pane-handoff-lifecycle.ts` 64, `chat-pane-inputs.ts` 46, `chat-pane-shared.ts` 289, `chat-state-contract.ts` 114, `chat-state-host.ts` 170
- **import-R1** (7 files, 2,090 lines): `chat-pane-attachment-handoff.ts` 435, `chat-pane-run-recovery.ts` 230, `chat-pane-startup-subscriptions.ts` 152, `chat-pane-state.ts` 241, `chat-realtime.ts` 337, `chat-session.ts` 546, `chat-state-route.ts` 149
- **import-R2** (2 files, 1,229 lines): `chat-state-events.ts` 468, `chat-state-refresh.ts` 761
- **port-copy** (14 files, 7,023 lines): `chat-pane-boot-composer.ts` 48, `chat-pane-catalog.ts` 456, `chat-pane-context.ts` 663, `chat-pane-history.ts` 629, `chat-pane-lifecycle.ts` 795, `chat-pane-reply-navigation.ts` 139, `chat-pane-retained-presentation.ts` 768, `chat-pane-session-creation.ts` 380, `chat-pane-session-observation.ts` 758, `chat-pane-session.ts` 543, `chat-pane-snapshot-hydration.ts` 114, `chat-pane-state-owner.ts` 806, `chat-state-controller.ts` 709, `reveal-original-message.ts` 215
- **rewrite** (7 files, 3,116 lines): `chat-pane-layout-render.ts` 682, `chat-pane-layout-view.tsx` 162, `chat-pane-presentation.ts` 27, `chat-pane-render.ts` 808, `chat-pane-runtime-view.tsx` 541, `chat-pane.tsx` 177, `chat-state-page.ts` 719

- Gateway method names present in these files: `chat.history`, `chat.send`, `session.typing`, `sessions.create`, `sessions.files.list`, `sessions.groups.create`, `sessions.patch`, `sessions.patchMany`, `sessions.reset`, `sessions.usage`, `talk.config`, `talk.dictation.recovery`. Parameter types: section 5.
- Gateway events: all pane events: `agent.identity.changed`, `presence`, `session.suggestion`, `session.reaction`, `session.typing`, `session.approval`, `session.message`, `sessions.changed`, `sessions.catalog.routes.changed`, `node.runnerInventory.changed`, `models.snapshot`.
- Permission checks present: `canCallGatewayMethod`, `canPresentGatewayMethod`, `hasOperatorAdminAccess`, `hasOperatorSelfReadAccess`, `hasOperatorWriteAccess`, `isGatewayMethodAdvertised`, `operator.admin`, `operator.read`, `operator.write`, `readSessionMethodAccess`, `readSessionMethodScopeAccess`. `readChatPaneRouteMutationAccess` gives separate access for model, effort, context window and permission changes. Full access needs `operator.admin`.
- `components/` modules imported by value (owned by the chat components spec): `chat-attachment-admission.ts`, `chat-attachment-href.ts`, `chat-attachment-reads.ts`, `chat-composer-questions.ts`, `chat-composer-state.ts`, `chat-details-geometry.ts`, `chat-details.tsx`, `chat-lazy-boundary.tsx`, `chat-message-confirmation-view.tsx`, `chat-message-media.ts`, `chat-pane-header.tsx`, `chat-picker-overlay.ts`, `chat-pull-requests.ts`, `chat-selection-attachment.ts`, `chat-session-workspace-state.ts`, `chat-session-workspace.ts`, `chat-thread-interactions.ts`, `chat-transcript-controller.ts`, `chat-transcript-scroll-events.ts`, `chat-welcome.ts`, `chat-work-context-attachment.ts`, `private-composer-recovery-dialog.tsx`.
- `talk/` modules imported by value (owned by the talk spec): `chat-actions-runtime.ts`, `chimes-gesture.ts`, `conversation-state.ts`, `level.ts`.
- i18n prefixes (static uses): `chat.sessionRoute`, `chat.modelControls`, `chat.messages`, `chat.catalog`, `chat.sendErrors`, `chat.thread`, `chat.sessionSharing`, `chat.archivedSessionDisabled`, `common.unarchive`, `chat.view`, `chat.queue`, `chat.privateDraftReload`, `sessionsView.user`, `chat.historyRequestTimedOut`.
- Shared UI needed: pane container with header, transcript, composer and side regions; no controls of its own.

- Replace the 23-class inheritance chain with composition: one `PaneCore` plus U08 and U09 feature objects. The chain switches between this unit, U08 and U09 eleven times, so inheritance cannot be split between agents.
- Suggested internal order for the one agent: (1) `chat-state-*` host, page and controller; (2) state owner, session, history, snapshot hydration; (3) lifecycle, context, observation, creation, catalog; (4) `chat-pane-render` props assembly.
- Dispatch the same DOM events as today: `openclaw-chat-route-ready`, `openclaw-chat-transcript-loading-changed`, `openclaw-chat-pane-lifecycle-changed`, `openclaw-chat-history-recovery-changed`, `openclaw-chat-run-activity-changed`, `openclaw:queued-edit-retention-change`.
- If this must be split further, step 1 is the only clean cut.

Tests that describe behaviour (96): `chat-bubble-mode.test.ts`, `chat-composer-recovery.test.ts`, `chat-composer-subagent.test.ts`, `chat-dialog-preparation.test.tsx`, `chat-fallback-divider.node.test.ts`, `chat-footer-layout.browser.test.ts`, `chat-footer-view.test.ts`, `chat-github-publication.test.ts`, `chat-inline-command-readiness.test.ts`, `chat-message-access.test.ts`, `chat-message-footer-actions.browser.test.ts`, `chat-metadata-session-facts.test.ts`, `chat-model-controls-search.test.ts`, `chat-model-runtime.test.ts`, `chat-page-attachment-handoff.test.ts`, `chat-page-draft-commit.test.ts`, `chat-page-pending-create.test.ts`, `chat-page-snapshot-custody.test.ts`, `chat-pane-active-resources.test.ts`, `chat-pane-attachment-handoff.test.tsx`, `chat-pane-catalog-disconnect.test.ts`, `chat-pane-catalog-poll.test.ts`, `chat-pane-catalog-terminal.test.ts`, `chat-pane-catalog.test.ts`, `chat-pane-first-run-welcome.test.ts`, `chat-pane-frame-updates.browser.test.tsx`, `chat-pane-handoff-retirement.test.ts`, `chat-pane-history-autofill.test.ts`, `chat-pane-history-continuation.test.tsx`, `chat-pane-history-cursor-custody.test.ts`, `chat-pane-history-issuance.test.ts`, `chat-pane-history-loading.test.ts`, `chat-pane-history-maintenance.test.tsx`, `chat-pane-history-navigation-handoff.test.tsx`, `chat-pane-history-reply.test.ts`, `chat-pane-history-retired-successor.test.tsx`, `chat-pane-history-settlement.browser.test.tsx`, `chat-pane-history-staged-retirement.test.tsx`, `chat-pane-history-submission.test.ts`, `chat-pane-history.test.ts`, `chat-pane-keyboard-focus.test.tsx`, `chat-pane-keyboard.browser.test.tsx`, `chat-pane-lifecycle.test.ts`, `chat-pane-model-catalog.test.ts`, `chat-pane-offline-metadata.test.ts`, `chat-pane-panel-delivery.test.tsx`, `chat-pane-parent-session.test.ts`, `chat-pane-permission-failure-ownership.test.ts`, `chat-pane-reconnect-details.test.ts`, `chat-pane-retained-presentation.test.ts`, `chat-pane-run-activity.test.ts`, `chat-pane-scroll-cache.test.ts`, `chat-pane-session-access.test.ts`, `chat-pane-session-appearance.test.ts`, `chat-pane-session-hydration.test.ts`, `chat-pane-session-settings-materialization.test.ts`, `chat-pane-session.catalog-attachments.test.ts`, `chat-pane-settings-error-ownership.test.ts`, `chat-pane-settings-ownership.test.ts`, `chat-pane-settings-publication.test.ts`, `chat-pane-settings-receipt-errors.test.ts`, `chat-pane-snapshot-hydration.test.ts`, `chat-pane-startup-publication.test.ts`, `chat-pane-state.test.ts`, `chat-pane-swarm-startup.test.ts`, `chat-pane-system-info.test.ts`, `chat-pane-tool-icons.test.tsx`, `chat-pane-transcript-mount.test.tsx`, `chat-pane-unmaterialized-settings.test.ts`, `chat-pane-voice-settings.test.ts`, `chat-pane.read-marker.test.ts`, `chat-pane.session-discussion.test.tsx`, `chat-pane.test.ts`, `chat-plan-usage-refresh.test.ts`, `chat-provider-icon-lazy.test.tsx`, `chat-realtime-adopt.test.ts`, `chat-realtime-handoff.test.ts`, `chat-realtime.test.ts`, `chat-recording-api-key.test.ts`, `chat-responsive.browser.test.ts`, `chat-rhythm-alignment.browser.test.ts`, `chat-run-spacing.browser.test.ts`, `chat-scoped-history.test.ts`, `chat-search-layout.browser.test.ts`, `chat-settings-reconciliation.test.ts`, `chat-shared-publication.test.ts`, `chat-state-bootstrap-identity.test.ts`, `chat-state-lightbox.test.tsx`, `chat-state-queued-edit.test.ts`, `chat-state-render-lifecycle.test.ts`, `chat-state-required-worker.test.ts`, `chat-state-route.test.ts`, `chat-talk-reconciliation.browser.test.ts`, `chat-working-indicator.browser.test.ts`, `critical-observer-notice.e2e.test.ts`, `participant-boot-boundary.node.test.ts`

### U08 Header and session features

- Target folder: `ui-angular/src/app/pages/chat/session-features/`
- Difficulty: XL. Depends on: U01; `PaneCore` from U07; panel port from U09.
- Scope: Pane header, session menu, sharing, suggestions, typing, reactions, placement, GitHub publication, model and permission controls, provider review, model setup, usage limits, avatars, export.

User-visible features and states:

- Header: title rename, people, presence, branch, panel buttons, overflow menu, archived state.
- Session menu: rename, move to project, group, fork, archive, delete, reveal file, copy, export; blocked items state why.
- Sharing: members, access level, public link with confirm, evidence; suggestions to add, accept or dismiss; typing names.
- Reactions per message with optimistic update and rollback.
- Placement: dispatch, reclaim, stop with confirm, retry, restart.
- Provider review: paused, waiting, stopped with or without findings, continue, queue held.
- Model setup required, usage limit dialog with copy and manage actions, missing voice API key.

Interface to provide:

```ts
interface PaneSessionFeatures {
  header(): Signal<ChatPaneHeaderModel>; menu(): Signal<readonly SessionMenuEntry[]>;  // names to define
  onGatewayEvent(event: GatewayEventFrame): void;
  setModel; setEffort; setContextWindow; setPermission;
  react(messageId: string, emoji: string): Promise<void>;
  captureConnectionScope(); isConnectionScopeCurrent(scope); publishHeaderError(message, scope?, visible?);
  dispose(): void;
}
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (24 files, 2,177 lines): `chat-automation-card-placement.ts` 62, `chat-automation-creation-projection.ts` 111, `chat-automation-projection-loader.ts` 54, `chat-billing-recovery.ts` 16, `chat-child-questions.ts` 81, `chat-created-automation-receipts.ts` 190, `chat-export.runtime.ts` 14, `chat-export.ts` 58, `chat-model-setup.ts` 152, `chat-observer-display.ts` 12, `chat-observer.ts` 19, `chat-pane-catalog-continuation.runtime.ts` 63, `chat-pane-header-access.ts` 40, `chat-pane-header-identity.ts` 59, `chat-pane-header-memo.ts` 16, `chat-pane-placement.ts` 322, `chat-pane-presence.ts` 60, `chat-pane-publication.ts` 97, `chat-pane-session-menu-contract.ts` 95, `chat-pane-session-operations.ts` 209, `chat-progress.ts` 247, `chat-pull-request-refresh.ts` 125, `export.ts` 67, `voice-api-key-navigation.ts` 8
- **import-R1** (8 files, 843 lines): `chat-pane-header-people.ts` 134, `chat-pane-progress-actions.ts` 83, `chat-pane-session-operations.runtime.ts` 174, `chat-pane-session-presentation.ts` 78, `chat-pane-sharing-operations.ts` 151, `chat-progress-card-runtime.ts` 59, `chat-provider-review.ts` 107, `chat-welcome-start.ts` 57
- **import-R2** (3 files, 440 lines): `chat-assistant-identity.ts` 43, `chat-avatar.ts` 296, `chat-pane-native-session-actions.ts` 101
- **port-copy** (9 files, 4,058 lines): `chat-menu-warmup.ts` 21, `chat-pane-header.ts` 695, `chat-pane-placement.runtime.ts` 152, `chat-pane-reactions.ts` 360, `chat-pane-session-controls.ts` 664, `chat-pane-session-menu-actions.ts` 454, `chat-pane-session-menu.ts` 375, `chat-pane-sharing-actions.ts` 613, `chat-pane-sharing.ts` 724
- **rewrite** (9 files, 1,913 lines): `chat-avatar-view.tsx` 354, `chat-pane-header-layout.ts` 459, `chat-pane-header-view.tsx` 37, `chat-pane-model-control.tsx` 28, `chat-pane-session-panel-toggle.ts` 318, `chat-provider-review-controller.tsx` 566, `chatgpt-usage-limit.tsx` 85, `session-approval-notice.tsx` 21, `voice-api-key-notice.tsx` 45

- Gateway method names present in these files: `chat.history`, `chat.pendingInputs.dismiss`, `chat.send`, `chat.steerNow`, `environments.list`, `openclaw.setup.welcome.start`, `session.members.add`, `session.members.listEvidence`, `session.members.remove`, `session.publicShare.set`, `session.reactions.list`, `session.reactions.set`, `session.suggestions.add`, `session.suggestions.list`, `session.suggestions.resolve`, `session.typing`, `session.visibility.set`, `sessions.dispatch`, `sessions.files.reveal`, `sessions.github.options`, `sessions.github.publish`, `sessions.observer.visibility`, `sessions.patch`, `sessions.providerReview.continue`, `sessions.reclaim`, `worktrees.branches`, `worktrees.list`. Parameter types: section 5.
- Gateway events: `session.suggestion`, `session.reaction`, `session.typing`, `presence`, `sessions.changed` with reason `sharing` or `profile-identity`.
- Permission checks present: `canCallGatewayMethod`, `hasOperatorAdminAccess`, `hasOperatorReadAccess`, `hasOperatorWriteAccess`, `invitedSessionAccess`, `isGatewayMethodAdvertised`, `operator.read`, `operator.sessions.write`, `operator.write`, `readChatSessionActionAccess`, `readSessionMethodAccess`, `readSessionMethodScopeAccess`. The UI checks publish, reclaim and pending-input actions with `operator.sessions.write`. File reveal, typing, reactions, public share, members, suggestions and publish are shown only when the Gateway advertises the method.
- `components/` modules imported by value (owned by the chat components spec): `chat-author-avatar-view.tsx`, `chat-composer-plus-menu.tsx`, `chat-composer-state.ts`, `chat-effort-picker.tsx`, `chat-header-session-menu.ts`, `chat-header-session-menu.tsx`, `chat-model-account-control.ts`, `chat-model-catalog-presentation.ts`, `chat-model-controls.tsx`, `chat-model-picker.tsx`, `chat-pull-requests.ts`, `chat-session-sharing-shared.tsx`, `chat-session-workspace-state.ts`, `chat-session-workspace.ts`, `move-to-project-dialog.tsx`, `session-worker-stop-dialog.tsx`.
- i18n prefixes (static uses): `chat.providerReview`, `chat.usageLimit`, `sessionsView.actionUnavailable`, `sessionsView.actionRequiresConnection`, `chat.sessionSharing`, `chat.messages`, `chat.modelControls`, `modelSetup.required`, `chat.sessionHeader`, `common.loading`, `chat.sendErrors`, `chat.voiceApiKey`, `sessionsView.copyTranscriptChanged`, `chat.recovery`.
- Shared UI needed: editable title, overflow menu with disabled reasons, avatar stack, member list with role select, confirm dialogs, model and effort pickers, inline notices.

- Every mutation captures the connection scope and header owner first and reports only if both still match.
- `chat-avatar-view.tsx` has many importers. Deliver its replacement (same exports) before the rest of this unit.

Tests that describe behaviour (33): `chat-avatar-publication.test.ts`, `chat-avatar.test.tsx`, `chat-child-questions.test.ts`, `chat-created-automation-receipts.node.test.ts`, `chat-export.test.ts`, `chat-model-setup.test.ts`, `chat-observer.test.ts`, `chat-pane-header-access.test.ts`, `chat-pane-model-control.test.tsx`, `chat-pane-placement-composer.test.ts`, `chat-pane-placement-policy.test.ts`, `chat-pane-placement-restart.test.ts`, `chat-pane-placement-retry.test.ts`, `chat-pane-placement-stop.test.ts`, `chat-pane-placement.test.ts`, `chat-pane-presence.test.ts`, `chat-pane-publication.test.ts`, `chat-pane-reactions.test.ts`, `chat-pane-session-controls.pending-inputs.test.ts`, `chat-pane-session-controls.permissions.node.test.ts`, `chat-pane-session-controls.test.tsx`, `chat-pane-session-panel-toggle.test.tsx`, `chat-pane-session-presentation.test.ts`, `chat-pane-sharing-events.test.ts`, `chat-pane-sharing.test.ts`, `chat-pane-stop.test.ts`, `chat-progress.test.ts`, `chat-provider-review-controller.test.ts`, `chat-provider-review.test.ts`, `chat-pull-request-refresh.test.ts`, `chatgpt-usage-limit.test.tsx`, `export.test.ts`, `session-approval-notice.test.tsx`

### U09 Side panels, board, details and mobile host

- Target folder: `ui-angular/src/app/pages/chat/panels/`
- Difficulty: XL. Depends on: U01; `PaneCore` from U07.
- Scope: Side region layout and panel state: details, files, subagents, processes, side chat, discussion, board, browser annotation, plugin panels, MCP app view, mobile sheet. Panel contents live in `components/`.

User-visible features and states:

- Tabbed side region: open, close, reorder, resize, expand, dock side, new tab, close all, saved default view.
- Narrow screens use a sheet with back navigation and scroll fades.
- Subagents: roster, activity, stop with confirm, reader; outdated roster state.
- Processes: list, stop, stop-not-requested error, live refresh.
- Discussion: connect, disconnected, open external. Board: show, update, pin widget, reset with confirm.
- Session files and generated outputs, including empty and loading states.

Interface to provide:

```ts
interface PanePanels {
  readonly layout: Signal<SidebarLayout>; readonly mobileHost: Signal<...>;
  open(panel: string): void; close(panel: string): void; toggleConversation(): void; isShown(slot: string): boolean;
  openCompanion(...): void; showSubagents(...): void; showDashboard(...): void; resolveBoardView();
  dispose(): void;
}
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **import** (24 files, 2,764 lines): `browser-annotation-admission.ts` 30, `chat-mobile-host-release.ts` 48, `chat-mobile-host.ts` 58, `chat-mobile-people.ts` 167, `chat-mobile-scroll-fades.runtime.ts` 136, `chat-mobile-scroll-fades.ts` 35, `chat-pane-board-panel.ts` 61, `chat-pane-browser-annotation.ts` 78, `chat-pane-discussion-state.ts` 54, `chat-pane-embedded-types.ts` 109, `chat-pane-panel-shortcuts.ts` 56, `chat-pane-panel-source.ts` 49, `chat-pane-workspace-links.ts` 29, `chat-tool-icon-artwork.ts` 78, `link-favicon-cache.ts` 112, `processes-panel-data.ts` 447, `side-chat-split.ts` 96, `sidebar-layout-geometry.ts` 106, `sidebar-layout-legacy-migration.ts` 72, `sidebar-layout-normalize.ts` 172, `sidebar-layout-persistence.ts` 99, `sidebar-layout-types.ts` 43, `sidebar-layout.ts` 435, `subagents-panel-activity.ts` 194
- **import-R1** (6 files, 2,648 lines): `chat-mobile-people-mentions.ts` 102, `chat-pane-discussion-panel.ts` 73, `side-chat.runtime.ts` 449, `subagents-panel-children.ts` 714, `subagents-panel-data.ts` 917, `subagents-panel-selection.ts` 393
- **import-R2** (6 files, 899 lines): `chat-details-outputs-binding.ts` 172, `chat-pane-embedded-panels.ts` 154, `chat-pane-rails.ts` 127, `chat-pane-resource-presentation.ts` 99, `chat-pane-sidebar-layout.ts` 196, `link-favicon-loader.ts` 151
- **port-copy** (5 files, 1,837 lines): `chat-pane-attachment-catalog.ts` 191, `chat-pane-board.ts` 734, `chat-pane-browser-annotation-render.ts` 114, `chat-pane-discussion.ts` 121, `chat-pane-side-panels.ts` 677
- **rewrite** (15 files, 2,890 lines): `board-session-surface.tsx` 63, `chat-board-reset-confirmation.tsx` 46, `chat-browser-panel-load.ts` 55, `chat-details-mobile-host-content.tsx` 634, `chat-details-output-icons.tsx` 10, `chat-mobile-host.runtime.tsx` 524, `chat-pane-embedded-view.tsx` 348, `chat-pane-files-panel.tsx` 130, `chat-pane-mcp-app.ts` 275, `chat-pane-plugin-panel.tsx` 20, `chat-pane-sidebar-view.tsx` 440, `chat-pane-surfaces.tsx` 37, `chat-panel-header-actions.tsx` 21, `chat-subagent-reader-header.tsx` 126, `chat-tool-icon-controller.ts` 161

- Gateway method names present in these files: `board.get`, `board.update`, `board.widget.appView`, `board.widget.put`, `chat.history`, `chat.message.get`, `plugins.list`, `session.discussion.info`, `session.discussion.open`, `sessions.create`, `sessions.describe`, `sessions.patch`, `sessions.processes.list`, `sessions.processes.stop`, `sessions.resolve`, `tools.effective`. Parameter types: section 5.
- Gateway events: `sessions.processes.changed`, `session.tool`, `sessions.changed`.
- Permission checks present: `canCallGatewayMethod`, `canPresentGatewayMethod`, `hasOperatorApprovalsAccess`, `hasOperatorReadAccess`, `hasOperatorSelfReadAccess`, `isGatewayMethodAdvertised`, `operator.read`, `operator.sessions.write`, `operator.write`, `readChatSessionActionAccess`, `readSessionMethodAccess`, `readSessionMethodScopeAccess`. Board read needs the self-read scope; the UI checks board edits with `operator.sessions.write`, and approvals access decides whether widget grants are offered. The Gateway asks `operator.write` for process stop. Board widget, discussion and MCP methods are gated by advertisement.
- `components/` modules imported by value (owned by the chat components spec): `chat-activity-headline-selection.ts`, `chat-attachment-admission.ts`, `chat-attachment-file-icon-solid.tsx`, `chat-attachment-viewport.ts`, `chat-attachments.ts`, `chat-author-avatar-view.tsx`, `chat-composer-state.ts`, `chat-context-panel.tsx`, `chat-detail-slot-view.tsx`, `chat-details-mobile-content.tsx`, `chat-details-processes-presentation.ts`, `chat-details.tsx`, `chat-files-panel.tsx`, `chat-lazy-boundary.tsx`, `chat-message-media.ts`, `chat-processes-panel.tsx`, `chat-processes-presentation.ts`, `chat-pull-requests.ts`, `chat-session-panel.tsx`, `chat-session-sharing-mobile-adapter.ts`, `chat-session-workspace-panel.ts`, `chat-session-workspace-reader.ts`, `chat-session-workspace-state.ts`, `chat-session-workspace.ts`, `chat-sidebar-region.runtime.tsx`, `chat-subagent-avatar.tsx`, `chat-subagent-mobile-header.tsx`, `chat-subagents-panel.tsx`, `chat-thread-interactions.ts`, `chat-transcript-attachments.ts`, `session-automation-inventory.tsx`, `session-discussion-panel.tsx`.
- i18n prefixes (static uses): `chat.sidePanel`, `chat.sessionHeader`, `chat.subagentsPanel`, `chat.sessionDetails`, `chat.board`, `chat.mobileDetails`, `common.loading`, `chat.sessionSharing`, `sessionHovercard.pullRequests`, `chat.pullRequests`, `chat.runControls`, `newSession.createFailed`, `common.cancel`, `sessionProgressCard.composerTitle`.
- Shared UI needed: tab strip with reorder, resizable region, bottom sheet, tree or list of files, status rows with action, embedded frame host, destructive confirm.

- Layout arithmetic, migration and persistence (`sidebar-layout*.ts`) are pure. Import them; do not restate them.
- Side chat owns a second conversation with its own state (`side-chat.runtime.ts`). It must not share the pane state object.
- The MCP app frame must unmount before its pane is evicted.

Tests that describe behaviour (38): `board-session-surface.test.tsx`, `chat-browser-panel-load.test.tsx`, `chat-details-outputs-binding.test.tsx`, `chat-mobile-host-release.test.ts`, `chat-mobile-host.test.ts`, `chat-mobile-people.test.tsx`, `chat-mobile-scroll-fades.test.ts`, `chat-pane-attachment-catalog.test.ts`, `chat-pane-board.loading.test.tsx`, `chat-pane-board.test.tsx`, `chat-pane-browser-annotation-lifecycle.test.ts`, `chat-pane-browser-annotation.test.ts`, `chat-pane-embedded-panels.test.ts`, `chat-pane-full-message-loader.test.ts`, `chat-pane-mcp-app.test.ts`, `chat-pane-mobile-chrome-loading.test.tsx`, `chat-pane-panel-presentation.test.ts`, `chat-pane-panel-toolbar.test.ts`, `chat-pane-plugin-panel.test.tsx`, `chat-pane-side-panels.test.ts`, `chat-pane-sidebar-layout.lazy.test.tsx`, `chat-pane-sidebar-layout.test.tsx`, `chat-pane-sidebar-toggle.test.ts`, `chat-pane-sidebar-view.test.tsx`, `chat-pane-terminal.test.ts`, `chat-review-file-actions.test.tsx`, `chat-state-resource-layout.test.ts`, `chat-tool-icon-controller.test.ts`, `dashboard-presentation-defaults.test.ts`, `link-favicon-cache.test.ts`, `link-favicon-loader.browser.test.ts`, `link-favicon-loader.test.ts`, `processes-panel-data.test.ts`, `sidebar-layout-legacy-migration.test.ts`, `sidebar-layout-persistence.test.ts`, `sidebar-layout.test.ts`, `subagents-panel-activity.test.ts`, `subagents-panel-data.test.ts`

### U10 Conversation view shell and notices

- Target folder: `ui-angular/src/app/pages/chat/view/`
- Difficulty: L. Depends on: U05 item types, U07 props; transcript, composer and search components from the components spec.
- Scope: The visible conversation frame: transcript region, notices around it, composer region, footer and system notice bodies.

User-visible features and states:

- Skip-to-composer link, search shortcut, Escape clears the reply target, drop files anywhere in the conversation.
- History failure inline above cached rows, or full height with Retry when nothing is loaded; focus moves to the result.
- Scroll-to-latest button with a new-message state.
- Notices: disk space, worker runtime install progress, run error with copy and details, workspace conflict with git commands, provider policy, failed placement (retry, discard, discard and reload), participant approval, provider review, guest welcome.
- Footer: approvals, pull requests, publication confirm, suggestions, browser sign-in.
- Plugins can replace the `transcript` and `composer` regions.

Interface to provide:

```ts
class ChatViewComponent { readonly props = input.required<ChatProps>(); } // ChatProps from chat-view-frame.ts
createChatViewFrame(...) // rewrite createMemo and merge as computed and plain objects
```

Source files (all in `ui/src/pages/chat/`, name and line count):

- **rewrite** (7 files, 2,706 lines): `chat-footer-session-notices.tsx` 129, `chat-notice-content.tsx` 457, `chat-view-frame.ts` 463, `chat-view-notices-content.tsx` 581, `chat-view-notices.tsx` 140, `chat-view-transcript.tsx` 182, `chat-view.tsx` 754

- Gateway method names present in these files: none. Parameter types: section 5.
- `components/` modules imported by value (owned by the chat components spec): `chat-activity-pills-visibility.ts`, `chat-attachment-card-solid.tsx`, `chat-attachments.ts`, `chat-browser-sign-in.tsx`, `chat-comment-controller.tsx`, `chat-composer-disabled-banner.tsx`, `chat-composer-plugin-contributions.tsx`, `chat-composer-question.tsx`, `chat-composer-regions.tsx`, `chat-composer-state.ts`, `chat-composer.tsx`, `chat-conversation-history-error.tsx`, `chat-conversation-presentation.ts`, `chat-guest-welcome.tsx`, `chat-image-lightbox.ts`, `chat-import-boundary.tsx`, `chat-lazy-boundary.tsx`, `chat-message-deferred.tsx`, `chat-message-send-status-view.tsx`, `chat-notice-view.tsx`, `chat-publication-confirmations.tsx`, `chat-pull-requests-content.tsx`, `chat-pull-requests.ts`, `chat-search-highlight.ts`, `chat-selection-annotations.tsx`, `chat-selection-attachment.ts`, `chat-selection-popup.tsx`, `chat-session-suggestions.solid.tsx`, `chat-thread-interactions.ts`, `chat-thread-view.tsx`, `chat-transcript-search.tsx`, `chat-workspace-conflict.tsx`.
- i18n prefixes (static uses): `chat.systemNotice`, `chat.workspaceConflict`, `chat.workerRuntimeInstall`, `chat.actions`, `chat.providerPolicy`, `common.retry`, `chat.queue`, `common.loading`, `chat.composer`, `chat.copyError`, `chat.errorDetails`, `newSession.createFailed`, `newSession.discardUnsavedAndReload`, `chat.errorStartSummary`.
- Shared UI needed: inline notification with actions, expandable details, full-height error state, floating action button, drop overlay, progress row, code snippet with copy.

- `chat-notice-content.tsx` holds about 60 `chat.systemNotice.*` texts and text parsing. Move the parsing (`automationAlert` and similar) to a plain module; only `NoticeBody` needs a component.
- Markup stays neutral until the Carbon MCP is connected.

Tests that describe behaviour (21): `chat-view-goals.test.ts`, `chat-view-notices.browser.test.tsx`, `chat-view-notices.test.tsx`, `chat-view.activity-headline.test.ts`, `chat-view.async-questions.test.ts`, `chat-view.attachment-paste.test.ts`, `chat-view.cancellation.test.ts`, `chat-view.comment-pins.test.ts`, `chat-view.contention.test.ts`, `chat-view.cron-attribution.test.ts`, `chat-view.loading.test.tsx`, `chat-view.pagination.test.ts`, `chat-view.placement-cache.test.ts`, `chat-view.plugin-identity.test.tsx`, `chat-view.plugin-questions.test.ts`, `chat-view.preamble.test.ts`, `chat-view.publication-confirmation.test.ts`, `chat-view.queued-attachments.test.ts`, `chat-view.startup.test.ts`, `chat-view.test.ts`, `chat-view.transcript-search.test.ts`

## 8. Order

1. Foundation: done (section 1). Open: substitutes for `confirm-dialog.ts` and `markdown-live-loader.ts`, and the application context.
2. U01.
3. In parallel: U02, U03, U04, U05, and U06 against a stub pane. One agent also writes the ports from section 6 (they are in `src/app/chat/contracts`).
4. U07, U08 and U09, against the ports from section 6. U08 delivers the avatar replacement first. They can overlap in time, but the imports run U07 -> U08 and U07 -> U09, so U07 closes last. `INDEX.md` schedules them that way.
5. U10, once `ChatProps` and the transcript and composer components exist. Its notices can start in step 3.

## 9. Not read, and not verified

Read in full: the route files, `chat-history*.ts` (most), `chat-gateway.ts`, `chat-live-events.runtime.ts`, `chat-run-presentation.ts`, `chat-send-submit.ts`, `chat-send-request.ts`, `chat-send-actions.ts`, `chat-queue.ts`, `chat-view.tsx`, `chat-view-notices.tsx`, `chat-view-frame.ts`, `chat-state-events.ts`, `chat-state-page.ts`, `chat-page-state.ts`, `chat-pane-runtime-view.tsx`.

Read in part: `chat-outbox-owner.ts`, `chat-outbox-drain.ts`, `chat-history-subscription.ts`, `chat-pane-history.ts`, `chat-pane-lifecycle.ts`, `chat-pane-state-owner.ts`, `chat-pane-render.ts`, `chat-page-retained-sessions.ts`, `chat-page-pane-render.tsx`, `composer-persistence.ts`, `run-lifecycle.ts`, `chat-notice-content.tsx`, `chat-view-notices-content.tsx`.

Not opened beyond imports, exported names, method names, scopes or i18n keys: everything else. By area:

- U01: `session-snapshot-*.ts`.
- U02: `tool-stream*.ts`, `stream-*.ts`, `history-merge.ts`, `chat-reconnect-reply*.ts`, `chat-quiet-run.runtime.ts`.
- U03: `chat-outbox-readiness.ts`, `chat-send-delivery*.ts`, `chat-command-*.ts`, `chat-pending-inputs*.ts`, `chat-outbox-recovery*.tsx`.
- U04: dictation, attachments, goals, capability host, creation handoff.
- U05: all `chat-thread*`, activity, subagent, turn and scroll files.
- U06: `session-prefetch*.ts`, `split-layout*.ts`, `pending-session-create.tsx`.
- U07: context, session, catalog, creation, observation and retained-presentation classes, `chat-state-controller.ts`, `chat-state-refresh.ts`, `chat-realtime.ts`.
- U08 and U09: almost all files. Their feature lists come from names, methods and i18n keys, so treat them as a checklist to confirm.
- Test bodies, the two top-level CSS files (`chat-pane-header-presence.css` for U08, `chatgpt-usage-limit.css` for U08), and the insides of `components/` and `talk/`.

Tests are assigned to units by file name, then by imports. 76 had neither match and were placed by name prefix, so check those with the neighbouring unit. Test-support files are not listed.

No unit has been built or tested in Angular.

import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { hasModalSurface } from "@ui/components/overlay-registry.ts";
import {
  captureSessionMutationScope,
  isSessionMutationScopeCurrent,
} from "@ui/components/session-mutation-scope.ts";
import type { SidebarSessionMutationResult } from "@ui/components/app-sidebar-session-types.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { resolveSessionRenamePatch, resolveSessionRenameValue } from "@ui/lib/session-rename.ts";
import {
  areUiSessionKeysEquivalent,
  canArchiveSessionRow,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import { readSystemInfo } from "@ui/lib/system-info.ts";
import type { ChatCommandDispatchResult } from "@ui/pages/chat/chat-commands.ts";
import type {
  ChatHeaderSessionActionSource,
  ContinueInTerminalDialogState,
  HeaderMenuAction,
  HeaderSessionOperation,
} from "@ui/pages/chat/chat-pane-session-menu-contract.ts";
import { chatSessionPresentationTitle } from "@ui/pages/chat/chat-pane-session-presentation.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { ChatPaneHeaderAction } from "@ui/pages/chat/components/chat-pane-header.types.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PaneSources } from "./pane-parts";

registerChatSessionEnglish();

const COPIED_MS = 1_500;
const loadActions = () => import("@ui/pages/chat/chat-pane-session-menu-actions.ts");

type ActionOwner = ReturnType<ChatHeaderSessionActionSource["readOwner"]>;
export type SessionPathEntry = { loading?: boolean; path?: string | null };
type BranchEntry = { loading?: boolean; value?: string | null };

export interface SessionActions {
  /** Operating system of the gateway. */
  readonly platform: Signal<string | null>;
  readonly worktreePaths: Signal<ReadonlyMap<string, SessionPathEntry>>;
  /** Git branch by workspace folder, for sessions without a worktree. */
  readonly branches: Signal<ReadonlyMap<string, BranchEntry>>;
  readonly copiedAction: Signal<ChatPaneHeaderAction | null>;
  /** The session whose title is being edited. */
  readonly renaming: Signal<Pick<GatewaySessionRow, "key" | "sessionId" | "label"> | null>;
  readonly renameValue: Signal<string>;
  /** The shell command that continues the session, while its dialog is open and still correct. */
  readonly continueCommand: Signal<string | null>;

  canArchive(row: GatewaySessionRow): boolean;
  handleArchiveShortcut(event: KeyboardEvent): boolean;
  fork(title?: string): Promise<ChatCommandDispatchResult>;
  /** Runs an entry of the session menu. Reports its own errors. */
  run(
    action: HeaderMenuAction,
    row: GatewaySessionRow,
  ): Promise<SidebarSessionMutationResult | void>;
  beginRename(row: GatewaySessionRow): void;
  setRenameValue(value: string): void;
  commitRename(): void;
  cancelRename(): void;
  closeContinueInTerminal(): void;
  /** Copies the path or branch, or shows the folder on the gateway's computer. */
  runWorkspaceAction(
    action: ChatPaneHeaderAction,
    row: GatewaySessionRow,
    workspaceRoot: string | null,
    branch: string | null,
  ): void;
  loadPlatform(): Promise<void>;
  /** What the header menu shows about the workspace. Call it when the menu opens. */
  loadWorkspace(
    row: GatewaySessionRow,
    agentWorkspace: string | undefined,
    workspaceGit: boolean,
  ): Promise<void>;
  /** Ends an edited title that can no longer be saved. */
  followGateway(): void;
  /** Forgets what an earlier connection said about folders, branches and the platform. */
  forgetWorkspace(): void;
}

/** What the user can do with the session of this pane, and the state of those actions. */
export function createSessionActions(core: PaneCore, sources: PaneSources): SessionActions {
  const { context, host } = core;
  const { gateway } = context;
  const platform = signal<string | null>(null);
  const worktreePaths = signal<Map<string, SessionPathEntry>>(new Map());
  const branches = signal<Map<string, BranchEntry>>(new Map());
  const copiedAction = signal<ChatPaneHeaderAction | null>(null);
  const renaming = signal<Pick<GatewaySessionRow, "key" | "sessionId" | "label"> | null>(null);
  const renameValue = signal("");
  const continueInTerminal = signal<ContinueInTerminalDialogState | null>(null);
  let initialRenameValue = "";
  let copiedTimer: number | undefined;
  let renameOwner = { client: gateway.snapshot.client, scope: gatewayPresentationScope(gateway) };

  const outcomeOwner = () => untracked(core.headerOutcomeOwner);
  const mainKey = () =>
    resolveUiConfiguredMainKey({
      agentsList: context.agents.state.agentsList,
      hello: gateway.snapshot.hello,
    });
  const patchAccess = (
    row: { key: string },
    patch: Record<string, unknown>,
    session: GatewaySessionRow | undefined,
    allowDeferred = true,
  ) =>
    readSessionMethodAccess(gateway.snapshot, {
      method: "sessions.patch",
      params: { key: row.key, ...patch },
      sessionScope: true,
      session,
      allowDeferred,
    });

  const canArchive = (row: GatewaySessionRow) =>
    !row.archived &&
    !context.sessions.archiveVisibility(row.key) &&
    canArchiveSessionRow(row, mainKey()) &&
    patchAccess(row, { archived: true }, row).allowed;

  const captureScope = (allowDeferred = false) =>
    captureSessionMutationScope(context, {
      epoch: untracked(core.connectionGeneration),
      allowDeferred,
      selectedAgentId: context.agentSelection.state.selectedId ?? "main",
      signal: core.mutationSignal(),
    });
  const isCurrent: ActionOwner["isHeaderSessionActionCurrent"] = (scope, owner) =>
    core.ownsHeaderOutcome(owner) && isSessionMutationScopeCurrent(context, scope);

  const beginRename = (row: GatewaySessionRow) => {
    const access = patchAccess(row, { label: null }, row);
    if (!access.allowed) {
      core.publishHeaderError(access.reason, undefined, true);
      return;
    }
    const { key, sessionId, label } = row;
    initialRenameValue = resolveSessionRenameValue(row);
    renaming.set({ key, sessionId, label });
    renameValue.set(initialRenameValue);
  };

  const draftControllers = new WeakMap<AbortSignal, AbortController>();
  /** The operations of ui/src take a controller, of which they only read the signal. */
  const draftController = () => {
    const source = core.draftSignal();
    let controller = draftControllers.get(source);
    if (!controller) {
      const linked = new AbortController();
      if (source.aborted) {
        linked.abort(source.reason);
      } else {
        source.addEventListener("abort", () => linked.abort(source.reason), { once: true });
      }
      draftControllers.set(source, linked);
      controller = linked;
    }
    return controller;
  };

  const owner: ActionOwner = {
    context,
    get state() {
      return core.alive() ? host : undefined;
    },
    get mergedChrome() {
      return untracked(core.mergedChrome);
    },
    get headerOutcomeOwner() {
      return outcomeOwner();
    },
    changeHeaderPlacement: (row, mode) => core.placement.change(row, mode),
    canArchiveHeaderSession: canArchive,
    beginHeaderRename: beginRename,
    ownsHeaderOutcome: (key) => core.ownsHeaderOutcome(key),
    openContinueInTerminalDialog: (row, readCommand) => {
      const scope = core.captureConnectionScope();
      const result = scope && readCommand(row, scope.client);
      if (!scope || !result?.ok) {
        return;
      }
      continueInTerminal.set({
        readCommand,
        qualifiedSessionKey: result.qualifiedSessionKey,
        selectedGatewayUrl: gateway.connection.gatewayUrl,
        clientGatewayUrl: scope.client.gatewayUrl,
        scope,
      });
    },
    publishHeaderError: (error, key) => core.publishHeaderError(error, key),
    get presented() {
      return untracked(core.presented);
    },
    get paneId() {
      return untracked(core.inputs.paneId);
    },
    get onPaneSessionChange() {
      return untracked(core.inputs.onPaneSessionChange);
    },
    get headerSessionDraftAbortController() {
      return draftController();
    },
    resolveHeaderSessionTitle: (row) =>
      chatSessionPresentationTitle(host, row, untracked(core.inputs.sessionKey)),
    isHeaderSessionActionCurrent: isCurrent,
    captureHeaderSessionActionScope: captureScope,
  };

  /** From a shortcut or a command. The owner is captured before the code of the action loads. */
  const runShortcut = async (
    row: GatewaySessionRow,
    action: Extract<HeaderSessionOperation, { kind: "fork" | "toggle-archived" }>,
  ): Promise<ChatCommandDispatchResult> => {
    const scope = captureScope(action.kind === "toggle-archived");
    if (!scope) {
      core.publishHeaderError(t("sessionsView.actionRequiresConnection"));
      return "failed";
    }
    const admission = {
      scope,
      owner: outcomeOwner(),
      draftSignal: core.draftSignal(),
      fork:
        action.kind === "fork"
          ? { state: host, sessionId: host.currentSessionId, agentId: resolveChatAgentId(host) }
          : undefined,
    };
    const captured = { ...row };
    try {
      const { runHeaderSessionMutation } = await retryControlUiImport(loadActions);
      const result = await runHeaderSessionMutation(owner, action, captured, admission);
      return result === "completed" ? "completed" : result === "stale" ? "cancelled" : "failed";
    } catch (error) {
      if (action.kind === "fork") {
        throw error;
      }
      if (isCurrent(scope, admission.owner)) {
        core.publishHeaderError(error, admission.owner);
      }
      return "failed";
    }
  };

  const loadPlatform = async (): Promise<void> => {
    const client = untracked(core.connectedClient);
    if (!client) {
      return;
    }
    const generation = untracked(core.connectionGeneration);
    const value = await readSystemInfo(gateway)
      .then((sample) => sample.value.platform)
      .catch(() => null);
    if (
      core.alive() &&
      untracked(core.connectedClient) === client &&
      untracked(core.connectionGeneration) === generation
    ) {
      platform.set(value);
    }
  };

  const reveal = async (row: GatewaySessionRow): Promise<void> => {
    const key = outcomeOwner();
    try {
      const { revealHeaderWorkspace } = await retryControlUiImport(loadActions);
      await revealHeaderWorkspace(owner, row, key);
    } catch (error) {
      core.publishHeaderError(error, key);
    }
  };
  const copy = async (action: ChatPaneHeaderAction, value: string): Promise<void> => {
    const key = outcomeOwner();
    const copied = await copyToClipboard(value);
    if (!core.ownsHeaderOutcome(key)) {
      return;
    }
    if (!copied) {
      core.publishHeaderError(t("common.copyFailed"), key);
      return;
    }
    copiedAction.set(action);
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => copiedAction.set(null), COPIED_MS);
  };

  inject(DestroyRef).onDestroy(() => window.clearTimeout(copiedTimer));

  return {
    platform: platform.asReadonly(),
    worktreePaths: worktreePaths.asReadonly(),
    branches: branches.asReadonly(),
    copiedAction: copiedAction.asReadonly(),
    renaming: renaming.asReadonly(),
    renameValue: renameValue.asReadonly(),
    continueCommand: computed(() => {
      const dialog = continueInTerminal();
      const row = sources.row();
      const { client } = sources.gateway();
      core.connectionGeneration();
      if (
        !dialog ||
        !row ||
        !client ||
        !core.isConnectionScopeCurrent(dialog.scope) ||
        gateway.connection.gatewayUrl !== dialog.selectedGatewayUrl ||
        client.gatewayUrl !== dialog.clientGatewayUrl
      ) {
        return null;
      }
      const result = dialog.readCommand(row, client);
      return result.ok && result.qualifiedSessionKey === dialog.qualifiedSessionKey
        ? result.command
        : null;
    }),
    canArchive,
    handleArchiveShortcut: (event) => {
      if (!matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.archiveSession, event)) {
        return false;
      }
      const row = selectedChatSessionRow(host);
      if (
        !event.repeat &&
        !event.defaultPrevented &&
        untracked(core.active) &&
        untracked(core.presented) &&
        !untracked(core.inputs.onboarding) &&
        !hasModalSurface(core.element.ownerDocument) &&
        row &&
        canArchive(row)
      ) {
        event.preventDefault();
        void runShortcut(row, { kind: "toggle-archived" });
      }
      return true;
    },
    fork: async (title) => {
      const row = selectedChatSessionRow(host);
      if (!row || host.sessionsLoading || row.modelSelectionLocked === true) {
        core.publishHeaderError(t("common.refresh"));
        return "failed";
      }
      return runShortcut(row, { kind: "fork", title });
    },
    run: async (action, row) => {
      const key = outcomeOwner();
      try {
        const { runChatHeaderSessionAction } = await retryControlUiImport(loadActions);
        // The user may have left the session while the code was loading.
        return core.ownsHeaderOutcome(key)
          ? await runChatHeaderSessionAction(owner, action, row)
          : "stale";
      } catch (error) {
        core.publishHeaderError(error, key);
        return undefined;
      }
    },
    beginRename,
    setRenameValue: (value) => renameValue.set(value),
    commitRename: () => {
      const session = untracked(renaming);
      const { hello, phase } = gateway.snapshot;
      if (!session || (phase !== "connected" && !hello)) {
        return;
      }
      const patch = resolveSessionRenamePatch(
        untracked(renameValue),
        initialRenameValue,
        session.label,
      );
      renaming.set(null);
      if (!patch) {
        return;
      }
      const access = patchAccess(
        session,
        patch,
        host.sessionsResult?.sessions.find(
          (row) =>
            areUiSessionKeysEquivalent(row.key, session.key) && row.sessionId === session.sessionId,
        ),
      );
      if (!access.allowed) {
        core.publishHeaderError(access.reason, undefined, true);
        return;
      }
      const key = outcomeOwner();
      void context.sessions
        .patch(session.key, patch, {
          agentId: resolveChatAgentId(host),
          expectedSessionId: session.sessionId,
        })
        .catch((error: unknown) => core.publishHeaderError(error, key));
    },
    cancelRename: () => renaming.set(null),
    closeContinueInTerminal: () => continueInTerminal.set(null),
    runWorkspaceAction: (action, row, workspaceRoot, branch) => {
      const value =
        action === "copy-path" ? workspaceRoot : action === "copy-branch" ? branch : null;
      if (value) {
        void copy(action, value);
      } else if (action === "reveal" && workspaceRoot) {
        void reveal(row);
      }
    },
    loadPlatform,
    loadWorkspace: async (row, agentWorkspace, workspaceGit) => {
      if (!untracked(core.connectedClient)) {
        return;
      }
      const key = outcomeOwner();
      const loadingPlatform = loadPlatform();
      try {
        const { loadHeaderWorkspaceData } = await retryControlUiImport(loadActions);
        const headerPresentation = {
          get worktreePaths() {
            return untracked(worktreePaths);
          },
          set worktreePaths(next) {
            worktreePaths.set(next);
          },
          get branches() {
            return untracked(branches);
          },
          set branches(next) {
            branches.set(next);
          },
        };
        await loadHeaderWorkspaceData(
          { context, ownsHeaderOutcome: owner.ownsHeaderOutcome, headerPresentation },
          row,
          agentWorkspace,
          workspaceGit,
          key,
        );
      } catch (error) {
        core.publishHeaderError(error, key);
      }
      await loadingPlatform;
    },
    forgetWorkspace: () => {
      worktreePaths.set(new Map());
      branches.set(new Map());
      platform.set(null);
    },
    followGateway: () => {
      const { client, phase } = gateway.snapshot;
      const scope = gatewayPresentationScope(gateway);
      const replaced = renameOwner.client !== client || renameOwner.scope !== scope;
      renameOwner = { client, scope };
      const session = untracked(renaming);
      if (!session) {
        return;
      }
      const row = host.sessionsResult?.sessions.find(
        (candidate) => candidate.key === session.key && candidate.sessionId === session.sessionId,
      );
      if (
        replaced ||
        (phase === "connected" && !patchAccess(session, { label: null }, row, false).allowed)
      ) {
        renaming.set(null);
      }
    },
  };
}

import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { buildControlUiSessionPath } from "@openclaw/session-url-contract";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol/schema/sessions-sharing";
import { isIncognitoSessionKey } from "@openclaw-src/shared/incognito-session-key.js";
import type {
  GatewaySessionRow,
  SessionMembersListEvidenceResult,
  SessionVisibility,
} from "@ui/api/types.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { withoutMemberInvitations } from "@ui/lib/chat/human-mentions.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { canInviteNewFromMentions } from "@ui/lib/openclaw-id/mention-invite-availability.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import {
  areUiSessionKeysEquivalent,
  parseAgentSessionKey,
  uiConversationMatches,
} from "@ui/lib/sessions/session-key.ts";
import { readSessionChangedEvent } from "@ui/lib/sessions/session-row-reconcile.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { ChatHeaderSharingSnapshot } from "@ui/pages/chat/chat-header-viewers-snapshot.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import { ChatPaneHeaderMemo } from "@ui/pages/chat/chat-pane-header-memo.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import type { ChatPaneConnectionScope, PaneCore } from "../../../chat/contracts/pane-core";
import type { PaneSharingState } from "../../../chat/contracts/pane-session-features";
import type { PaneSources } from "./pane-parts";
import {
  canManageChatSessionSharing,
  type ChatSessionSharingOutcome,
  type ChatSessionSharingProps,
  type ChatSessionSharingState,
  type PreparedChatSessionSharing,
} from "./substitutes/session-sharing-shared";

registerChatSessionEnglish();

const SESSION_MEMBERS_LIST_METHOD = "session.members.listEvidence";
const SHARING_METHODS = [
  SESSION_MEMBERS_LIST_METHOD,
  "session.visibility.set",
  "session.members.add",
  "session.members.remove",
  "session.members.setAccess",
  "session.members.revokeToolGrant",
  "session.publicShare.set",
];

const loadSharingOperations = () => import("@ui/pages/chat/chat-pane-sharing-operations.ts");

export type SessionToolGrantActions = {
  disabledReason?: string;
  onRevoke?: (identityId: string, tool: string) => Promise<ChatSessionSharingOutcome>;
  onClear?: (identityId: string, tools: readonly string[]) => Promise<boolean>;
};

export type SessionSharingChange =
  | { visibility: SessionVisibility }
  | { identityId: string; member: boolean }
  | { identityId: string; access: SessionMemberPermissionLevel }
  | { identityId: string; tool: string; coveredByRole?: true };

export type SessionSharingPresentation = Pick<
  ChatSessionSharingProps,
  "personActivity" | "ownerViewing" | "showOwner"
>;

export interface SessionSharing {
  stateOf(sessionKey: string): PaneSharingState | undefined;
  /** Undefined when the gateway cannot share this session. Tracks what it reads. */
  prepare(
    row: GatewaySessionRow | undefined,
    presentation?: SessionSharingPresentation,
  ): PreparedChatSessionSharing | undefined;
  /** What to show until the sharing state of a restored session is known. */
  placeholder(
    row: GatewaySessionRow | undefined,
    control: ChatSessionSharingProps | undefined,
  ): ChatHeaderSharingSnapshot | undefined;
  /** Saves what `placeholder` shows after the next reload, once it is known. */
  rememberPlaceholder(
    row: GatewaySessionRow | undefined,
    control: ChatSessionSharingProps | undefined,
  ): void;
  toolGrantActions(row: GatewaySessionRow): SessionToolGrantActions;
  readonly mentionInvitations: Signal<{
    readonly inviteAccessAvailable: boolean;
    readonly inviteNew: boolean;
    readonly members: SessionMembersListEvidenceResult["members"] | undefined;
  }>;
  load(row: GatewaySessionRow, force?: boolean): Promise<void>;
  mutate(row: GatewaySessionRow, change: SessionSharingChange): Promise<ChatSessionSharingOutcome>;
  setPublicShare(row: GatewaySessionRow, enabled: boolean): Promise<ChatSessionSharingOutcome>;
  copyPublicLink(row: GatewaySessionRow): Promise<ChatSessionSharingOutcome>;
  /** `payload` of sessions.changed; undefined invalidates every session. */
  invalidate(payload: unknown): void;
  /** Forgets everything, because another connection may answer differently. */
  reset(): void;
}

/** Visibility, members, tool grants and public link of the sessions this pane shows. */
export function createSessionSharing(core: PaneCore, sources: PaneSources): SessionSharing {
  const { host } = core;
  const gatewaySnapshot = () => core.context.gateway.snapshot;
  const states = signal<ReadonlyMap<string, ChatSessionSharingState>>(new Map());
  const hydrationTargets = new Map<string, string>();
  const memo = new ChatPaneHeaderMemo<PreparedChatSessionSharing>();

  const agentIdOf = (sessionKey: string) =>
    sessionKey === "global" ? resolveChatAgentId(host) : parseAgentSessionKey(sessionKey)?.agentId;
  const cacheKeyOf = (sessionKey: string) => `${agentIdOf(sessionKey) ?? ""}\0${sessionKey}`;
  const readState = (cacheKey: string) => untracked(states).get(cacheKey);

  const setState = (cacheKey: string, state: ChatSessionSharingState) => {
    states.update((current) => new Map(current).set(cacheKey, state));
    if (cacheKey !== cacheKeyOf(host.sessionKey)) {
      return;
    }
    for (const draft of [host, host.chatInputRecall?.draft]) {
      if (draft) {
        draft.chatMentions = withoutMemberInvitations(draft.chatMentions, state.result?.members);
      }
    }
  };
  const deleteState = (cacheKey: string) =>
    states.update((current) => {
      const next = new Map(current);
      next.delete(cacheKey);
      return next;
    });

  /** The row as it is listed now, if it is still the same session and the user may manage it. */
  const currentRow = (
    scope: ChatPaneConnectionScope,
    row: GatewaySessionRow,
  ): GatewaySessionRow | null => {
    const current = scope.state.sessionsResult?.sessions.find((candidate) =>
      areUiSessionKeysEquivalent(candidate.key, row.key),
    );
    if (!current || !canManageChatSessionSharing(row) || !canManageChatSessionSharing(current)) {
      return null;
    }
    if (current === row) {
      return current;
    }
    const sessionId = row.sessionId?.trim();
    return sessionId && sessionId === current.sessionId?.trim() ? current : null;
  };
  const owns = (scope: ChatPaneConnectionScope, row: GatewaySessionRow) =>
    core.ownsHeaderOutcomeScope(scope) && currentRow(scope, row) !== null;

  const publicUrl = (scope: ChatPaneConnectionScope, row: GatewaySessionRow) => {
    const { gateway } = scope.context;
    const controlUiUrl = gateway.snapshot.hello?.controlUiUrl;
    const base = controlUiUrl ?? scope.client.gatewayUrl ?? gateway.connection.gatewayUrl;
    const url = new URL(base || window.location.href);
    url.protocol = url.protocol.replace(/^ws/u, "http");
    const path = buildControlUiSessionPath({
      namespace: "chat",
      sessionKey: row.key,
      fallbackAgentId: agentIdOf(row.key),
      basePath: controlUiUrl ? url.pathname : scope.context.basePath,
      displayName: row.label || row.displayName,
      shortIdLength: 32,
    });
    return path ? new URL(path, url.origin).href : undefined;
  };

  const fail = (
    scope: ChatPaneConnectionScope,
    cacheKey: string,
    sessionKey: string,
    error: unknown,
  ) => {
    if (!core.ownsHeaderOutcomeScope(scope)) {
      return;
    }
    setState(cacheKey, {
      ...(readState(cacheKey) ?? {}),
      loading: false,
      error: formatUiError(error),
    });
    if (areUiSessionKeysEquivalent(host.sessionKey, sessionKey)) {
      core.publishHeaderError(error, scope.headerOutcomeOwner);
    }
  };
  const outcomeOf = (cacheKey: string): ChatSessionSharingOutcome => {
    const error = readState(cacheKey)?.error;
    return error ? { status: "failed", error } : { status: "success" };
  };

  const load = async (row: GatewaySessionRow, force = false): Promise<void> => {
    const scope = core.captureConnectionScope();
    const target = scope ? currentRow(scope, row) : null;
    if (
      !scope ||
      !target ||
      !readSessionMethodAccess(scope.context.gateway.snapshot, {
        method: SESSION_MEMBERS_LIST_METHOD,
        requiredScope: "operator.read",
      }).allowed
    ) {
      return;
    }
    const cacheKey = cacheKeyOf(target.key);
    const cached = readState(cacheKey);
    if (cached?.loading && !force) {
      return;
    }
    if (target.sessionId) {
      hydrationTargets.set(cacheKey, target.sessionId);
    }
    const current = cached?.sessionId === target.sessionId ? cached : undefined;
    const completion = Promise.withResolvers<void>();
    const loading: ChatSessionSharingState = {
      ...current,
      loading: true,
      error: undefined,
      read: completion.promise,
    };
    const ownsLoading = () => readState(cacheKey) === loading;
    setState(cacheKey, loading);
    try {
      let next: ChatSessionSharingState;
      try {
        const agentId = agentIdOf(target.key);
        const result = await scope.client.request<SessionMembersListEvidenceResult>(
          SESSION_MEMBERS_LIST_METHOD,
          { sessionKey: target.key, ...(agentId ? { agentId } : {}) },
        );
        next = {
          loading: false,
          sessionId: target.sessionId,
          result,
          ...(result.publicShare ? { publicUrl: publicUrl(scope, target) } : {}),
        };
      } catch (error) {
        next = { ...current, loading: false, error: formatUiError(error) };
      }
      if (!owns(scope, target) || !ownsLoading()) {
        if (core.isConnectionScopeCurrent(scope) && ownsLoading()) {
          deleteState(cacheKey);
        }
        return;
      }
      delete next.read;
      setState(cacheKey, next);
    } finally {
      completion.resolve();
    }
  };

  const mutate = async (
    row: GatewaySessionRow,
    change: SessionSharingChange,
  ): Promise<ChatSessionSharingOutcome> => {
    const scope = core.captureConnectionScope();
    const target = scope ? currentRow(scope, row) : null;
    if (!scope || !target) {
      return { status: "unavailable" };
    }
    if ("visibility" in change && change.visibility === target.visibility) {
      return { status: "unchanged" };
    }
    const agentId = agentIdOf(target.key);
    const cacheKey = cacheKeyOf(target.key);
    const method =
      "visibility" in change
        ? "session.visibility.set"
        : "access" in change
          ? "session.members.setAccess"
          : "tool" in change
            ? "session.members.revokeToolGrant"
            : change.member
              ? "session.members.add"
              : "session.members.remove";
    const params = {
      sessionKey: target.key,
      ...("visibility" in change
        ? { visibility: change.visibility }
        : {
            identityId: change.identityId,
            ...("access" in change ? { access: change.access } : {}),
            ...("tool" in change ? { tool: change.tool } : {}),
            ...("coveredByRole" in change ? { coveredByRole: change.coveredByRole } : {}),
          }),
      ...(agentId ? { agentId } : {}),
    };
    if (
      (("access" in change || "tool" in change) &&
        isGatewayMethodAdvertised(gatewaySnapshot(), method) !== true) ||
      !readSessionMethodAccess(gatewaySnapshot(), { method, requiredScope: "operator.write" })
        .allowed
    ) {
      return { status: "unavailable" };
    }
    const previous = readState(cacheKey);
    if (previous?.loading) {
      return { status: "unavailable" };
    }
    const pending: ChatSessionSharingState = { ...previous, loading: true, error: undefined };
    setState(cacheKey, pending);
    try {
      const { mutateSessionSharing } = await retryControlUiImport(loadSharingOperations);
      return await mutateSessionSharing(scope, target, method, params, {
        agentId,
        visibilityChanged: "visibility" in change,
        isCurrent: () => owns(scope, target),
        currentRow: () => currentRow(scope, target),
        ownsHeader: () => core.ownsHeaderOutcomeScope(scope),
        reload: (next) => load(next, true),
        fail: (error) => fail(scope, cacheKey, target.key, error),
        outcome: () => outcomeOf(cacheKey),
      });
    } catch (error) {
      if (!owns(scope, target)) {
        return { status: "stale" };
      }
      fail(scope, cacheKey, target.key, error);
      return { status: "failed", error: formatUiError(error) };
    } finally {
      if (readState(cacheKey) === pending) {
        if (previous) {
          setState(cacheKey, previous);
        } else {
          deleteState(cacheKey);
        }
      }
    }
  };

  const setPublicShare = async (
    row: GatewaySessionRow,
    enabled: boolean,
  ): Promise<ChatSessionSharingOutcome> => {
    const scope = core.captureConnectionScope();
    const target = scope ? currentRow(scope, row) : null;
    const expectedSessionId = target?.sessionId;
    if (!scope || !target || !expectedSessionId) {
      return { status: "unavailable" };
    }
    const access = () =>
      readSessionMethodAccess(gatewaySnapshot(), {
        method: "session.publicShare.set",
        requiredScope: "operator.write",
      }).allowed;
    const isCurrent = () =>
      core.ownsHeaderOutcomeScope(scope) &&
      currentRow(scope, target)?.sessionId === expectedSessionId &&
      areUiSessionKeysEquivalent(scope.state.sessionKey, target.key);
    const cacheKey = cacheKeyOf(target.key);
    const previous = readState(cacheKey);
    if (!access() || !isCurrent() || previous?.loading) {
      return { status: "unavailable" };
    }
    const pending: ChatSessionSharingState = { ...previous, loading: true, error: undefined };
    setState(cacheKey, pending);
    try {
      const operations = await retryControlUiImport(loadSharingOperations);
      return await operations.setSessionPublicShare(scope, target, {
        enabled,
        expectedSessionId,
        agentId: agentIdOf(target.key),
        previous,
        isCurrent,
        access,
        setState: (state) => setState(cacheKey, state),
        invalidateHydration: () => void hydrationTargets.delete(cacheKey),
        reload: (next) => load(next, true),
        outcome: () => outcomeOf(cacheKey),
      });
    } catch (error) {
      if (!isCurrent()) {
        return { status: "stale" };
      }
      fail(scope, cacheKey, target.key, error);
      return { status: "failed", error: formatUiError(error) };
    } finally {
      if (readState(cacheKey) === pending) {
        setState(cacheKey, { ...previous, loading: false });
      }
    }
  };

  const copyPublicLink = async (row: GatewaySessionRow): Promise<ChatSessionSharingOutcome> => {
    const scope = core.captureConnectionScope();
    const target = scope ? currentRow(scope, row) : null;
    const expectedSessionId = target?.sessionId;
    if (
      !scope ||
      !target ||
      !expectedSessionId ||
      !readState(cacheKeyOf(row.key))?.result?.publicShare
    ) {
      return { status: "unavailable" };
    }
    const isCurrent = () =>
      core.ownsHeaderOutcomeScope(scope) &&
      currentRow(scope, target)?.sessionId === expectedSessionId;
    try {
      const url = readState(cacheKeyOf(target.key))?.publicUrl ?? publicUrl(scope, target);
      if (!url) {
        return { status: "unavailable" };
      }
      const copied = await copyToClipboard(url, isCurrent);
      if (!isCurrent()) {
        return { status: "stale" };
      }
      const message = t(copied ? "common.copied" : "common.copyFailed");
      showToast({ severity: copied ? "success" : "error", message });
      return copied ? { status: "success" } : { status: "failed", error: message };
    } catch (error) {
      if (!isCurrent()) {
        return { status: "stale" };
      }
      core.publishHeaderError(error);
      return { status: "failed", error: formatUiError(error) };
    }
  };

  const toolGrantActions = (row: GatewaySessionRow): SessionToolGrantActions => {
    const snapshot = sources.gateway();
    const method = "session.members.revokeToolGrant";
    if (isGatewayMethodAdvertised(snapshot, method) !== true) {
      return {};
    }
    const access = readSessionMethodAccess(snapshot, { method, requiredScope: "operator.write" });
    return {
      ...(access.allowed
        ? {
            onClear: async (identityId: string, tools: readonly string[]) => {
              for (const tool of tools) {
                const { status } = await mutate(row, { identityId, tool, coveredByRole: true });
                if (status !== "success" && status !== "unchanged") {
                  return false;
                }
              }
              return true;
            },
          }
        : { disabledReason: access.reason }),
      onRevoke: (identityId: string, tool: string) => mutate(row, { identityId, tool }),
    };
  };

  const readSnapshotOf = (sessionKey: string) =>
    readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey });

  const prepare = (
    row: GatewaySessionRow | undefined,
    presentation: SessionSharingPresentation = {},
  ): PreparedChatSessionSharing | undefined => {
    const snapshot = sources.gateway();
    if (
      !row ||
      !SHARING_METHODS.some((method) => isGatewayMethodAdvertised(snapshot, method) === true)
    ) {
      return undefined;
    }
    const readAccess = readSessionMethodAccess(snapshot, {
      method: SESSION_MEMBERS_LIST_METHOD,
      requiredScope: "operator.read",
    });
    const writeReason = (method: string) => {
      const access = readSessionMethodAccess(snapshot, { method, requiredScope: "operator.write" });
      return access.allowed ? undefined : access.reason;
    };
    const visibilityDisabledReason = writeReason("session.visibility.set");
    const memberAddDisabledReason = writeReason("session.members.add");
    const memberRemoveDisabledReason = writeReason("session.members.remove");
    const memberAccessAvailable =
      isGatewayMethodAdvertised(snapshot, "session.members.setAccess") === true;
    const memberAccessDisabledReason = writeReason("session.members.setAccess");
    const toolGrants = toolGrantActions(row);
    const publicShareDisabledReason =
      !row.sessionId || isIncognitoSessionKey(row.key)
        ? t("chat.sessionSharing.publicUnavailable")
        : writeReason("session.publicShare.set");
    const openDisabledReason =
      readAccess.allowed || visibilityDisabledReason === undefined ? undefined : readAccess.reason;
    const state = states().get(cacheKeyOf(row.key));
    const cached = state?.result ? undefined : readSnapshotOf(row.key);
    const cachedPublished =
      cached?.headerSharing === "public" && cached.sessionId === row.sessionId;
    const allowedVisibilities = snapshot.hello?.policy?.allowedSessionVisibilities;
    const operationSignal = core.mutationSignal();
    return memo.read(
      [
        row,
        ...Object.entries(row).flat(),
        state,
        cachedPublished,
        allowedVisibilities,
        operationSignal,
        readAccess.allowed,
        openDisabledReason,
        visibilityDisabledReason,
        memberAddDisabledReason,
        memberRemoveDisabledReason,
        publicShareDisabledReason,
        presentation.personActivity,
        memberAccessAvailable,
        memberAccessDisabledReason,
        presentation.ownerViewing,
        presentation.showOwner,
        toolGrants.disabledReason,
        Boolean(toolGrants.onRevoke),
      ],
      () => ({
        session: row,
        state,
        cachedPublished,
        allowedVisibilities,
        operationSignal,
        membersAvailable: readAccess.allowed,
        openDisabledReason,
        visibilityDisabledReason,
        memberAddDisabledReason,
        memberRemoveDisabledReason,
        publicShareDisabledReason,
        ...presentation,
        memberAccessDisabledReason,
        onOpen: () => void load(row),
        onVisibilityChange: (visibility) => mutate(row, { visibility }),
        onMemberChange: (identityId, member) => mutate(row, { identityId, member }),
        onMemberAccessChange: memberAccessAvailable
          ? (identityId, access) => mutate(row, { identityId, access })
          : undefined,
        toolGrantRevokeDisabledReason: toolGrants.disabledReason,
        onToolGrantRevoke: toolGrants.onRevoke,
        onToolGrantsClear: toolGrants.onClear,
        onPublicShareChange: (enabled) => setPublicShare(row, enabled),
        onCopyPublicLink: () => copyPublicLink(row),
      }),
    );
  };

  /** Undefined while the sharing state that the gateway reports is not complete. */
  const reportedSharing = (
    row: GatewaySessionRow | undefined,
    control: ChatSessionSharingProps | undefined,
  ): ChatHeaderSharingSnapshot | null | undefined => {
    if (
      !row ||
      !(control || (row.sharingRole !== undefined && !canManageChatSessionSharing(row))) ||
      !host.connected ||
      !host.client?.recoveryScopeReady ||
      chatHistoryRequests(host).initialSnapshotHydration
    ) {
      return undefined;
    }
    if (!control || !canManageChatSessionSharing(row)) {
      return null;
    }
    const published = control.state?.result
      ? control.state.result.publicShare
      : control.cachedPublished;
    return published ? "public" : (row.visibility ?? "shared");
  };

  const syncSelected = (row: GatewaySessionRow | undefined) => {
    const sessionId = row?.sessionId?.trim();
    if (
      !row ||
      !sessionId ||
      !canManageChatSessionSharing(row) ||
      !readSessionMethodAccess(gatewaySnapshot(), {
        method: SESSION_MEMBERS_LIST_METHOD,
        requiredScope: "operator.read",
      }).allowed
    ) {
      return;
    }
    const cacheKey = cacheKeyOf(row.key);
    const current = readState(cacheKey);
    if (hydrationTargets.get(cacheKey) === sessionId && current) {
      return;
    }
    if (current && current.sessionId !== sessionId) {
      deleteState(cacheKey);
    }
    if (!core.sessionDetailsDeferred()) {
      void load(row, true);
    }
  };

  // Follows invalidation as well: the state of the session is read again while it is shown.
  effect(() => {
    states();
    sources.gateway();
    core.sessionDetailsDeferred();
    core.connectionGeneration();
    const row = sources.row();
    if (core.presented()) {
      untracked(() => syncSelected(row));
    }
  });

  return {
    stateOf: (sessionKey) => states().get(cacheKeyOf(sessionKey)),
    prepare,
    placeholder: (row, control) => {
      const saved = readSnapshotOf(host.sessionKey);
      return saved &&
        saved.sessionId === host.currentSessionId &&
        reportedSharing(row, control) === undefined
        ? (saved.headerSharing ?? undefined)
        : undefined;
    },
    rememberPlaceholder: (row, control) => {
      const display = reportedSharing(row, control);
      const target = { sessionKey: host.sessionKey };
      const saved = display === undefined ? undefined : readSnapshotOf(target.sessionKey);
      if (
        display !== undefined &&
        saved &&
        saved.sessionId === host.currentSessionId &&
        saved.headerSharing !== display
      ) {
        cacheChatSessionSnapshot(host.chatMessagesBySession, host, target, {
          ...saved,
          headerSharing: display,
        });
      }
    },
    toolGrantActions,
    mentionInvitations: computed(() => {
      sources.config();
      const snapshot = sources.gateway();
      return {
        inviteAccessAvailable:
          isGatewayMethodAdvertised(snapshot, "session.members.setAccess") === true,
        inviteNew: canInviteNewFromMentions(core.context),
        members: states().get(cacheKeyOf(host.sessionKey))?.result?.members,
      };
    }),
    load,
    mutate,
    setPublicShare,
    copyPublicLink,
    reset: () => {
      hydrationTargets.clear();
      states.set(new Map());
    },
    invalidate: (payload) => {
      const event = readSessionChangedEvent(payload);
      const next = new Map(untracked(states));
      for (const [cacheKey, current] of next) {
        const [agentId, sessionKey] = cacheKey.split("\0");
        if (event && !uiConversationMatches(host, sessionKey, event.key, event.agentId, agentId)) {
          continue;
        }
        next.set(cacheKey, {
          loading: false,
          sessionId: current.sessionId,
          result: current.result,
          publicUrl: current.publicUrl,
        });
        hydrationTargets.delete(cacheKey);
      }
      states.set(next);
    },
  };
}

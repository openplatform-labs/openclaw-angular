import { computed, signal, untracked, type Signal } from "@angular/core";
import type {
  SessionSharingRole,
  SessionSuggestion,
  SessionSuggestionEvent,
  SessionSuggestionResolution,
  SessionSuggestionsListResult,
} from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { hasOperatorWriteAccess } from "@ui/app/operator-access.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import { uiSessionEventMatches } from "@ui/lib/sessions/session-key.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PaneSuggestions } from "../../../chat/contracts/pane-session-features";
import { sessionEventHost, type PaneSources } from "./pane-parts";

registerChatSessionEnglish();

const inOrder = (left: SessionSuggestion, right: SessionSuggestion) =>
  left.createdAt - right.createdAt || left.id.localeCompare(right.id);

export interface SessionSuggestions {
  readonly view: Signal<PaneSuggestions>;
  /** Reads the list again if the conversation or the access to it changed. True if it did. */
  syncTarget(): boolean;
  reset(): void;
  refresh(): Promise<void>;
  handleEvent(event: SessionSuggestionEvent): void;
  add(): Promise<void>;
  resolve(
    suggestion: SessionSuggestion,
    resolution: SessionSuggestionResolution,
    beforeHide?: (composer: HTMLTextAreaElement | null) => void,
  ): Promise<void>;
  close(id: string): void;
}

/** Messages that others propose for a session, and those this user proposes. */
export function createSessionSuggestions(
  core: PaneCore,
  sources: PaneSources,
  hasMultipleIdentities: Signal<boolean>,
): SessionSuggestions {
  const { host } = core;
  const rows = signal<readonly SessionSuggestion[]>([]);
  const liveResolutions = signal<ReadonlyMap<string, boolean>>(new Map());
  const role = signal<SessionSharingRole | undefined>(undefined);
  const resolving = signal<ReadonlyMap<string, { readonly hideRow: boolean }>>(new Map());
  const addOperation = signal<symbol | undefined>(undefined);
  let editOperation: symbol | undefined;
  let target = "";
  let requestVersion = 0;
  let refreshing: { promise: Promise<void>; version: number; again: boolean } | undefined;

  const peek = <T>(source: Signal<T>) => untracked(source);
  const selfId = () => core.context.gateway.snapshot.selfUser?.id;
  const invitedAccess = () => selectedChatSessionRow(host)?.invitedAccess;
  const isShared = () => peek(hasMultipleIdentities) || invitedAccess() !== undefined;
  const isCurrentConversation = (suggestion: Pick<SessionSuggestion, "agentId" | "sessionKey">) =>
    host.connected &&
    uiSessionEventMatches(sessionEventHost(core), suggestion.sessionKey, suggestion.agentId);

  const reset = () => {
    requestVersion += 1;
    if (refreshing) {
      refreshing.again = false;
    }
    rows.set([]);
    liveResolutions.set(new Map());
    role.set(undefined);
    resolving.set(new Map());
    addOperation.set(undefined);
    editOperation = undefined;
  };

  const load = async (version: number): Promise<void> => {
    const requestedTarget = target;
    const scope = core.captureConnectionScope();
    if (
      !scope ||
      !selectedChatSessionRow(host) ||
      !isShared() ||
      !isGatewayMethodAdvertised(scope.context.gateway.snapshot, "session.suggestions.list")
    ) {
      rows.set([]);
      role.set(undefined);
      return;
    }
    const { sessionKey } = host;
    const isCurrent = () => version === requestVersion && requestedTarget === target;
    try {
      const result = await scope.client.request<SessionSuggestionsListResult>(
        "session.suggestions.list",
        { sessionKey, ...scopedAgentParamsForSession(host, sessionKey) },
      );
      if (isCurrent() && core.isConnectionScopeCurrent(scope) && host.sessionKey === sessionKey) {
        rows.set(result.suggestions);
        role.set(result.role);
      }
    } catch {
      if (isCurrent()) {
        rows.set([]);
        role.set(undefined);
      }
    }
  };

  /** One request at a time: what changes during one is read by exactly one more. */
  const refresh = (): Promise<void> => {
    if (refreshing) {
      refreshing.again ||= refreshing.version !== requestVersion;
      return refreshing.promise;
    }
    const version = ++requestVersion;
    const read = { promise: Promise.resolve(), version, again: false };
    refreshing = read;
    read.promise = load(version).finally(() => {
      refreshing = undefined;
      if (read.again && core.alive()) {
        void refresh();
      }
    });
    return read.promise;
  };

  const signatureOf = (row: GatewaySessionRow | undefined) =>
    row
      ? [
          core.connectionGeneration(),
          resolveChatAgentId(host),
          row.key,
          row.sessionId ?? "",
          row.visibility ?? "shared",
          row.sharingRole ?? "owner",
          row.invitedAccess ?? "",
        ].join("\0")
      : "";

  const handleEvent = (event: SessionSuggestionEvent) => {
    const { suggestion } = event;
    if (!isShared() || !isCurrentConversation(suggestion)) {
      return;
    }
    const shouldRefresh = refreshing !== undefined || peek(role) !== undefined;
    requestVersion += 1;
    const own = suggestion.author.id === selfId();
    if (peek(role) === "viewer" && !own) {
      return;
    }
    if (event.action === "resolved" && own && !peek(liveResolutions).has(suggestion.id)) {
      liveResolutions.update((current) => new Map(current).set(suggestion.id, true));
    }
    rows.update((current) => {
      if (event.action !== "added" && own) {
        return current.map((item) => (item.id === suggestion.id ? suggestion : item));
      }
      const others = current.filter((item) => item.id !== suggestion.id);
      return event.action === "added" ? [...others, suggestion].toSorted(inOrder) : others;
    });
    if (shouldRefresh) {
      void refresh();
    }
  };

  const add = async (): Promise<void> => {
    const scope = core.captureConnectionScope();
    const text = host.chatMessage;
    if (
      !scope ||
      !text.trim() ||
      peek(addOperation) ||
      (!peek(hasMultipleIdentities) && invitedAccess() !== "suggest")
    ) {
      return;
    }
    if (host.chatMentions?.length || host.chatAttachments.length > 0) {
      host.setRecoverableChatError(
        t(
          host.chatMentions?.length
            ? "chat.mentions.unsupported"
            : "chat.sessionSuggestions.attachmentsUnsupported",
        ),
      );
      return;
    }
    const { sessionKey } = host;
    const operation = Symbol("session-suggestion-add");
    addOperation.set(operation);
    const isCurrent = () =>
      peek(addOperation) === operation && core.isConnectionScopeCurrent(scope);
    try {
      const { suggestion } = await scope.client.request<{ suggestion: SessionSuggestion }>(
        "session.suggestions.add",
        { sessionKey, text, ...scopedAgentParamsForSession(host, sessionKey) },
      );
      if (!isCurrent() || host.sessionKey !== sessionKey) {
        return;
      }
      if (host.chatMessage === text && !host.chatMentions?.length) {
        host.handleChatDraftChange("", []);
      }
      rows.update((current) => [
        ...current.filter((item) => item.id !== suggestion.id),
        suggestion,
      ]);
    } catch (error) {
      if (isCurrent()) {
        host.setRecoverableChatError(formatUiError(error), error);
      }
    } finally {
      if (peek(addOperation) === operation) {
        addOperation.set(undefined);
      }
    }
  };

  const resolve = async (
    suggestion: SessionSuggestion,
    resolution: SessionSuggestionResolution,
    beforeHide?: (composer: HTMLTextAreaElement | null) => void,
  ): Promise<void> => {
    const scope = core.captureConnectionScope();
    const edit = resolution === "edit" ? Symbol("session-suggestion-edit") : undefined;
    if (
      !scope ||
      peek(resolving).has(suggestion.id) ||
      (edit && editOperation) ||
      !isCurrentConversation(suggestion) ||
      (resolution !== "dismiss" && peek(core.archived))
    ) {
      return;
    }
    const { sessionKey } = host;
    const requestedTarget = target;
    const reader = selfId();
    const operation = {
      hideRow: resolution === "dismiss" && Boolean(reader) && reader !== suggestion.author.id,
    };
    const isCurrent = () =>
      peek(resolving).get(suggestion.id) === operation &&
      core.isConnectionScopeCurrent(scope) &&
      host.sessionKey === sessionKey &&
      target === requestedTarget;
    const previousDraft = edit && {
      text: host.chatMessage,
      mentions: host.chatMentions?.map((mention) => ({ ...mention })) ?? [],
    };
    editOperation = edit ?? editOperation;
    if (operation.hideRow) {
      beforeHide?.(core.composer.element.textarea);
    }
    resolving.update((current) => new Map(current).set(suggestion.id, operation));
    if (edit) {
      host.handleChatDraftChange(suggestion.text, []);
      queueMicrotask(() => core.composer.element.focus());
    }
    try {
      const { suggestion: resolved } = await scope.client.request<{
        suggestion: SessionSuggestion;
      }>("session.suggestions.resolve", {
        sessionKey,
        id: suggestion.id,
        resolution,
        ...scopedAgentParamsForSession(host, sessionKey),
      });
      if (!isCurrent()) {
        return;
      }
      if (operation.hideRow && refreshing) {
        requestVersion += 1;
        void refresh();
      }
      rows.update((current) => {
        const others = current.filter((item) => item.id !== suggestion.id);
        return resolved.author.id === selfId() ? [...others, resolved].toSorted(inOrder) : others;
      });
    } catch (error) {
      if (isCurrent()) {
        // Without an answer the gateway may have accepted the edit, so the draft stays.
        if (
          previousDraft &&
          error instanceof GatewayRequestError &&
          host.chatMessage === suggestion.text &&
          !host.chatMentions?.length
        ) {
          host.handleChatDraftChange(previousDraft.text, previousDraft.mentions);
        }
        host.setRecoverableChatError(formatUiError(error), error);
      }
    } finally {
      if (isCurrent()) {
        if (editOperation === edit) {
          editOperation = undefined;
        }
        resolving.update((current) => {
          const next = new Map(current);
          next.delete(suggestion.id);
          return next;
        });
      }
    }
  };

  return {
    view: computed(() => {
      const snapshot = sources.gateway();
      const busy = resolving();
      const shown =
        hasMultipleIdentities() || sources.row()?.invitedAccess === "suggest" ? rows() : [];
      return {
        rows: busy.size ? shown.filter((row) => !busy.get(row.id)?.hideRow) : shown,
        liveResolutions: liveResolutions(),
        role: role(),
        busy,
        archived: core.archived(),
        canResolve:
          host.connected &&
          hasOperatorWriteAccess(snapshot.hello?.auth ?? null) &&
          isGatewayMethodAdvertised(snapshot, "session.suggestions.resolve") === true,
        adding: addOperation() !== undefined,
      };
    }),
    syncTarget: () => {
      const next = untracked(() => signatureOf(selectedChatSessionRow(host)));
      if (next === target) {
        return false;
      }
      target = next;
      reset();
      void refresh();
      return true;
    },
    reset,
    refresh,
    handleEvent,
    add,
    resolve,
    close: (id) => liveResolutions.update((current) => new Map(current).set(id, false)),
  };
}

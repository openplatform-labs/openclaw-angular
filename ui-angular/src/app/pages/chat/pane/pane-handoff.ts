import { DestroyRef, effect, inject, signal, untracked, type Signal } from "@angular/core";
import { takeBootComposer } from "@ui/app/boot-composer.ts";
import { t } from "@ui/i18n/index.ts";
import { composerInputHasFocus, readComposerEditor } from "@ui/lib/composer-input.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import { captureChatConnectionOwner } from "@ui/pages/chat/chat-connection-owner.ts";
import {
  getChatHistoryLoadState,
  isInitialChatHistoryUnavailable,
  setChatError,
} from "@ui/pages/chat/chat-history-state.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import type { PaneSessionHandoff } from "@ui/pages/chat/chat-pane-handoff-lifecycle.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { PaneConnection } from "./pane-connection";
import type { PanePresentation } from "./pane-presentation";
import type { PaneState } from "./pane-state";

/** Starts dictation at once. The composer supplies it, since it owns the microphone. */
export type StartDictation = () => void;

/** What the composer takes over from somewhere else. */
export interface PaneHandoff {
  /** Applies what another pane, or a fork, left for this session. */
  apply(host: ChatPageHost, sessionKey: string, handoff: PaneSessionHandoff): void;
  /** Takes over what was typed before the application was loaded. */
  adoptBootComposer(): void;
  /**
   * The draft that was submitted before the application was loaded. The composer submits it as soon
   * as it may, and forgets it when the draft is another one by then.
   */
  readonly queuedSubmit: Signal<string | null>;
  clearQueuedSubmit(): void;
  registerDictation(start: StartDictation): () => void;
  /** An attachment of a restored message is missing. The notice goes with the next edit. */
  showIncompleteRestore(): void;
}

/**
 * Port of applySessionHandoff in chat-pane-retained-presentation.ts and of
 * chat-pane-boot-composer.ts. `state` is undefined while the page state is created, which already
 * applies the first handoff: its focus and its send wait for the next render or task.
 */
export function createPaneHandoff(options: {
  element: HTMLElement;
  state: () => PaneState | undefined;
  connection: PaneConnection;
  presentation: PanePresentation;
}): PaneHandoff {
  const { element, connection, presentation } = options;
  const queuedSubmit = signal<string | null>(null);
  /** Puts the focus into the composer once that is connected. */
  const focusPending = signal<(() => void) | null>(null);
  let startDictation: StartDictation | undefined;

  const owned = (host: ChatPageHost, sessionKey: string): PaneState | undefined => {
    const state = options.state();
    return state?.alive() && state.host === host && host.sessionKey === sessionKey
      ? state
      : undefined;
  };
  const ownedActive = (host: ChatPageHost, sessionKey: string) => {
    const state = owned(host, sessionKey);
    return state && untracked(state.active) ? state : undefined;
  };

  const showIncompleteRestore = () => {
    const changed = new AbortController();
    const stop = options.state()?.composer.controller.draftSource.subscribe(() => changed.abort());
    showToast({
      message: t("chat.outboxRecoveryAttachmentMissing"),
      anchor: untracked(presentation.composerShell) ?? element,
      severity: "warning",
      durationMs: null,
      signal: AbortSignal.any([connection.draftSignal(), changed.signal]),
      onDismiss: () => stop?.(),
    });
  };

  const send = (host: ChatPageHost, sessionKey: string, draft: string, editRevision: number) => {
    const state = owned(host, sessionKey);
    if (!state) {
      return;
    }
    const ownsConnection = captureChatConnectionOwner(host);
    const {
      sessions,
      chatAttachments,
      chatMentions,
      chatGoalDraftMode: goalMode,
      chatReplyTarget: replyTarget,
    } = host;
    const outcomeOwner = connection.headerOutcomeOwner();
    const isCurrent = () =>
      untracked(
        () =>
          ownedActive(host, sessionKey) !== undefined &&
          ownsConnection() &&
          host.sessions === sessions &&
          connection.ownsHeaderOutcome(outcomeOwner) &&
          state.composer.editRevision() === editRevision &&
          host.chatMessage === draft &&
          host.chatAttachments === chatAttachments &&
          host.chatMentions === chatMentions &&
          host.chatGoalDraftMode === goalMode &&
          host.chatReplyTarget === replyTarget,
      );
    if (!isCurrent()) {
      return;
    }
    const load = getChatHistoryLoadState(host);
    const ready: Promise<unknown> =
      load.phase === "in-flight"
        ? load.promise
        : load.phase === "idle" && isInitialChatHistoryUnavailable(host)
          ? loadChatHistory(host, { startup: true, deferBranches: true })
          : Promise.resolve();
    void ready
      .then(() =>
        isCurrent() && !isInitialChatHistoryUnavailable(host) ? host.handleSendChat() : undefined,
      )
      .catch((error: unknown) => {
        if (isCurrent()) {
          setChatError(host, formatUiError(error));
        }
      });
  };

  const apply: PaneHandoff["apply"] = (host, sessionKey, handoff) => {
    if (handoff.composerFallbacks) {
      host.chatComposerFallbackByScope = handoff.composerFallbacks;
    }
    host.chatAttachments = [...handoff.attachments];
    host.chatGoalDraftMode = handoff.goalMode ?? null;
    host.chatReplyTarget = handoff.replyTarget ?? null;
    host.handleChatDraftChange(handoff.draft, handoff.mentions ?? []);
    host.composerDraftChanged?.();
    if (handoff.editorAttachmentsIncomplete) {
      showIncompleteRestore();
    }
    if (handoff.focus) {
      void presentation.awaitDomCommit().then(() => {
        const state = ownedActive(host, sessionKey);
        if (state && host.chatMessage === handoff.draft) {
          state.composer.element.focus();
          state.composer.element.select(handoff.draft.length, handoff.draft.length);
        }
      });
    }
    if (handoff.dictate) {
      void presentation.awaitDomCommit().then(() => {
        if (ownedActive(host, sessionKey)) {
          startDictation?.();
        }
      });
    }
    if (handoff.send) {
      // While the page state is created the composer has no edits yet.
      const editRevision = options.state()?.composer.editRevision();
      queueMicrotask(() =>
        untracked(() =>
          send(
            host,
            sessionKey,
            handoff.draft,
            editRevision ?? options.state()?.composer.editRevision() ?? 0,
          ),
        ),
      );
    }
  };

  effect(() => {
    const state = options.state();
    const focus = focusPending();
    if (focus && state?.composer.element.current()) {
      untracked(() => {
        focusPending.set(null);
        focus();
      });
    }
  });
  inject(DestroyRef).onDestroy(() => (startDictation = undefined));

  return {
    apply,
    showIncompleteRestore,
    queuedSubmit: queuedSubmit.asReadonly(),
    clearQueuedSubmit: () => queuedSubmit.set(null),
    registerDictation(start) {
      startDictation = start;
      return () => {
        if (startDictation === start) {
          startDictation = undefined;
        }
      };
    },
    adoptBootComposer: () =>
      untracked(() => {
        const state = options.state();
        const boot = state?.alive() ? takeBootComposer() : null;
        if (!state || !boot) {
          return;
        }
        const { host } = state;
        const { element: input } = state.composer;
        const saved = host.chatMessage.trim() ? host.chatMessage : "";
        const draft = saved ? `${saved}\n${boot.text}` : boot.text;
        if (boot.text) {
          host.handleChatDraftChange(draft, saved ? (host.chatMentions ?? []) : []);
          if (boot.submit && !saved) {
            queuedSubmit.set(draft);
          }
        }
        if (!boot.focused) {
          return;
        }
        const focus = () => {
          input.focus();
          const offset = draft.length - boot.text.length;
          const [start, end, direction] = boot.selection;
          void presentation.awaitDomCommit().then(() => {
            const { textarea } = input;
            if (textarea?.value === draft && composerInputHasFocus(textarea)) {
              input.select(start + offset, end + offset, direction);
              if (!saved) {
                const scroll = readComposerEditor(textarea)?.scrollElement ?? textarea;
                [scroll.scrollLeft, scroll.scrollTop] = boot.scroll;
              }
            }
          });
        };
        if (input.textarea?.isConnected) {
          focus();
        } else {
          focusPending.set(focus);
        }
      }),
  };
}

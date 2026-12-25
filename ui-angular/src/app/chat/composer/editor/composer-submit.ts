import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { normalizeChatSendShortcut, type ChatFollowUpMode } from "@ui/app/settings.ts";
import {
  canSubmitBeforeChatHistory,
  isModelIndependentChatCommand,
} from "@ui/lib/chat/commands.ts";
import { hasTerminalRunStatus } from "@ui/pages/chat/chat-run-working.ts";
import type { ComposerEditorOptions } from "./composer-editor-options";
import type { ComposerMenus, ComposerProposal } from "./composer-menus";

export interface ComposerSubmit {
  /** Whether this text may be sent now. The reasons are in the availability of the pane. */
  canSubmit(draft: string): boolean;
  /** `event` is the action of the user, for what only an action may start. False if refused. */
  submit(draft: string, event?: Event, followUpMode?: ChatFollowUpMode): boolean;
  /** Sends the draft as soon as it may be sent, unless it changes until then. */
  queue(draft: string): void;
  /** The draft on screen waits to be sent. */
  readonly queued: Signal<boolean>;
  /** What the shortcut with Command or Control does with a message while a run goes on. */
  readonly alternateFollowUpMode: Signal<ChatFollowUpMode | undefined>;
  /** There is a run, or a retry, that can be stopped. */
  readonly stop: Signal<(() => void) | undefined>;
  readonly abortable: Signal<boolean>;
  /** True when an input event only repeats the text that was just sent. It is taken back then. */
  suppressReplay(
    textarea: HTMLTextAreaElement,
    event: Pick<InputEvent, "inputType">,
    intended: boolean,
  ): boolean;
}

/** Port of the sending half of ui/src/pages/chat/components/chat-composer-frame.ts. */
export function createComposerSubmit(options: {
  editor: ComposerEditorOptions;
  menus: Signal<ComposerMenus | null>;
  proposal: Signal<ComposerProposal | null>;
  mentionsUnsupported: Signal<boolean>;
  commit: (value: string) => void;
}): ComposerSubmit {
  const { menus, proposal, mentionsUnsupported, commit } = options;
  const { props, composer, goal, dictation, handoff, scopeKey } = options.editor;
  const { element } = composer;
  const waiting = signal<string | null>(null);
  const queuedDraft = computed(() => waiting() ?? handoff?.queuedSubmit() ?? null);
  /** What was sent and cleared last. An old input event may still bring it back. */
  let cleared: { key: string; value: string } | null = null;

  const setQueued = (draft: string | null) => {
    waiting.set(draft);
    if (draft === null) {
      handoff?.clearQueuedSubmit();
    }
  };

  const canSubmit = (draft: string): boolean => {
    const { canSend, connected, modelRequiredReason, submitDisabledReason } = props();
    const goalMode = goal.mode() !== null;
    const command = draft.trimStart().startsWith("/");
    return (
      canSend &&
      (!modelRequiredReason ||
        (!goalMode &&
          composer.attachments().length === 0 &&
          isModelIndependentChatCommand(draft))) &&
      (!submitDisabledReason || (!goalMode && canSubmitBeforeChatHistory(draft))) &&
      !(composer.mentions().length > 0 && (mentionsUnsupported() || command)) &&
      !goal.submitting() &&
      dictation?.snapshot().locksComposer !== true &&
      menus()?.blocksSubmit() !== true &&
      composer.pendingAttachmentReads() === 0 &&
      (connected || !command || normalizeLowercaseStringOrEmpty(draft) === "/stop")
    );
  };

  const settleAfterSend = (submitted: string) => {
    menus()?.close({ mention: true, emoji: true });
    const draft = composer.draft();
    cleared = draft === "" && submitted !== "" ? { key: scopeKey(), value: submitted } : null;
    element.write(draft);
  };
  const resetMenus = (scope: string) => {
    if (untracked(scopeKey) === scope && untracked(composer.draft) === "") {
      untracked(menus)?.reset();
    }
  };

  const submit = (draft: string, event?: Event, followUpMode?: ChatFollowUpMode): boolean => {
    if (composer.recalling() || !canSubmit(draft)) {
      return false;
    }
    const { onSend, onTypingChange } = props();
    const scope = scopeKey();
    proposal()?.clearAccepted();
    commit(draft);
    onTypingChange?.(false);
    if (goal.activateDraft(draft, true)) {
      return true;
    }
    if (goal.mode()) {
      void goal.submit(event);
      return true;
    }
    const submitted = element.value ?? composer.draft();
    const completion = onSend(followUpMode, event);
    settleAfterSend(submitted);
    if (completion) {
      void completion.then(
        () => resetMenus(scope),
        () => undefined,
      );
    } else {
      resetMenus(scope);
    }
    return true;
  };

  const queued = computed(() => {
    const draft = queuedDraft();
    return draft !== null && draft === composer.draft();
  });
  effect(() => {
    const draft = queuedDraft();
    if (
      draft === null ||
      element.composing() ||
      (queued() && props().submitPending && !canSubmit(draft))
    ) {
      return;
    }
    const current = queued();
    untracked(() => {
      setQueued(null);
      if (current) {
        submit(draft);
      }
    });
  });

  const abortable = computed(() => {
    const { canAbort, runStatus } = props();
    return Boolean(canAbort) && !hasTerminalRunStatus(runStatus);
  });

  return {
    canSubmit: (draft) => untracked(() => canSubmit(draft)),
    submit: (draft, event, followUpMode) => untracked(() => submit(draft, event, followUpMode)),
    queue(draft) {
      commit(draft);
      setQueued(draft);
    },
    queued,
    alternateFollowUpMode: computed(() => {
      const { connected, sendShortcut, suggestionComposer, canSteerNow, followUpMode } = props();
      return connected &&
        normalizeChatSendShortcut(sendShortcut) === "enter" &&
        abortable() &&
        !suggestionComposer &&
        canSteerNow !== false &&
        followUpMode !== undefined &&
        followUpMode !== "interrupt"
        ? followUpMode === "steer"
          ? "queue"
          : "steer"
        : undefined;
    }),
    stop: computed(() => {
      const { onCancelScheduledRetry, onAbort } = props();
      return onCancelScheduledRetry ?? (abortable() ? onAbort : undefined);
    }),
    abortable,
    suppressReplay(textarea, { inputType }, intended) {
      if (
        cleared?.key !== untracked(scopeKey) ||
        cleared.value !== textarea.value ||
        intended ||
        inputType === "insertFromPaste" ||
        inputType === "insertFromDrop"
      ) {
        return false;
      }
      element.write(untracked(composer.draft));
      return true;
    },
  };
}

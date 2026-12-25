import { computed, effect, untracked, type Signal } from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import { resolveChatAttachmentLimits } from "@ui/pages/chat/components/chat-attachment-admission.ts";
import { createChatAttachmentDropHandlers } from "@ui/pages/chat/components/chat-attachments.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import { ownerSignal } from "../../chat/route-page/owner-signal";

/** The chat composer that shows the follow-ups, by the id of its pane. The view supplies it. */
export type CreationComposerInput = {
  textarea(paneId: string): HTMLTextAreaElement | null;
  /** Forgets the state of the composer: its text went to the session, or was dropped. */
  release(paneId: string): void;
};

export type CreationComposerNotice = {
  readonly tone: "info" | "danger";
  readonly message: string;
  readonly action?: {
    readonly label: string;
    readonly disabled: boolean;
    run(): void;
  };
};

export type CreationComposerView = {
  /** Undefined while there is nothing to show. A new `paneId` needs a new composer element. */
  readonly composer: Signal<ChatComposerProps | undefined>;
  /** How the start goes on, then what went wrong. */
  readonly notices: Signal<readonly CreationComposerNotice[]>;
  readonly drop: Signal<ReturnType<typeof createChatAttachmentDropHandlers> | undefined>;
};

/** Follow-up messages written while the session starts. Call it in an injection context. */
export function createCreationComposerView(options: {
  readonly composer: () => CreationComposer | undefined;
  readonly input: CreationComposerInput;
  readonly onOpenImage: (item: ImageLightboxItem) => void;
  readonly mobileComposer?: () => boolean | undefined;
}): CreationComposerView {
  const { input } = options;
  const source = ownerSignal(options.composer);
  const visible = computed(
    () => {
      const composer = source();
      return composer?.canDisplay() ? composer : undefined;
    },
    { equal: () => false },
  );

  // The creation reads the last keystrokes itself before it hands the text over.
  const current = computed(() => visible());
  effect((onCleanup) => {
    const composer = current();
    if (!composer) {
      return;
    }
    const paneId = paneIdOf(composer);
    const connectedInput = () => {
      const textarea = input.textarea(paneId);
      return textarea?.isConnected ? textarea : null;
    };
    const releasePresentation = () => input.release(paneId);
    const focusInput = () => focusComposerInput(connectedInput(), { preventScroll: true });
    const flushInput = () => {
      const textarea = connectedInput();
      if (textarea && textarea.value !== composer.message) {
        composer.setMessage(textarea.value);
      }
    };
    untracked(() => Object.assign(composer, { releasePresentation, focusInput, flushInput }));
    onCleanup(() => {
      if (composer.releasePresentation === releasePresentation) {
        composer.releasePresentation = undefined;
      }
      if (composer.focusInput === focusInput) {
        composer.focusInput = undefined;
      }
      if (composer.flushInput === flushInput) {
        composer.flushInput = undefined;
      }
    });
  });

  const prepared = computed(() => {
    const composer = visible();
    return (
      composer && {
        ...prepareCreationComposer(composer, options.onOpenImage),
        mobileComposer: options.mobileComposer?.(),
      }
    );
  });

  return {
    composer: prepared,
    notices: computed(() => {
      const composer = visible();
      const notices: CreationComposerNotice[] = [];
      const status = composer?.setupStatus;
      if (status) {
        const { check } = status;
        notices.push({
          tone: "info",
          message: status.message,
          ...(check
            ? { action: { label: check.label, disabled: false, run: () => check.read() } }
            : {}),
        });
      }
      const recovery = composer?.recovery;
      const error = composer?.error ?? recovery?.error;
      if (error) {
        notices.push({
          tone: "danger",
          message: error,
          ...(recovery
            ? {
                action: {
                  label: recovery.label,
                  disabled: recovery.pending,
                  run: () => recovery.retry(),
                },
              }
            : {}),
        });
      }
      return notices;
    }),
    drop: computed(() => {
      const props = prepared();
      return props && createChatAttachmentDropHandlers({ ...props, canCompose: true });
    }),
  };
}

const paneIdOf = (composer: CreationComposer) => `creation-${composer.id}`;

function prepareCreationComposer(
  composer: CreationComposer,
  onOpenImage: (item: ImageLightboxItem) => void,
): ChatComposerProps {
  const { context, attachmentDraft } = composer;
  const { reads } = attachmentDraft;
  const { readSignal } = reads;
  const paneId = paneIdOf(composer);
  const mentionDirectory = composer.mentionDirectory?.();
  const { snapshot } = context.gateway;
  return {
    paneId,
    sessionKey: paneId,
    currentAgentId: composer.agentId,
    connected:
      (composer.acceptsCommands || mentionDirectory !== undefined) &&
      snapshot.phase === "connected",
    sessionAdmitted: false,
    canCompose: true,
    canSend: true,
    disabledReason: null,
    sending: false,
    messages: [],
    stream: null,
    queue: composer.inputs,
    draft: composer.message,
    draftSource: composer.composerDraft,
    getDraft: () => composer.message,
    mentions: composer.mentions,
    getMentions: () => composer.mentions,
    mentionsUnsupported: composer.incognito,
    ...(mentionDirectory ? { mentionDirectory } : {}),
    ...(composer.prepareDictationSession
      ? {
          gatewayClient: snapshot.client ?? null,
          prepareDictationSession: composer.prepareDictationSession,
        }
      : {}),
    incognito: composer.incognito,
    modelCatalog: [],
    modelSwitching: false,
    sessions: null,
    assistantName: composer.assistantName,
    sendShortcut: context.theme?.settings.chatSendShortcut,
    uploadConfig: context.config,
    attachmentLimits: resolveChatAttachmentLimits(snapshot.hello?.policy),
    attachments: attachmentDraft.attachments,
    getAttachments: () => attachmentDraft.attachments,
    attachmentReads: reads,
    pendingAttachmentReads: reads.pendingReads,
    getPendingAttachmentReads: () => reads.pendingReads,
    readSignal,
    onPendingReadsChange: (delta) => reads.updatePending(readSignal, delta),
    onAttachmentsChange: (attachments) => {
      if (composer.canDisplay()) {
        attachmentDraft.replace(attachments);
      }
    },
    onDraftChange: (message: string, mentions?: readonly HumanMention[]) =>
      composer.setMessage(message, mentions),
    onSend: () => {
      composer.enqueue();
    },
    onQueueRemove: (id) => composer.remove(id),
    onOpenImage,
  };
}

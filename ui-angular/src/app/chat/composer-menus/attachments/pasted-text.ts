import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  getChatAttachmentDataUrl,
  getChatAttachmentPreviewUrl,
} from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import {
  currentAttachments,
  removeDraftAttachment,
} from "@ui/pages/chat/components/chat-attachment-draft.ts";
import type { AttachmentSidebarState } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { appendPastedTextToDraft, readPastedText } from "@ui/pages/chat/pasted-text-card.ts";
import {
  createPastedTextLabel,
  type PastedTextSource,
} from "../../media/attachments/pasted-text-label";

registerEnglishCatalog(registerChatComposerEnglish);

export { createPastedTextLabel, type PastedTextSource };

/** What can be done with a pasted text of the draft. */
export interface PastedTextActions {
  readonly removeLabel: string;
  readonly restoreLabel: string;
  readonly disabled: boolean;
  /** Shows the whole text beside the chat. Undefined where there is no side panel. */
  readonly open: (() => void) | undefined;
  /** Puts the text into the message field instead. */
  restore(): void;
  remove(): void;
}

export const removeAttachmentLabel = ({ fileName }: Pick<ChatAttachment, "fileName">) =>
  fileName?.trim()
    ? t("chat.composer.removeNamedAttachment", { name: fileName })
    : t("chat.composer.removeAttachment");

/**
 * Port of ui/src/pages/chat/components/chat-composer-pasted-text.tsx. `controls` is read for each
 * action, because the side panel keeps the actions while the draft goes on.
 */
export function pastedTextActions(
  attachment: ChatAttachment,
  controls: () => ChatAttachmentControlsProps,
): PastedTextActions {
  const current = () =>
    controls().readSignal?.aborted
      ? undefined
      : currentAttachments(controls()).find((entry) => entry.id === attachment.id);
  const resolveSource = (): AttachmentSidebarState => {
    const entry = current();
    const src = entry && getChatAttachmentPreviewUrl(entry);
    return entry && src
      ? { status: "ready", src, sizeBytes: entry.sizeBytes }
      : { status: "unavailable" };
  };
  return {
    removeLabel: removeAttachmentLabel(attachment),
    restoreLabel: t("chat.attachments.showInTextField"),
    disabled: controls().disabled === true,
    open: controls().onOpenSidebar
      ? () => {
          if (current()) {
            controls().onOpenSidebar?.({
              kind: "attachment",
              attachmentKind: "document",
              title: attachment.fileName ?? t("chat.attachments.pastedText"),
              mimeType: "text/plain",
              plainText: true,
              sourceIdentity: attachment.id,
              resolveSource,
            });
          }
        }
      : undefined,
    restore() {
      const entry = current();
      const props = controls();
      const text = entry && !props.disabled ? readPastedText(entry) : null;
      if (entry && text && props.onDraftChange) {
        removeDraftAttachment(entry, props);
        props.onDraftChange(appendPastedTextToDraft(props.getDraft?.() ?? props.draft ?? "", text));
      }
    },
    remove() {
      if (current() && !controls().disabled) {
        removeDraftAttachment(attachment, controls());
      }
    },
  };
}

export const pastedTextSource = (attachment: ChatAttachment): PastedTextSource => ({
  src: getChatAttachmentDataUrl(attachment) ?? undefined,
  sizeBytes: attachment.sizeBytes,
  scope: attachment.id,
});

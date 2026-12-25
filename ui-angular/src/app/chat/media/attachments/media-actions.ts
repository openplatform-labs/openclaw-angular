import { computed, effect, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { openMessageImage } from "@ui/pages/chat/components/chat-message-image-open.ts";
import type { MessageMediaAction } from "@ui/pages/chat/components/chat-message-media-actions.ts";
import type {
  AssistantAttachmentItem,
  ImageBlock,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import {
  attachmentAdmissionScope,
  attachmentScope,
  createChatAttachmentAdmission,
} from "./attachment-admission";
import { createMessageImagePresentation } from "./image-presentation";
import { createMediaModel } from "./media-model";
import {
  attachmentErrorReason,
  attachmentFileSearch,
  prepareAttachment,
  type OpenSidebar,
} from "./message-attachment-model";

registerEnglishCatalog(registerChatComposerEnglish);

export type { MessageMediaAction };

/**
 * The state of a picture of the chat for a row in another list, and what a click on it does. The
 * row binds the element, which has to come near the viewport, and the focus:
 *
 *     <button [appObserveElement]="action().observeElement" (focus)="action().onFocus?.()" (click)="action().onOpen?.()">
 *
 * Create it in an injection context.
 *
 * Port of ui/src/pages/chat/components/chat-message-image-action.tsx.
 */
export function createMessageImageAction(source: {
  image(): ImageBlock;
  options(): ImageRenderOptions;
}): Signal<MessageMediaAction> {
  const presenter = createMessageImagePresentation(source, () =>
    attachmentScope(source.options(), source.options().canonicalMessageKey),
  );
  let pendingOpen: ((previewUrl: string) => void) | undefined;
  const open = (previewUrl?: string) => {
    const options = source.options();
    const requestVersion = options.onRequestOpenImage?.();
    const current = presenter();
    const show = (url: string) =>
      openMessageImage(
        source.image(),
        url,
        source.options(),
        requestVersion,
        current?.previewWidth,
      );
    if (previewUrl) {
      show(previewUrl);
    } else {
      pendingOpen = show;
      current?.admit();
    }
  };
  effect((onCleanup) => {
    presenter();
    onCleanup(() => (pendingOpen = undefined));
  });
  effect(() => {
    const { previewUrl, reason } = presenter()?.model() ?? {};
    const show = pendingOpen;
    if (show && (previewUrl || reason !== undefined)) {
      pendingOpen = undefined;
      if (previewUrl) {
        queueMicrotask(() => show(previewUrl));
      }
    }
  });
  return computed(() => {
    const current = presenter();
    if (!current) {
      return { pending: true };
    }
    const { actions, state, reason, previewUrl } = current.model();
    const canOpen =
      previewUrl || (state === "loading" && source.options().mediaReadAllowed !== false);
    return {
      ...actions,
      pending: state === "loading",
      reason,
      previewUrl,
      observeElement: current.observeFrame,
      onFocus: state === "unavailable" ? undefined : current.admit,
      onOpen: canOpen ? () => open(previewUrl) : undefined,
    };
  });
}

/**
 * The same for another file of the chat. Create it in an injection context.
 *
 * Port of MessageAttachmentAction in
 * ui/src/pages/chat/components/chat-message-attachments-solid.tsx.
 */
export function createMessageAttachmentAction(source: {
  item(): AssistantAttachmentItem;
  options(): ImageRenderOptions;
  onOpenSidebar(): OpenSidebar | undefined;
}): Signal<MessageMediaAction> {
  const sent = computed(() => {
    const item = source.item();
    return item.type === "attachment" ? item : null;
  });
  const scope = computed(() => {
    const item = sent();
    return attachmentAdmissionScope(item ? [item.attachment] : [], source.options());
  });
  const { admission } = createChatAttachmentAdmission(scope);
  const model = createMediaModel(source.options, scope, (options) => {
    const item = sent();
    return (
      item &&
      prepareAttachment({
        item,
        options,
        onOpenSidebar: source.onOpenSidebar(),
        presentation: "card",
        admission: admission(),
      })
    );
  });
  return computed(() => {
    const file = model();
    if (!file) {
      return {
        pending: false,
        onFindWorkspaceFile: attachmentFileSearch(source.item(), source.options()),
        reason: attachmentErrorReason(source.item()),
      };
    }
    const { resolved } = file;
    const { observeElement, onAdmit } = admission();
    return resolved?.status === "unavailable"
      ? {
          pending: false,
          reason: resolved.reason ?? t("chat.attachments.unavailable"),
          onRetry: resolved.onRetry,
          onAllow: file.imageAttachment ? resolved.onAllow : undefined,
          observeElement,
        }
      : {
          pending: resolved?.status !== "available",
          onOpen: file.openAttachmentSidebar,
          observeElement,
          onFocus: onAdmit,
        };
  });
}

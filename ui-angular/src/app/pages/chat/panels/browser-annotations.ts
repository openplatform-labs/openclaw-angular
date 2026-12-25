import { untracked } from "@angular/core";
import { t } from "@ui/i18n/index.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { showToast } from "@ui/lib/toast.ts";
import { releaseChatAttachmentPayload } from "@ui/pages/chat/attachment-payload-store.ts";
import { canAdmitBrowserAnnotation } from "@ui/pages/chat/browser-annotation-admission.ts";
import type { PanelScope } from "./panel-scope";

registerChatComposerEnglish();

/** Removes a browser annotation from the draft, with an undo while its notice is shown. */
export function createBrowserAnnotations(scope: PanelScope) {
  const { core, host } = scope;
  const { composer } = core;
  const buttons = new Map<string, HTMLButtonElement>();

  const remove = (attachment: ChatAttachment) => {
    const { browserAnnotation: annotation, id } = attachment;
    const attachments = composer.attachments();
    const position = attachments.findIndex((entry) => entry.id === id);
    if (!annotation || position < 0) {
      return;
    }
    const { sessionKey } = host;
    const owner = core.stagedAttachmentGatewayOwner();
    composer.setAttachments(attachments.filter((entry) => entry.id !== id));
    scope.afterRender(() => composer.element.focus());

    let settled = false;
    const discard = () => {
      if (!settled) {
        settled = true;
        releaseChatAttachmentPayload(id);
      }
    };
    const undo = () => {
      if (settled) {
        return;
      }
      if (
        !core.alive() ||
        core.stagedAttachmentGatewayOwner() !== owner ||
        host.sessionKey !== sessionKey
      ) {
        discard();
        return;
      }
      const latest = composer.attachments();
      if (latest.some((entry) => entry.id === id)) {
        settled = true;
        return;
      }
      if (!canAdmitBrowserAnnotation(latest, annotation.modelContext)) {
        discard();
        showToast({
          severity: "error",
          message: t("chat.composer.browserAnnotationUndoUnavailable"),
        });
        return;
      }
      settled = true;
      composer.setAttachments(latest.toSpliced(position, 0, attachment));
      scope.afterRender(() => buttons.get(id)?.focus({ preventScroll: true }));
    };
    const presented = showToast({
      severity: "success",
      message: t("chat.composer.browserAnnotationRemoved"),
      actionLabel: t("common.undo"),
      onAction: undo,
      onDismiss: (reason) => {
        if (reason !== "action") {
          discard();
        }
      },
    });
    if (!presented) {
      discard();
    }
  };

  return {
    remove: (attachment: ChatAttachment) => untracked(() => remove(attachment)),
    registerButton(id: string, button: HTMLButtonElement): () => void {
      buttons.set(id, button);
      return () => {
        if (buttons.get(id) === button) {
          buttons.delete(id);
        }
      };
    },
  };
}

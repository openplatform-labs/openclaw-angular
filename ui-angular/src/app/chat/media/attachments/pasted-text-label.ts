import { computed, effect, linkedSignal, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readAttachmentText } from "@ui/pages/chat/components/chat-attachment-text-reader.ts";

registerEnglishCatalog(registerChatComposerEnglish);

export type PastedTextSource = {
  readonly src: string | undefined;
  readonly sizeBytes?: number;
  /** Another chat or attachment starts without the excerpt of the last one. */
  readonly scope: string;
};

const sameSource = (left: PastedTextSource, right: PastedTextSource) =>
  left.src === right.src && left.sizeBytes === right.sizeBytes && left.scope === right.scope;

/**
 * The first words of a pasted text, or its general name until they are read and when they cannot
 * be. Port of the excerpt in ui/src/pages/chat/components/chat-pasted-text.tsx. Create it in an
 * injection context.
 */
export function createPastedTextLabel(source: Signal<PastedTextSource>): Signal<string> {
  const current = computed(source, { equal: sameSource });
  const excerpt = linkedSignal({ source: current, computation: () => "" });
  effect((onCleanup) => {
    const { src, sizeBytes } = current();
    if (!src) {
      return;
    }
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const { signal: aborted } = controller;
    const read = async () => {
      const text = await readAttachmentText(src, sizeBytes, aborted, "excerpt");
      if (!aborted.aborted) {
        const { derivePastedTextExcerpt } = await import("@ui/lib/chat/pasted-text-excerpt.ts");
        if (!aborted.aborted) {
          excerpt.set(derivePastedTextExcerpt(text));
        }
      }
    };
    read().catch(() => undefined);
  });
  return computed(() => excerpt() || t("chat.attachments.pastedText"));
}

import type { Signal } from "@angular/core";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { AttachmentInputKind } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import { appendChatAttachmentFiles } from "@ui/pages/chat/components/chat-attachments.ts";

export type AttachmentField = {
  readonly kind: AttachmentInputKind;
  /** Undefined takes every file. */
  readonly accept: string | undefined;
  readonly multiple: boolean;
  /** Asks a phone for its camera. */
  readonly capture: "environment" | undefined;
};

export interface AttachmentFields {
  readonly kinds: readonly AttachmentInputKind[];
  field(kind: AttachmentInputKind): AttachmentField;
  /** Bind these to the native `<input type="file">` of the kind. */
  click(kind: AttachmentInputKind, event: Event): void;
  cancel(kind: AttachmentInputKind): void;
  change(kind: AttachmentInputKind, event: Event): void;
}

const KINDS = ["file", "photo", "camera", "media"] as const;

/**
 * The hidden file fields of a composer. Files that come back from the dialog after the draft was
 * replaced, sent or closed are dropped, as are those of a dialog that was cancelled.
 *
 * Port of the inputs in ui/src/pages/chat/components/chat-attachment-inputs.tsx.
 */
export function createAttachmentFields(
  controls: Signal<ChatAttachmentControlsProps>,
): AttachmentFields {
  type Pick = { scope?: { readonly signal: AbortSignal | undefined }; cancelled: boolean };
  const picks = new Map<AttachmentInputKind, Pick>(
    KINDS.map((kind) => [kind, { cancelled: false }]),
  );
  const pickOf = (kind: AttachmentInputKind) => picks.get(kind) ?? { cancelled: false };
  const readScope = () => {
    const { readSignal, attachmentReads } = controls();
    return readSignal ?? attachmentReads?.readSignal;
  };
  return {
    kinds: KINDS,
    field: (kind) => ({
      kind,
      accept:
        controls().imagesOnly || kind === "photo" || kind === "camera"
          ? "image/*"
          : kind === "media"
            ? "image/*,video/*"
            : undefined,
      multiple: kind !== "camera",
      capture: kind === "camera" ? "environment" : undefined,
    }),
    click(kind, event) {
      const { disabled, uploadConfig } = controls();
      if (disabled || !uploadsEnabled(uploadConfig) || readScope()?.aborted) {
        picks.set(kind, { cancelled: true });
        event.preventDefault();
      } else {
        picks.set(kind, { scope: { signal: readScope() }, cancelled: false });
      }
    },
    cancel: (kind) => void picks.set(kind, { cancelled: true }),
    change(kind, event) {
      const { scope, cancelled } = pickOf(kind);
      const current = readScope();
      const admitted =
        !cancelled &&
        !current?.aborted &&
        (!scope || (scope.signal === current && !scope.signal?.aborted));
      picks.set(kind, { cancelled: cancelled || !admitted });
      const { target } = event;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }
      const files = [...(target.files ?? [])];
      target.value = "";
      if (admitted && !controls().disabled) {
        appendChatAttachmentFiles(files, controls());
      }
    },
  };
}

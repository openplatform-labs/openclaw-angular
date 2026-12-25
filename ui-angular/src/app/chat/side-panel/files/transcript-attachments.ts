import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  observeChatMediaResourceSubscriber,
  releaseChatMediaResourceOwner,
  schedulePairingQrExpiryRefresh,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { splitWorkspaceFilename } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type {
  TranscriptAttachmentEntry,
  TranscriptAttachments,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  transcriptAttachmentMatches,
  transcriptImageName,
} from "@ui/pages/chat/components/chat-transcript-attachments.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type AttachmentsNotice = { readonly message: string; readonly error: boolean };

export type TranscriptAttachmentsView = {
  readonly entries: Signal<readonly TranscriptAttachmentEntry[]>;
  /** The list is loading, incomplete or failed. */
  readonly notice: Signal<AttachmentsNotice | null>;
};

/**
 * The attachments of the conversation. Pass no source while they are not on screen: only a shown
 * list keeps the timers of its pairing codes.
 */
export function createTranscriptAttachmentsView(
  source: () => TranscriptAttachments | null | undefined,
  query: () => string,
  options?: AdapterOptions,
): TranscriptAttachmentsView {
  const injector = adapterInjector(createTranscriptAttachmentsView, options);
  const revision = signal(0);
  const current = computed(() => {
    revision();
    const attachments = source();
    return attachments?.pairingQrExpirations.some(
      ({ nextPairingQrExpiresAt }) => nextPairingQrExpiresAt <= Date.now(),
    )
      ? untracked(() => attachments.refresh())
      : attachments;
  });
  effect(
    (onCleanup) => {
      const attachments = current();
      if (!attachments?.pairingQrExpirations.length) {
        return;
      }
      const refresh = () => revision.update((value) => value + 1);
      onCleanup(() => releaseChatMediaResourceOwner(refresh));
      untracked(() => {
        observeChatMediaResourceSubscriber(attachments.mediaOwner, refresh);
        for (const { messageKey, nextPairingQrExpiresAt } of attachments.pairingQrExpirations) {
          schedulePairingQrExpiryRefresh(messageKey, nextPairingQrExpiresAt, refresh);
        }
      });
    },
    { injector },
  );
  return {
    entries: computed(
      () => current()?.entries.filter((entry) => transcriptAttachmentMatches(entry, query())) ?? [],
    ),
    notice: computed(() => {
      const attachments = current();
      if (!attachments) {
        return null;
      }
      const { error, loading, coverage, omittedMedia } = attachments;
      if (error) {
        return { message: error, error: true };
      }
      const key = loading
        ? "chat.workspaceFiles.attachmentsLoading"
        : coverage === "unknown"
          ? "chat.workspaceFiles.attachmentsUnknown"
          : coverage === "partial" || omittedMedia
            ? "chat.workspaceFiles.attachmentsPartial"
            : null;
      return key ? { message: t(key), error: false } : null;
    }),
  };
}

export type TranscriptAttachmentText = {
  /** Unique among files that have the same name. */
  readonly name: string;
  readonly label: string;
  readonly parts: { readonly stem: string; readonly extension: string };
  /** "1 of 2", for a name that occurs more than once. */
  readonly position: string | null;
  readonly image: boolean;
  /** For the placeholder of the tile while it has no preview. */
  readonly mimeType: string | undefined;
  /** False for an image without a name of its own: the tile shows only the image. */
  readonly captioned: boolean;
  readonly commands: {
    readonly showMessage: { readonly label: string; run(): void } | null;
    readonly findInFilesLabel: string;
    readonly retryLabel: string;
  };
};

/** The texts of one attachment. Its preview and state come from `chat/media/attachments`. */
export function describeTranscriptAttachment(
  entry: TranscriptAttachmentEntry,
): TranscriptAttachmentText {
  const { label, occurrence, onShowMessage } = entry;
  const position = occurrence
    ? t("chat.workspaceFiles.occurrence", {
        index: String(occurrence.index),
        count: String(occurrence.count),
      })
    : null;
  const name = position
    ? t("chat.workspaceFiles.occurrenceName", { name: label, position })
    : label;
  return {
    name,
    label,
    parts: splitWorkspaceFilename(label),
    position,
    image: entry.kind === "image" || entry.mimeType?.startsWith("image/") === true,
    mimeType: entry.mimeType ?? (entry.kind === "image" ? "image/png" : undefined),
    captioned: entry.kind !== "image" || transcriptImageName(entry.image) !== undefined,
    commands: {
      showMessage: onShowMessage
        ? { label: t("chat.attachments.showInChatFor", { name }), run: onShowMessage }
        : null,
      findInFilesLabel: t("chat.attachments.findInFilesFor", { name }),
      retryLabel: t("chat.attachments.retryFor", { action: t("common.retry"), name }),
    },
  };
}

import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { isHttpArtifactDownloadUrl } from "@ui/api/artifact-download-url.ts";
import { fetchControlUiResource } from "@ui/app/browser-http.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import {
  appendChatAttachmentFiles,
  stagedAttachmentBytes,
} from "@ui/pages/chat/components/chat-attachments.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { readFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import { readResponseBytesWithinLimit } from "@ui/pages/chat/components/chat-response-bytes.ts";
import type {
  AttachmentSidebarRuntime,
  FileReaderDownload,
  SidebarSelection,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerChatComposerEnglish);

export type FileSessionAttachmentSource = {
  content: SidebarSelection | null;
  attachmentRuntime: AttachmentSidebarRuntime;
  /** The composer that receives the file. */
  attachmentChat?: ChatComposerProps;
  filePresented?: boolean;
  fileWorkspace?: { showingFolder: boolean } | null;
};

export type FileSessionAttachment = {
  /** Null when the content has no file or there is no composer: show no command. */
  readonly command: Signal<{ readonly disabled: boolean; readonly pending: boolean } | null>;
  attach(): void;
  /** Drops the transfer at once. Changed inputs drop it with the next change detection. */
  retire(): void;
};

type Download = (signal: AbortSignal) => Promise<FileReaderDownload | null>;

/** The source of the file, compared by identity to notice that it was replaced. */
function readSource(content: SidebarSelection | null): unknown {
  switch (content?.kind) {
    case "file":
      return content.download;
    case "markdown":
      return content.fileDownload?.download ?? content.file?.download;
    case "attachment":
      return content.file ? content.file.download : content.readForAttachment;
    case "image":
      return content.file?.download;
    default:
      return undefined;
  }
}

function readDownload({
  content,
  attachmentRuntime,
  attachmentChat,
}: FileSessionAttachmentSource): Download | undefined {
  switch (content?.kind) {
    case "file":
      return content.download;
    case "markdown":
      return content.fileDownload?.download ?? content.file?.download;
    case "image":
      return content.file?.download;
    case "attachment": {
      const read = content.readForAttachment;
      if (content.file || !read) {
        return content.file?.download;
      }
      return async (signal) => {
        const limit = attachmentChat?.attachmentLimits?.maxBatchBytes ?? Infinity;
        const blob = await read(attachmentRuntime, signal, limit);
        return blob ? { blob, filename: content.title } : null;
      };
    }
    default:
      return undefined;
  }
}

const readIdentity = (value: FileSessionAttachmentSource) => ({
  content: value.content,
  source: readSource(value.content),
  agent: value.attachmentChat?.currentAgentId,
  session: value.attachmentChat?.sessionKey,
  client: value.attachmentChat?.gatewayClient,
  signal: value.attachmentChat?.readSignal ?? value.attachmentChat?.attachmentReads?.readSignal,
  reads: value.attachmentChat?.attachmentReads,
  getAttachments: value.attachmentChat?.getAttachments,
  onAttachmentsChange: value.attachmentChat?.onAttachmentsChange,
  onPendingReadsChange: value.attachmentChat?.onPendingReadsChange,
  epoch: value.attachmentRuntime.connectionEpoch,
  runtimeAgent: value.attachmentRuntime.agentId,
  runtimeSession: value.attachmentRuntime.sessionKey,
  resourceBasePath: value.attachmentRuntime.resourceBasePath,
  resolveArtifactDownload: value.attachmentRuntime.resolveArtifactDownload,
  policy: value.attachmentRuntime.policyKey,
  auth: value.attachmentRuntime.authToken,
});

function isEnabled(value: FileSessionAttachmentSource): boolean {
  const chat = value.attachmentChat;
  return (
    value.filePresented !== false &&
    !value.fileWorkspace?.showingFolder &&
    chat !== undefined &&
    Boolean(chat.canCompose ?? chat.canSend) &&
    !chat.suggestionComposer &&
    uploadsEnabled(chat.uploadConfig) &&
    chat.onAttachmentsChange !== undefined
  );
}

type Transfer = {
  controller: AbortController;
  identity: ReturnType<typeof readIdentity>;
};

/**
 * "Attach to session" for the open file. The transfer belongs to the file, the composer and the
 * connection it started with: any change drops it, and the composer's pending read is given back
 * exactly once.
 */
export function createFileSessionAttachment(
  source: () => FileSessionAttachmentSource,
  options?: AdapterOptions,
): FileSessionAttachment {
  const injector = adapterInjector(createFileSessionAttachment, options);
  const identity = computed(() => readIdentity(source()), { equal: sameScope });
  const enabled = computed(() => isEnabled(source()));
  const transfer = signal<Transfer | null>(null);
  const isCurrent = (admitted: Transfer) =>
    !admitted.controller.signal.aborted &&
    untracked(transfer) === admitted &&
    untracked(identity) === admitted.identity &&
    untracked(enabled);

  const retire = () => {
    const retired = untracked(transfer);
    transfer.set(null);
    retired?.controller.abort();
  };

  const readFile = async (
    chat: ChatComposerProps,
    download: Download,
    admitted: Transfer,
    signal: AbortSignal,
  ): Promise<File | null> => {
    const { content } = admitted.identity;
    const draft = content?.kind === "file" ? readFileDraft(content) : undefined;
    const result =
      content?.kind === "file" && draft
        ? {
            filename: content.name,
            blob: new Blob([draft.content], { type: content.mimeType || "text/plain" }),
          }
        : await download(signal);
    if (!isCurrent(admitted)) {
      return null;
    }
    if (!result) {
      throw new Error(t("chat.attachments.unavailable"));
    }
    if ("blob" in result) {
      return new File([result.blob], result.filename, { type: result.blob.type });
    }
    if (!isHttpArtifactDownloadUrl(result.url, admitted.identity.resourceBasePath)) {
      throw new Error(t("chat.attachments.unavailable"));
    }
    const response = await fetchControlUiResource(result.url, {
      credentials: "same-origin",
      redirect: "error",
      signal,
    });
    if (!response.ok) {
      throw new Error(t("chat.attachments.unavailable"));
    }
    const limit = chat.attachmentLimits?.maxBatchBytes ?? Infinity;
    const bytes = await readResponseBytesWithinLimit(
      response,
      Math.max(0, limit - stagedAttachmentBytes(chat)),
    );
    if (!isCurrent(admitted)) {
      return null;
    }
    if (!bytes) {
      throw new Error(t("chat.attachments.tooLargeToast"));
    }
    const type = response.headers.get("content-type") || "application/octet-stream";
    return new File([bytes], result.filename, { type });
  };

  const run = async (chat: ChatComposerProps, download: Download, admitted: Transfer) => {
    const readSignal = admitted.identity.signal;
    const signal = readSignal
      ? AbortSignal.any([admitted.controller.signal, readSignal])
      : admitted.controller.signal;
    let isHeld = true;
    const release = () => {
      if (isHeld) {
        isHeld = false;
        chat.onPendingReadsChange?.(-1);
      }
    };
    const finish = () => {
      release();
      if (untracked(transfer) === admitted) {
        transfer.set(null);
      }
    };
    chat.onPendingReadsChange?.(1);
    signal.addEventListener("abort", finish, { once: true });
    try {
      const file = await readFile(chat, download, admitted, signal);
      if (file && isCurrent(admitted)) {
        appendChatAttachmentFiles([file], chat);
      }
    } catch (error) {
      if (isCurrent(admitted)) {
        showToast({ message: formatUiError(error), severity: "error" });
      }
    } finally {
      signal.removeEventListener("abort", finish);
      finish();
    }
  };

  effect(
    () => {
      const current = transfer();
      if (current && (identity() !== current.identity || !enabled())) {
        untracked(retire);
      }
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(retire);

  return {
    command: computed(() => {
      const value = source();
      if (!value.attachmentChat || !readDownload(value)) {
        return null;
      }
      const pending = transfer()?.identity === identity();
      return { pending, disabled: pending || !enabled() };
    }),
    attach() {
      const value = untracked(source);
      const chat = value.attachmentChat;
      const download = readDownload(value);
      const admittedIdentity = untracked(identity);
      if (
        !chat ||
        !download ||
        !untracked(enabled) ||
        untracked(transfer) ||
        admittedIdentity.signal?.aborted
      ) {
        return;
      }
      const admitted = { controller: new AbortController(), identity: admittedIdentity };
      transfer.set(admitted);
      void run(chat, download, admitted);
    },
    retire,
  };
}

import { computed, signal, type Signal } from "@angular/core";
import {
  readRunFailureNotice,
  type RunFailureNotice,
} from "@openclaw-src/shared/run-failure-notice.js";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { loadChatPendingInputs } from "@ui/pages/chat/chat-pending-inputs.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { TranscriptProps, TranscriptRowView } from "../../../chat/transcript/engine";
import { layerProps } from "../../../chat/transcript/view/layer-props";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import type { PaneCatalogAttachment } from "../pane";
import type { ChatViewFrame } from "./chat-view-frame";

registerEnglishCatalog(registerChatSessionEnglish);

/** The height of the buttons that page through the saved messages: the engine needs it exactly. */
export const SAVED_INPUTS_HEIGHT = 44;

export type SavedInputsNavigation = {
  readonly loading: boolean;
  readonly buttons: readonly {
    readonly page: "earlier" | "latest";
    readonly label: string;
    readonly run: () => void;
  }[];
};

export type RunNotice = Extract<TranscriptRowView, { kind: "notice" }>;

/**
 * What stands beside the messages: the failure of the last run while a search hides its row, the
 * pages of saved messages and the files of a catalog session. Port of
 * ui/src/pages/chat/chat-view-transcript.tsx.
 */
export function createTranscriptCompanion(options: AdapterOptions & { frame: ChatViewFrame }) {
  const injector = adapterInjector(createTranscriptCompanion, options);
  const { frame } = options;
  const { props, transcriptProps: allProps } = frame;

  const paneId = computed(() => props().paneId);
  const filtering = subscribableSignal(
    () => getTranscriptState(paneId()).search,
    (search) => search.snapshot.open && Boolean(search.snapshot.matches),
    { injector, equal: Object.is },
  );
  const pinnedReceipt = computed(() => {
    const receipt = filtering() ? frame.failureReceipt() : undefined;
    return receipt && !allProps().failureRetirement?.(receipt.runId) ? receipt : undefined;
  });

  const runNotice = (receipt: RunFailureNotice | undefined): RunNotice | undefined => {
    const recovery = allProps();
    const error = recovery.fallbackRunError;
    const source = receipt ?? error;
    return source
      ? {
          kind: "notice",
          item: {
            kind: "notice",
            key: receipt
              ? `run-failure:${receipt.runId}`
              : `fallback-run-error:${error?.runId ?? "local"}`,
            timestamp: 0,
            text: source.summary,
            runError: receipt,
            fallbackRunError: error,
          },
          modelCatalog: recovery.modelCatalog,
          recovery,
        }
      : undefined;
  };

  const loadSavedInputs = (before: number | undefined) => {
    const { historyState } = props();
    if (historyState) {
      void loadChatPendingInputs(historyState, before);
    }
  };

  const downloading = signal<ReadonlySet<PaneCatalogAttachment>>(new Set());
  const download = async (file: PaneCatalogAttachment): Promise<void> => {
    const start = props().onDownloadCatalogAttachment;
    if (!start || downloading().has(file)) {
      return;
    }
    downloading.update((files) => new Set(files).add(file));
    try {
      await start(file);
    } finally {
      downloading.update((files) => new Set([...files].filter((other) => other !== file)));
    }
  };

  return {
    /** A search shows only the messages that match. */
    filtering: computed(() => filtering() === true),
    /** For `createTranscriptView`: without the failure that `pinnedNotice` shows. */
    transcriptProps: computed((): TranscriptProps => {
      const all = allProps();
      const runId = pinnedReceipt()?.runId;
      return runId === undefined
        ? all
        : layerProps(all, {
            messages: all.messages.filter(
              (message) => readRunFailureNotice(message)?.runId !== runId,
            ),
          });
    }),
    /** Above the messages that a search found. */
    pinnedNotice: computed(() => (filtering() ? runNotice(pinnedReceipt()) : undefined)),
    /** For a transcript that a plugin draws. */
    replacementNotice: computed(() => runNotice(undefined)),
    /** For the header of the transcript, with `SAVED_INPUTS_HEIGHT`. Undefined with one page. */
    savedInputs: computed((): SavedInputsNavigation | undefined => {
      const view = frame.pendingInputs();
      const earlier = view?.page.nextBefore;
      const buttons: SavedInputsNavigation["buttons"][number][] = [];
      if (earlier !== undefined) {
        buttons.push({
          page: "earlier",
          label: t("chat.pendingInputs.earlier"),
          run: () => loadSavedInputs(earlier),
        });
      }
      if (view?.before !== undefined) {
        buttons.push({
          page: "latest",
          label: t("chat.pendingInputs.latest"),
          run: () => loadSavedInputs(undefined),
        });
      }
      return view && buttons.length > 0 ? { loading: view.loading, buttons } : undefined;
    }),
    /** Below the messages of a catalog session. */
    previewImage: computed(() => {
      const image = props().catalogPreviewImage;
      return image
        ? {
            url: `data:image/png;base64,${image.data}`,
            fileName: image.name,
            mimeType: image.mimeType,
          }
        : undefined;
    }),
    attachments: computed(() =>
      (props().catalogAttachments ?? []).map((file) => ({
        file,
        downloading: downloading().has(file),
        download: () => download(file),
      })),
    ),
  };
}

export type TranscriptCompanion = ReturnType<typeof createTranscriptCompanion>;

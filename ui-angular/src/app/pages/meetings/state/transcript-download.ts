import { signal } from "@angular/core";
import type { TranscriptsExportParams, TranscriptsExportResult } from "@openclaw/gateway-protocol";
import { base64ToBytes } from "@ui/lib/bytes-base64.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { meetingSelection } from "./meeting-selection";
import type { MeetingsArchive } from "./meetings-archive";

export type TranscriptFormat = TranscriptsExportParams["format"];

/** Downloads the open meeting as a file, one at a time. */
export class TranscriptDownload {
  /** The format that is being prepared. */
  readonly preparing = signal<TranscriptFormat | null>(null);
  readonly started = signal(false);
  private operation: AbortController | null = null;

  constructor(
    private readonly archive: MeetingsArchive,
    private readonly search: () => string,
  ) {}

  async start(format: TranscriptFormat): Promise<void> {
    const { selector } = meetingSelection(this.search());
    if (!this.archive.client() || !selector || this.operation) return;
    const operation = new AbortController();
    this.operation = operation;
    this.preparing.set(format);
    this.started.set(false);
    try {
      await this.archive.read({
        method: "transcripts.export",
        params: { selector, format },
        signal: operation.signal,
        current: () => meetingSelection(this.search()).selector === selector,
        accept: (result) => {
          save(result);
          this.started.set(true);
        },
      });
    } catch {
      if (this.operation === operation) {
        showToast({ severity: "error", message: t("transcripts.exportError") });
      }
    } finally {
      if (this.operation === operation) {
        this.operation = null;
        this.preparing.set(null);
      }
    }
  }

  cancel(): void {
    this.operation?.abort();
    this.operation = null;
    this.preparing.set(null);
    this.started.set(false);
  }
}

function save({ data, mimeType, filename }: TranscriptsExportResult): void {
  const url = URL.createObjectURL(new Blob([base64ToBytes(data)], { type: mimeType }));
  const anchor = document.createElement("a");
  try {
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}

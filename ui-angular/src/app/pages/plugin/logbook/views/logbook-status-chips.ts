import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--down/16.js";
import screen from "@carbon/icons/es/screen/16.js";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { LogbookStatusPayload } from "@ui/pages/plugin/logbook-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";

/** What the capture and the analysis are doing, and why they do not. */
@Component({
  selector: "app-logbook-status-chips",
  imports: [IconDirective, TranslatePipe],
  templateUrl: "./logbook-status-chips.html",
  styleUrl: "./logbook-status-chips.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookStatusChips {
  readonly status = input.required<LogbookStatusPayload>();
  /** The change between running and paused is asked for, but not confirmed. */
  readonly captureChanging = input.required<boolean>();

  protected readonly icons = { chevron, screen };
  protected readonly captureKind = computed(() => {
    const { captureEnabled, capturePaused, lastCaptureError } = this.status();
    if (this.captureChanging()) return "";
    const ok = captureEnabled && !capturePaused && !lastCaptureError;
    return ok ? "logbook__chip--ok" : "logbook__chip--warn";
  });
  protected readonly captureText = computed(() => {
    const { captureEnabled, capturePaused } = this.status();
    if (this.captureChanging()) {
      return capturePaused ? "logbook.status.pausing" : "logbook.status.resuming";
    }
    if (capturePaused) return "logbook.status.paused";
    return captureEnabled ? "logbook.status.capturing" : "logbook.status.disabled";
  });
  protected readonly device = computed(() => {
    const { nodeName, nodeId } = this.status();
    const name = nodeName || nodeId;
    if (!name) return undefined;
    // An id says little, so it is cut in the middle and opens on request.
    const short = !nodeName && name.length > 20 ? `${name.slice(0, 8)}…${name.slice(-8)}` : null;
    return { name, short };
  });
  protected readonly problems = computed(() => {
    const { lastBatch, lastCaptureError, visionModelSource } = this.status();
    const problems: { kind: "error" | "warn"; text: string; reason: string }[] = [];
    if (lastCaptureError) {
      const reason = formatUiExternalText(lastCaptureError);
      problems.push({ kind: "error", text: t("logbook.status.captureError"), reason });
    }
    if (lastBatch?.status === "error") {
      const reason = formatUiExternalText(lastBatch.error);
      problems.push({ kind: "error", text: t("logbook.status.batchError"), reason });
    }
    if (visionModelSource === "missing") {
      const reason = t("logbook.status.modelMissingHelp");
      problems.push({ kind: "warn", text: t("logbook.status.modelMissing"), reason });
    }
    return problems;
  });
}

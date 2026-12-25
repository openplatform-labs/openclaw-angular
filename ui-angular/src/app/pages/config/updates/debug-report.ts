import { computed, linkedSignal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerUpdateHistoryEnglish } from "@ui/i18n/locales/en-update-history.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerUpdateHistoryEnglish);

type Report =
  | { readonly kind: "preparing" }
  | { readonly kind: "failed"; readonly error: unknown }
  | { readonly kind: "open"; readonly text: string; readonly copied: boolean | null };

export type DebugReportView =
  | { readonly kind: "closed" | "preparing" }
  | { readonly kind: "failed"; readonly message: string }
  /** `status` tells whether the last copy worked. */
  | { readonly kind: "open"; readonly text: string; readonly status: string };

/** The report that a person can hand to support. It is kept only while its preview is open. */
export function createDebugReport(
  source: () => { readonly client: GatewayBrowserClient; readonly runId: string },
) {
  const client = computed(() => source().client);
  const runId = computed(() => source().runId);
  const report = linkedSignal<object, Report | null>({
    source: () => ({ client: client(), runId: runId() }),
    computation: () => null,
  });
  return {
    view: computed((): DebugReportView => {
      const current = report();
      if (!current) {
        return { kind: "closed" };
      }
      switch (current.kind) {
        case "preparing":
          return { kind: "preparing" };
        case "failed":
          return { kind: "failed", message: formatUiError(current.error) };
        case "open":
          return {
            kind: "open",
            text: current.text,
            status:
              current.copied === null
                ? ""
                : t(
                    current.copied
                      ? "updates.history.report.copied"
                      : "updates.history.report.copyFailed",
                  ),
          };
      }
    }),
    /** Also for the retry after a failure. */
    async open(): Promise<void> {
      const request: Report = { kind: "preparing" };
      report.set(request);
      let result: Report;
      try {
        const { debugReport = "" } = await client().request<{ debugReport?: string }>(
          "update.runs.get",
          { runId: runId(), debugReport: true },
        );
        result = { kind: "open", text: debugReport, copied: null };
      } catch (error) {
        result = { kind: "failed", error };
      }
      report.update((current) => (current === request ? result : current));
    },
    close(): void {
      report.set(null);
    },
    async copy(): Promise<void> {
      const shown = report();
      if (shown?.kind !== "open") {
        return;
      }
      const copied = await copyToClipboard(shown.text);
      report.update((current) => (current === shown ? { ...shown, copied } : current));
    },
  };
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

registerEnglishCatalog(registerActivityEnglish);

/** What an agent is doing right now, else the recap of the session or why there is none. */
@Component({
  selector: "app-activity-session-recap",
  imports: [TranslatePipe],
  template: `
    @if (headline(); as headline) {
      <p
        class="activity-feed__recap-text activity-feed__session-headline"
        [attr.data-health]="row().observerDigest?.health"
      >
        {{ headline }}
      </p>
    } @else {
      @if (summary()?.text; as text) {
        <p class="activity-feed__recap-text" [class.text-shimmer]="updating()">{{ text }}</p>
        @if (updating()) {
          <span class="sr-only" role="status">{{ "activityFeed.recapUpdating" | t }}</span>
        }
      }
      @if (feedback() || canRetry()) {
        <div class="activity-feed__note">
          @if (feedback(); as text) {
            <span [attr.role]="updating() ? 'status' : null">{{ text }}</span>
          }
          @if (canRetry()) {
            <button type="button" class="activity-feed__note-action" (click)="retry()?.(row())">
              {{ "activityFeed.recapRetry" | t }}
            </button>
          }
        </div>
      }
    }
  `,
  styleUrl: "../styles/recap.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "activity-feed__recap",
    role: "group",
    "[attr.data-activity-recap]": "row().key",
    "[attr.data-state]": "state()",
    "[attr.aria-busy]": "updating()",
    "[attr.aria-label]": "label()",
    "[attr.title]": "updatedAt()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySessionRecap {
  readonly row = input.required<GatewaySessionRow>();
  /** Asks for a new recap. Its presence makes the button. */
  readonly retry = input<(row: GatewaySessionRow) => void>();

  private readonly now = createVisibleTime(60_000);
  protected readonly label = computed(() => t("activityFeed.recap"));
  protected readonly summary = computed(() => this.row().activitySummary);
  protected readonly state = computed(() => {
    const summary = this.summary();
    return summary?.state === "current" && !summary.text
      ? "missing"
      : (summary?.state ?? "missing");
  });
  protected readonly updating = computed(() => this.state() === "updating");
  protected readonly headline = computed(() => {
    const { hasActiveRun, activeRunIds, observerDigest } = this.row();
    return hasActiveRun === true &&
      observerDigest?.runId &&
      activeRunIds?.includes(observerDigest.runId)
      ? observerDigest.headline.trim()
      : "";
  });
  protected readonly canRetry = computed(
    () =>
      this.retry() !== undefined &&
      this.summary()?.canEnsure === true &&
      (this.state() === "unavailable" || this.state() === "stale"),
  );
  protected readonly feedback = computed(() => {
    const text = this.summary()?.text;
    switch (this.state()) {
      case "updating":
        return text ? "" : t("activityFeed.recapUpdating");
      case "stale":
        return t(text ? "activityFeed.recapStale" : "activityFeed.recapMissing");
      case "unavailable": {
        const row = this.row();
        const failed = row.status === "failed" || row.status === "timeout" || row.lastRunError;
        return text || row.hasMessages === false || (failed && !row.suppressErrorNotice)
          ? ""
          : (row.lastAssistantMessage?.text ?? "");
      }
      case "missing":
        return t("activityFeed.recapMissing");
      default:
        return "";
    }
  });
  protected readonly updatedAt = computed(() => {
    const updatedAt = this.summary()?.updatedAt;
    this.now();
    return updatedAt
      ? t("activityFeed.recapUpdated", {
          time: formatRelativeTimestamp(updatedAt, { fallback: "" }),
        })
      : null;
  });
}

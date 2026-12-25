import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SystemChangeEntry } from "@openclaw/gateway-protocol";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { RelativeTime } from "../../../shared/ui/relative-time";

const SOURCE_LABELS = {
  "system-agent": "custodian.history.sources.systemAgent",
  doctor: "custodian.history.sources.doctor",
  "config-rpc": "custodian.history.sources.settings",
  external: "custodian.history.sources.manualEdit",
  cli: "custodian.history.sources.cli",
  "plugin-install": "custodian.history.sources.pluginInstall",
  unknown: "custodian.history.sources.unknown",
} satisfies Record<SystemChangeEntry["source"], string>;

export type HistorySnapshot = {
  readonly entries: readonly SystemChangeEntry[];
  readonly error: string | null;
  readonly loaded: boolean;
  readonly nextCursor: string | null;
};

/** One change of the configuration: who made it, when, and what it touched. */
@Component({
  selector: "app-custodian-change-card",
  imports: [RelativeTime, TranslatePipe],
  template: `
    @let change = entry();
    <article class="custodian__change-card" [class.is-invalid]="change.invalid">
      <div class="custodian__change-meta">
        <span class="custodian__change-source">{{ source() | t }}</span>
        <app-relative-time [timestampMs]="change.at" />
      </div>
      <div class="custodian__change-summary">{{ change.summary }}</div>
      @if (change.invalid) {
        <div class="custodian__change-warning">{{ "custodian.history.invalidEdit" | t }}</div>
      }
      @if (change.opaqueChange) {
        <div class="custodian__change-note">{{ "custodian.history.opaqueChange" | t }}</div>
      }
      @if (change.changedPaths?.length; as count) {
        <details class="custodian__change-paths">
          <summary>{{ "custodian.history.changedPaths" | t: { count: count + "" } }}</summary>
          <ul>
            @for (path of change.changedPaths; track $index) {
              <li>
                <code>{{ path }}</code>
              </li>
            }
          </ul>
        </details>
      }
    </article>
  `,
  styleUrl: "./styles/history-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianChangeCard {
  readonly entry = input.required<SystemChangeEntry>();
  protected readonly source = computed(() => SOURCE_LABELS[this.entry().source]);
}

/** The latest changes of the configuration. What was loaded stays while it loads or fails again. */
@Component({
  selector: "app-custodian-change-history",
  imports: [CdsButton, CustodianChangeCard, RetryAction, SettingsSkeleton, TranslatePipe],
  template: `
    @let shown = snapshot();
    <div class="custodian__history-heading">
      <strong>{{ "custodian.history.title" | t }}</strong>
      <span>{{ "custodian.history.description" | t }}</span>
    </div>
    @if (error(); as error) {
      <div class="custodian__history-error" role="alert">
        <span>{{ error }}</span>
        <app-retry-action [disabled]="!canLoad()" (retry)="load.emit(true)" />
      </div>
    }
    @if (initialLoading()) {
      <app-settings-skeleton [label]="'custodian.history.loading' | t" />
    } @else {
      <div class="custodian__change-list">
        @for (entry of shown.entries; track entry.id) {
          <app-custodian-change-card [entry]="entry" />
        } @empty {
          @if (shown.loaded && !shown.error) {
            <div class="custodian__history-state" role="status">
              {{ "custodian.history.empty" | t }}
            </div>
          }
        }
      </div>
    }
    @if (shown.nextCursor) {
      <cds-button
        class="custodian__history-more"
        size="sm"
        kind="ghost"
        [disabled]="loading() !== null || !canLoad()"
        (click)="more()"
        >{{
          (loading() === "more" ? "custodian.history.loadingMore" : "custodian.history.loadMore")
            | t
        }}</cds-button
      >
    }
  `,
  styleUrl: "./styles/history.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "custodian__history",
    role: "region",
    "[attr.aria-label]": "label()",
    "[attr.aria-busy]": "loading() !== null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianChangeHistory {
  readonly snapshot = input.required<HistorySnapshot>();
  readonly loading = input.required<"reset" | "more" | null>();
  readonly canLoad = input(false, { transform: flag });
  /** True: from the newest change. False: the ones before those that are shown. */
  readonly load = output<boolean>();

  protected readonly label = computed(() => t("custodian.history.title"));
  protected readonly initialLoading = computed(() => {
    const { entries, loaded, error } = this.snapshot();
    return this.loading() !== null && entries.length === 0 && (!loaded || error !== null);
  });
  protected readonly error = computed(() => {
    const { error } = this.snapshot();
    return this.loading() === null && error ? formatUiError(error) : null;
  });

  protected more(): void {
    if (this.loading() === null && this.canLoad()) {
      this.load.emit(false);
    }
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import arrowDown from "@carbon/icons/es/arrow--down/16.js";
import arrowUp from "@carbon/icons/es/arrow--up/16.js";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { UsagePageStore } from "../state/usage-page.store";
import { SessionRows, type SessionSelection } from "./session-rows";

const PREVIEW = 10;
const SORTS = [
  { value: "cost", labelKey: "usage.metrics.cost" },
  { value: "errors", labelKey: "usage.overview.errors" },
  { value: "messages", labelKey: "usage.overview.messages" },
  { value: "recent", labelKey: "usage.sessions.recentShort" },
  { value: "tokens", labelKey: "usage.metrics.tokens" },
] as const;

/** The sessions behind the report, a page at a time, in the order of the gateway. */
@Component({
  selector: "app-usage-sessions-card",
  imports: [
    Button,
    CdsButton,
    IconButton,
    SessionRows,
    SettingsSection,
    SettingsSelect,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'usage.sessions.title' | t">
      <div class="sessions-card">
        <div class="sessions-card-header">
          <div class="sessions-card-count">{{ countLabel() }}</div>
          <div class="sessions-sort">
            <span aria-hidden="true">{{ "usage.sessions.sort" | t }}</span>
            <app-settings-select
              [label]="'usage.sessions.sort' | t"
              [options]="sorts()"
              [value]="store.display().sessionSort"
              (valueChange)="store.changeDisplay({ sessionSort: $event })"
            />
            <button
              appIconButton
              class="sessions-sort-direction"
              [icon]="descending() ? arrowDown : arrowUp"
              [label]="
                (descending() ? 'usage.sessions.descending' : 'usage.sessions.ascending') | t
              "
              (click)="store.changeDisplay({ sessionSortDir: descending() ? 'asc' : 'desc' })"
            ></button>
          </div>
          @if (store.filters().selectedSessions.length > 0) {
            <cds-button kind="tertiary" size="sm" (click)="store.clearSessions()">{{
              "usage.sessions.clearSelection" | t
            }}</cds-button>
          }
        </div>
        @if (sessions().length === 0) {
          <div class="usage-empty-block">{{ "usage.sessions.noneInRange" | t }}</div>
        } @else {
          <app-usage-session-rows
            [sessions]="visible()"
            [selectedKeys]="store.filters().selectedSessions"
            [metric]="store.display().chartMode"
            (sessionSelect)="select($event)"
          />
          @if (sessions().length > preview) {
            <button
              appButton
              kind="ghost"
              type="button"
              class="sessions-show-all"
              [attr.aria-expanded]="showAll()"
              (click)="showAll.set(!showAll())"
            >
              {{ toggleLabel() }}
            </button>
          }
        }
        @if (page(); as page) {
          <div class="sessions-pagination">
            <cds-button
              kind="tertiary"
              size="sm"
              [disabled]="store.loading() || page.offset === 0"
              (click)="store.changePage(previousOffset())"
              >{{ "common.previous" | t }}</cds-button
            >
            <cds-button
              kind="tertiary"
              size="sm"
              [disabled]="store.loading() || page.offset + page.limit >= page.total"
              (click)="store.changePage(page.offset + page.limit)"
              >{{ "common.next" | t }}</cds-button
            >
          </div>
        }
        @if (selectedRows().length > 1) {
          <div class="sessions-selected-group">
            <h3 class="sessions-card-count">
              {{ "usage.sessions.selected" | t: { count: "" + selectedRows().length } }}
            </h3>
            <app-usage-session-rows
              class="session-bars--selected"
              [sessions]="selectedRows()"
              [selectedKeys]="store.filters().selectedSessions"
              [metric]="store.display().chartMode"
              (sessionSelect)="select($event)"
            />
          </div>
        }
      </div>
    </app-settings-section>
  `,
  styleUrl: "./sessions-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsCard {
  protected readonly store = inject(UsagePageStore);
  private readonly i18n = inject(I18nService);
  protected readonly arrowDown = arrowDown;
  protected readonly arrowUp = arrowUp;
  protected readonly preview = PREVIEW;
  protected readonly showAll = signal(false);

  protected readonly sessions = computed(() => this.store.report.analytics().sessions);
  protected readonly visible = computed(() =>
    this.showAll() ? this.sessions() : this.sessions().slice(0, PREVIEW),
  );
  protected readonly selectedRows = this.store.report.selectedRows;
  protected readonly page = this.store.report.sessionPage;
  protected readonly descending = computed(() => this.store.display().sessionSortDir === "desc");
  protected readonly sorts = computed(() =>
    SORTS.map(({ value, labelKey }) => ({ value, label: this.i18n.t(labelKey) })),
  );
  protected readonly countLabel = computed(() => {
    const shown = this.sessions().length;
    const total = this.store.report.totalSessions();
    const label = this.i18n.t("usage.sessions.shown", { count: String(shown) });
    return total === shown
      ? label
      : `${label} · ${this.i18n.t("usage.sessions.total", { count: formatNumber(total) })}`;
  });
  protected readonly toggleLabel = computed(() =>
    this.showAll()
      ? this.i18n.t("usage.sessions.showTop", { count: String(PREVIEW) })
      : this.i18n.t("usage.sessions.showAll", { count: formatNumber(this.sessions().length) }),
  );

  protected previousOffset(): number {
    const page = this.page();
    return page ? Math.max(0, page.offset - page.limit) : 0;
  }

  protected select({ key, extend, orderedKeys }: SessionSelection): void {
    this.store.selectSession(key, extend, orderedKeys);
  }
}

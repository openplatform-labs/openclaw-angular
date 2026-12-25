import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChildren,
} from "@angular/core";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { usageSessionKeyLabel, usageSessionName } from "@ui/pages/usage/helpers.ts";
import { formatTotalCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { AgentRowChip } from "../../../shared/identity/agent-row-chip";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { CopyButton } from "../../../shared/ui/copy-button";
import type { UsageMetric } from "../charts/daily-chart.model";
import { SessionReveal } from "./session-reveal";

export type SessionSelection = {
  readonly key: string;
  /** Extends the selection up to this session. */
  readonly extend: boolean;
  /** Every session of the list, in its order. */
  readonly orderedKeys: string[];
};

/** Sessions with their usage. Each row is a button that selects its session. */
@Component({
  selector: "app-usage-session-rows",
  imports: [AgentRowChip, CopyButton, TranslatePipe],
  template: `
    @for (entry of rows(); track entry.key) {
      <div
        #row
        class="session-bar-row"
        [class.selected]="entry.selected"
        [attr.title]="entry.name"
        (click)="rowClick($event, entry.key, row, button)"
      >
        <button
          #button
          type="button"
          class="session-bar-selection"
          [attr.aria-label]="entry.label"
          [attr.aria-pressed]="entry.selected"
          (click)="select($event, entry.key, row, button)"
        >
          <span class="session-bar-title">{{ entry.label }}</span>
          @if (entry.agentId) {
            <openclaw-agent-row-chip [agentId]="entry.agentId" />
          }
          @if (entry.facts) {
            <span class="session-bar-meta">{{ entry.facts }}</span>
          }
        </button>
        <div class="session-bar-actions">
          <app-copy-button
            class="session-bar-copy"
            bare
            [text]="entry.label"
            [label]="'usage.sessions.copy' | t"
          />
          <div class="session-bar-value">{{ entry.value }}</div>
        </div>
      </div>
    }
  `,
  styleUrl: "./session-rows.css",
  host: { class: "session-bars" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRows {
  readonly sessions = input.required<readonly UsageSessionEntry[]>();
  readonly selectedKeys = input.required<readonly string[]>();
  readonly metric = input.required<UsageMetric>();
  readonly sessionSelect = output<SessionSelection>();

  private readonly i18n = inject(I18nService);
  private readonly providers = injectProviderCatalog();
  private readonly reveal = inject(SessionReveal, { optional: true });
  private readonly rowElements = viewChildren<ElementRef<HTMLElement>>("row");
  private readonly buttonElements = viewChildren<ElementRef<HTMLElement>>("button");

  protected readonly rows = computed(() => {
    this.i18n.locale();
    const selected = new Set(this.selectedKeys());
    const tokens = this.metric() === "tokens";
    return this.sessions().map((session) => {
      const { usage } = session;
      const name = usageSessionName(session);
      return {
        key: session.key,
        name,
        label: name ?? usageSessionKeyLabel(session.key),
        agentId: session.agentId,
        facts: this.facts(session).join(" · "),
        selected: selected.has(session.key),
        value: !usage
          ? this.i18n.t("usage.common.emptyValue")
          : tokens
            ? formatUsageTokens(usage.totalTokens)
            : formatTotalCost(usage),
      };
    });
  });

  constructor() {
    // The row that opened the details may come back as another element.
    afterRenderEffect(() => {
      const buttons = this.buttonElements();
      for (const [index, row] of this.rowElements().entries()) {
        const key = untracked(this.rows)[index]?.key;
        const button = buttons[index];
        if (key !== undefined && button) {
          this.reveal?.rowMounted(key, row.nativeElement, button.nativeElement);
        }
      }
    });
  }

  protected select(event: MouseEvent, key: string, row: HTMLElement, button: HTMLElement): void {
    this.reveal?.rowSelected(key, row, button);
    this.sessionSelect.emit({
      key,
      extend: event.shiftKey,
      orderedKeys: this.sessions().map((session) => session.key),
    });
  }

  /** The whole row is a target for the mouse. Its buttons say for themselves what they do. */
  protected rowClick(event: MouseEvent, key: string, row: HTMLElement, button: HTMLElement): void {
    if (!(event.target instanceof Element && event.target.closest("button"))) {
      this.select(event, key, row, button);
    }
  }

  private facts(session: UsageSessionEntry): string[] {
    const { usage } = session;
    const provider = session.modelProvider ?? session.providerOverride;
    const counts = usage?.messageCounts;
    const calls = usage?.toolUsage?.totalCalls;
    const errors = normalizeLowercaseStringOrEmpty(this.i18n.t("usage.overview.errors"));
    return [
      session.channel,
      provider && this.providers.displayLabel(provider),
      session.model,
      counts && `${formatNumber(counts.total)} ${this.i18n.t("usage.overview.messagesAbbrev")}`,
      calls && `${formatNumber(calls)} ${this.i18n.t("usage.overview.calls")}`,
      counts?.errors && `${formatNumber(counts.errors)} ${errors}`,
      usage?.durationMs && formatDurationCompact(usage.durationMs),
    ].filter((part): part is string => typeof part === "string" && part.length > 0);
  }
}

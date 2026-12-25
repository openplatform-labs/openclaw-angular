import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { PanelRefreshStatus as RefreshStatus } from "@ui/components/panel-refresh-status-state.ts";
import { charsToTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { Button } from "../../../shared/ui/button";
import { contextParts, formatContextTokens } from "./context.model";

const PREVIEW = 4;

/** What the system prompt of a session consists of. */
@Component({
  selector: "app-usage-context-panel",
  imports: [Button, PanelRefreshStatus, TranslatePipe],
  template: `
    <app-panel-refresh-status
      class="usage-detail-error--context"
      [status]="status()"
      [errorMessage]="errorMessage()"
    />
    @if (view(); as view) {
      <div class="context-breakdown-header">
        <h3 class="card-title">{{ "usage.details.systemPromptBreakdown" | t }}</h3>
        @if (view.hasMore) {
          <button
            appButton
            type="button"
            kind="tertiary"
            [attr.aria-expanded]="expanded()"
            (click)="toggleExpanded.emit()"
          >
            {{ (expanded() ? "usage.details.collapse" : "usage.details.expandAll") | t }}
          </button>
        }
      </div>
      <p class="context-weight-desc">{{ view.description }}</p>
      <div class="context-stacked-bar">
        @for (part of view.parts; track part.id) {
          <div
            class="context-segment"
            [class]="part.id"
            [style.width]="part.width"
            [attr.title]="(part.labelKey | t) + ': ' + part.tokens"
          ></div>
        }
      </div>
      <div class="context-legend">
        @for (part of view.parts; track part.id) {
          <span class="legend-item">
            <span class="legend-dot" [class]="part.id"></span>{{ part.shortLabelKey | t }}
            {{ part.tokens }}
          </span>
        }
      </div>
      <div class="context-total">{{ "usage.breakdown.total" | t }}: {{ view.total }}</div>
      <div class="context-breakdown-grid">
        @for (part of view.parts; track part.id) {
          @if (part.count > 0) {
            <div class="context-breakdown-card">
              <h4 class="context-breakdown-title">{{ part.labelKey | t }} ({{ part.count }})</h4>
              <div class="context-breakdown-list">
                @for (entry of part.entries; track $index) {
                  <div class="context-breakdown-item">
                    <span class="mono" [attr.title]="entry.name">{{ entry.name }}</span>
                    <span class="muted">{{ entry.tokens ?? ("usage.common.unknown" | t) }}</span>
                  </div>
                }
              </div>
              @if (part.more > 0) {
                <div class="context-breakdown-more">
                  {{ "usage.sessions.more" | t: { count: "" + part.more } }}
                </div>
              }
            </div>
          }
        }
      </div>
    } @else if (!status().error || status().awaitingGateway) {
      <div class="usage-empty-block" [attr.role]="loading() ? 'status' : null">
        {{ (loading() ? "usage.loading.badge" : "usage.details.noContextData") | t }}
      </div>
    }
  `,
  styleUrls: ["../charts/token-colors.css", "./context-panel.css"],
  host: { class: "context-details-panel" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextPanel {
  readonly weight = input.required<UsageSessionEntry["contextWeight"]>();
  readonly status = input.required<RefreshStatus>();
  readonly pending = input(false);
  readonly usage = input<UsageSessionEntry["usage"]>();
  readonly expanded = input(false);
  readonly toggleExpanded = output();

  private readonly i18n = inject(I18nService);
  protected readonly loading = computed(() => this.pending() || this.status().awaitingGateway);
  protected readonly errorMessage = computed(() => {
    const { error } = this.status();
    return error
      ? this.i18n.t("usage.details.loadFailed", {
          detail: normalizeLowercaseStringOrEmpty(
            this.i18n.t("usage.details.systemPromptBreakdown"),
          ),
          error,
        })
      : undefined;
  });
  protected readonly view = computed(() => {
    const weight = this.weight();
    if (!weight) {
      return null;
    }
    this.i18n.locale();
    const parts = contextParts(weight);
    const total = parts.reduce((sum, { tokens }) => sum + tokens, 0);
    const usage = this.usage();
    const input = usage && usage.totalTokens > 0 ? usage.input + usage.cacheRead : 0;
    const limit = this.expanded() ? Infinity : PREVIEW;
    return {
      hasMore: parts.some(({ entries }) => entries.length > PREVIEW),
      description:
        input > 0
          ? `~${Math.min((total / input) * 100, 100).toFixed(0)}% ${this.i18n.t("usage.details.ofInput")}`
          : this.i18n.t("usage.details.baseContextPerMessage"),
      total: formatContextTokens(total),
      parts: parts.map(({ entries, tokens, ...part }) => ({
        ...part,
        tokens: formatContextTokens(tokens),
        width: `${(total > 0 ? (tokens / total) * 100 : 0).toFixed(1)}%`,
        count: entries.length,
        more: Math.max(0, entries.length - limit),
        entries: entries.slice(0, limit).map(({ name, chars }) => ({
          name,
          tokens: chars === null ? null : formatContextTokens(charsToTokens(chars)),
        })),
      })),
    };
  });
}

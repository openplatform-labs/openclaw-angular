import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardGrantDecision } from "@ui/lib/board/view-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { boardWidgetCapabilities } from "../../../chat/header/menu/board-widget-menu";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../floating/tooltip.directive";
import { Button } from "../../ui/button";

registerEnglishCatalog(registerBoardEnglish);

/**
 * Asks whether a widget may reach what it wants to reach: servers, tools and data, each by name.
 * Nothing of the widget runs before the answer. What happened to the last answer stands between the
 * tags.
 *
 * Port of BoardPendingCapabilities in ui/src/components/board/board-widget-capabilities.solid.tsx.
 */
@Component({
  selector: "app-board-pending-capabilities",
  imports: [Button, TranslatePipe],
  template: `
    <div class="board-widget__grant board-widget__grant--pending" data-test-id="board-pending">
      <div class="board-widget__grant-mark" aria-hidden="true">!</div>
      <strong>{{ "board.widget.needsApproval" | t }}</strong>
      @if (groups().length) {
        <div class="board-widget__grant-groups">
          @for (group of groups(); track group.label) {
            <section>
              <strong>{{ group.label | t }}</strong>
              <ul class="board-widget__grant-summary">
                @for (value of group.values; track $index) {
                  <li>{{ value }}</li>
                }
              </ul>
            </section>
          }
        </div>
      } @else if (widget().declaredSummary?.length) {
        <ul class="board-widget__grant-summary">
          @for (summary of widget().declaredSummary; track $index) {
            <li>{{ summary }}</li>
          }
        </ul>
      } @else {
        <span>{{ "board.widget.needsApprovalDetail" | t }}</span>
      }
      <div class="board-widget__grant-actions">
        <button
          appButton
          type="button"
          kind="primary"
          size="sm"
          data-test-id="board-grant-allow"
          [disabled]="disabled()"
          (click)="grant.emit('granted')"
        >
          {{ "board.widget.allow" | t }}
        </button>
        <button
          appButton
          type="button"
          kind="tertiary"
          size="sm"
          data-test-id="board-grant-reject"
          [disabled]="disabled()"
          (click)="grant.emit('rejected')"
        >
          {{ "board.widget.reject" | t }}
        </button>
      </div>
      <ng-content />
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardPendingCapabilities {
  readonly widget = input.required<BoardWidget>();
  readonly disabled = input.required<boolean>();
  readonly grant = output<BoardGrantDecision>();

  protected readonly groups = computed(() => {
    const { declared } = this.widget();
    return [
      { label: "board.widget.networkAccess", values: declared?.netOrigins ?? [] },
      { label: "board.widget.hostTools", values: declared?.tools ?? [] },
      {
        label: "board.widget.dataQueries",
        // In the words that also say later what it was allowed to read.
        values: boardWidgetCapabilities({
          ...this.widget(),
          grantState: "granted",
          declared: { queries: declared?.queries },
        }),
      },
    ].filter(({ values }) => values.length > 0);
  });
}

/** Says in the bar of a widget that it was allowed to reach something, and lists it on request. */
@Component({
  selector: "app-board-granted-badge",
  imports: [Tooltip, TranslatePipe],
  template: `
    @if (capabilities().length) {
      <button
        type="button"
        class="board-widget__capabilities"
        data-test-id="board-capabilities-granted"
        [appTooltip]="list()"
        [appTooltipOptions]="{ openOnClick: true }"
      >
        {{ "board.widget.granted" | t }}
      </button>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardGrantedBadge {
  readonly widget = input.required<BoardWidget>();

  protected readonly capabilities = computed(() => boardWidgetCapabilities(this.widget()));
  protected readonly list = computed(() =>
    [t("board.widget.activeCapabilities"), ...this.capabilities()].join("\n"),
  );
}

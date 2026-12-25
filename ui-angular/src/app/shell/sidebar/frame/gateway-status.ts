import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { canRetryGatewayStatus, type GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { redactLoginFailureError } from "@ui/lib/connection-hints.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { gatewayStatusLabel } from "../../frame/connection-view";

const RECOVERING: ReadonlySet<GatewayStatusProps["kind"]> = new Set([
  "connecting",
  "starting",
  "restarting",
  "suspending",
  "reconnecting",
  "restoring",
]);

const ICONS: Partial<Record<NonNullable<GatewayStatusProps["kind"]>, IconName>> = {
  connected: "check",
  suspended: "pause",
  offline: "alertTriangle",
};

/**
 * The connection to the gateway in a word, with a button that tries again while it is offline.
 * `row` fills the width of the navigation. Draws nothing without a kind.
 */
@Component({
  selector: "app-gateway-status",
  imports: [IconDirective, Spinner, Tooltip, TranslatePipe],
  template: `
    @let shown = status();
    @if (shown?.kind; as kind) {
      <span
        class="gateway-status"
        [class]="'gateway-status--' + kind"
        [class.gateway-status--row]="row()"
        [appTooltip]="error()"
        [appTooltipOptions]="tooltip()"
        [attr.role]="shown?.announce ? 'status' : null"
        [attr.aria-live]="shown?.announce ? 'polite' : null"
        [attr.tabindex]="error() && !canRetry() ? 0 : null"
      >
        @if (row() || !canRetry()) {
          <span class="gateway-status__state">
            <span class="gateway-status__icon" aria-hidden="true">
              @if (recovering()) {
                <app-spinner />
              } @else {
                <svg [appIcon]="icon()"></svg>
              }
            </span>
            <span class="gateway-status__label">{{ label() }}</span>
          </span>
        }
        @if (canRetry()) {
          <button
            #retry
            type="button"
            class="gateway-status__retry"
            [attr.aria-label]="label() + ' — ' + ('connection.retryNow' | t)"
            (click)="shown?.onRetry?.()"
          >
            @if (row()) {
              {{ "common.retry" | t }}
            } @else {
              <span class="gateway-status__icon" aria-hidden="true">
                <svg [appIcon]="icon()"></svg>
              </span>
              <span class="gateway-status__label">{{ label() }}</span>
            }
          </button>
        }
      </span>
    }
  `,
  styleUrl: "./styles/gateway-status.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayStatus {
  readonly status = input.required<GatewayStatusProps | null>();
  readonly row = input(false, { transform: booleanAttribute });

  private readonly retry = viewChild<ElementRef<HTMLElement>>("retry");

  protected readonly canRetry = computed(() => {
    const status = this.status();
    return Boolean(status?.onRetry && canRetryGatewayStatus(status.kind));
  });
  protected readonly error = computed(() => {
    const error = this.status()?.lastError;
    return error ? redactLoginFailureError(error) : "";
  });
  protected readonly recovering = computed(() => RECOVERING.has(this.status()?.kind ?? null));
  protected readonly icon = computed(() => {
    const kind = this.status()?.kind;
    return iconFor((kind && ICONS[kind]) || "refresh");
  });
  protected readonly label = computed(() => {
    const status = this.status();
    return status?.kind ? gatewayStatusLabel(status.kind, status.queuedCount) : "";
  });
  protected readonly tooltip = computed((): TooltipOptions =>
    this.canRetry() ? { descriptionTarget: () => this.retry()?.nativeElement ?? null } : {},
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewayStatus } from "@ui/lib/gateway-status.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

export type MobileHeaderNoticeContent =
  | { readonly kind: "gateway"; readonly status: GatewayStatus; readonly onRetry?: () => void }
  | {
      readonly kind: "device-offline";
      readonly deviceName: string;
      readonly onOpenMachine: (source: HTMLElement) => void;
    };

/** Below a header that floats over the page: the gateway or the computer of the session is away. */
@Component({
  selector: "app-mobile-header-notice",
  imports: [IconDirective, TranslatePipe],
  template: `
    @let shown = notice();
    <div
      class="mobile-header__notices"
      [attr.role]="shown.kind === 'device-offline' ? 'status' : null"
      [attr.aria-live]="shown.kind === 'device-offline' ? 'polite' : null"
    >
      @if (shown.kind === "device-offline") {
        <button
          #machine
          type="button"
          class="mobile-header__notice mobile-header__machine"
          (click)="shown.onOpenMachine(machine)"
        >
          <svg [appIcon]="icons.monitor"></svg>
          <span class="mobile-header__device-name">{{ shown.deviceName }}</span>
          <span>{{ "common.offline" | t }}</span>
          <svg [appIcon]="icons.open"></svg>
        </button>
      } @else {
        <span class="mobile-header__notice">
          @if (progress(); as progress) {
            <svg [appIcon]="progress.icon" [class.mobile-header__spinner]="progress.turns"></svg>
          }
          <span>{{ "connection." + shown.status | t }}</span>
          @if (shown.status === "offline" && shown.onRetry) {
            <span class="mobile-header__notice-divider" aria-hidden="true"></span>
            <button
              type="button"
              class="mobile-header__retry"
              [attr.aria-label]="'connection.retryNow' | t"
              (click)="shown.onRetry()"
            >
              {{ "common.retry" | t }}
            </button>
          }
        </span>
      }
    </div>
  `,
  styleUrl: "./styles/mobile-header-notice.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileHeaderNotice {
  readonly notice = input.required<MobileHeaderNoticeContent>();

  protected readonly icons = { monitor: iconFor("monitor"), open: iconFor("chevronRight") };
  protected readonly progress = computed(() => {
    const notice = this.notice();
    if (notice.kind !== "gateway") {
      return null;
    }
    switch (notice.status) {
      case "offline":
      case "reload-required":
        return null;
      case "suspended":
      case "suspending":
        return { icon: iconFor("pause"), turns: false };
      default:
        return { icon: iconFor("loader"), turns: true };
    }
  });
}

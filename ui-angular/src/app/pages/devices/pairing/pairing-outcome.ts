import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark--outline/24.js";
import renew from "@carbon/icons/es/renew/24.js";
import warning from "@carbon/icons/es/warning--alt/24.js";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import type { DevicePairSetupLifecycle } from "@ui/lib/device-pair-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { accessSummaryKey } from "./access-summary";

registerEnglishCatalog(registerDevicesEnglish);

export type PairingEnd = Extract<
  DevicePairSetupLifecycle,
  { phase: "success" | "delivery-uncertain" | "expired" }
>;

const ICONS = { success: checkmark, "delivery-uncertain": warning, expired: renew };

/** How it ended: the device is connected, may be connected, or the code is too old. */
@Component({
  selector: "app-pairing-outcome",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div
      class="device-pair-setup__state-icon"
      aria-hidden="true"
      [class.device-pair-setup__state-icon--success]="success()"
    >
      <svg [appIcon]="icon()"></svg>
    </div>
    <h3>{{ deviceName() ?? message() }}</h3>
    @if (success()) {
      <p>
        @if (deviceName()) {
          {{ message() }} <span aria-hidden="true">·</span>
        }
        {{ summaryKey() | t }}
      </p>
    } @else if (uncertain()) {
      <p>{{ "devices.pairing.deliveryUncertainHint" | t }}</p>
    }
  `,
  host: {
    class: "device-pair-setup__state",
    "[attr.role]": "uncertain() ? 'alert' : 'status'",
    "[attr.aria-live]": "uncertain() ? null : 'polite'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingOutcome {
  readonly end = input.required<PairingEnd>();
  readonly message = input.required<string>();

  protected readonly success = computed(() => this.end().phase === "success");
  protected readonly uncertain = computed(() => this.end().phase === "delivery-uncertain");
  protected readonly icon = computed(() => ICONS[this.end().phase]);
  protected readonly summaryKey = computed(() => accessSummaryKey(this.end().access));
  protected readonly deviceName = computed(() => {
    const end = this.end();
    return end.phase === "success" ? end.deviceName : undefined;
  });
}

import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--right/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import type { DevicePairSetup, DevicePairSetupAccess } from "@ui/lib/device-pair-setup.ts";
import { formatCountdown } from "@ui/lib/format.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ConnectCommand } from "../../../shell/login/connect-command";
import { accessSummaryKey } from "./access-summary";

registerEnglishCatalog(registerDevicesEnglish);

/** A setup code that waits for its device: a picture for a phone, a command for a computer. */
@Component({
  selector: "app-pairing-code",
  imports: [CdsButton, ConnectCommand, IconDirective, InlineAlert, TranslatePipe],
  template: `
    @if (node()) {
      <div class="device-pair-setup__command">
        @if (!expired()) {
          <app-connect-command [command]="command()" />
        }
        <p class="device-pair-setup__waiting" role="timer" aria-live="off">
          {{
            expired()
              ? ("devices.pairing.nodeExpired" | t)
              : ("devices.pairing.nodeExpiresIn" | t: { time: remaining() })
          }}
        </p>
      </div>
    } @else {
      <div class="device-pair-setup__qr-frame">
        @if (setup().qrDataUrl; as picture) {
          <img
            class="device-pair-setup__qr"
            width="360"
            height="360"
            draggable="false"
            [src]="picture"
            [alt]="'devices.pairing.qrAlt' | t"
          />
        } @else {
          <div class="device-pair-setup__qr-unavailable">
            {{ "devices.pairing.qrUnavailable" | t }}
          </div>
        }
      </div>
    }
    @if (pendingCount() === 0) {
      <p class="device-pair-setup__waiting">
        @if (node()) {
          {{ "devices.pairing.nodeWaiting" | t }}
        } @else {
          @if (setup().qrDataUrl) {
            {{ "devices.pairing.waiting" | t }}
          }
          <button class="device-pair-setup__link" type="button" (click)="apps.emit()">
            {{ "devices.pairing.getApps" | t }}
          </button>
        }
      </p>
    }
    <div class="device-pair-setup__meta">
      <span>{{ summaryKey() | t }} · {{ setup().auth }}</span>
      @for (url of setup().gatewayUrls ?? [setup().gatewayUrl]; track url) {
        <span class="device-pair-setup__gateway" [attr.title]="url">{{ url }}</span>
      }
    </div>
    @if (setup().accessDowngraded) {
      <app-inline-alert
        tone="warning"
        role="status"
        [heading]="'devices.pairing.transportLimitedTitle' | t"
        >{{ "devices.pairing.transportLimitedHint" | t }}</app-inline-alert
      >
    }
    <!-- Always there, so that a request is announced when it arrives. -->
    <div class="device-pair-setup__pending" role="status" [class.sr-only]="pendingCount() === 0">
      @if (pendingCount() > 0) {
        <app-inline-alert tone="warning" role="none">{{
          "devices.pairing.pending" | t: { count: String(pendingCount()) }
        }}</app-inline-alert>
      }
    </div>
    <div class="device-pair-setup__code">
      <details class="device-pair-setup__fallback" [open]="codeOpen()">
        <summary>
          <svg [appIcon]="chevronIcon"></svg>
          {{ "devices.pairing.showSetupCode" | t }}
        </summary>
        <code translate="no">{{ setup().setupCode }}</code>
      </details>
      <cds-button
        size="sm"
        kind="ghost"
        data-pairing-action="new-code"
        [disabled]="refreshing()"
        (click)="renew.emit()"
        ><span>{{ "devices.pairing.newCode" | t }}</span
        ><svg slot="icon" [appIcon]="renewIcon"></svg
      ></cds-button>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingCode {
  readonly setup = input.required<DevicePairSetup>();
  readonly access = input.required<DevicePairSetupAccess>();
  readonly nowMs = input.required<number>();
  readonly pendingCount = input.required<number>();
  readonly refreshing = input(false, { transform: flag });
  readonly renew = output();
  readonly apps = output();

  protected readonly String = String;
  protected readonly chevronIcon = chevron;
  protected readonly renewIcon = renew;
  protected readonly node = computed(() => this.access() === "node");
  protected readonly expired = computed(() => this.setup().expiresAtMs <= this.nowMs());
  protected readonly remaining = computed(() =>
    formatCountdown(this.setup().expiresAtMs, this.nowMs()),
  );
  protected readonly command = computed(
    () => `openclaw node run --pair "oc-pair://${this.setup().setupCode}"`,
  );
  protected readonly summaryKey = computed(() => accessSummaryKey(this.access()));
  /** Without a picture the code is all that there is. */
  protected readonly codeOpen = computed(() => !this.node() && !this.setup().qrDataUrl);
}

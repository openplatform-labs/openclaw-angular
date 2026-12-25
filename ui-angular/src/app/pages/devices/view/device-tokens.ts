import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DevicesPageStore, type DeviceRef } from "../state/devices-page.store";
import type { DeviceTokenRow } from "../state/inventory-rows";
import { DeviceMeta } from "./device-disclosure";
import { inventoryAccess } from "./inventory-access";

registerEnglishCatalog(registerDevicesEnglish);

/** The tokens that a device connects with. */
@Component({
  selector: "app-device-tokens",
  imports: [CdsButton, DeviceMeta, TranslatePipe],
  template: `
    @for (token of tokens(); track token.role) {
      <div class="device-token" data-settings-info>
        <div class="device-token__text">
          <span class="device-token__role">{{ token.label }}</span>
          <app-device-meta class="settings-row__desc" [parts]="token.detail" />
          <details>
            <summary>{{ "devices.inventory.showDetails" | t }}</summary>
            <app-device-meta class="settings-row__desc" [parts]="token.access" />
          </details>
        </div>
        <div class="device-token__actions">
          <cds-button
            size="sm"
            kind="tertiary"
            data-token-action="rotate"
            [disabled]="access.locked()"
            (click)="store.rotateToken(device(), token.role)"
            >{{ "devices.inventory.rotate" | t }}</cds-button
          >
          @if (token.revocable) {
            <cds-button
              size="sm"
              kind="danger-tertiary"
              data-token-action="revoke"
              [disabled]="access.locked()"
              (click)="store.revokeToken(device(), token.role)"
              >{{ "devices.inventory.revoke" | t }}</cds-button
            >
          }
        </div>
      </div>
    }
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-tokens" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceTokens {
  readonly device = input.required<DeviceRef>();
  readonly tokens = input.required<readonly DeviceTokenRow[]>();

  protected readonly store = inject(DevicesPageStore);
  protected readonly access = inventoryAccess();
}

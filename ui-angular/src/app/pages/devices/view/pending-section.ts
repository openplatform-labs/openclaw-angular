import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { DevicesPageStore } from "../state/devices-page.store";
import type { PendingRequestRow } from "../state/pending-requests";
import { DeviceMeta } from "./device-disclosure";
import { DeviceFacts } from "./device-facts";
import { inventoryAccess } from "./inventory-access";

registerEnglishCatalog(registerDevicesEnglish);

/** Devices that ask to connect, or to do more than before. Nothing while nobody asks. */
@Component({
  selector: "app-pending-devices",
  imports: [CdsButton, DeviceFacts, DeviceMeta, SettingsSection, TranslatePipe],
  template: `
    @if (store.pendingRequests(); as requests) {
      @if (requests.length > 0) {
        <app-settings-section
          [heading]="'devices.inventory.pendingApproval' | t"
          [count]="requests.length"
        >
          @for (request of requests; track request.kind + request.requestId) {
            <div class="settings-row device-entry device-entry--pending" data-settings-info>
              <div class="settings-row__text">
                <span class="settings-row__title">{{ request.name }}</span>
                <app-device-meta class="settings-row__desc" [parts]="request.note" />
              </div>
              <div class="settings-row__control">
                <cds-button
                  class="device-entry__approve"
                  size="sm"
                  data-device-action="approve"
                  [disabled]="access.locked() || request.deciding"
                  (click)="approve(request)"
                  ><span aria-hidden="true">{{ "devices.inventory.approve" | t }}</span
                  ><span class="sr-only">{{
                    "devices.inventory.approveName" | t: { name: request.name }
                  }}</span></cds-button
                >
                <cds-button
                  size="sm"
                  kind="tertiary"
                  data-device-action="reject"
                  [disabled]="access.locked() || request.deciding"
                  (click)="reject(request)"
                  ><span aria-hidden="true">{{ "devices.inventory.reject" | t }}</span
                  ><span class="sr-only">{{
                    "devices.inventory.rejectName" | t: { name: request.name }
                  }}</span></cds-button
                >
              </div>
              <dl appDeviceFacts [facts]="request"></dl>
            </div>
          }
        </app-settings-section>
      }
    }
  `,
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./styles/entries.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingDevices {
  protected readonly store = inject(DevicesPageStore);
  protected readonly access = inventoryAccess();

  protected approve({ kind, requestId }: PendingRequestRow): void {
    if (kind === "node") {
      this.store.approveNode(requestId);
    } else {
      this.store.approveDevice(requestId);
    }
  }

  protected reject({ kind, requestId }: PendingRequestRow): void {
    void (kind === "node" ? this.store.rejectNode(requestId) : this.store.rejectDevice(requestId));
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import { flag } from "../../../shared/carbon/carbon-element";
import { CapacityMeter } from "../../../shared/cards/capacity-meter";
import { WorkerCapacity } from "../../../shared/cards/worker-capacity";
import { DocsLink } from "../../../shared/settings-kit/links";
import { CopyButton } from "../../../shared/ui/copy-button";
import type { DeviceRow } from "../state/inventory-rows";
import type { PendingRequestRow } from "../state/pending-requests";
import { DeviceMeta } from "./device-disclosure";
import { DeviceTokens } from "./device-tokens";

registerEnglishCatalog(registerDevicesEnglish);

/** What a device, the Gateway or a pairing request has to tell. Facts that are missing are not shown. */
export type DeviceFactsRow = { readonly id: string | null } & Partial<
  Pick<
    DeviceRow,
    | "name"
    | "managedByOpenClawId"
    | "warnings"
    | "desktopUnavailable"
    | "resources"
    | "capacity"
    | "tokens"
    | "roles"
    | "scopes"
    | "capabilities"
    | "commands"
    | "model"
    | "versions"
    | "lastInput"
    | "approval"
    | "remoteIp"
  >
> &
  Partial<Pick<PendingRequestRow, "requestedAccess" | "approvedAccess" | "permissions">>;

@Component({
  selector: "div[appDeviceFact]",
  template: `
    <dt>{{ label() }}</dt>
    <dd [attr.title]="valueTitle()"><ng-content /></dd>
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-fact", "[class.device-fact--mono]": "mono()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceFact {
  readonly label = input.required<string>();
  readonly valueTitle = input<string>();
  readonly mono = input(false, { transform: flag });
}

@Component({
  selector: "dl[appDeviceFacts]",
  imports: [
    CapacityMeter,
    CopyButton,
    DeviceFact,
    DeviceMeta,
    DeviceTokens,
    DocsLink,
    TranslatePipe,
    WorkerCapacity,
  ],
  templateUrl: "./device-facts.html",
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-entry__facts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceFacts {
  readonly facts = input.required<DeviceFactsRow>();

  private readonly navigation = inject(NavigationService);
  protected readonly accessHref = this.navigation.href("access");
  protected readonly explained = computed(() =>
    (this.facts().warnings ?? []).filter((warning) => warning.detail),
  );
  protected readonly capacity = computed(() => {
    const capacity = this.facts().capacity;
    return capacity ? { label: capacity.label, slots: capacity.slots ?? undefined } : null;
  });

  protected openAccess(event: MouseEvent): void {
    handleNavigationClick(event, () => void this.navigation.navigate("access"));
  }
}

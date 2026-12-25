import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import { subtitleForRoute, titleForRoute } from "@ui/app-navigation.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../../shared/carbon/elements/button";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { DevicesPageStore } from "./state/devices-page.store";
import { DevicesView } from "./view/devices-view";
import { SshEditor } from "./view/ssh-editor";

registerEnglishCatalog(registerDevicesEnglish);

/** Devices that connect to the Gateway, and what agents may run on them. */
@Component({
  selector: "openclaw-devices-page",
  imports: [
    CdsButton,
    DevicesView,
    IconDirective,
    LearnMoreLink,
    SettingsPageHeader,
    SettingsWorkspace,
    SshEditor,
    TranslatePipe,
  ],
  providers: [DevicesPageStore],
  template: `
    <app-settings-page-header [heading]="title()">
      <ng-container data-page-subtitle>
        {{ subtitle() }} <app-learn-more-link url="https://docs.openclaw.ai/nodes" />
      </ng-container>
      <cds-button
        data-page-action
        size="sm"
        [attr.title]="
          store.connected() && !store.canPairDevice() ? ('devices.pairing.adminRequired' | t) : null
        "
        [disabled]="!store.canPairDevice()"
        (click)="store.openPairing()"
        ><span>{{ "devices.pairing.button" | t }}</span
        ><svg slot="icon" [appIcon]="addIcon"></svg
      ></cds-button>
    </app-settings-page-header>
    <app-settings-workspace>
      <app-devices-view />
    </app-settings-workspace>
    @if (store.sshEditing(); as machine) {
      <app-ssh-editor [machine]="machine" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicesPage {
  readonly routeId = input.required<string>();
  protected readonly store = inject(DevicesPageStore);
  protected readonly addIcon = add;
  protected readonly title = computed(() => titleForRoute("devices", t));
  protected readonly subtitle = computed(() => subtitleForRoute("devices", t));

  constructor() {
    // The page opens with its devices, not with placeholders.
    const status = signal<RoutePageStatus>({ kind: "pending" });
    const load = () =>
      this.store.load().then(
        () => status.set({ kind: "ready" }),
        (error: unknown) => status.set({ kind: "error", error }),
      );
    inject(ROUTE_PAGE, { optional: true })?.connect({
      status: status.asReadonly(),
      reload: () => (status().kind === "error" ? load() : this.store.reloadInventory()),
    });
    void load();
  }
}

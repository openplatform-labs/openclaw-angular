import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../shared/settings-kit/settings-disclosure";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { CloudEnvironmentsState } from "./state/cloud-environments-state.service";
import { CloudWorkerProfilesState } from "./state/cloud-worker-profiles-state.service";
import { MachineImages } from "./view/advanced/machine-images";
import { MachinePool } from "./view/advanced/machine-pool";
import { ProfileList } from "./view/advanced/profile-list";
import { SnapshotPolicy } from "./view/advanced/snapshot-policy";
import { RepositoriesView } from "./view/repositories/repositories-view";

registerEnglishCatalog(registerSettingsEnglish);

/** Cloud environments of repositories, and the cloud devices that they run on. */
@Component({
  selector: "openclaw-cloud-workers-page",
  imports: [
    MachineImages,
    MachinePool,
    ProfileList,
    RepositoriesView,
    SettingsDisclosure,
    SettingsGroup,
    SettingsPage,
    SettingsPageHeader,
    SettingsSkeleton,
    SettingsWorkspace,
    SnapshotPolicy,
    TranslatePipe,
  ],
  providers: [CloudWorkerProfilesState, CloudEnvironmentsState],
  template: `
    <app-settings-page-header [heading]="'tabs.cloudWorkers' | t" />
    <app-settings-workspace>
      @if (environments.loading()) {
        <app-settings-page busy>
          <app-settings-group><app-settings-skeleton /></app-settings-group>
        </app-settings-page>
      } @else {
        <app-settings-page>
          <app-cloud-repositories />
        </app-settings-page>
        <app-settings-page>
          <app-settings-disclosure
            kind="sections"
            setting="cloudWorkersPage.advanced"
            [label]="'cloudWorkersPage.environments.advanced' | t"
          >
            <app-cloud-profile-list />
            <app-cloud-machine-pool />
            <openclaw-cloud-worker-snapshot-policy />
            <app-cloud-machine-images />
          </app-settings-disclosure>
        </app-settings-page>
      }
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloudWorkersPage {
  readonly routeId = input.required<string>();

  protected readonly environments = inject(CloudEnvironmentsState);
  private readonly profiles = inject(CloudWorkerProfilesState);

  constructor() {
    const route = inject(ROUTE_PAGE, { optional: true });
    route?.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => {
        this.profiles.retryConfig();
        this.environments.refresh();
      },
    });
  }
}

import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";
import { BuildRow } from "../snapshots/build-row";
import { SnapshotRow } from "../snapshots/snapshot-row";

/** Snapshots, builds and old leases that belong to no repository. Draws nothing without any. */
@Component({
  selector: "app-cloud-machine-images",
  imports: [BuildRow, SettingsRow, SettingsSection, SnapshotRow, TranslatePipe],
  template: `
    @if (shown()) {
      <app-settings-section [heading]="'cloudWorkersPage.environments.machineImages' | t">
        @for (image of state.machineImages(); track image.profileKey) {
          <app-cloud-snapshot-row named actions [image]="image" />
        }
        @for (build of state.machineBuilds(); track build.environment.id) {
          <app-cloud-build-row [build]="build" />
        }
        @for (lease of state.legacyLeases(); track lease.leaseId) {
          <app-settings-row info [label]="lease.leaseId" [description]="lease.recoveryHint" />
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MachineImages {
  protected readonly state = inject(CloudEnvironmentsState);
  protected readonly shown = computed(
    () =>
      this.state.machineImages().length > 0 ||
      this.state.machineBuilds().length > 0 ||
      this.state.legacyLeases().length > 0,
  );
}

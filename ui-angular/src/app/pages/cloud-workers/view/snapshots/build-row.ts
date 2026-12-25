import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import type { CloudBuildRow } from "../../state/cloud-environment-rows";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";

/** A snapshot that is being built, or whose build failed. */
@Component({
  selector: "app-cloud-build-row",
  imports: [CdsButton, SettingsRow],
  template: `
    @let row = build();
    <app-settings-row info stacked="narrow" [label]="title()" [description]="row.error">
      @if (row.action; as action) {
        <cds-button size="sm" kind="tertiary" [disabled]="state.destroying()" (click)="end()"
          >{{ action.label }}<span class="sr-only">: {{ row.environment.id }}</span></cds-button
        >
      }
    </app-settings-row>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuildRow {
  readonly build = input.required<CloudBuildRow>();

  protected readonly state = inject(CloudEnvironmentsState);
  protected readonly title = computed(() => {
    const { label, stateLabel } = this.build();
    return label ? `${label} · ${stateLabel}` : stateLabel;
  });

  protected end(): void {
    if (!this.state.destroying()) {
      void this.state.endBuild(this.build().environment);
    }
  }
}

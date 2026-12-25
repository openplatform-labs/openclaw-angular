import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { mediaQuery } from "../../../../shared/settings-kit/media-query";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../../shared/settings-kit/settings-section";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";

/** How many prepared cloud devices may wait for work. */
@Component({
  selector: "app-cloud-machine-pool",
  imports: [CdsButton, CdsTextInput, SettingsGroup, SettingsRow, TranslatePipe],
  template: `
    <app-settings-group>
      <app-settings-row
        stacked="narrow"
        setting="cloudWorkers.preparedPool.maxTotal"
        [label]="'cloudWorkersPage.environments.pool' | t: { count: '' + pool.ready() }"
        [description]="'cloudWorkersPage.preparedPoolHelp' | t"
        [error]="pool.error()"
      >
        <!-- cds-number-input cannot show a placeholder, which is the limit in force here. -->
        <cds-text-input
          hideLabel
          autocomplete="off"
          [attr.type]="'number'"
          [size]="touch() ? 'md' : 'sm'"
          [label]="'cloudWorkersPage.environments.poolCap' | t"
          [placeholder]="pool.placeholder()"
          [value]="pool.value()"
          [disabled]="!pool.editable()"
          (valueChange)="pool.edit($event)"
        />
        <cds-button size="sm" kind="tertiary" [disabled]="!pool.editable()" (click)="pool.save()">{{
          "cloudWorkersPage.savePool" | t
        }}</cds-button>
      </app-settings-row>
    </app-settings-group>
  `,
  styles: `
    cds-text-input {
      flex: 0 1 8rem;
      min-width: 0;
    }

    @media (max-width: 640px) {
      cds-text-input {
        flex: 1 1 0;
      }
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MachinePool {
  protected readonly pool = inject(CloudEnvironmentsState).pool;
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
}

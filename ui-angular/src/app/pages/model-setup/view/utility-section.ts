import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { activationTargetId } from "@ui/pages/model-setup/state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { canSetUp, choicesDisabled } from "./setup-access";
import { SteadyLabel } from "./steady-label";

/** The model that sets up OpenClaw and does small tasks, when there is one. */
@Component({
  selector: "app-utility-section",
  imports: [CdsButton, SettingsRow, SettingsSection, SteadyLabel, TranslatePipe],
  template: `
    @if (model(); as model) {
      <app-settings-section
        class="model-setup__utility"
        [heading]="'modelSetup.utility.configured' | t"
      >
        <app-settings-row
          stacked
          [label]="model"
          [description]="
            (result().configuredModel
              ? 'modelSetup.utility.primaryReady'
              : 'modelSetup.utility.choosePrimary'
            ) | t
          "
        >
          <cds-button size="sm" [disabled]="disabled()" (click)="view().onOpenSetupAssistant()">{{
            "modelSetup.utility.openAssistant" | t
          }}</cds-button>
          @if (repair(); as candidate) {
            <cds-button
              kind="tertiary"
              size="sm"
              data-setup-action="repair"
              [disabled]="disabled()"
              (click)="view().onActivateCandidate(candidate)"
              ><app-steady-label [label]="repairLabel()" [others]="repairLabels()"
            /></cds-button>
          }
        </app-settings-row>
      </app-settings-section>
    }
  `,
  styles: `
    :host {
      display: block;

      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UtilitySection {
  readonly view = input.required<ModelSetupModel>();
  readonly result = input.required<SystemAgentSetupDetectResult>();

  protected readonly model = computed(() => this.result().utilityModel ?? this.result().setupModel);
  protected readonly disabled = computed(
    () => choicesDisabled(this.view()) || this.view().detecting,
  );
  protected readonly repair = computed(() =>
    canSetUp(this.view())
      ? this.result().candidates.find(
          (candidate) =>
            candidate.modelTarget === "utility" &&
            candidate.modelRef === this.model() &&
            candidate.kind.startsWith("provider-auto:"),
        )
      : undefined,
  );
  protected readonly repairLabels = computed(() => [
    t("modelSetup.utility.repair"),
    t("modelSetup.candidates.testingButton"),
  ]);
  protected readonly repairLabel = computed(() => {
    const { activation } = this.view();
    const candidate = this.repair();
    const repairing =
      candidate !== undefined &&
      activation.phase === "testing" &&
      activation.targetId === activationTargetId(candidate.kind, candidate.modelRef);
    return t(repairing ? "modelSetup.candidates.testingButton" : "modelSetup.utility.repair");
  });
}

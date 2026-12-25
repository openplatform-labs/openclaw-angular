import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { foundModels } from "./setup-access";
import { SetupFailure } from "./setup-failure";
import { SetupProgress } from "./setup-progress";
import { SteadyLabel } from "./steady-label";

/** The model that the first run found configured, with a check or the way on. */
@Component({
  selector: "app-configured-section",
  imports: [
    CdsButton,
    SettingsRow,
    SettingsSection,
    SetupFailure,
    SetupProgress,
    SteadyLabel,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'modelSetup.success.configuredModel' | t">
      <app-settings-row [label]="model()">
        @if (!view().discoveryOpen && (view().canVerify || view().verify.phase !== "idle")) {
          <span data-row-description class="check">
            @let verify = view().verify;
            @if (verify.phase === "checking") {
              <app-setup-progress class="model-setup__testing">{{
                "modelSetup.testing" | t
              }}</app-setup-progress>
            } @else if (verify.phase === "failed") {
              <app-setup-failure compact [status]="verify.status" [error]="verify.error" />
            }
          </span>
        }
        @if (complete()) {
          <cds-button size="sm" (click)="view().onOpenChat()">{{
            "modelSetup.success.continueSetup" | t
          }}</cds-button>
        } @else if (view().canVerify) {
          <cds-button
            kind="tertiary"
            size="sm"
            [disabled]="view().actionsDisabled || view().detecting"
            (click)="view().onVerify()"
            ><app-steady-label [label]="verifyLabel()" [others]="verifyLabels()"
          /></cds-button>
        }
      </app-settings-row>
    </app-settings-section>
  `,
  styles: `
    :host {
      display: block;
    }

    /* The line stays free until there is something to say. */
    .check {
      --menu-item-padding-inline: 0px;

      display: block;
      min-height: 1.45em;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfiguredSection {
  readonly view = input.required<ModelSetupModel>();
  readonly model = input.required<string>();

  protected readonly complete = computed(() => foundModels(this.view())?.setupComplete === true);
  protected readonly verifyLabels = computed(() => [
    t("modelSetup.verify.button"),
    t("modelSetup.verify.retry"),
  ]);
  protected readonly verifyLabel = computed(() =>
    t(
      this.view().verify.phase === "failed"
        ? "modelSetup.verify.retry"
        : "modelSetup.verify.button",
    ),
  );
}

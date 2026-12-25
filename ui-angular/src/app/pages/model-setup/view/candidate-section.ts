import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { activationTargetId } from "@ui/pages/model-setup/state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { ModelSetupCandidate, ModelSetupModel } from "../state/model-setup-owner";
import { choicesDisabled } from "./setup-access";
import { SetupRow } from "./setup-row";
import { SteadyLabel } from "./steady-label";

/** The models that the gateway can already reach. */
@Component({
  selector: "app-candidate-section",
  imports: [CdsButton, CdsTag, SettingsSection, SetupRow, SteadyLabel, TranslatePipe],
  template: `
    @if (candidates().length > 0) {
      <app-settings-section [heading]="'modelSetup.candidates.title' | t">
        @for (candidate of candidates(); track key(candidate)) {
          <app-setup-row
            class="model-setup__candidate"
            [entry]="candidate"
            [view]="view()"
            [attr.data-candidate-kind]="candidate.kind"
          >
            <span data-row-label class="title"
              >{{ candidate.label }}
              <cds-tag size="sm" [type]="status(candidate).type">{{
                status(candidate).key | t
              }}</cds-tag></span
            >
            <ng-container ngProjectAs="[data-row-description]"
              >{{ candidate.modelRef }} · {{ detail(candidate) }}
              @if (candidate.modelTarget === "utility") {
                <span class="hint">{{ "modelSetup.utility.hint" | t }}</span>
              }
            </ng-container>
            <cds-button
              kind="tertiary"
              size="sm"
              [attr.data-setup-action]="key(candidate)"
              [disabled]="disabled()"
              (click)="view().onActivateCandidate(candidate)"
              ><app-steady-label [label]="action(candidate)" [others]="actions(candidate)"
            /></cds-button>
          </app-setup-row>
        }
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

    .title {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0 var(--space-2);
      align-items: center;
    }

    cds-tag {
      margin: 0;
    }

    .hint {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CandidateSection {
  readonly view = input.required<ModelSetupModel>();
  readonly result = input.required<SystemAgentSetupDetectResult>();

  protected readonly candidates = computed(() => {
    const result = this.result();
    return result.candidates
      .filter(
        (candidate) =>
          candidate.kind.startsWith("saved-auth:") ||
          ((candidate.modelTarget !== "utility" ||
            candidate.modelRef !== (result.utilityModel ?? result.setupModel)) &&
            (!result.configuredModel ||
              (candidate.kind !== "existing-model" &&
                candidate.modelRef !== result.configuredModel))),
      )
      .toSorted((a, b) => a.label.localeCompare(b.label));
  });
  protected readonly disabled = computed(
    () => choicesDisabled(this.view()) || this.view().detecting,
  );

  protected key({ kind, modelRef, modelTarget }: ModelSetupCandidate): string {
    return JSON.stringify([kind, modelRef, modelTarget]);
  }

  protected detail(candidate: ModelSetupCandidate): string {
    return formatUiExternalText(candidate.detail);
  }

  protected status(candidate: ModelSetupCandidate) {
    if (candidate.modelTarget === "utility") {
      return { key: "modelSetup.utility.role", type: "gray" } as const;
    }
    const saved = candidate.kind.startsWith("saved-auth:");
    if (saved && candidate.credentials !== false) {
      return { key: "modelSetup.candidates.detected", type: "gray" } as const;
    }
    if (candidate.recommended) {
      return { key: "modelSetup.candidates.recommended", type: "blue" } as const;
    }
    if (candidate.credentials === undefined) {
      return { key: "modelSetup.candidates.detected", type: "gray" } as const;
    }
    return candidate.credentials
      ? ({ key: "modelSetup.candidates.credentialsReady", type: "green" } as const)
      : ({ key: "modelSetup.candidates.signInNeeded", type: "gray" } as const);
  }

  protected action(candidate: ModelSetupCandidate): string {
    const { activation } = this.view();
    const active =
      (activation.phase === "testing" || activation.phase === "failure") &&
      activation.targetId === activationTargetId(candidate.kind, candidate.modelRef);
    if (!active) {
      return this.idleAction(candidate);
    }
    return t(
      activation.phase === "testing"
        ? "modelSetup.candidates.testingButton"
        : "modelSetup.candidates.retry",
    );
  }

  protected actions(candidate: ModelSetupCandidate): readonly string[] {
    return [
      this.idleAction(candidate),
      t("modelSetup.candidates.testingButton"),
      t("modelSetup.candidates.retry"),
    ];
  }

  private idleAction(candidate: ModelSetupCandidate): string {
    if (candidate.modelTarget === "utility") {
      return t(
        this.result().configuredModel
          ? "modelSetup.utility.useUtility"
          : "modelSetup.utility.useSetup",
      );
    }
    return t(
      this.view().embedded
        ? "modelSetup.discovery.useForAgent"
        : "modelSetup.candidates.testAndUse",
    );
  }
}

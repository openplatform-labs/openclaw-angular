import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listModelSetupPrepareOptions } from "@ui/pages/model-setup/prepare-options.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { CandidateSection } from "./candidate-section";
import { ManualSection } from "./manual-section";
import { canSetUp, foundModels } from "./setup-access";
import { SetupNotices } from "./setup-notices";
import { SetupOptionRow } from "./setup-option-row";
import { SetupProgress } from "./setup-progress";
import { SetupRow } from "./setup-row";
import { SignInSection } from "./sign-in-section";
import { SteadyLabel } from "./steady-label";
import { UtilitySection } from "./utility-section";

/** Everything that can become a model: what was found, sign-ins, local models and API keys. */
@Component({
  selector: "app-discovery-content",
  imports: [
    CandidateSection,
    CdsButton,
    InlineAlert,
    ManualSection,
    SettingsSection,
    SetupNotices,
    SetupOptionRow,
    SetupProgress,
    SetupRow,
    SignInSection,
    SteadyLabel,
    TranslatePipe,
    UtilitySection,
  ],
  templateUrl: "./discovery-content.html",
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-5);
      min-width: 0;
    }

    .model-setup__intro {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
      align-items: center;

      &[hidden] {
        display: none;
      }
    }

    /* The button keeps its place before there is something to check again. */
    .unavailable {
      visibility: hidden;
    }

    .model-setup__loading {
      justify-content: center;
      min-height: 160px;
    }

    a {
      color: var(--link);
      overflow-wrap: anywhere;
    }

    .hint {
      display: block;
    }
  `,
  host: {
    class: "model-setup",
    "[attr.aria-busy]": "view().detecting || view().page.phase === 'loading'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiscoveryContent {
  readonly view = input.required<ModelSetupModel>();

  protected readonly result = computed(() => foundModels(this.view()));
  protected readonly allowed = computed(() => canSetUp(this.view()));
  protected readonly canCheckAgain = computed(
    () =>
      this.view().page.phase === "ready" &&
      this.view().activation.phase !== "success" &&
      this.allowed(),
  );
  protected readonly checkLabels = computed(() => [
    t("modelSetup.checkAgain"),
    t("modelSetup.verify.checkingButton"),
  ]);
  /** Only for a gateway that has nothing to offer yet. */
  protected readonly installs = computed(() => {
    const result = this.result();
    return result && result.candidates.length === 0 && !result.authOptions?.length
      ? (result.recommendedInstalls ?? [])
      : [];
  });
  /** The message has a button of its own to try it again. */
  protected readonly failed = computed(() => !this.result() && Boolean(this.view().searchError));
  protected readonly prepareOptions = computed(() => {
    const result = this.result();
    return result && this.view().canPrepare ? listModelSetupPrepareOptions(result) : [];
  });
}

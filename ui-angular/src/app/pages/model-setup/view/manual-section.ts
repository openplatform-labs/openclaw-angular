import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import warning from "@carbon/icons/es/warning--filled/16.js";
import security from "@carbon/icons/es/security/16.js";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SensitiveInput } from "../../../shared/ui/sensitive-input";
import { manualProviderName } from "../state/manual-provider";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { ProviderPicker } from "./provider-picker";
import { choicesDisabled } from "./setup-access";
import { SteadyLabel } from "./steady-label";

const INPUT_ID = "model-setup-manual-key";

/** Connects a provider with an API key or a token. */
@Component({
  selector: "app-manual-section",
  imports: [
    CdsButton,
    IconDirective,
    ProviderPicker,
    SensitiveInput,
    SettingsSection,
    SteadyLabel,
    TranslatePipe,
  ],
  template: `
    @if (providers().length > 0) {
      <app-settings-section [heading]="'modelSetup.manual.title' | t">
        <div class="model-setup__manual">
          <div class="field">
            <span class="label">{{ "modelSetup.manual.provider" | t }}</span>
            <app-provider-picker
              [view]="view()"
              [providers]="providers()"
              [provider]="provider()"
              [disabled]="disabled()"
              [nextField]="keyField"
            />
          </div>
          <div class="field">
            <label class="label" [attr.for]="inputId">{{ keyLabel() }}</label>
            <app-sensitive-input
              size="md"
              [inputId]="inputId"
              [placeholder]="'modelSetup.manual.accessValuePlaceholder' | t"
              [disabled]="disabled()"
              [invalid]="error() !== null"
              [describedBy]="
                error() === null
                  ? 'model-discovery-manual-help'
                  : 'model-discovery-manual-help model-discovery-manual-error'
              "
              [value]="view().manualApiKey"
              (valueChange)="view().onManualApiKeyChange($event)"
            />
            <div class="notes">
              <p
                id="model-discovery-manual-help"
                class="model-setup__manual-help"
                [class.covered]="error() !== null"
              >
                <svg [appIcon]="security"></svg>
                <span>{{ "modelSetup.manual.verifyHint" | t }}</span>
              </p>
              @if (error(); as error) {
                <p id="model-discovery-manual-error" class="error" role="alert">
                  <svg [appIcon]="warning"></svg>
                  <span>{{ error }}</span>
                </p>
              }
            </div>
          </div>
          <cds-button
            size="md"
            data-setup-action="manual"
            [disabled]="disabled() || !view().manualProviderId"
            (click)="view().onManualConnect()"
            ><app-steady-label
              [label]="testing() ? testingLabel() : idleLabel()"
              [others]="labels()"
          /></cds-button>
        </div>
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

    .model-setup__manual {
      display: grid;
      gap: var(--space-4);
      justify-items: start;
      padding: var(--space-4);
    }

    .field {
      display: grid;
      gap: var(--space-2);
      width: 100%;
      min-width: 0;
    }

    .label {
      color: var(--cds-text-secondary);
      font-size: var(--control-ui-text-sm);
      line-height: 1.35;
    }

    /* The error takes the place of the hint, so that nothing below moves. */
    .notes {
      display: grid;

      > p {
        grid-area: 1 / 1;
        display: flex;
        gap: 6px;
        align-items: flex-start;
        margin: 0;
        color: var(--muted);
        font-size: var(--control-ui-text-sm);
        line-height: 1.45;
      }

      svg {
        flex: none;
        margin-block-start: calc((1lh - 16px) / 2);
      }

      > .model-setup__manual-help > svg {
        color: var(--ok);
      }

      > .covered {
        visibility: hidden;
      }

      > .error {
        color: var(--cds-text-error);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManualSection {
  readonly view = input.required<ModelSetupModel>();
  readonly result = input.required<SystemAgentSetupDetectResult>();

  protected readonly inputId = INPUT_ID;
  protected readonly security = security;
  protected readonly warning = warning;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly providers = computed(() => {
    const { credentialChoices } = this.view();
    return this.result().manualProviders.filter(({ id }) => !credentialChoices.includes(id));
  });
  protected readonly provider = computed(() =>
    this.providers().find(({ id }) => id === this.view().manualProviderId),
  );
  protected readonly disabled = computed(() => choicesDisabled(this.view()));
  protected readonly error = computed(() => this.view().manualError);
  protected readonly keyLabel = computed(() => {
    const provider = this.provider();
    return provider
      ? t("modelSetup.manual.accessValueFor", { provider: manualProviderName(provider) })
      : t("modelSetup.manual.accessValue");
  });
  protected readonly testing = computed(() => {
    const { activation, manualProviderId } = this.view();
    return activation.phase === "testing" && activation.targetId === `manual:${manualProviderId}`;
  });
  protected readonly testingLabel = computed(() => t("modelSetup.candidates.testingButton"));
  protected readonly idleLabel = computed(() =>
    t(
      this.view().embedded
        ? "modelSetup.discovery.connectForAgent"
        : "modelSetup.manual.connectAndVerify",
    ),
  );
  protected readonly labels = computed(() => [this.idleLabel(), this.testingLabel()]);

  protected readonly keyField = (): HTMLElement | undefined =>
    this.host.querySelector<HTMLElement>(`#${INPUT_ID}`) ?? undefined;
}

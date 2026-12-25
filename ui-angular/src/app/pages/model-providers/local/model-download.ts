import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatResourceBytes } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MODEL_PULL_PROVIDERS, type ModelPull, modelPullProviderLabel } from "../state/model-pull";
import { ModelSearchList } from "./model-search-list";

/** Lets a local model server download a model. The download goes on when the page is left. */
@Component({
  selector: "app-model-download",
  imports: [
    Button,
    InlineAlert,
    ModelSearchList,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    TranslatePipe,
  ],
  template: `
    @let state = pull().state();
    <app-settings-section
      [heading]="'modelProviders.pull.title' | t"
      [description]="'modelProviders.pull.description' | t"
    >
      @if (state.result; as result) {
        <app-inline-alert
          data-section-notice
          dismissible
          [tone]="result.tone"
          (dismiss)="pull().dismiss()"
          >{{ result.text }}</app-inline-alert
        >
      }
      @if (state.stopError; as error) {
        <app-inline-alert data-section-notice tone="danger">{{ error }}</app-inline-alert>
      }

      <app-settings-row info stacked="narrow" [label]="'modelProviders.pull.provider' | t">
        <app-settings-segmented
          [options]="providers()"
          [value]="state.provider"
          [disabled]="state.running"
          (valueChange)="pull().setProvider($event)"
        />
      </app-settings-row>
      @if (state.canSearch) {
        <app-settings-row info stacked [label]="'modelProviders.pull.search' | t">
          <app-model-search-list
            [search]="pull().search"
            [disabled]="state.running"
            (chosen)="pull().setModel($event)"
          />
        </app-settings-row>
      }
      <app-settings-row info stacked [label]="'modelProviders.pull.model' | t">
        <form (submit)="start($event)">
          <input
            #model
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            [attr.aria-label]="'modelProviders.pull.model' | t"
            [placeholder]="'modelProviders.pull.modelPlaceholder' | t"
            [value]="state.model"
            [disabled]="state.running"
            (input)="pull().setModel(model.value)"
          />
          <button appButton type="submit" [disabled]="!state.canStart">
            {{ "modelProviders.pull.button" | t }}
          </button>
        </form>
      </app-settings-row>
      @if (state.running && state.run; as run) {
        <app-settings-row
          info
          role="status"
          [label]="run.status || ('modelProviders.pull.preparing' | t)"
        >
          <span data-row-description class="progress">
            <progress
              max="100"
              [attr.value]="state.percent"
              [attr.aria-label]="'modelProviders.pull.progressLabel' | t: { model: run.model }"
            ></progress>
            @if (bytes(); as bytes) {
              <span>{{ bytes }}</span>
            }
            @for (notice of run.notices; track $index) {
              <span>{{ notice }}</span>
            }
          </span>
          <button
            appButton
            kind="tertiary"
            type="button"
            [disabled]="run.phase === 'cancelling'"
            (click)="pull().cancel()"
          >
            {{ state.stopLabel }}
          </button>
        </app-settings-row>
      }
    </app-settings-section>
  `,
  styles: `
    form {
      display: flex;
      flex: 1 1 100%;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: flex-end;
    }

    input {
      flex: 1 1 16rem;
      box-sizing: border-box;
      min-width: 0;
      height: 32px;
      padding-inline: var(--space-4);
      border: 1px solid var(--cds-border-strong);
      border-radius: var(--field-radius);
      background: var(--cds-field);
      color: var(--cds-text-primary);
      font-size: var(--control-ui-text-md);

      &::placeholder {
        color: var(--cds-text-placeholder);
        opacity: 1;
      }

      &:focus {
        outline: 2px solid var(--cds-focus);
        outline-offset: -2px;
      }

      &:disabled {
        border-color: transparent;
        color: var(--cds-text-disabled);
      }
    }

    .progress {
      display: grid;
      gap: var(--space-1);
      font-variant-numeric: tabular-nums;
    }

    progress {
      width: 100%;
      accent-color: var(--cds-interactive);
    }

    @media (pointer: coarse), (max-width: 640px) {
      input {
        height: 40px;
        font-size: var(--control-ui-input-text-size);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelDownload {
  readonly pull = input.required<ModelPull>();

  protected readonly providers = computed(() =>
    MODEL_PULL_PROVIDERS.map((value) => ({ value, label: modelPullProviderLabel(value) })),
  );
  protected readonly bytes = computed(() => {
    const { run, percent } = this.pull().state();
    if (run?.total === undefined || run.completed === undefined) {
      return null;
    }
    const text = t("modelProviders.pull.bytes", {
      completed: formatResourceBytes(run.completed),
      total: formatResourceBytes(run.total),
    });
    return percent === null ? text : `${text} (${percent}%)`;
  });

  protected start(event: Event): void {
    event.preventDefault();
    void this.pull().start();
  }
}

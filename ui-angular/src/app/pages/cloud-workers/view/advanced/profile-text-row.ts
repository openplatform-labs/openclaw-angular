import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { CdsNumberInput } from "../../../../shared/carbon/elements/number-input";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { mediaQuery } from "../../../../shared/settings-kit/media-query";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsValue } from "../../../../shared/settings-kit/settings-status";
import { CloudWorkerProfilesState } from "../../state/cloud-worker-profiles-state.service";

export type ProfileTextField =
  | "id"
  | "backend"
  | "ttl"
  | "idleTimeout"
  | "binary"
  | "setupEnv"
  | "readyWorkers"
  | "suspendAfter";

/** One value of the edited profile that is typed. Content goes after the help text. */
@Component({
  selector: "app-cloud-profile-text-row",
  imports: [CdsNumberInput, CdsTextInput, SettingsRow, SettingsValue],
  template: `
    <app-settings-row
      stacked="narrow"
      [setting]="setting()"
      [label]="label()"
      [description]="help()"
    >
      <span data-row-description>&ngsp;<ng-content /></span>
      @if (field() === "id" && state.editor()?.kind === "edit") {
        <app-settings-value mono [value]="value()" />
      } @else if (field() === "readyWorkers") {
        <cds-number-input
          hideLabel
          allowEmpty
          autocomplete="off"
          min="0"
          step="1"
          [size]="touch() ? 'md' : 'sm'"
          [label]="label()"
          [value]="value()"
          [disabled]="state.saving()"
          (valueChange)="edit($event)"
        />
      } @else {
        <cds-text-input
          hideLabel
          autocomplete="off"
          [size]="touch() ? 'md' : 'sm'"
          [attr.spellcheck]="false"
          [label]="label()"
          [placeholder]="placeholder()"
          [value]="value()"
          [disabled]="state.saving()"
          (valueChange)="edit($event)"
        />
      }
    </app-settings-row>
  `,
  styles: `
    cds-text-input,
    cds-number-input {
      width: 220px;
      min-width: 0;
      font-family: var(--mono);
    }

    @media (max-width: 640px) {
      cds-text-input,
      cds-number-input {
        width: 100%;
      }
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileTextRow {
  readonly field = input.required<ProfileTextField>();
  readonly placeholder = input("");

  protected readonly state = inject(CloudWorkerProfilesState);
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  protected readonly setting = computed(() => `cloudWorkersPage.profile.${this.field()}` as const);
  private readonly text = computed(() => (this.field() === "id" ? "profileId" : this.field()));
  protected readonly label = computed(() => t(`cloudWorkersPage.fields.${this.text()}`));
  protected readonly help = computed(() => t(`cloudWorkersPage.fields.${this.text()}Help`));
  protected readonly value = computed(() => this.state.draft()[this.field()]);

  protected edit(value: string): void {
    this.state.patchDraft({ [this.field()]: value });
  }
}

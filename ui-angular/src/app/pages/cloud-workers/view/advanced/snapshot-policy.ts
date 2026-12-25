import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { mediaQuery } from "../../../../shared/settings-kit/media-query";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../../shared/settings-kit/settings-select-row";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";

const DURATIONS = [
  { key: "refreshAfter", setting: "cloudWorkersPage.warmImages.refreshAfter" },
  { key: "retainUnused", setting: "cloudWorkersPage.warmImages.retainUnused" },
] as const;

/** When snapshots are built anew, and when old ones go. */
@Component({
  selector: "openclaw-cloud-worker-snapshot-policy",
  imports: [
    CdsButton,
    CdsTextInput,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'cloudWorkersPage.environments.retention' | t">
      @for (duration of durations; track duration.key) {
        @let label = "cloudWorkersPage.snapshots." + duration.key | t;
        <app-settings-row
          stacked="narrow"
          [setting]="duration.setting"
          [label]="label"
          [description]="'cloudWorkersPage.snapshots.' + duration.key + 'Help' | t"
        >
          <cds-text-input
            hideLabel
            autocomplete="off"
            [size]="touch() ? 'md' : 'sm'"
            [attr.spellcheck]="false"
            [label]="label"
            [value]="policy.values()[duration.key]"
            [disabled]="!policy.editable()"
            (valueChange)="edit(duration.key, $event)"
          />
        </app-settings-row>
      }
      <app-settings-select-row
        setting="cloudWorkersPage.warmImages.keepPrevious"
        [label]="'cloudWorkersPage.snapshots.keepPrevious' | t"
        [options]="generations()"
        [value]="policy.values().keepPrevious"
        [disabled]="!policy.editable()"
        (valueChange)="policy.edit({ keepPrevious: $event })"
      />
      <app-settings-row info stacked="narrow" [error]="policy.error()">
        <span data-row-description role="status">{{ policy.notice() }}</span>
        <cds-button
          size="sm"
          kind="tertiary"
          [disabled]="!policy.editable()"
          (click)="policy.save()"
          >{{ "cloudWorkersPage.snapshots.savePolicy" | t }}</cds-button
        >
      </app-settings-row>
    </app-settings-section>
  `,
  styles: `
    cds-text-input {
      width: 8rem;
      min-width: 0;
    }

    @media (max-width: 640px) {
      cds-text-input {
        width: 100%;
      }
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SnapshotPolicy {
  protected readonly policy = inject(CloudEnvironmentsState).policy;
  protected readonly durations = DURATIONS;
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  protected readonly generations = computed(() => [
    { value: "0" as const, label: t("cloudWorkersPage.snapshots.keepNone") },
    { value: "1" as const, label: t("cloudWorkersPage.snapshots.keepOne") },
  ]);

  protected edit(key: "refreshAfter" | "retainUnused", value: string): void {
    this.policy.edit({ [key]: value });
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { PersonalInstructionsStore } from "../state/personal-instructions.store";

/** What the agents should know about the person. Only a gateway with several people has it. */
@Component({
  selector: "openclaw-personal-instructions",
  imports: [Button, RetryAction, SettingsEmpty, SettingsSection, SettingsSkeleton, TranslatePipe],
  providers: [PersonalInstructionsStore],
  templateUrl: "./personal-instructions.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "./personal-instructions.css"],
  host: { "[hidden]": "concealed() || store.phase() === 'hidden'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalInstructions {
  /** The page is not ready for it. An unsaved text stays. */
  readonly concealed = input(false, { transform: flag });

  protected readonly store = inject(PersonalInstructionsStore);
  protected readonly targetId = PROFILE_SETTINGS_TARGET_IDS.personalInstructions;
  protected readonly guidance = computed(() =>
    [
      t("profilePage.personalInstructions.guidance", {
        count: String(this.store.draft().length),
      }),
      this.store.missing() ? t("profilePage.personalInstructions.missing") : "",
    ]
      .filter(Boolean)
      .join(" "),
  );
}

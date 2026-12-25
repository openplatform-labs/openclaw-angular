import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { SkillsPageModel } from "../state/skills-page-state";
import { skillInstaller, skillRequirements } from "./skill-requirements";

registerEnglishCatalog(registerSkillsBrowserEnglish);

const FACTS = {
  env: { icon: iconFor("key"), label: "skillsPage.environmentVariable" },
  config: { icon: iconFor("settings"), label: "skillsPage.configuration" },
  os: { icon: iconFor("monitor"), label: "skillsPage.operatingSystem" },
} as const;

/** What a skill needs and whether it is there, with the installer and the field for its key. */
@Component({
  selector: "app-skill-requirement-list",
  imports: [Button, IconDirective, InlineAlert, RetryAction, SettingsStatus, TranslatePipe],
  templateUrl: "./skill-requirement-list.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "./skill-requirement-list.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillRequirementList {
  readonly page = input.required<SkillsPageModel>();
  readonly skill = input.required<SkillStatusEntry>();

  protected readonly icons = {
    program: iconFor("terminal"),
    key: iconFor("key"),
    external: iconFor("arrowUpRight"),
    met: checkmark,
  };
  protected readonly facts = FACTS;
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
  protected readonly installer = computed(() => skillInstaller(this.skill()));
  protected readonly rows = computed(() => skillRequirements(this.skill(), this.installer()));
  protected readonly installing = computed(() => {
    const operation = this.page().state().skillOperation;
    return operation?.kind === "skill" && operation.skillKey === this.skill().skillKey;
  });
  protected readonly homepage = computed(() =>
    resolveSafeExternalUrl(this.skill().homepage ?? "", location.href),
  );
  protected readonly key = computed(() => this.page().apiKey.field(this.skill().skillKey));
  protected readonly keyLabel = computed(
    () => `${t("skillsPage.apiKey")} (${this.skill().primaryEnv})`,
  );
  /** Says where a key comes from that cannot be replaced here. */
  protected readonly keyPlaceholder = computed(() => {
    const { source } = this.key();
    return source?.kind === "environment"
      ? t("skillsPage.apiKeyFromEnvironment", { name: source.name })
      : source?.kind === "reference"
        ? t("skillsPage.apiKeyFromSecretRef")
        : (this.skill().primaryEnv ?? "");
  });

  protected install(): void {
    const installer = this.installer();
    const { name, skillKey } = this.skill();
    if (installer) {
      void this.page().install(skillKey, name, installer.id);
    }
  }

  protected edit(value: string): void {
    this.page().apiKey.edit(this.skill().skillKey, value);
  }

  protected save(): void {
    if (this.key().canSave) {
      void this.page().apiKey.save(this.skill().skillKey);
    }
  }
}

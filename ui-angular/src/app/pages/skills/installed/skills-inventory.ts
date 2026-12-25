import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { clampText } from "@ui/lib/format.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { progressiveList } from "../../../shared/config-form/progressive-list";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
} from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { SearchField } from "../../../shared/ui/search-field";
import { SkillLibraryPageMenu } from "../library/library-page-menu";
import type { SkillLibraryModel } from "../library/library-state";
import type { SkillsPageModel } from "../state/skills-page-state";
import { filterSkills, shownSkillGroups, statusFilters } from "./skill-inventory";
import { SkillStateStatus } from "./skill-state-status";
import { linkedOwner, verdictForSkill, verdictStatus } from "./skill-status";
import { SkillTile } from "./skill-tile";

registerEnglishCatalog(registerSkillsBrowserEnglish);

const DESCRIPTION_LENGTH = 140;

/** The skills that the agent has, by where they come from. Each row leads to the page of its skill. */
@Component({
  selector: "app-skills-inventory",
  imports: [
    IconDirective,
    InlineAlert,
    RefreshButton,
    SearchField,
    SettingsEmpty,
    SettingsGroup,
    SettingsSelect,
    SettingsSkeleton,
    SettingsStatus,
    SkillLibraryPageMenu,
    SkillStateStatus,
    SkillTile,
    TranslatePipe,
  ],
  templateUrl: "./skills-inventory.html",
  styleUrls: [
    "../../../shared/settings-kit/styles/section.css",
    "../../../shared/settings-kit/styles/row.css",
    "./skills-inventory.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillsInventory {
  readonly page = input.required<SkillsPageModel>();
  readonly library = input.required<SkillLibraryModel>();

  protected readonly chevron = chevronRight;
  protected readonly report = computed(() => this.page().state().skillsReport);
  protected readonly filters = computed(() =>
    statusFilters(this.page().inventory.skills(), this.report() !== null),
  );
  private readonly filtered = computed(() => {
    const { skillsFilter: text, skillsStatusFilter: status } = this.page().state();
    return filterSkills(this.page().inventory.skills(), { text, status });
  });
  protected readonly visible = progressiveList(() => this.filtered(), {
    initial: 20,
    batch: 200,
    enabled: () => true,
  });
  protected readonly groups = computed(() =>
    shownSkillGroups(this.filtered(), this.visible.items().length).map((group) => ({
      ...group,
      rows: group.skills.map((skill) => this.row(skill)),
    })),
  );
  protected readonly loadingFirst = computed(() => {
    const page = this.page();
    return this.report() === null && !page.inventory.error() && (!page.ready() || page.loading());
  });
  /** Null while there is something to show, or a reason why there is nothing. */
  protected readonly emptyText = computed(() => {
    const page = this.page();
    const { connected, skillsFilter } = page.state();
    if (this.filtered().length > 0 || this.loadingFirst() || (page.error() && !this.report())) {
      return null;
    }
    if (!connected && !this.report()) {
      return t("skillsPage.disconnected");
    }
    if (skillsFilter.trim()) {
      return t("skillsPage.noMatches");
    }
    return t(
      page.inventory.skills().length > 0 ? "skillsPage.noFilteredSkills" : "skillsPage.empty",
    );
  });

  protected follow(event: MouseEvent, skillKey: string): void {
    handleNavigationClick(event, () => this.page().pages.openInstalled(skillKey));
  }

  /** The whole row is a target. The link and the states keep their own use. */
  protected openFrom(event: Event, skillKey: string): void {
    const { currentTarget: row, target } = event;
    const control = target instanceof Element ? target.closest("a, [tabindex]") : null;
    if (!control || !(row instanceof Element && row.contains(control))) {
      this.page().pages.openInstalled(skillKey);
    }
  }

  private row(skill: SkillStatusEntry) {
    const page = this.page();
    const verdict = verdictForSkill(skill, page.state().clawhubVerdicts);
    const link = skill.clawhub?.status;
    return {
      skill,
      verdict,
      owner: linkedOwner(skill),
      description: clampText(skill.description, DESCRIPTION_LENGTH),
      origin:
        link === "linked"
          ? verdictStatus(verdict, page.verdictsPending())
          : link === "invalid"
            ? { kind: "warn" as const, label: t("skillsPage.invalidLink") }
            : null,
    };
  }
}

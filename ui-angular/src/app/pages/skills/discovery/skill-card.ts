import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginOfficialBadge } from "../../plugins/parts/plugin-card-parts";
import { SkillStateStatus } from "../installed/skill-state-status";
import { verdictForSkill } from "../installed/skill-status";
import { SkillTile } from "../installed/skill-tile";
import type { SkillsPageModel } from "../state/skills-page-state";
import type { SkillDiscoveryEntry } from "./skill-catalog";

registerEnglishCatalog(registerSkillsBrowserEnglish);

/** One skill in discovery, with its state or the button that adds it. */
@Component({
  selector: "article[appSkillCard]",
  imports: [PluginOfficialBadge, SkillStateStatus, SkillTile, TranslatePipe],
  template: `
    @if (entry().library; as library) {
      <button
        type="button"
        class="plugin-catalog-card__primary-link skill-discovery-card__open"
        [attr.aria-label]="openLabel()"
        (click)="page().openLibraryEntry(library.skillId)"
      ></button>
    } @else if (entry().skill || !entry().remote?.installOnly) {
      <a
        class="plugin-catalog-card__primary-link skill-discovery-card__open"
        [attr.aria-label]="openLabel()"
        [href]="href()"
        (click)="follow($event)"
      ></a>
    }
    <div class="plugin-catalog-card__content">
      <div class="plugin-catalog-row__main">
        <app-skill-tile [emoji]="entry().skill?.emoji" [imageUrl]="icon()" />
        <div class="plugin-catalog-row__text">
          <div class="plugin-card-title-row">
            <div class="plugin-catalog-row__name">
              <h3 [title]="entry().name">
                <bdi>{{ entry().name }}</bdi>
              </h3>
              @if (entry().remote?.official) {
                <app-plugin-official-badge />
              }
            </div>
            <span class="plugin-card-author">{{ entry().byline }}</span>
          </div>
          <p class="installed-plugins-card__summary">{{ entry().description }}</p>
          @if (entry().remote?.trustState) {
            <span class="skill-discovery-card__notice">{{
              "skillsPage.notScannedByClawHub" | t
            }}</span>
          }
        </div>
        <div class="plugin-catalog-card__action">
          @if (state(); as state) {
            <app-skill-state-status [skill]="state.skill" [verdict]="state.verdict" />
          } @else {
            <button
              type="button"
              class="plugin-catalog-card__install"
              [disabled]="!adding() && (page().installLocked() || !page().state().connected)"
              [attr.aria-disabled]="adding() ? 'true' : null"
              [attr.aria-label]="'skillsPage.addNamed' | t: { name: entry().name }"
              (click)="add()"
            >
              {{ (adding() ? "skillsPage.adding" : "skillsPage.add") | t }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styleUrls: ["../../plugins/discovery/catalog-card.css", "./skill-card.css"],
  host: {
    class: "plugin-catalog-card plugin-catalog-row",
    "[attr.data-skill-id]": "entry().id",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillCard {
  readonly entry = input.required<SkillDiscoveryEntry>();
  readonly page = input.required<SkillsPageModel>();

  protected readonly openLabel = computed(() =>
    t("skillsPage.openDetails", { name: this.entry().name }),
  );
  private readonly reference = computed(() => this.entry().remote?.installRef ?? "");
  protected readonly href = computed(() => {
    const { pages } = this.page();
    const { skill } = this.entry();
    return skill ? pages.installedHref(skill.skillKey) : pages.clawHubHref(this.reference());
  });
  protected readonly icon = computed(() => {
    const icon = this.entry().remote?.icon;
    return icon ? this.page().state().clawhubIconUrls[icon] : undefined;
  });
  /** Null for a skill that can be added. */
  protected readonly state = computed(() => {
    const { library, skill } = this.entry();
    if (skill) {
      return { skill, verdict: verdictForSkill(skill, this.page().state().clawhubVerdicts) };
    }
    return library ? { skill: { disabled: !library.enabled }, verdict: null } : null;
  });
  protected readonly adding = computed(() => {
    const operation = this.page().state().skillOperation;
    return operation?.kind === "clawhub" && operation.ref === this.reference();
  });

  protected follow(event: MouseEvent): void {
    handleNavigationClick(event, () => {
      const { pages } = this.page();
      const { skill } = this.entry();
      if (skill) {
        pages.openInstalled(skill.skillKey);
      } else {
        pages.openClawHub(this.reference());
      }
    });
  }

  protected add(): void {
    if (!this.adding()) {
      void this.page().discovery.install(this.reference());
    }
  }
}

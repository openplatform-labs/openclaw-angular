import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { SearchField } from "../../../shared/ui/search-field";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import {
  isArchivedSkill,
  type WorkshopFilter,
  type WorkshopLibrary,
  type WorkshopSort,
} from "../state/workshop-library";
import { WorkshopSkillRow } from "./skill-row";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const SORTS: readonly WorkshopSort[] = ["uses", "recent", "name"];
const FILTERS: readonly WorkshopFilter[] = ["active", "archived"];

/** The skills that the agent uses, or those in the archive, with a search. */
@Component({
  selector: "app-workshop-skills",
  imports: [
    SearchField,
    SettingsEmpty,
    SettingsSegmentedButtons,
    SettingsSelect,
    TranslatePipe,
    WorkshopSkillRow,
  ],
  template: `
    <app-search-field
      size="lg"
      [label]="'skillWorkshop.skills.search' | t"
      [query]="store.query()"
      (queryChange)="store.setQuery($event)"
    />
    <div class="sw-skills__bar">
      <app-settings-segmented-buttons
        class="sw-library__filters"
        [label]="'skillWorkshop.skills.filterAria' | t"
        [options]="filters()"
        [value]="store.filter()"
        (valueChange)="store.setFilter($event)"
      />
      @if (store.filter() === "active") {
        <app-settings-select
          class="sw-sort"
          [label]="'skillWorkshop.sort.label' | t"
          [options]="sorts()"
          [(value)]="store.sort"
        />
      }
    </div>
    <div class="sw-list__rows sw-grid">
      @for (skill of rows(); track skill.name) {
        <app-workshop-skill-row [skill]="skill" />
      } @empty {
        <app-settings-empty live [message]="emptyMessage() | t" />
      }
    </div>
  `,
  styleUrl: "../styles/skills-list.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-skills" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopSkills {
  readonly library = input.required<WorkshopLibrary>();

  protected readonly store = inject(SkillWorkshopStore);
  private readonly needle = computed(() => this.store.query().trim().toLowerCase());
  protected readonly rows = computed(() => {
    const needle = this.needle();
    return this.library()[this.store.filter()].filter((skill) =>
      (isArchivedSkill(skill) ? skill.name : `${skill.name} ${skill.description}`)
        .toLowerCase()
        .includes(needle),
    );
  });
  protected readonly emptyMessage = computed(() =>
    this.needle()
      ? "skillWorkshop.skills.noMatches"
      : this.store.filter() === "active"
        ? "skillWorkshop.skills.noneActive"
        : "skillWorkshop.skills.noneArchived",
  );
  protected readonly filters = computed(() =>
    FILTERS.map((value) => ({
      value,
      label: t(`skillWorkshop.skills.${value}`),
      count: this.library()[value].length,
    })),
  );
  protected readonly sorts = computed(() =>
    SORTS.map((value) => ({ value, label: t(`skillWorkshop.sort.${value}`) })),
  );
}

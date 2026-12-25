import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import {
  isArchivedSkill,
  moveLabel,
  type SkillEntry,
  unusedDays,
  UNUSED_ARCHIVE_DAYS,
  usesLabel,
} from "../state/workshop-library";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopTile } from "./workshop-tile";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** A learned skill in the list, which opens its page. */
@Component({
  selector: "app-workshop-skill-row",
  imports: [CdsTag, WorkshopTile],
  template: `
    <button
      type="button"
      class="sw-row__main"
      [attr.data-workshop-row]="'skill:' + skill().name"
      (click)="open()"
    >
      <app-workshop-tile />
      <span class="sw-row__text">
        <span class="sw-row__name">{{ skill().name }}</span>
        @if (description(); as text) {
          <span class="sw-row__desc">{{ text }}</span>
        }
      </span>
      @if (usage(); as usage) {
        <span class="sw-row__aside">
          @if (usage.warning) {
            <cds-tag size="sm" type="warm-gray" class="sw-badge" [attr.title]="usage.title">{{
              usage.label
            }}</cds-tag>
          } @else {
            <span class="sw-row__uses">{{ usage.label }}</span>
          }
        </span>
      }
    </button>
  `,
  styleUrls: ["../styles/row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopSkillRow {
  readonly skill = input.required<SkillEntry>();

  private readonly store = inject(SkillWorkshopStore);
  private readonly navigation = inject(WorkshopNavigation);

  private readonly move = computed(() => {
    const move = this.store.move();
    return move?.name === this.skill().name ? move : null;
  });
  protected readonly description = computed(() => {
    const move = this.move();
    const skill = this.skill();
    if (move) {
      return moveLabel(move.destination);
    }
    if (!isArchivedSkill(skill)) {
      return skill.description;
    }
    const latest = skill.versions[0];
    return latest
      ? t("skillWorkshop.skills.archivedAgo", { time: formatRelativeTimestamp(latest.createdAtMs) })
      : "";
  });
  protected readonly usage = computed(() => {
    const skill = this.skill();
    if (this.move() || isArchivedSkill(skill)) {
      return null;
    }
    const change = this.store.snapshot()?.changes.find((entry) => entry.skillName === skill.name);
    const unused = unusedDays(skill, change, this.store.mode());
    return unused === null
      ? { warning: false, label: usesLabel(skill.useCount) }
      : {
          warning: true,
          label: t("skillWorkshop.unused.badge", { days: String(unused) }),
          title: t("skillWorkshop.unused.title", { days: String(UNUSED_ARCHIVE_DAYS) }),
        };
  });

  protected open(): void {
    this.store.selectSkill(this.skill().name);
    this.navigation.open();
  }
}

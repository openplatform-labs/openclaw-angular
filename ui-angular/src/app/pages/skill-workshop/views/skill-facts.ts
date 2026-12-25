import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { undoMutationFor } from "@ui/pages/skill-workshop/api.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { changeLabel } from "../state/workshop-library";
import { WorkshopAction } from "./workshop-action";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The facts of the open skill, for the side of its page: `<dl appWorkshopSkillFacts>`. */
@Component({
  selector: "dl[appWorkshopSkillFacts]",
  imports: [Button, RelativeTime, TranslatePipe, WorkshopAction],
  template: `
    @if (latest(); as latest) {
      <div class="sw-facts__change">
        <dt>{{ latest.label }}</dt>
        <dd><app-relative-time [timestampMs]="latest.when" /></dd>
        @if (latest.versionId || latest.undo) {
          <dd class="sw-facts__actions">
            @if (latest.versionId; as versionId) {
              <button
                appButton
                type="button"
                kind="tertiary"
                [attr.title]="skill() ? ('skillWorkshop.changes.compareTitle' | t) : null"
                (click)="compare(versionId)"
              >
                {{ (skill() ? "skillWorkshop.changes.compare" : "skillWorkshop.changes.view") | t }}
              </button>
            }
            @if (latest.undo; as undo) {
              <app-workshop-action
                [label]="'skillWorkshop.changes.undo' | t"
                [hint]="'skillWorkshop.changes.undoTitle' | t: { name: name() }"
                [mutation]="undo"
                [actionKey]="'undo:' + latest.id"
              />
            }
          </dd>
        }
      </div>
    }
    @if (skill(); as skill) {
      <div>
        <dt>{{ "skillWorkshop.viewer.usesLabel" | t }}</dt>
        <dd>{{ skill.useCount ? skill.useCount : ("skillWorkshop.skills.noUses" | t) }}</dd>
      </div>
      @if (skill.lastUsedAtMs; as time) {
        <div>
          <dt>{{ "skillWorkshop.viewer.lastUsedLabel" | t }}</dt>
          <dd><app-relative-time [timestampMs]="time" /></dd>
        </div>
      }
    }
    @if (versions().length > 0) {
      <div>
        <dt>{{ "skillWorkshop.viewer.versionsLabel" | t }}</dt>
        <dd>{{ versions().length }}</dd>
      </div>
    }
  `,
  host: { class: "plugin-metadata__facts plugin-metadata__facts--rail sw-facts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopSkillFacts {
  private readonly store = inject(SkillWorkshopStore);
  protected readonly name = computed(() => this.store.viewer()?.target.name ?? "");
  private readonly list = computed(() => this.store.snapshot()?.list);
  protected readonly skill = computed(() =>
    this.list()?.skills.find((skill) => skill.name === this.name()),
  );
  protected readonly versions = computed(
    () => this.list()?.archived.find((skill) => skill.name === this.name())?.versions ?? [],
  );
  protected readonly latest = computed(() => {
    const list = this.list();
    const change = this.store.snapshot()?.changes.find((entry) => entry.skillName === this.name());
    if (!list || !change) {
      return null;
    }
    return {
      id: change.id,
      label: changeLabel(change),
      when: change.createdAtMs,
      undo: undoMutationFor(change, list),
      versionId: this.versions().find((version) => version.id === change.versionId)?.id,
    };
  });

  protected compare(versionId: string): void {
    this.store.setTab("instructions");
    void this.store.open({ name: this.name(), filePath: "SKILL.md", versionId });
  }
}

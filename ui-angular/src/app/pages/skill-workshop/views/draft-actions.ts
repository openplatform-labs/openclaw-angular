import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SkillWorkshopDraft } from "@openclaw/gateway-protocol";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { WorkshopAction } from "./workshop-action";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** Decides about a draft: discard it, or make it the skill. */
@Component({
  selector: "app-workshop-draft-actions",
  imports: [TranslatePipe, WorkshopAction],
  template: `
    <app-workshop-action
      [label]="'skillWorkshop.drafts.discard' | t"
      [hint]="'skillWorkshop.drafts.discardTitle' | t"
      [mutation]="discard()"
      [actionKey]="'discard:' + draft().id"
      [size]="size()"
    />
    <app-workshop-action
      [label]="'skillWorkshop.drafts.apply' | t"
      [hint]="
        (live() ? 'skillWorkshop.drafts.applyUpdateTitle' : 'skillWorkshop.drafts.applyNewTitle')
          | t
      "
      [mutation]="apply()"
      [actionKey]="'apply:' + draft().id"
      [kind]="primary() ? 'primary' : 'tertiary'"
      [size]="size()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDraftActions {
  readonly draft = input.required<SkillWorkshopDraft>();
  /** The draft changes a skill that is there, instead of adding one. */
  readonly live = input.required<boolean>();
  readonly primary = input(false, { transform: flag });
  readonly size = input<"sm" | "md">("sm");

  private readonly target = computed(() => ({
    name: this.draft().skillName,
    draftId: this.draft().id,
  }));
  protected readonly discard = computed(() => ({
    method: "skills.workshop.discardDraft" as const,
    ...this.target(),
  }));
  protected readonly apply = computed(() => ({
    method: "skills.workshop.applyDraft" as const,
    ...this.target(),
  }));
}

import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { instructionsBody } from "../state/instructions";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { WorkshopReadState } from "./read-state";
import { WorkshopDiff, WorkshopText } from "./version-content";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The open file of a draft: what it changes in the live skill, or its text when it is new. */
@Component({
  selector: "app-workshop-draft-content",
  imports: [TranslatePipe, WorkshopDiff, WorkshopReadState, WorkshopText],
  template: `
    <app-workshop-read-state>
      @if (file(); as file) {
        @if (file.current !== undefined) {
          <app-workshop-diff
            fallbackSide="after"
            [before]="file.current"
            [after]="file.content"
            [beforeLabel]="'skillWorkshop.drafts.diffLive' | t"
            [afterLabel]="'skillWorkshop.drafts.diffDraft' | t"
            [tooLargeText]="'skillWorkshop.drafts.tooLarge' | t"
          />
        } @else if (file.path.endsWith(".md")) {
          <div class="sw-well"><app-workshop-text [source]="file.body" /></div>
        } @else {
          <app-workshop-text [source]="file.content" [path]="file.path" />
        }
      }
    </app-workshop-read-state>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDraftContent {
  private readonly store = inject(SkillWorkshopStore);
  protected readonly file = computed(() => {
    const viewer = this.store.viewer();
    if (!viewer?.result) {
      return null;
    }
    const { content } = viewer.result;
    const path = viewer.target.filePath;
    return {
      path,
      content,
      current: viewer.current,
      body: path === "SKILL.md" ? instructionsBody(content) : content,
    };
  });
}

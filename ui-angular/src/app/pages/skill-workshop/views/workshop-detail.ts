import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopDraftDetail } from "./draft-detail";
import { WorkshopSkillDetail } from "./skill-detail";

/** The page of the skill or draft that is open. Its code loads when the first one opens. */
@Component({
  selector: "app-workshop-detail",
  imports: [WorkshopDraftDetail, WorkshopSkillDetail],
  template: `
    @switch (navigation.detail()) {
      @case ("skill") {
        <app-workshop-skill-detail />
      }
      @case ("draft") {
        <app-workshop-draft-detail />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDetail {
  protected readonly navigation = inject(WorkshopNavigation);
}

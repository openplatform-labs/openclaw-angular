import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { MenuHeading } from "../../../../shared/floating/menu-heading";
import type { SkillMenuView } from "../slash-menu-view";
import { ComposerMenu } from "./composer-menu";
import { ComposerMenuOptionRow } from "./composer-menu-option";

/** The skills that a text can name with "$". Port of chat-composer-skill-menu.tsx. */
@Component({
  selector: "app-skill-menu",
  imports: [ComposerMenu, ComposerMenuOptionRow, MenuHeading],
  template: `
    <app-composer-menu class="skill-menu" [list]="view()">
      <div class="slash-menu-group" [attr.aria-busy]="view().loading">
        <app-menu-heading [label]="view().heading" />
        @for (option of view().options; track option.id) {
          <app-composer-menu-option [option]="option" />
        }
      </div>
    </app-composer-menu>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillMenu {
  readonly view = input.required<SkillMenuView>();
}

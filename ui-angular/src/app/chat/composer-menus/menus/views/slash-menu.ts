import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { MenuHeading } from "../../../../shared/floating/menu-heading";
import type { SlashMenuView } from "../slash-menu-view";
import { ComposerMenu } from "./composer-menu";
import { ComposerMenuOptionRow } from "./composer-menu-option";

/** The commands, or the values of the chosen command. Port of chat-composer-slash-menu.tsx. */
@Component({
  selector: "app-slash-menu",
  imports: [ComposerMenu, ComposerMenuOptionRow, MenuHeading],
  template: `
    <!-- Another list begins at its top. -->
    @for (mode of [view().mode]; track mode) {
      <app-composer-menu
        class="slash-menu--commands"
        [class.slash-menu--args]="mode === 'arguments'"
        [list]="view()"
      >
        @for (group of view().groups; track group.key) {
          <div class="slash-menu-group">
            <app-menu-heading [label]="group.heading" />
            @for (option of group.options; track option.id) {
              <app-composer-menu-option [option]="option" />
            }
          </div>
        }
      </app-composer-menu>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlashMenu {
  readonly view = input.required<SlashMenuView>();
}

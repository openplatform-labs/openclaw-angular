import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { MenuHeading } from "../../../../shared/floating/menu-heading";
import { Button } from "../../../../shared/ui/button";
import type { MentionMenuView } from "../mention-menu-view";
import { ComposerMenu } from "./composer-menu";
import { ComposerMenuOptionRow } from "./composer-menu-option";

/** The people that a text can name with "@". Port of chat-composer-mention-menu.tsx. */
@Component({
  selector: "app-human-mention-menu",
  imports: [Button, ComposerMenu, ComposerMenuOptionRow, MenuHeading, TranslatePipe],
  template: `
    <app-composer-menu
      class="mention-menu"
      [class.mention-menu--wrap]="view().wraps"
      [list]="view()"
    >
      <div class="slash-menu-group" [attr.aria-busy]="view().loading">
        <div role="status"><app-menu-heading [label]="view().heading" /></div>
        @if (view().retry; as retry) {
          <button
            type="button"
            appButton
            kind="secondary"
            class="mention-menu__retry"
            (click)="retry()"
          >
            {{ "common.retry" | t }}
          </button>
        }
        @for (option of view().options; track option.id) {
          <app-composer-menu-option [option]="option" />
        }
        @if (view().invite; as invite) {
          <app-composer-menu-option [option]="invite" />
        }
        @if (view().loading) {
          @for (line of [0, 1, 2]; track line) {
            <div class="slash-menu-item mention-menu__loading" aria-hidden="true">
              <span class="slash-menu-icon"
                ><span class="skeleton mention-menu__avatar"></span
              ></span>
              <span class="skeleton skeleton-line skeleton-line--medium"></span>
            </div>
          }
        }
        @if (view().truncated; as truncated) {
          <app-menu-heading [label]="truncated" />
        }
      </div>
    </app-composer-menu>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HumanMentionMenuView {
  readonly view = input.required<MentionMenuView>();
}

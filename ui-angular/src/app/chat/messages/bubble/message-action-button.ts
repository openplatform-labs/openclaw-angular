import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";

/** The class of every button in the rows of actions below a message. */
export const MESSAGE_ACTION_BUTTON_CLASS = "chat-footer-btn";

/**
 * One action below a message:
 *
 *     <button appMessageActionButton icon="messageSquare" [label]="…" (click)="…"></button>
 */
@Component({
  selector: "button[appMessageActionButton]",
  imports: [IconDirective],
  template: `<svg [appIcon]="symbol()"></svg>`,
  host: {
    class: "chat-footer-btn",
    type: "button",
    "[disabled]": "disabled()",
    "[attr.aria-label]": "label()",
    "[attr.aria-pressed]": "pressed()",
    "[attr.title]": "tooltip() ?? label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageActionButton {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  /** The tooltip, when it says something else than the label. */
  readonly tooltip = input<string>();
  readonly disabled = input(false);
  readonly pressed = input<boolean>();

  protected readonly symbol = computed(() => iconFor(this.icon()));
}

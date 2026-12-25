import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

/** A card in the conversation that asks the person to do something. The content is what to do. */
@Component({
  selector: "app-chat-action-card",
  imports: [IconDirective],
  template: `
    <section class="chat-permission-card" [class.filters]="inline()" [attr.aria-label]="heading()">
      <div class="chat-permission-card__heading">
        <svg [appIcon]="iconData()"></svg>
        @if (subtitle(); as subtitle) {
          <div>
            <strong>{{ heading() }}</strong><br /><small class="chat-permission-card__subtitle">{{
              subtitle
            }}</small>
          </div>
        } @else {
          <strong>{{ heading() }}</strong>
        }
      </div>
      <ng-content />
    </section>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatActionCard {
  readonly icon = input.required<IconName>();
  /** The title of the source, under a name that is not the HTML attribute. */
  readonly heading = input.required<string>();
  readonly subtitle = input<string>();
  /** The content beside the heading, where there is room. */
  readonly inline = input(false, { transform: flag });
  protected readonly iconData = computed(() => iconFor(this.icon()));

  constructor() {
    useToolCardStyles();
  }
}

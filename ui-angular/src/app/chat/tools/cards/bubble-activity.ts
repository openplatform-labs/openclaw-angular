import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { useToolCardStyles } from "./tool-card-styles";

/** What a bubble did besides its text, behind one short line. */
@Component({
  selector: "app-chat-bubble-activity",
  template: `
    <details class="chat-bubble-activity" [open]="open()">
      <summary class="chat-bubble-activity__summary" [attr.aria-label]="label()">
        <span>{{ label() }}</span>
        <span aria-hidden="true">›</span>
      </summary>
      <div class="chat-bubble-activity__details"><ng-content /></div>
    </details>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBubbleActivity {
  readonly label = input.required<string>();
  /** Only a change of it opens or closes the details. The person decides in between. */
  readonly open = input(false);

  constructor() {
    useToolCardStyles();
  }
}

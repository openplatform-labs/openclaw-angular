import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { DividerItem } from "./notice-types";
import { ChatSystemLine } from "./system-line";

/** Something that happened between two messages, such as a new session or a compaction. */
@Component({
  selector: "app-chat-divider",
  imports: [ChatSystemLine],
  template: `
    @let divider = item();
    <div
      class="chat-divider"
      [attr.data-chat-row-key]="divider.key"
      [attr.data-ts]="divider.timestamp"
    >
      <app-chat-system-line
        [icon]="divider.icon"
        [label]="divider.label"
        [metric]="divider.metric"
        >{{ divider.label }}</app-chat-system-line
      >
      @if (divider.description) {
        <div class="chat-divider__details">
          <span class="chat-divider__description">{{ divider.description }}</span>
        </div>
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDivider {
  readonly item = input.required<DividerItem>();
}

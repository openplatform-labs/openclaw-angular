import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../../../../shared/carbon/carbon-element";

/** The frame of a card. On a narrow page it scrolls, and what gets the focus comes into view. */
@Component({
  selector: "app-chat-clawhub-card-row",
  template: `
    <div
      #row
      class="chat-clawhub-card"
      [attr.data-clawhub-id]="cardId()"
      [attr.aria-busy]="busy()"
      (focusin)="reveal(row, $event)"
    >
      <ng-content />
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatClawHubCardRow {
  readonly cardId = input.required<string>();
  readonly busy = input(false, { transform: flag });

  protected reveal(row: HTMLElement, event: FocusEvent): void {
    if (event.target instanceof HTMLElement && row.scrollWidth > row.clientWidth) {
      event.target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }
}

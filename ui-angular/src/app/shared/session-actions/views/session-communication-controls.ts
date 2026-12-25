import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { MenuHeading } from "../../floating/menu-heading";
import type {
  CommunicationChoice,
  CommunicationControls,
} from "../menu/session-menu.types";

/** Whether a session may write to others and hear from them, as two rows of choices. */
@Component({
  selector: "app-session-communication-controls",
  imports: [MenuHeading],
  template: `
    <app-menu-heading heading [label]="controls().title" />
    @for (row of controls().rows; track row.direction) {
      <div class="session-menu__communication-row" [attr.title]="row.title ?? null">
        <span class="session-menu__text">{{ row.label }}</span>
        <div
          class="session-menu__communication-picker"
          role="group"
          [attr.aria-label]="row.label"
        >
          @for (choice of row.choices; track choice.mode) {
            <button
              type="button"
              class="session-menu__communication-choice"
              data-form-control
              [value]="'communication:' + row.direction + ':' + choice.mode"
              [attr.aria-pressed]="choice.selected"
              [attr.title]="choice.title ?? null"
              [disabled]="choice.disabled"
              (click)="select($event, choice)"
              (keydown)="keepKey($event)"
            >
              {{ choice.label }}
            </button>
          }
        </div>
      </div>
    }
  `,
  styleUrl: "./session-communication-controls.css",
  // The page of session actions on a phone gives the same rows more room.
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-menu__communication" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionCommunicationControls {
  readonly controls = input.required<CommunicationControls>();

  protected select(event: Event, choice: CommunicationChoice): void {
    event.stopPropagation();
    choice.select();
  }

  /** A letter or an arrow here is neither a shortcut nor a move in the menu. */
  protected keepKey(event: KeyboardEvent): void {
    if (event.key !== "Escape" && event.key !== "Tab") {
      event.stopPropagation();
    }
  }
}

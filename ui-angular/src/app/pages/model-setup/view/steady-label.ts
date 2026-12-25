import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** The text of a button that changes while it works. The button is as wide as the longest text. */
@Component({
  selector: "app-steady-label",
  template: `
    <span>{{ label() }}</span>
    @for (other of others(); track other) {
      <span class="other" [attr.data-label]="other"></span>
    }
  `,
  styles: `
    :host {
      display: inline-grid;

      > span {
        grid-area: 1 / 1;
      }
    }

    /*
     * Generated, so that nobody reads it and it is not in the text of the button. Without a height,
     * because forced colours paint a background behind hidden text too, here over the label.
     */
    .other {
      height: 0;
      overflow: hidden;

      &::before {
        visibility: hidden;
        content: attr(data-label);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SteadyLabel {
  readonly label = input.required<string>();
  readonly others = input.required<readonly string[]>();
}

import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";

/**
 * A title above the rows of a menu. Content follows at the end: a value with the class
 * `oc-menu-heading__value` or a button with `oc-menu-heading__action`.
 */
@Component({
  selector: "app-menu-heading",
  template: `
    @if (heading()) {
      <h3 class="oc-menu-heading__label" [id]="labelId()">{{ label() }}</h3>
    } @else {
      <span class="oc-menu-heading__label" [id]="labelId()">{{ label() }}</span>
    }
    <ng-content />
  `,
  styleUrl: "./styles/menu-heading.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "oc-menu-heading" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuHeading {
  readonly label = input.required<string>();
  /** For `aria-labelledby` of the group below. */
  readonly labelId = input("");
  /** A real heading, for a popover that reads like a document. */
  readonly heading = input(false, { transform: booleanAttribute });
}

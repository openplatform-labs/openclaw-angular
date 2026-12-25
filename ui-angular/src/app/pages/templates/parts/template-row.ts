import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";

/**
 * One step deeper into a template: `<button appTemplateRow icon="plug" [label] [note] [count]>`.
 * Pictures go into `[data-row-icon]`, markup for the name into `[data-row-label]`.
 */
@Component({
  selector: "button[appTemplateRow]",
  imports: [IconDirective],
  template: `
    @if (picture(); as picture) {
      <span class="template-package-row__icon" aria-hidden="true">
        <svg [appIcon]="picture"></svg>
      </span>
    }
    <ng-content select="[data-row-icon]" />
    <span class="template-package-row__text">
      <strong>{{ label() }}<ng-content select="[data-row-label]" /></strong>
      @if (note(); as note) {
        <small>{{ note }}</small>
      }
    </span>
    @if (count() !== undefined) {
      <span class="template-package-count">{{ count() }}</span>
    }
    <svg class="template-package-row__chevron" [appIcon]="chevron"></svg>
  `,
  styleUrl: "./template-row.css",
  encapsulation: ViewEncapsulation.None,
  host: { type: "button", class: "template-package-row", "[attr.data-look]": "look()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateRow {
  readonly icon = input<IconName | null>();
  readonly label = input("");
  readonly note = input<string>();
  readonly count = input<number>();
  /** `overview` lists what a package contains, `card` the entries of one kind. */
  readonly look = input<"plain" | "overview" | "card">("plain");

  protected readonly picture = computed(() => {
    const icon = this.icon();
    return icon ? iconFor(icon) : null;
  });
  protected readonly chevron = iconFor("chevronRight");
}

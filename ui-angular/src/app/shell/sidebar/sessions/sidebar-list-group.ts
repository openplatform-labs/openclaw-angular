import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/**
 * A group of the sidebar that opens and closes, with the look of a session section. `[indicator]`
 * content stands at the end of its heading.
 */
@Component({
  selector: "app-sidebar-list-group",
  imports: [IconDirective],
  template: `
    <div class="sidebar-recent-sessions__head">
      <button
        type="button"
        class="sidebar-session-group-toggle"
        [attr.aria-expanded]="open()"
        (click)="toggle.emit()"
      >
        <span class="sidebar-session-group-toggle__lead" aria-hidden="true">
          <span class="sidebar-session-group-toggle__icon">
            <svg [appIcon]="open() ? opened : closed"></svg>
          </span>
        </span>
        <span class="sidebar-recent-sessions__label-text">{{ label() }}</span>
      </button>
      <ng-content select="[indicator]" />
    </div>
    @if (open()) {
      <ng-content />
    }
  `,
  styleUrls: ["./styles/section-header.css", "./styles/section-toggle.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sidebar-list-group", role: "group", "[attr.aria-label]": "label()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarListGroup {
  readonly label = input.required<string>();
  readonly open = input(false, { transform: booleanAttribute });
  readonly toggle = output();

  protected readonly opened = iconFor("chevronDown");
  protected readonly closed = iconFor("chevronRight");
}

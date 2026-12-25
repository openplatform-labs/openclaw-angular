import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { filledIconNames, type IconName } from "@ui/components/icon-data.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/**
 * A link to a page, on the rail or in a list of pages:
 *
 *     <a appSidebarNavLink [href]="href" [label]="title" icon="cron" [active]="open" (navigate)="go()"></a>
 *
 * A click with a modifier is left to the browser. Content with `slot="icon"` replaces the icon.
 */
@Component({
  selector: "a[appSidebarNavLink]",
  imports: [IconDirective],
  template: `
    <span class="nav-item__icon" aria-hidden="true">
      <ng-content select="[slot=icon]">
        @if (glyph(); as glyph) {
          <svg [appIcon]="glyph"></svg>
        }
      </ng-content>
    </span>
    <span class="nav-item__text">{{ label() }}</span>
    @if (indicator()) {
      <span class="nav-item__indicator" aria-hidden="true"></span>
    }
  `,
  styleUrl: "./styles/nav-item.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "nav-item",
    draggable: "false",
    "[class.nav-item--active]": "active()",
    "[attr.href]": "href()",
    "[attr.aria-current]": 'active() ? "page" : null',
    "[attr.aria-description]": "indicator() || null",
    "(click)": "open($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarNavLink {
  readonly href = input.required<string>();
  readonly label = input.required<string>();
  readonly icon = input<IconName>();
  readonly active = input(false, { transform: booleanAttribute });
  /** What the red dot on the link means. */
  readonly indicator = input<string>();
  readonly navigate = output();

  readonly element = inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement;

  protected readonly glyph = computed(() => {
    const icon = this.icon();
    return icon && iconFor(icon, { filled: this.active() && icon in filledIconNames });
  });

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => this.navigate.emit());
  }
}

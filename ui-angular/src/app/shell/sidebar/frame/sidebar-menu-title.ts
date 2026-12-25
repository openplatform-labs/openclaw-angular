import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { iconFor } from "../../../shared/ui/icons";

/** The name on the button at the top of the sidebar, which opens the agent menu. */
@Component({
  selector: "app-sidebar-menu-title",
  imports: [HoverMarquee, IconDirective],
  template: `
    <app-hover-marquee class="sidebar-agent-card__name-text" [delay]="300" [speed]="35">{{
      name()
    }}</app-hover-marquee>
    <span class="sidebar-agent-card__chevron" aria-hidden="true">
      <svg [appIcon]="chevron"></svg>
    </span>
  `,
  host: { class: "sidebar-agent-card__name" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMenuTitle {
  readonly name = input.required<string>();

  protected readonly chevron = iconFor("chevronsUpDown");
}

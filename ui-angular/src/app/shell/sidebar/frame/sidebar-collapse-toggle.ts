import { ChangeDetectionStrategy, Component, output, ViewEncapsulation } from "@angular/core";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";

/** Collapses the sidebar to its rail. A small screen has the drawer instead, and hides it. */
@Component({
  selector: "openclaw-sidebar-collapse-toggle",
  imports: [IconDirective, ShortcutHint, Tooltip, TranslatePipe],
  template: `
    <button
      type="button"
      class="sidebar-session-toolbar__button sidebar-session-toolbar__collapse"
      aria-expanded="true"
      [appTooltip]="hint"
      [attr.aria-label]="'nav.collapse' | t"
      (click)="toggle.emit()"
    >
      <svg [appIcon]="icon"></svg>
    </button>
    <ng-template #hint>
      <app-shortcut-hint [label]="'nav.collapse' | t" [combo]="shortcut" />
    </ng-template>
  `,
  styleUrl: "./styles/panel-header.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCollapseToggle {
  readonly toggle = output();

  protected readonly icon = iconFor("sidebarPanel");
  protected readonly shortcut = KEYBOARD_SHORTCUT_COMBOS.toggleSidebar;
}

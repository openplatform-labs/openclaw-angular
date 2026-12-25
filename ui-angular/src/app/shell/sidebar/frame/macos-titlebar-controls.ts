import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";
import { createFrameView } from "../../frame/frame-view";
import { ShellFrame } from "../../frame/shell-frame";

/**
 * The controls in the title bar of the desktop applications: the sidebar, the search, back and
 * forward. The preview of a drag looks the element up by its tag.
 */
@Component({
  selector: "openclaw-macos-titlebar-controls",
  imports: [IconDirective, ShortcutHint, Tooltip, TranslatePipe],
  template: `
    @if (controls(); as shown) {
      <nav
        class="macos-titlebar-controls"
        [class.macos-titlebar-controls--history-only]="shown.historyOnly"
        (mousedown)="dragWindow($event)"
      >
        @if (shown.macNavigation) {
          @let sidebarLabel = (shown.navigationExpanded ? "nav.collapse" : "nav.expand") | t;
          <button
            type="button"
            class="topbar-icon-btn macos-titlebar-controls__button macos-titlebar-controls__sidebar macos-titlebar-sidebar-toggle"
            [appTooltip]="sidebarHint"
            [attr.aria-label]="sidebarLabel"
            [attr.aria-expanded]="shown.navigationExpanded"
            [disabled]="shown.historyOnly"
            (click)="frame.viewCallbacks.toggleSidebar()"
          >
            <svg [appIcon]="icons.sidebar"></svg>
          </button>
          <ng-template #sidebarHint>
            <app-shortcut-hint [label]="sidebarLabel" [combo]="combos.toggleSidebar" />
          </ng-template>
          <button
            type="button"
            class="topbar-icon-btn macos-titlebar-controls__button macos-titlebar-controls__search"
            [appTooltip]="searchHint"
            [attr.aria-label]="'chat.openCommandPalette' | t"
            (click)="frame.openPalette()"
          >
            <svg [appIcon]="icons.search"></svg>
          </button>
          <ng-template #searchHint>
            <app-shortcut-hint
              [label]="'chat.openCommandPalette' | t"
              [combo]="combos.commandPalette"
            />
          </ng-template>
        }
        <button
          type="button"
          class="topbar-icon-btn macos-titlebar-controls__button macos-titlebar-controls__back"
          [attr.aria-label]="'nav.back' | t"
          [disabled]="!shown.canGoBack"
          (click)="history.back()"
        >
          <svg [appIcon]="icons.back"></svg>
        </button>
        <button
          type="button"
          class="topbar-icon-btn macos-titlebar-controls__button macos-titlebar-controls__forward"
          [attr.aria-label]="'nav.forward' | t"
          [disabled]="!shown.canGoForward"
          (click)="history.forward()"
        >
          <svg [appIcon]="icons.forward"></svg>
        </button>
      </nav>
    }
  `,
  styleUrl: "./styles/macos-titlebar.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'", "[attr.inert]": "drawerOpen() ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MacosTitlebarControls {
  protected readonly frame = inject(ShellFrame);
  protected readonly controls = createFrameView(this.frame).macosTitlebar;
  protected readonly drawerOpen = () => this.frame.view().navDrawerOpen;
  protected readonly icons = {
    sidebar: iconFor("macosTitlebarSidebar"),
    search: iconFor("search"),
    back: iconFor("chevronLeft"),
    forward: iconFor("chevronRight"),
  };
  protected readonly combos = KEYBOARD_SHORTCUT_COMBOS;
  protected readonly dragWindow = beginNativeWindowDrag;
  protected readonly history = globalThis.history;
}

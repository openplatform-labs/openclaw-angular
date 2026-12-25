import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { HOME_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";
import { NewSessionLink } from "./new-session-link";

/** Which controls stand beside a collapsed navigation: `collapsedControls()` of the frame view. */
export type CollapsedControls = {
  readonly expand: boolean;
  /** Marks a gateway that runs in another environment. */
  readonly environmentInitial: string | undefined;
  readonly newSession: boolean;
  readonly search: boolean;
  readonly home: boolean;
};

/** The controls beside a collapsed navigation, where nothing else offers them. */
@Component({
  selector: "app-shell-chrome-controls",
  imports: [IconDirective, NewSessionLink, ShortcutHint, Tooltip, TranslatePipe],
  template: `
    @let shown = controls();
    <div class="shell-chrome-controls" (mousedown)="dragWindow($event)">
      @if (shown.expand) {
        <button
          type="button"
          class="shell-chrome-controls__button shell-chrome-controls__nav-toggle"
          aria-expanded="false"
          [appTooltip]="expandHint"
          [attr.aria-label]="'nav.expand' | t"
          [attr.data-env-avatar]="shown.environmentInitial"
          (click)="expand.emit()"
        >
          <svg [appIcon]="icons.expand"></svg>
        </button>
        <ng-template #expandHint>
          <app-shortcut-hint [label]="'nav.expand' | t" [combo]="combos.toggleSidebar" />
        </ng-template>
      }
      @if (shown.newSession) {
        <app-new-session-link
          showShortcut
          linkClass="shell-chrome-controls__button shell-chrome-controls__new-thread"
          [basePath]="basePath()"
          [agentId]="agentId()"
          [label]="'chat.runControls.newSession' | t"
          [disabledReason]="newSessionDisabledReason()"
          (open)="openNewSession.emit($event.agentId)"
        />
      }
      @if (shown.search) {
        <button
          type="button"
          class="shell-chrome-controls__button shell-chrome-controls__search"
          [appTooltip]="searchHint"
          [attr.aria-label]="'chat.openCommandPalette' | t"
          (click)="openPalette.emit()"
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
      @if (shown.home) {
        <button
          type="button"
          class="shell-chrome-controls__button shell-chrome-controls__home"
          [appTooltip]="homeHint"
          [attr.aria-label]="'assistantPanel.toggle' | t"
          (click)="toggleHome()"
        >
          <svg [appIcon]="icons.home"></svg>
        </button>
        <ng-template #homeHint>
          <app-shortcut-hint [label]="'assistantPanel.toggle' | t" [combo]="combos.homePanel" />
        </ng-template>
      }
    </div>
  `,
  styleUrl: "./styles/shell-controls.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellChromeControls {
  readonly controls = input.required<CollapsedControls>();
  readonly basePath = input.required<string>();
  readonly agentId = input.required<string>();
  readonly newSessionDisabledReason = input<string>();
  readonly expand = output();
  /** With the agent of the new session. */
  readonly openNewSession = output<string>();
  readonly openPalette = output();

  protected readonly icons = {
    expand: iconFor("sessionSidebarOpen"),
    search: iconFor("search"),
    home: iconFor("home"),
  };
  protected readonly combos = KEYBOARD_SHORTCUT_COMBOS;
  protected readonly dragWindow = beginNativeWindowDrag;

  protected toggleHome(): void {
    window.dispatchEvent(new CustomEvent(HOME_PANEL_TOGGLE_EVENT));
  }
}

import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconButton } from "../../shared/ui/icon-button";
import { type IconData, iconFor } from "../../shared/ui/icons";
import type { TerminalPanelView } from "./terminal-panel";
import type { TerminalPresentation } from "./terminal-presentation";
import { TerminalRef } from "./terminal-ref.directive";
import { TerminalSessionMenu } from "./terminal-session-menu";
import type { TerminalActionsView } from "./view-model";

type Destination = TerminalActionsView["destinations"][number]["dock"];

const DOCK_ICONS: Record<"desktop" | "mobile", Record<Destination, IconData>> = {
  desktop: {
    bottom: iconFor("sessionPanelDockBottom"),
    right: iconFor("sessionPanels"),
    main: iconFor("columns2"),
  },
  mobile: {
    bottom: iconFor("panelBottomOpen"),
    right: iconFor("panelRightOpen"),
    main: iconFor("columns2"),
  },
};

/**
 * The buttons beside the tabs: upload, the list of sessions, the place of the dock, a window of its
 * own and hide. The list opens below the header, which has to be positioned for that.
 */
@Component({
  selector: "app-terminal-actions",
  imports: [IconButton, TerminalRef, TerminalSessionMenu, TranslatePipe],
  template: `
    @let state = view();
    @let shown = presentation();
    @let actions = shown.actions();
    @if (actions.upload) {
      <button
        appIconButton
        class="tp-upload"
        [icon]="icons.attach"
        [size]="28"
        [label]="'terminal.addFiles' | t"
        [tooltip]="'terminal.addFilesLabel' | t"
        [disabled]="actions.uploadDisabled"
        (click)="state.upload.chooseFiles()"
      ></button>
    }
    @if (actions.sessions) {
      @let list = shown.sessions();
      <button
        appIconButton
        class="tp-sessions"
        aria-haspopup="dialog"
        [terminalRef]="state.picker.triggerRef"
        [icon]="icons.sessions"
        [size]="28"
        [label]="'terminal.sessions' | t"
        [attr.aria-expanded]="list.open"
        [attr.aria-controls]="list.open ? shown.ids.sessions : null"
        (click)="state.picker.onToggle()"
        (focusout)="state.picker.onFocusOut($event)"
      ></button>
      @if (list.open) {
        <app-terminal-session-menu
          [id]="shown.ids.sessions"
          [picker]="state.picker"
          [list]="list"
          [mobile]="state.mobile"
          (newSession)="state.onNew()"
        />
      }
    }
    @if (actions.destinations.length > 0) {
      <span class="tp-dock-modes" role="group" [attr.aria-label]="'terminal.dockMode' | t">
        @for (destination of actions.destinations; track destination.dock) {
          <button
            appIconButton
            [icon]="dockIcons()[destination.dock]"
            [size]="28"
            [label]="destination.label"
            [disabled]="actions.dockDisabled"
            (click)="state.onDock(destination.dock)"
          ></button>
        }
      </span>
    }
    @if (actions.dockBottom) {
      <button
        appIconButton
        [icon]="dockIcons().bottom"
        [size]="28"
        [label]="'terminal.dockBottom' | t"
        [disabled]="actions.dockDisabled"
        (click)="state.onDock('bottom')"
      ></button>
    }
    @if (actions.openWindow) {
      <button
        appIconButton
        data-new-tab-action
        class="tp-open-fullscreen"
        [icon]="icons.window"
        [size]="28"
        [label]="'terminal.openWindow' | t"
        [tooltip]="'terminal.openWindowTooltip' | t"
        (click)="state.onOpenFullscreen()"
      ></button>
    }
    @if (actions.hide) {
      <button
        appIconButton
        class="tp-hide"
        [icon]="icons.hide"
        [size]="28"
        [label]="'terminal.hide' | t"
        [tooltip]="false"
        (click)="state.onHide()"
      ></button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .tp-dock-modes {
      display: flex;
      gap: var(--rail-header-action-gap);
      align-items: center;
    }
  `,
  host: { class: "tp-actions" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalActions {
  readonly view = input.required<TerminalPanelView>();
  readonly presentation = input.required<TerminalPresentation>();

  protected readonly icons = {
    attach: iconFor("paperclip"),
    hide: close,
    sessions: iconFor("server"),
    window: iconFor("maximize"),
  };
  protected readonly dockIcons = computed(
    () => DOCK_ICONS[this.view().mobile ? "mobile" : "desktop"],
  );
}

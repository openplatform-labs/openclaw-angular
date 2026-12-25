import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../../shared/carbon/elements/button";
import { DockPanel, readDock } from "../../shared/panel/dock";
import { PanelEmptyState } from "../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../shared/panel/loading-skeleton";
import { PanelHeader } from "../../shared/panel/panel-header";
import { PanelTabFocus, PanelTabStrip } from "../../shared/panel/tab-strip";
import { iconFor } from "../../shared/ui/icons";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { TerminalActions } from "./terminal-actions";
import { TerminalComposer } from "./terminal-composer";
import type { TerminalPanelView as PanelView } from "./terminal-panel";
import type { TerminalPresentation } from "./terminal-presentation";
import { TerminalRail } from "./terminal-rail";
import { TerminalRef } from "./terminal-ref.directive";
import { TerminalSessionMenu } from "./terminal-session-menu";
import { TerminalUploadCard } from "./terminal-upload-card";

/**
 * Everything that a terminal panel shows while it is open: tabs, buttons, notices, the terminals,
 * the list of sessions, uploads and the input field. TerminalPanelHost has the state behind it.
 */
@Component({
  selector: "app-terminal-panel-view",
  imports: [
    CdsButton,
    DockPanel,
    InlineAlert,
    PanelEmptyState,
    PanelHeader,
    PanelLoadingSkeleton,
    PanelTabStrip,
    TerminalActions,
    TerminalComposer,
    TerminalRail,
    TerminalRef,
    TerminalSessionMenu,
    TerminalUploadCard,
    TranslatePipe,
  ],
  templateUrl: "./terminal-panel-view.html",
  styleUrl: "./styles/terminal-panel.css",
  // The panel puts the elements of the terminals into the viewport itself.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalPanelView {
  /** A new object after each change of the panel. */
  readonly view = input.required<PanelView>();
  readonly presentation = input.required<TerminalPresentation>();

  /** The controller changes in place, so each change of the panel reads it again. */
  protected readonly dock = computed(() => readDock(this.view().dockLayout));
  protected readonly hasActions = computed(() => {
    const { upload, sessions, destinations, openWindow, hide, dockBottom } =
      this.presentation().actions();
    return upload || sessions || destinations.length > 0 || openWindow || hide || dockBottom;
  });
  protected readonly tabFocus = new PanelTabFocus();
  protected readonly icon = iconFor("terminal");
}

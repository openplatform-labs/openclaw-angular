import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { ToastHost } from "../../shared/dialogs/toast-host";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { focusTerminalInputs } from "./registration";
import type { TerminalPanelElement } from "./terminal-panel";
import { TerminalPanelHost } from "./terminal-panel-host";

/**
 * The window of /focus/terminal. FocusDocumentState covers it while it connects, and says when there
 * is no terminal. The root document loads it on request, and finds the panel by its element name.
 */
@Component({
  selector: "app-focus-terminal",
  imports: [ToastHost, TerminalPanelHost],
  template: `
    <openclaw-terminal-panel [inputs]="inputs" [mounted]="mounted" />
    <openclaw-toast-host />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusTerminal {
  private readonly theme = inject(APPLICATION_CONTEXT).theme;
  private readonly themeMode = storeSignal(this.theme, () => this.theme.resolvedMode, {
    equal: Object.is,
  });
  private readonly readiness = inject(ReadinessService);

  protected readonly inputs = focusTerminalInputs(inject(FocusDocumentService), this.themeMode);
  protected readonly mounted = (_panel: TerminalPanelElement) => {
    this.readiness.invalidate();
    return () => this.readiness.invalidate();
  };
}

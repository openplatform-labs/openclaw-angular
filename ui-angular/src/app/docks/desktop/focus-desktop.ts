import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import type { DesktopPanelElement } from "./desktop-panel";
import { DesktopPanelHost } from "./desktop-panel-host";

/**
 * The window of /focus/desktop, with the machine or the session of its address. FocusDocumentState
 * covers it while it connects, and says when there is no remote desktop.
 */
@Component({
  selector: "app-focus-desktop",
  imports: [DesktopPanelHost],
  template: `
    @let panel = shown();
    <openclaw-desktop-panel
      documentMode
      [client]="panel?.client ?? null"
      [available]="panel?.available ?? false"
      [sessions]="context.sessions"
      [runtimeConfig]="context.runtimeConfig"
      [requestedSource]="source"
      [sessionKey]="session"
      [documentControl]="target?.control ?? false"
      [onDocumentClose]="close"
      [mounted]="mounted"
    />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusDesktop {
  protected readonly context = inject(APPLICATION_CONTEXT);
  private readonly document = inject(FocusDocumentService);
  private readonly readiness = inject(ReadinessService);

  protected readonly target =
    this.document.target?.kind === "desktop" ? this.document.target : undefined;
  private readonly selector = this.target?.selector;
  protected readonly source = this.selector?.kind === "source" ? this.selector.value : null;
  protected readonly session = this.selector?.kind === "session" ? this.selector.value : null;
  protected readonly shown = computed(() => {
    const panel = this.document.panel();
    return panel?.kind === "desktop" ? panel : undefined;
  });

  protected readonly close = () => this.document.close();
  protected readonly mounted = (_panel: DesktopPanelElement) => {
    this.readiness.invalidate();
    return () => this.readiness.invalidate();
  };
}

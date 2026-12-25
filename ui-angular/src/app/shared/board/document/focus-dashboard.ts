import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from "@angular/core";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { FocusDocumentService } from "../../../shell/root/focus-document.service";
import { ReadinessService } from "../../../shell/root/readiness.service";
import { ToastHost } from "../../dialogs/toast-host";
import { BoardDocument } from "./board-document";

/**
 * The window of /focus/dashboard. FocusDocumentState covers it until the session is known, and says
 * when there is none.
 */
@Component({
  selector: "app-focus-dashboard",
  imports: [BoardDocument, ToastHost],
  template: `
    @if (session(); as session) {
      <openclaw-board-document
        [gatewaySnapshot]="gateway.snapshot()"
        [sessions]="context.sessions"
        [sessionKey]="session.sessionKey"
        [preparedSession]="session.preparedSession"
        [onDocumentClose]="close"
      />
    }
    <openclaw-toast-host />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusDashboard {
  protected readonly context = inject(APPLICATION_CONTEXT);
  protected readonly gateway = inject(GatewayService);
  private readonly document = inject(FocusDocumentService);

  protected readonly session = computed(() => {
    const dashboard = this.document.dashboard();
    if (dashboard.kind !== "session") {
      return undefined;
    }
    const { agentId, sessionKey } = dashboard.data;
    return { sessionKey, preparedSession: agentId ? { sessionKey, agentId } : null };
  });
  protected readonly close = this.document.offersClose ? () => this.document.close() : null;

  constructor() {
    const readiness = inject(ReadinessService);
    readiness.invalidate();
    inject(DestroyRef).onDestroy(() => readiness.invalidate());
  }
}

import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { GatewayService } from "../../core/gateway/gateway.service";
import { I18nService } from "../../core/i18n/i18n.service";
import { ConnectingSplash } from "../../shared/ui/loading-state";
import { DocumentMessage } from "./document-message.component";
import { FocusDashboardChoices } from "./focus-dashboard-choices.component";
import { FocusDocumentService } from "./focus-document.service";
import { ShellRootService } from "./shell-root.service";

/**
 * Covers the document of /focus/dashboard, /focus/terminal or /focus/desktop as long as it has
 * nothing to show: it connects, looks for the session, or cannot open.
 */
@Component({
  selector: "app-focus-document-state",
  imports: [ConnectingSplash, DocumentMessage, FocusDashboardChoices],
  template: `
    @let shown = state();
    @switch (shown.kind) {
      @case ("connecting") {
        <div class="cover">
          <app-connecting-splash [status]="root.startupStatus() ?? undefined" />
        </div>
      }
      @case ("message") {
        <div class="cover">
          <app-document-message
            [message]="shown.message"
            [role]="shown.role"
            [failed]="shown.role === 'alert'"
            [actionLabel]="document.offersClose ? shown.closeLabel : null"
            (action)="document.close()"
          />
        </div>
      }
      @case ("choices") {
        <div class="cover">
          <app-focus-dashboard-choices [route]="shown.route" />
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .cover {
      position: fixed;
      inset: 0;
      z-index: 1;
      overflow: auto;
      background: var(--bg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusDocumentState {
  private readonly gateway = inject(GatewayService);
  private readonly i18n = inject(I18nService);
  protected readonly document = inject(FocusDocumentService);
  protected readonly root = inject(ShellRootService);

  protected readonly state = computed(() => {
    const panel = this.document.panel();
    if (panel) {
      if (panel.connecting) {
        return { kind: "connecting" } as const;
      }
      return panel.unavailable
        ? this.message("status", `${panel.kind}.unavailable`, "common.back")
        : ({ kind: "none" } as const);
    }
    return this.document.target?.kind === "dashboard"
      ? this.dashboard()
      : ({ kind: "none" } as const);
  });

  private dashboard() {
    const route = this.document.dashboard();
    const { phase, lastError } = this.gateway.snapshot();
    switch (route.kind) {
      case "loading":
        return { kind: "connecting" } as const;
      case "error":
        return this.message("alert", "dashboardDocument.loadFailed", "dashboardDocument.close", {
          error: route.message,
        });
      case "not-found":
        return this.message("status", "dashboardDocument.notFound", "dashboardDocument.close");
      case "ambiguous":
        return { kind: "choices", route: route.data } as const;
      case "session":
        return phase !== "connected" && lastError === null
          ? ({ kind: "connecting" } as const)
          : ({ kind: "none" } as const);
    }
  }

  private message(
    role: "alert" | "status",
    key: string,
    closeKey: string,
    params?: Record<string, string>,
  ) {
    return {
      kind: "message",
      role,
      message: this.i18n.t(key, params),
      closeLabel: this.i18n.t(closeKey),
    } as const;
  }
}

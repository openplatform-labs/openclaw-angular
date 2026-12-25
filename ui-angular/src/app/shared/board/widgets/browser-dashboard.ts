import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { resolveControlUiAuthToken } from "@ui/app/control-ui-auth.ts";
import {
  isBrowserDashboardAvailable,
  isBrowserPanelAvailable,
} from "@ui/app/panel-availability.ts";
import {
  type BrowserDashboard,
  requestBrowserDashboard,
} from "@ui/components/browser/browser-client.ts";
import { registerBrowserEnglish } from "@ui/i18n/locales/en-browser.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId, resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { BrowserPanelInputs } from "../../../docks/browser/browser-panel";
import { BrowserPanelHost } from "../../../docks/browser/browser-panel-host";
import { Button } from "../../ui/button";
import { injectBoardApplication } from "../application";
import { BoardWidgetError } from "../cell/widget-error";

registerEnglishCatalog(registerBrowserEnglish);

const DASHBOARD_CHANGED_EVENT = "plugin.browser.dashboard_changed";

/**
 * The browser of one widget over one connection. Opens it when it is first seen, follows what
 * others do with it, and stops it on request. With another widget, session or connection a new one
 * takes its place, so an answer for the old one has no effect.
 */
@Component({
  selector: "app-browser-dashboard",
  imports: [BoardWidgetError, BrowserPanelHost, Button, TranslatePipe],
  templateUrl: "./browser-dashboard.html",
  styleUrl: "./browser-dashboard.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserDashboardView {
  readonly widget = input<BoardWidget>();
  readonly session = input.required<BoardGetParams>();
  readonly active = input.required<boolean>();

  private readonly application = injectBoardApplication();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly client = untracked(this.application.gateway)?.client;
  private destroyed = false;
  private refreshNeeded = false;

  protected readonly dashboard = signal<BrowserDashboard | undefined>(undefined);
  protected readonly pending = signal(false);
  protected readonly failure = signal("");
  protected readonly available = computed(() => {
    const snapshot = this.application.gateway();
    return snapshot !== undefined && isBrowserDashboardAvailable(snapshot);
  });
  protected readonly sessionScoped = computed(() => {
    const snapshot = this.application.gateway();
    return snapshot !== undefined && !isBrowserPanelAvailable(snapshot);
  });
  /** The dashboard, while it has a page to show. */
  protected readonly open = computed(() => {
    const dashboard = this.dashboard();
    return dashboard?.browserTab && !dashboard.paused ? dashboard : undefined;
  });
  protected readonly statusKey = computed(() => {
    const dashboard = this.dashboard();
    return dashboard?.stopping
      ? "browser.dashboardStopping"
      : dashboard?.paused
        ? "browser.dashboardStopped"
        : "browser.loading";
  });
  protected readonly nextStep = computed(() => {
    const dashboard = this.dashboard();
    return dashboard?.stopping
      ? ({ operation: "stop", label: "browser.dashboardRetryStop" } as const)
      : dashboard?.paused
        ? ({ operation: "resume", label: "browser.dashboardResume" } as const)
        : ({ operation: "open", label: "browser.dashboardReconnect" } as const);
  });
  protected readonly inputs = this.createInputs();

  constructor() {
    const stop = this.application.context?.gateway.subscribeEvents((event) => {
      const payload = asNullableRecord(event.payload);
      const widget = untracked(this.widget);
      if (
        event.event === DASHBOARD_CHANGED_EVENT &&
        payload?.["instanceId"] === widget?.instanceId &&
        payload?.["name"] === widget?.name
      ) {
        this.refreshNeeded = true;
        if (untracked(this.active)) {
          void this.request("inspect");
        }
      }
    });
    effect(() => {
      if (this.active() && this.available()) {
        untracked(() => this.activate());
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      stop?.();
    });
  }

  protected async request(operation: "open" | "resume" | "stop" | "inspect"): Promise<void> {
    const gateway = this.application.context?.gateway;
    const snapshot = gateway?.snapshot;
    const widget = this.widget();
    if (
      !snapshot?.client ||
      snapshot.client !== this.client ||
      !this.isCurrent() ||
      !isBrowserDashboardAvailable(snapshot) ||
      !widget ||
      this.pending()
    ) {
      return;
    }
    const { client } = snapshot;
    const { instanceId, name } = widget;
    if (operation === "inspect") {
      this.refreshNeeded = false;
    }
    this.pending.set(true);
    this.failure.set("");
    try {
      if (!instanceId) {
        throw new Error(t("browser.dashboardMissingIdentity"));
      }
      const result = await requestBrowserDashboard(
        client,
        {
          ...this.session(),
          name,
          instanceId,
          ...(!isBrowserPanelAvailable(snapshot) ? { sessionScoped: true } : {}),
        },
        operation,
      );
      if (this.isCurrent() && client === gateway?.snapshot.client) {
        this.dashboard.set(result);
      }
    } catch (error) {
      if (this.isCurrent()) {
        this.failure.set(formatUiError(error));
      }
    } finally {
      if (this.isCurrent()) {
        this.pending.set(false);
        if (this.refreshNeeded && this.active()) {
          void this.request("inspect");
        } else {
          this.activate();
        }
      }
    }
  }

  private activate(): void {
    if (!this.active() || !this.available() || this.pending() || this.failure()) {
      return;
    }
    const dashboard = this.dashboard();
    if (this.refreshNeeded) {
      void this.request("inspect");
    } else if (!dashboard || (!dashboard.paused && !dashboard.browserTab)) {
      void this.request("open");
    }
  }

  private isCurrent(): boolean {
    return !this.destroyed && this.host.isConnected;
  }

  private createInputs(): BrowserPanelInputs {
    const { active, application, available, open, session, sessionScoped } = this;
    return {
      embedded: true,
      get client() {
        return application.gateway()?.client ?? null;
      },
      get available() {
        return available();
      },
      get remoteAvailable() {
        return available();
      },
      get presented() {
        return active();
      },
      get agentId() {
        const { agentId, sessionKey } = session();
        return agentId?.trim()
          ? normalizeAgentId(agentId)
          : resolveUiConversationIdentity({}, sessionKey).agentId;
      },
      get sessionKey() {
        return open()?.sessionKey;
      },
      get fixedTab() {
        return open()?.browserTab;
      },
      get dashboardTarget() {
        const dashboard = open();
        return dashboard
          ? {
              ...session(),
              name: dashboard.name,
              instanceId: dashboard.instanceId,
              ...(sessionScoped() ? { sessionScoped: true } : {}),
            }
          : undefined;
      },
      get resourceBasePath() {
        return application.context?.resourceBasePath ?? "";
      },
      get authToken() {
        const connection = application.context?.gateway.connection;
        return resolveControlUiAuthToken({
          hello: application.gateway()?.hello ?? null,
          password: connection?.password ?? "",
          settings: { token: connection?.token ?? "" },
        });
      },
    };
  }
}

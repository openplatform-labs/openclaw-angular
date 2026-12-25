import { computed, DestroyRef, inject, Injectable, InjectionToken, signal } from "@angular/core";
import type { FocusDashboardRouteState, loadFocusDashboard } from "@ui/app/app-root-focus.ts";
import { isNativeWebChromeHost } from "@ui/app/native-web-chrome.ts";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { isTerminalAvailable } from "@ui/lib/terminal-availability.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { storeSignal } from "../../core/state/store-signal";
import { ShellRootService } from "./shell-root.service";

export const DASHBOARD_LOADER = new InjectionToken<() => Promise<typeof loadFocusDashboard>>(
  "DashboardLoader",
  {
    providedIn: "root",
    factory: () => async () => (await import("@ui/app/app-root-focus.ts")).loadFocusDashboard,
  },
);

/** State of the documents under /focus, /approve and /ask, which open in a window of their own. */
@Injectable({ providedIn: "root" })
export class FocusDocumentService {
  readonly #runtime = inject(APPLICATION_RUNTIME);
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #gateway = inject(GatewayService);
  readonly #root = inject(ShellRootService);
  readonly #config = storeSignal(this.#runtime.config, () => this.#runtime.config.current);
  readonly #selectedAgentId = storeSignal(
    this.#runtime.agentSelection,
    () => this.#runtime.agentSelection.state.selectedId,
    { equal: Object.is },
  );
  readonly #importLoader = inject(DASHBOARD_LOADER);
  readonly #lifetime = new AbortController();
  readonly #dashboard = signal<FocusDashboardRouteState>({ kind: "loading" });
  #dashboardLoad: Promise<void> | undefined;

  readonly target =
    this.#runtime.focusLocation?.status === "valid" ? this.#runtime.focusLocation.target : null;

  /** The session of /focus/dashboard. Ambiguous asks the person to choose one. */
  readonly dashboard = this.#dashboard.asReadonly();

  /** For /focus/terminal and /focus/desktop, null elsewhere. */
  readonly panel = computed(() => {
    const kind = this.target?.kind;
    if (kind !== "terminal" && kind !== "desktop") {
      return null;
    }
    const snapshot = this.#gateway.snapshot();
    const connected = snapshot.phase === "connected";
    const available =
      kind === "terminal"
        ? isTerminalAvailable(snapshot, this.#config().terminalEnabled ?? false)
        : isDesktopPanelAvailable(snapshot);
    const agentId = this.#selectedAgentId() ?? snapshot.assistantAgentId;
    return {
      kind,
      available,
      connected,
      // An open terminal continues on the same client after a lost connection.
      client: kind === "terminal" || connected ? snapshot.client : null,
      agentId: agentId ? normalizeAgentId(agentId) : null,
      /** The first connection is being made. */
      connecting: !connected && snapshot.lastError === null,
      /** `terminal.unavailable` or `desktop.unavailable`, with a way out. */
      unavailable: !available && (connected || snapshot.lastError !== null),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.#lifetime.abort());
  }

  /** Native apps have a close button of their own. */
  get offersClose(): boolean {
    return !isNativeWebChromeHost();
  }

  close(): void {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.assign(this.#runtime.basePath || "/");
    }
  }

  /** Reads the session of /focus/dashboard once the application started. */
  loadDashboard(): Promise<void> {
    return (this.#dashboardLoad ??= this.#loadDashboard());
  }

  async #loadDashboard(): Promise<void> {
    const { target } = this;
    const { signal: aborted } = this.#lifetime;
    if (target?.kind !== "dashboard" || !(await this.#root.start()) || aborted.aborted) {
      return;
    }
    let state: FocusDashboardRouteState;
    try {
      const load = await this.#importLoader();
      if (aborted.aborted) {
        return;
      }
      state = await load(this.#context, target, aborted);
    } catch (error) {
      state = { kind: "error", message: formatUiError(error) };
    }
    if (!aborted.aborted) {
      this.#dashboard.set(state);
    }
  }
}

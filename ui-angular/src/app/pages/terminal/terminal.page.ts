import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { isMobileNavLayout, mobileNavLayoutMediaQuery } from "@ui/app/mobile-nav-layout.ts";
import { isGatewayConnectionAttemptPending } from "@ui/lib/gateway-status.ts";
import { registerTerminalEnglish } from "@ui/i18n/locales/en-terminal.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { isTerminalAvailable } from "@ui/lib/terminal-availability.ts";
import { resolveTerminalRouteLocation } from "@ui/pages/terminal/route-location.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import type { TerminalPanelInputs, TerminalRouteTarget } from "../../docks/terminal/terminal-panel";
import { TerminalPanelHost } from "../../docks/terminal/terminal-panel-host";
import { CdsButton } from "../../shared/carbon/elements/button";
import { createMediaQuery } from "../../shared/content/platform";
import { PanelEmptyState } from "../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../shared/panel/loading-skeleton";
import { iconFor } from "../../shared/ui/icons";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";

registerEnglishCatalog(registerTerminalEnglish);

const targetKey = (target: TerminalRouteTarget): string =>
  !target
    ? ""
    : "sessionId" in target
      ? target.sessionId
      : buildCatalogSessionKey(target.catalog);

/** /terminal, /terminal/<session> and the terminal of a session in a catalog, over the whole page. */
@Component({
  selector: "openclaw-terminal-page",
  imports: [
    CdsButton,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TerminalPanelHost,
    TranslatePipe,
  ],
  template: `
    <!-- Another address is another panel, with terminals of its own. -->
    @for (panel of panels(); track panel.key) {
      <openclaw-terminal-panel [hidden]="!available()" [inputs]="panel.inputs" />
    }
    @if (!available()) {
      @if (connecting()) {
        <app-panel-loading-skeleton variant="terminal" [label]="'common.loading' | t" />
      } @else {
        <app-panel-empty-state
          [icon]="icon"
          [heading]="'terminal.title' | t"
          [description]="'terminal.unavailable' | t"
        >
          <cds-button data-panel-action kind="tertiary" size="md" (click)="openNewSession()">{{
            "newSession.title" | t
          }}</cds-button>
        </app-panel-empty-state>
      }
    }
  `,
  styleUrl: "./terminal.page.css",
  // The page also sizes the region of the shell around it.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalPage {
  readonly routeId = input.required<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly route = inject(ROUTE_PAGE);
  private readonly mobile = createMediaQuery(mobileNavLayoutMediaQuery(), isMobileNavLayout());
  private readonly snapshot = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot,
  );
  private readonly config = storeSignal(this.context.config, () => this.context.config.current);
  private readonly selectedAgentId = storeSignal(
    this.context.agentSelection,
    () => this.context.agentSelection.state.selectedId,
    { equal: Object.is },
  );
  private readonly themeMode = storeSignal(
    this.context.theme,
    () => this.context.theme.resolvedMode,
    { equal: Object.is },
  );

  protected readonly icon = iconFor("terminal");
  protected readonly available = computed(() =>
    isTerminalAvailable(this.snapshot(), this.config().terminalEnabled ?? false),
  );
  protected readonly connecting = computed(() => {
    const snapshot = this.snapshot();
    return isGatewayConnectionAttemptPending(snapshot) && snapshot.lastError === null;
  });
  private readonly agentId = computed(() => {
    const id = this.selectedAgentId() ?? this.snapshot().assistantAgentId;
    return id ? normalizeAgentId(id) : null;
  });
  private readonly target = computed(
    () => resolveTerminalRouteLocation(this.route.location(), this.context.basePath),
    { equal: (previous, next) => targetKey(previous) === targetKey(next) },
  );
  protected readonly panels = computed(() => {
    const target = this.target();
    return [{ key: targetKey(target), inputs: this.panelInputs(target) }];
  });

  constructor() {
    reportShellLayout(() => ({ terminalPage: true }));
  }

  protected openNewSession(): void {
    this.context.navigate("new-session");
  }

  private panelInputs(routeTarget: TerminalRouteTarget): TerminalPanelInputs {
    const { agentId, available, context, mobile, snapshot, themeMode } = this;
    return {
      embedded: true,
      fullscreen: true,
      page: true,
      routeTarget,
      basePath: context.basePath,
      get mobile() {
        return mobile();
      },
      get client() {
        return snapshot().client;
      },
      get gatewayConnected() {
        return snapshot().phase === "connected";
      },
      get available() {
        return available();
      },
      get agentId() {
        return agentId();
      },
      get themeMode() {
        return themeMode();
      },
    };
  }
}

import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  type Type,
  untracked,
} from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { isNativeWebChromeHost } from "@ui/app/native-web-chrome.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import { registerAppsEnglish } from "@ui/i18n/locales/en-apps.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  matchesMcpAppRoute,
  mcpAppRouteFromSearch,
  resolveMcpAppRouteServer,
} from "@ui/lib/mcp-app-route.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildMacGatewayLaunchUrl } from "@ui/pages/apps/gateway-launch.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import { createMcpAppCatalog, MCP_APP_VIEW } from "../../shared/mcp-app";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { Button } from "../../shared/ui/button";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { LazyPart } from "../../shell/outlet/lazy-part";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { AppsGallery } from "./apps-gallery";

registerEnglishCatalog(registerAppsEnglish);
registerEnglishCatalog(registerMcpAppEnglish);

/** The code of a chat with an app beside it. */
export const APPS_CONVERSATION_LOADER = new InjectionToken<() => Promise<Type<unknown>>>(
  "AppsConversationLoader",
  {
    providedIn: "root",
    factory: () => () =>
      import("./conversation/apps-conversation").then((module) => module.AppsConversation),
  },
);

type AppLaunch = {
  readonly key: string;
  readonly detail?: McpAppOpenDetail;
  readonly missingApp?: boolean;
};

/**
 * The companion apps. With the link of an app that an MCP server or a plugin provides, the chat of
 * the current session with that app beside it.
 */
@Component({
  selector: "openclaw-apps-page",
  imports: [
    AppsGallery,
    Button,
    HubPageHeader,
    LazyViewError,
    NgComponentOutlet,
    SettingsWorkspace,
    TranslatePipe,
  ],
  template: `
    @if (appRoute()) {
      @if (conversation.component(); as component) {
        <ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="inputs()" />
      } @else {
        <div class="notice">
          @if (conversation.failure(); as failure) {
            <p role="alert">{{ errorText(failure.error) }}</p>
            <button appButton type="button" kind="tertiary" (click)="conversation.load()">
              {{ "mcpApp.retry" | t }}
            </button>
          } @else {
            <p role="status">{{ "mcpApp.loading" | t }}</p>
          }
        </div>
      }
    } @else {
      <app-hub-page-header active="apps" docsUrl="https://docs.openclaw.ai/platforms" />
      <app-settings-workspace>
        <app-apps-gallery
          [macLaunchUrl]="macLaunchUrl()"
          [canPair]="canPair()"
          (pair)="context.overlays.openDevicePairSetup()"
          (openRoute)="context.navigate($event)"
        >
          @if (chromeSetup; as part) {
            @let state = part.state();
            @if (state.status === "ready") {
              <div class="apps-card__setup">
                <ng-container [ngComponentOutlet]="state.value" />
              </div>
            } @else if (state.status === "error") {
              <app-lazy-view-error
                inline
                [error]="state.error"
                [stale]="state.stale"
                [busy]="state.retrying"
                (retry)="part.retry()"
              />
            }
          }
        </app-apps-gallery>
      </app-settings-workspace>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    :host(.mcp-app-workspace) {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    .notice {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      align-items: flex-start;
      padding: var(--space-6);
    }

    .notice p {
      margin: 0;
      color: var(--muted);
      overflow-wrap: anywhere;

      &[role="alert"] {
        color: var(--danger);
      }
    }
  `,
  host: { "[class.mcp-app-workspace]": "appRoute() !== null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppsPage {
  readonly routeId = input.required<string>();

  protected readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);
  private readonly route = inject(ROUTE_PAGE);

  private readonly selection = storeSignal(
    this.context.agentSelection,
    () => this.context.agentSelection.state,
  );
  private readonly search = computed(() => this.route.location().search);
  protected readonly appRoute = computed(() => mcpAppRouteFromSearch(this.search()));
  protected readonly conversation = lazyComponent(inject(APPS_CONVERSATION_LOADER));
  private readonly appView = inject(MCP_APP_VIEW);
  private readonly catalog = createMcpAppCatalog(this.context, {
    // Without a session nothing is discovered, as for the companion apps.
    target: () => ({
      sessionKey: this.appRoute() ? this.gateway.snapshot().sessionKey : "",
      agentId: this.selection().selectedId ?? undefined,
    }),
    prepareSession: () => true,
  });
  /** The app to open. It stays the same while its link, session and connection do. */
  private readonly launch = linkedSignal<AppLaunch, AppLaunch>({
    source: () => this.findApp(),
    computation: (next, previous) => {
      const known = previous?.value;
      return known?.key === next.key &&
        known.detail &&
        known.detail.owner === untracked(this.gateway.snapshot).client
        ? known
        : next;
    },
  });
  protected readonly inputs = computed(() => {
    const { detail, missingApp } = this.launch();
    this.gateway.snapshot();
    return {
      launch: detail,
      missingApp: missingApp ?? false,
      connectionRevision: this.gateway.store.connectionRevision,
      request: this.catalog.request(),
    };
  });
  protected readonly errorText = formatUiError;
  protected readonly canPair = computed(
    () => this.gateway.connected() && hasOperatorAdminAccess(this.gateway.hello()?.auth ?? null),
  );
  protected readonly macLaunchUrl = computed(() =>
    this.gateway.connected() && !isNativeWebChromeHost()
      ? buildMacGatewayLaunchUrl(
          this.gateway.store.connection.gatewayUrl,
          asOptionalRecord(this.gateway.hello()?.snapshot)?.["controlUiIdentityUrl"],
        )
      : null,
  );
  /** Only the OpenClaw app on this device can set up the extension. */
  protected readonly chromeSetup = this.context.nativeDeviceSettings
    ? new LazyPart<Type<unknown>>({
        load: async () =>
          (await import("../device/chrome-setup/native-chrome-setup")).NativeChromeSetup,
      })
    : null;

  constructor() {
    this.chromeSetup?.open();
    const linked = computed(() => this.appRoute() !== null);
    effect(() => {
      if (linked()) {
        untracked(() => {
          // The app needs it next. Its own place says when it cannot be loaded.
          void this.appView.preload().catch(() => undefined);
          if (!this.conversation.component()) {
            this.conversation.load();
          }
        });
      }
    });
    this.route.connect({
      status: computed(() => {
        this.route.location();
        return { kind: "ready" };
      }),
    });
  }

  private findApp(): AppLaunch {
    const search = this.search();
    const route = this.appRoute();
    const { client } = this.gateway.snapshot();
    const target = this.catalog.target();
    const { servers } = this.catalog.snapshot();
    const key = JSON.stringify([
      search,
      target.sessionKey,
      target.agentId,
      this.gateway.store.connectionRevision,
    ]);
    if (!route) {
      return { key };
    }
    const params = new URLSearchParams(search);
    const settings = params.get("settings") === "1";
    const server = resolveMcpAppRouteServer(servers, route, settings);
    if (!server) {
      return {
        key,
        missingApp:
          Boolean(target.sessionKey) &&
          this.catalog.available() &&
          !servers.some((candidate) => matchesMcpAppRoute(candidate, route)),
      };
    }
    const entrypoint: McpAppOpenDetail["entrypoint"] | undefined =
      server.entrypoints.find(
        (entry) =>
          entry.toolName === route.toolName &&
          (entry.entrypoint.type === "global" ||
            (settings && entry.entrypoint.type === "settings")),
      ) ??
      (settings && server.settings?.readTool === route.toolName
        ? {
            toolName: server.settings.readTool,
            title: server.label,
            resourceUri: "",
            entrypoint: { type: "settings" },
          }
        : undefined);
    return {
      key,
      detail: entrypoint && {
        ...target,
        owner: client,
        serverName: server.serverName,
        entrypoint,
        deepLink: route.deepLink,
        settings,
        quickAction: params.get("quickAction") === "1",
      },
    };
  }
}

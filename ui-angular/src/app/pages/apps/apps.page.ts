import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type Type,
} from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { isNativeWebChromeHost } from "@ui/app/native-web-chrome.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerAppsEnglish } from "@ui/i18n/locales/en-apps.ts";
import { en } from "@ui/i18n/locales/en.ts";
import { mcpAppRouteFromSearch } from "@ui/lib/mcp-app-route.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildMacGatewayLaunchUrl } from "@ui/pages/apps/gateway-launch.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { HubPageHeader } from "../../shared/settings-kit/hub-page-header";
import { SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { Button } from "../../shared/ui/button";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { UnavailablePage } from "../../shared/ui/unavailable-page";
import { LazyPart } from "../../shell/outlet/lazy-part";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { AppsGallery } from "./apps-gallery";

/** Not in ui/src, which opens the app. scripts/prepare/own-translations.ts has the languages. */
function registerMcpAppUnavailableEnglish(): void {
  Object.assign(en.appsPage, {
    mcpAppUnavailable:
      "This link opens an app of an MCP server in a chat. This version of the Control UI cannot do that yet.",
  });
}

registerEnglishCatalog(registerAppsEnglish);
registerEnglishCatalog(registerMcpAppUnavailableEnglish);

/**
 * The companion apps. With the link of an app that an MCP server provides, ui/src opens a chat with
 * that app here. This version cannot, and says so.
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
    UnavailablePage,
  ],
  template: `
    @if (linked()) {
      <app-unavailable-page
        [heading]="'tabs.apps' | t"
        [description]="'appsPage.mcpAppUnavailable' | t"
      >
        <a appButton data-app-route data-panel-action kind="tertiary" [href]="galleryHref">{{
          "tabs.apps" | t
        }}</a>
      </app-unavailable-page>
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
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppsPage {
  readonly routeId = input.required<string>();

  protected readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);
  private readonly route = inject(ROUTE_PAGE);

  protected readonly galleryHref = pathForRoute("apps", this.context.basePath);
  protected readonly linked = computed(
    () => mcpAppRouteFromSearch(this.route.location().search) !== null,
  );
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
    this.route.connect({
      status: computed(() => {
        this.route.location();
        return { kind: "ready" };
      }),
    });
  }
}

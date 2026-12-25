import { ChangeDetectionStrategy, Component, type Type } from "@angular/core";
import type { ControlUiEnvironment } from "@openclaw-src/gateway/control-ui-bootstrap-contract.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ConnectingSplash } from "../../app/shared/ui/loading-state";
import { AppTopbar } from "../../app/shell/sidebar/frame/app-topbar";
import {
  GatewayIdentityPlaceholder,
  GatewaySidebarSkeleton,
} from "../../app/shell/sidebar/frame/gateway-skeleton";
import { GatewayStatus } from "../../app/shell/sidebar/frame/gateway-status";
import { ShellChromeControls } from "../../app/shell/sidebar/frame/shell-chrome-controls";
import { SidebarCollapseToggle } from "../../app/shell/sidebar/frame/sidebar-collapse-toggle";
import { SidebarNavLink } from "../../app/shell/sidebar/frame/sidebar-nav-link";
import { SidebarViewBoundary } from "../../app/shell/sidebar/frame/sidebar-view-boundary";
import { SplashSidebar } from "../../app/shell/sidebar/frame/splash-sidebar";
import { GalleryState } from "../gallery-state";

const retry = () => undefined;
const never = () => new Promise<Type<unknown>>(() => undefined);

const STATUSES: readonly GatewayStatusProps[] = [
  { kind: "connected" },
  { kind: "connecting" },
  { kind: "reconnecting", queuedCount: 2 },
  { kind: "offline", lastError: "The Gateway did not answer in time.", onRetry: retry },
  { kind: "suspended" },
];

type Header = {
  label: string;
  open?: boolean;
  status?: GatewayStatusProps;
  floating?: boolean;
  locked?: boolean;
  back?: boolean;
  title?: string;
  environment?: ControlUiEnvironment;
};
const HEADERS: readonly Header[] = [
  { label: "Header of a narrow window" },
  { label: "With the drawer open", open: true },
  { label: "Without a connection", status: { kind: "offline", onRetry: retry } },
  {
    label: "Of another environment",
    environment: { label: "Staging", color: "amber" },
  },
  { label: "Over a page", floating: true, title: "Automations" },
  {
    label: "Over a page below another one, with a long title",
    floating: true,
    back: true,
    title: "Release notes for the version after the next one",
  },
  {
    label: "Over a page, reconnecting",
    floating: true,
    title: "Usage",
    status: { kind: "reconnecting", onRetry: retry },
  },
  { label: "During the first connection", floating: true, locked: true },
];

/** The parts around the sidebar and in it that need no gateway. mock/screens.mjs shows the rest. */
@Component({
  selector: "gallery-sidebar-frame",
  imports: [
    AppTopbar,
    ConnectingSplash,
    GalleryState,
    GatewayIdentityPlaceholder,
    GatewaySidebarSkeleton,
    GatewayStatus,
    ShellChromeControls,
    SidebarCollapseToggle,
    SidebarNavLink,
    SidebarViewBoundary,
    SplashSidebar,
  ],
  providers: [{ provide: APPLICATION_CONTEXT, useValue: { basePath: "" } }],
  template: `
    @for (header of headers; track header.label) {
      <gallery-state [label]="header.label">
        <div
          class="header shell--mobile-nav"
          [class.header--floating]="header.floating"
          [class.shell--floating-header]="header.floating"
        >
          <openclaw-app-topbar
            [navDrawerOpen]="header.open ?? false"
            [gatewayStatus]="header.status ?? null"
            [floating]="header.floating ?? false"
            [navigationLocked]="header.locked ?? false"
            [environment]="header.environment ?? null"
            [onBack]="header.back ? retry : undefined"
            [pageTitle]="header.title ?? ''"
          />
        </div>
      </gallery-state>
    }

    <gallery-state label="Connection, short and as a row">
      <div class="statuses">
        @for (status of statuses; track status.kind) {
          <app-gateway-status [status]="status" />
          <app-gateway-status row [status]="status" />
        }
      </div>
    </gallery-state>

    <gallery-state label="Beside a collapsed navigation">
      <div class="controls">
        <app-shell-chrome-controls
          basePath=""
          agentId="main"
          [controls]="{
            expand: true,
            environmentInitial: 'S',
            newSession: true,
            search: true,
            home: true,
          }"
        />
      </div>
      <div class="controls">
        <app-shell-chrome-controls
          basePath=""
          agentId="main"
          newSessionDisabledReason="You may only read here."
          [controls]="{
            expand: true,
            environmentInitial: undefined,
            newSession: true,
            search: true,
            home: false,
          }"
        />
      </div>
    </gallery-state>

    <gallery-state label="Links and the collapse button">
      <aside class="sidebar column">
        <a appSidebarNavLink href="#usage" label="Usage" icon="barChart"></a>
        <a appSidebarNavLink active href="#cron" label="Automations" icon="clock"></a>
        <a
          appSidebarNavLink
          href="#long"
          label="A page of a plugin with a name that does not fit"
          icon="puzzle"
        ></a>
        <openclaw-sidebar-collapse-toggle />
      </aside>
    </gallery-state>

    <gallery-state label="A list that loads, and one that failed">
      <aside class="sidebar column">
        <app-sidebar-view-boundary [load]="never" [inputs]="{}" />
      </aside>
      <aside class="sidebar column">
        <app-sidebar-view-boundary [load]="fails" [inputs]="{}" />
      </aside>
      <aside class="sidebar column">
        <app-sidebar-view-boundary [load]="stale" [inputs]="{}" />
      </aside>
    </gallery-state>

    <gallery-state label="The first connection">
      <aside class="sidebar column">
        <app-gateway-sidebar-skeleton />
        <app-gateway-identity-placeholder kind="agent" />
        <app-gateway-identity-placeholder kind="user" />
      </aside>
    </gallery-state>

    <gallery-state label="The picture of the sidebar in the splash">
      <div class="splash">
        <app-connecting-splash><app-splash-sidebar splashSidebar /></app-connecting-splash>
      </div>
    </gallery-state>
  `,
  styles: `
    .header {
      position: relative;
      overflow: hidden;
      border: 1px solid var(--border);
    }

    /* The stylesheet of the shell, which is not here, shows it in a narrow window. */
    .header ::ng-deep .topbar .topbar-nav-toggle {
      display: grid;
    }

    .header--floating {
      min-height: 120px;
    }

    .statuses {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 260px);
      gap: var(--space-3);
      align-items: center;
    }

    .controls {
      --rail-header-height: 48px;
      --shell-chrome-control-size: 32px;
      --shell-chrome-controls-gap: 4px;
      --shell-chrome-controls-left: 8px;
      position: relative;
      height: 56px;
      transform: translate(0);
    }

    .column {
      position: relative;
      display: block;
      width: 260px;
      max-width: 100%;
      padding: var(--space-2);
    }

    .splash {
      position: relative;
      height: 420px;
      overflow: hidden;
      transform: translate(0);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class GallerySidebarFrame {
  protected readonly headers = HEADERS;
  protected readonly statuses = STATUSES;
  protected readonly retry = retry;
  protected readonly never = never;
  protected readonly fails = () => Promise.reject(new Error("The code did not arrive."));
  protected readonly stale = () =>
    Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
}

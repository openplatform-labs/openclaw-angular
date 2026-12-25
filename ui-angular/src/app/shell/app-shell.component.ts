import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  EnvironmentInjector,
  inject,
  type Type,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../core/i18n/translate.pipe";
import { ShellAssistant } from "../docks/assistant/shell-assistant";
import { ShellBrowser } from "../docks/browser/shell-browser";
import { ShellDesktop } from "../docks/desktop/shell-desktop";
import { ShellLinkPreviews } from "../docks/link-reader/hovercard/shell-link-previews";
import { ShellLinkReader } from "../docks/link-reader/shell-link-reader";
import { ShellTerminal } from "../docks/terminal/shell-terminal";
import { LazyElementModal } from "../shared/dialogs/lazy-element-modal";
import { ToastHost } from "../shared/dialogs/toast-host";
import { PanelDivider } from "../shared/panel/resizable-divider";
import { PluginSurface } from "../shared/plugin-host/view/plugin-surface";
import { SessionProgressHovercardProvider } from "../shared/session-view/hovercard/session-progress-hovercard-provider";
import { InlineAlert } from "../shared/ui/inline-alert";
import type { LazyElementState } from "../shared/ui/lazy-view-error";
import { ConnectingSplash } from "../shared/ui/loading-state";
import { ShellPalette } from "./command-palette";
import { createFrameView } from "./frame/frame-view";
import { createPanelViews } from "./frame/panel-views";
import { ShellPartElement } from "./frame/shell-element.directive";
import { ShellFrame } from "./frame/shell-frame";
import { createShellPart } from "./frame/shell-part";
import { ShellPartView } from "./frame/shell-part-view.component";
import { createSidebarResize } from "./frame/sidebar-resize";
import { FirstConnection } from "./outlet/first-connection.component";
import { LazyPart } from "./outlet/lazy-part";
import { OutletStates } from "./outlet/outlet-states.component";
import { RouteOutlet } from "./outlet/route-outlet.component";
import { DevicePairingHost } from "./pairing/device-pairing-host.component";
import { opensChat } from "./root/splash";
import { LazySettingsFeedback, LazySettingsSidebar } from "./settings-sidebar";
import { AppTopbar } from "./sidebar/frame/app-topbar";
import { GatewayStatus } from "./sidebar/frame/gateway-status";
import { ContextNewSessionAction } from "./sidebar/frame/new-session-link";
import { ShellChromeControls } from "./sidebar/frame/shell-chrome-controls";
import { ShellFloatingNotices } from "./sidebar/frame/shell-floating-notices";
import { SidebarViewError } from "./sidebar/frame/sidebar-view-boundary";
import { SplashSidebar } from "./sidebar/frame/splash-sidebar";
import { SidebarSessionsRegistry } from "./sidebar/session-data/sidebar-sessions-registry";

/**
 * The shell around the pages: the header of a narrow window, the navigation, the notices about the
 * gateway, and the page area with its states. The code of the navigation loads after the first
 * drawing, so it must not become part of this file. All dialogs that a document without a shell
 * needs too are in app.ts.
 */
@Component({
  selector: "openclaw-app-shell",
  imports: [
    AppTopbar,
    ConnectingSplash,
    ContextNewSessionAction,
    DevicePairingHost,
    FirstConnection,
    GatewayStatus,
    InlineAlert,
    LazyElementModal,
    LazySettingsFeedback,
    LazySettingsSidebar,
    NgComponentOutlet,
    OutletStates,
    PanelDivider,
    PluginSurface,
    RouteOutlet,
    SessionProgressHovercardProvider,
    ShellAssistant,
    ShellBrowser,
    ShellChromeControls,
    ShellDesktop,
    ShellFloatingNotices,
    ShellLinkPreviews,
    ShellLinkReader,
    ShellPalette,
    ShellPartElement,
    ShellPartView,
    ShellTerminal,
    SidebarViewError,
    SplashSidebar,
    ToastHost,
    TranslatePipe,
  ],
  providers: [ShellFrame],
  templateUrl: "./sidebar/frame/app-shell.html",
  styleUrls: [
    "./sidebar/frame/styles/shell.css",
    "./sidebar/frame/styles/shell-nav.css",
    "./sidebar/frame/styles/shell-drawer.css",
    "./sidebar/frame/styles/shell-native.css",
  ],
  // The state classes of the shell also place what the pages and the navigation draw.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  protected readonly frame = inject(ShellFrame);
  protected readonly shown = createFrameView(this.frame);
  protected readonly panels = createPanelViews(this.frame);
  protected readonly resize = createSidebarResize(this.frame);
  protected readonly sessions = inject(SidebarSessionsRegistry);
  protected readonly shortcuts = createShellPart({
    frame: this.frame,
    component: "shortcuts",
    load: async () => (await import("./shortcuts/shell-shortcuts.component")).ShellShortcuts,
  });
  protected readonly approvals = createShellPart({
    frame: this.frame,
    component: "approvals",
    load: async () => (await import("./approvals/shell-approvals")).ShellApprovals,
  });
  protected readonly debugOverlay = createShellPart({
    frame: this.frame,
    component: "debug",
    load: async () =>
      (await import("../pages/debug/overlay/shell-debug-overlay")).ShellDebugOverlay,
  });
  protected readonly sidebar = new LazyPart<Type<unknown>>({
    load: async () => (await import("./sidebar/frame/app-sidebar")).AppSidebar,
  });
  /** Only in the desktop applications. */
  protected readonly titlebar = new LazyPart<Type<unknown>>({
    load: async () =>
      (await import("./sidebar/frame/macos-titlebar-controls")).MacosTitlebarControls,
  });
  protected readonly composer = opensChat();
  protected readonly recoverNotFoundRoute = () => this.frame.shellNavigation.recoverNotFoundRoute();
  protected readonly retrySidebar = () => void this.sidebar.retry();
  protected readonly dragFromTopInset = beginNativeWindowDragFromTopInset;
  protected readonly learnMore = { target: EXTERNAL_LINK_TARGET, rel: buildExternalLinkRel() };
  protected readonly settingsSidebar = computed(() => ({
    ...this.frame.view().settingsSidebarProps,
    footerStatus: this.shown.footerStatus(),
  }));
  /** The pages that manage plugins stay reachable, whatever a plugin draws. */
  protected readonly workspacePlugins = computed(() => this.frame.view().workspacePluginsEnabled);
  protected readonly titlebarShown = computed(() => this.shown.macosTitlebar() !== null);
  protected readonly titlebarFailure = computed((): LazyElementState | undefined => {
    const state = this.titlebar.state();
    return state.status === "error"
      ? { ...state, element: { label: "openclaw-macos-titlebar-controls" } }
      : undefined;
  });
  private readonly routeOutlet = viewChild(RouteOutlet);

  constructor() {
    effect((onCleanup) => {
      const outlet = this.routeOutlet();
      if (outlet) {
        onCleanup(untracked(() => this.frame.mountElement("routeOutlet", outlet.element)));
      }
    });
    effect(() => {
      if (this.shown.sidebarVisible()) {
        untracked(() => this.sidebar.open());
      }
    });
    effect(() => {
      if (this.titlebarShown()) {
        untracked(() => this.titlebar.open());
      }
    });
    const injector = inject(EnvironmentInjector);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => void showSessionTitlesInLinks(injector, destroyRef));
  }

  protected closeDrawer(): void {
    this.frame.closeNavDrawer({ restoreFocus: true });
  }
}

/** Links to sessions name them once this runs. Until then they show what they were written with. */
async function showSessionTitlesInLinks(injector: EnvironmentInjector, destroyRef: DestroyRef) {
  const { SessionLinkTitles } = await import("../shared/session-actions/links/session-link-titles");
  if (!destroyRef.destroyed) {
    injector.get(SessionLinkTitles);
  }
}

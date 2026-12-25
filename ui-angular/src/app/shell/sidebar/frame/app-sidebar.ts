import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { PluginSurface } from "../../../shared/plugin-host/view/plugin-surface";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { iconFor } from "../../../shared/ui/icons";
import type { ShellSidebarElement } from "../../frame/shell-elements";
import { ShellFrame } from "../../frame/shell-frame";
import type { IdentityMenuExtension } from "../menus/sidebar-identity-menu";
import { createSidebarMenus } from "../menus/sidebar-menus";
import { SidebarMenusView } from "../menus/sidebar-menus-view";
import { createSidebarSessions } from "../session-data/sidebar-sessions";
import { GatewaySidebarSkeleton } from "./gateway-skeleton";
import { GatewayStatus } from "./gateway-status";
import { SIDEBAR_HOST, SIDEBAR_INPUTS, type SidebarHost } from "./sidebar-context";
import { createSidebarNavigation } from "./sidebar-navigation";
import { SidebarPanelHeader } from "./sidebar-panel-header";
import { SidebarRail } from "./sidebar-rail";
import { SidebarViewBoundary } from "./sidebar-view-boundary";
import {
  loadAgentRoster,
  loadAutomations,
  loadCommunityInvite,
  loadCustomize,
  loadOnline,
  loadOpenClawId,
  loadPluginSection,
  loadPortals,
  loadSessionList,
  loadSessionToolbar,
  type SidebarSlot,
} from "./slots";

const SECTIONS: Readonly<Partial<Record<string, SidebarSlot>>> = {
  automations: loadAutomations,
  portals: loadPortals,
  customize: loadCustomize,
  online: loadOnline,
  plugin: loadPluginSection,
};

/**
 * The navigation of the application: a rail with the pages, and beside it the sessions, the
 * section of the open page, or the sidebar that the page brings along. It takes its inputs from
 * the frame of the shell, and reports itself there.
 */
@Component({
  selector: "openclaw-app-sidebar",
  imports: [
    GatewaySidebarSkeleton,
    GatewayStatus,
    IconDirective,
    NgComponentOutlet,
    PanelRefreshStatus,
    PluginSurface,
    SidebarMenusView,
    SidebarPanelHeader,
    SidebarRail,
    SidebarViewBoundary,
    Tooltip,
  ],
  templateUrl: "./app-sidebar.html",
  styleUrls: ["./styles/app-sidebar.css", "./styles/sidebar-mobile.css"],
  encapsulation: ViewEncapsulation.None,
  providers: [
    { provide: SIDEBAR_HOST, useFactory: () => inject(forwardRef(() => AppSidebar)).host },
  ],
  host: { "[style.display]": "'contents'", "[class.sidebar-r]": "settled()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppSidebar {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly frame = inject(ShellFrame, { optional: true });
  private readonly context = inject(APPLICATION_CONTEXT);
  readonly host = this.createHost();

  protected readonly loadCommunityInvite = loadCommunityInvite;
  protected readonly loadSessionToolbar = loadSessionToolbar;
  protected readonly inputs = { host: this.host };
  protected readonly inviteInputs = {
    host: this.host,
    dismissed: () =>
      this.host.owner.navigationViewElements.get(this.host.owner.navigationView)?.focus(),
  };
  protected readonly loadOpenClawId = loadOpenClawId;
  /** What the OpenClaw ID adds to the identity menu while that is open. */
  protected readonly identityExtension = signal<IdentityMenuExtension | undefined>(undefined);
  protected readonly openClawIdInputs = { host: this.host, extension: this.identityExtension };
  protected readonly branchIcon = iconFor("gitBranch");
  protected readonly dragWindow = beginNativeWindowDragFromTopInset;

  /** Rows move into place only after the first two frames. */
  protected readonly settled = signal(false);
  protected readonly pending = this.host.select((owner) => owner.connectionPending);
  protected readonly status = this.host.select((owner) => owner.gatewayStatus ?? null);
  protected readonly branch = this.host.select((owner) => owner.devGitBranch);
  protected readonly section = this.host.select((owner) => SECTIONS[owner.navigationView] ?? null);
  protected readonly loadSessions = this.host.select((owner) =>
    owner.sidebarAgentsMode === "roster" ? loadAgentRoster : loadSessionList,
  );
  /** For a plugin that draws the list. */
  protected readonly sessionList = this.host.select((owner) => ({
    sessionKey: owner.sessionKey,
    agentId: owner.getSessionNavigationState().selectedAgentId,
    sessions: owner.sessionDataContext?.sessions.state.result?.sessions ?? [],
  }));
  protected readonly listPresented = this.host.select((owner) => owner.navigationVisible);
  protected readonly catalogStatus = this.host.select((owner) =>
    owner.sessionsStatusFilter === "archived"
      ? null
      : { ...owner.sessionData.sessionCatalogRefreshStatus },
  );
  /** The list waits until it is known who the owner filter means. */
  protected readonly filterPending = this.host.select((owner) => owner.sessionOwnerFilterPending);
  private readonly branding = subscribableSignal(
    () => this.context.theme,
    (theme) => theme.branding,
  );
  private readonly config = subscribableSignal(
    () => this.context.config,
    (config) => config.current,
  );
  protected readonly openClawId = computed(() => Boolean(this.config()?.openclawIdEnabled));
  private readonly inviteAllowed = this.host.select((owner) => owner.communityInviteAllowed);
  protected readonly invites = computed(() =>
    Boolean(
      this.branding()?.communityLinks && this.config()?.communityInvite && this.inviteAllowed(),
    ),
  );

  private readonly scroller = viewChild<ElementRef<HTMLElement>>("scroller");
  private readonly sessions = viewChild<ElementRef<HTMLElement>>("sessions");

  constructor() {
    const { host, element, frame } = this;
    const destroyRef = inject(DestroyRef);
    inject(SessionDialogs);
    const { scroll } = host;
    afterRenderEffect((onCleanup) => {
      const scroller = this.scroller()?.nativeElement;
      if (scroller) {
        onCleanup(scroll.connectScroller(scroller));
      }
    });
    afterRenderEffect((onCleanup) => {
      const content = this.sessions()?.nativeElement;
      if (content) {
        onCleanup(scroll.connectContent(content));
      }
    });
    afterRenderEffect(() => {
      if (this.filterPending() && !host.snapshot().pending) {
        finishBootFrame("sidebar");
      }
    });
    afterNextRender(() => {
      let request = requestAnimationFrame(() => {
        request = requestAnimationFrame(() => this.settled.set(true));
      });
      destroyRef.onDestroy(() => cancelAnimationFrame(request));
      const sidebar: ShellSidebarElement = Object.assign(element, {
        dismissTransientMenus: () => host.owner.dismissTransientMenus(),
        activeNavigationViewElement: () => host.owner.activeNavigationViewElement(),
      });
      const unmount = frame?.mountSidebar(sidebar);
      if (unmount) {
        destroyRef.onDestroy(unmount);
      }
    });
  }

  /** The menu of the browser only where text can be edited. */
  protected keepAppMenus(event: MouseEvent): void {
    if (
      !(event.target instanceof Element) ||
      !event.target.closest("input, textarea, [contenteditable]")
    ) {
      event.preventDefault();
    }
  }

  private createHost(): SidebarHost {
    const inputs = inject(SIDEBAR_INPUTS, { optional: true }) ?? this.frame?.sidebarInputs;
    if (!inputs) {
      throw new Error("The sidebar needs a ShellFrame or SIDEBAR_INPUTS.");
    }
    const menus = createSidebarMenus();
    const sidebar = createSidebarSessions({ host: this.element, inputs, menus });
    menus.bind(sidebar.owner);
    return { ...sidebar, menus, groupMenu: menus, navigation: createSidebarNavigation(sidebar) };
  }
}

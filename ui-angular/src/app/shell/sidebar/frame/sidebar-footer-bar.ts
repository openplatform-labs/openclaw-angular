import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { isHomePanelAvailable } from "@ui/app/panel-availability.ts";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { HOME_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { formatSidebarBuildSubtitle } from "@ui/components/sidebar-build-chip-format.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { SessionGlyph } from "../../../shared/session-view/session-glyph";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";
import { SidebarAttention } from "../../attention/sidebar-attention";
import { gatewayStatusLabel } from "../../frame/connection-view";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { GatewayIdentityPlaceholder } from "./gateway-skeleton";
import { GatewayStatus } from "./gateway-status";
import { SidebarNewSessionAction } from "./new-session-link";
import { SIDEBAR_HOST } from "./sidebar-context";

type FlagRequest = {
  readonly kind: string | null;
  readonly transition: boolean;
  readonly hover: boolean;
  readonly focus: boolean;
};

/** The end of the rail: search, new session, Home, what needs attention, and the user. */
@Component({
  selector: "app-sidebar-footer-bar",
  imports: [
    GatewayIdentityPlaceholder,
    GatewayStatus,
    HoverMarquee,
    IconDirective,
    SessionGlyph,
    ShortcutHint,
    SidebarAttention,
    SidebarNewSessionAction,
    Tooltip,
    TranslatePipe,
    ViewerAvatar,
  ],
  templateUrl: "./sidebar-footer-bar.html",
  styleUrl: "./styles/footer-bar.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFooterBar {
  protected readonly host = inject(SIDEBAR_HOST);
  protected readonly icons = { search: iconFor("search"), home: iconFor("home") };
  protected readonly combos = KEYBOARD_SHORTCUT_COMBOS;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = subscribableSignal(
    () => this.context.gateway,
    (gateway) => gateway.snapshot,
  );
  private readonly dockOpen = subscribableSignal(
    () => this.context.assistantDock,
    (dock) => dock.homeOpen,
    { equal: Object.is },
  );

  protected readonly paletteReady = this.host.select((owner) => Boolean(owner.onOpenPalette));
  /** Once shown it stays, so that hiding the sidebar moves nothing. */
  protected readonly newSession = linkedSignal<{ rail: boolean; visible: boolean }, boolean>({
    source: this.host.select((owner) => ({
      rail: owner.newSessionInRail,
      visible: owner.navigationVisible,
    })),
    computation: ({ rail, visible }, previous) => rail && (visible || previous?.value === true),
  }).asReadonly();

  protected readonly home = this.host.select(
    (owner) => {
      const session = owner.visibleHomeSession(owner.expandedAgentId());
      const running = Boolean(
        session &&
        (((session.isRunVisuallyActive ?? session.hasActiveRun) && session.status !== "queued") ||
          session.hasRunningDescendant),
      );
      return {
        available: isHomePanelAvailable(owner.sessionDataContext.gateway),
        page:
          owner.activeRouteId === "chat" &&
          areUiSessionKeysEquivalent(
            owner.getRouteSessionKey(),
            owner.selectedAgentMainSessionKey(),
          ),
        running,
        unread: Boolean(session?.unread) && !running,
      };
    },
    (a, b) =>
      a.available === b.available &&
      a.page === b.page &&
      a.running === b.running &&
      a.unread === b.unread,
  );
  protected readonly homeOpen = computed(() => this.dockOpen() === true);

  protected readonly attention = this.host.select((owner) => ({
    cachedCount: owner.sidebarSnapshot?.issuesCount,
    activeRouteId: owner.activeRouteId,
    navigate: owner.onNavigate,
    watchUpdateProgress: owner.watchUpdateProgress,
  }));

  private readonly connection = this.host.select(readConnection);
  protected readonly pending = this.host.select((owner) => owner.connectionPending);
  private readonly user = this.host.select(
    (owner) =>
      gatewayPresentationScope(owner.sessionDataContext.gateway).displayUser ??
      owner.sidebarSnapshot?.footer,
  );
  protected readonly name = computed(() => {
    // Naming the owner changes with the gateway, which the sidebar need not publish.
    this.gateway();
    const user = this.user();
    return user?.name ?? user?.email ?? t("nav.owner");
  });
  protected readonly avatar = computed(() => ({
    id: "owner",
    ...this.user(),
    name: this.name(),
    watchedSessions: [],
  }));
  protected readonly nativeGateway = this.host.select(
    ({ nativeGatewaySnapshot: native }) =>
      native?.gateways.find((gateway) => gateway.id === native.currentId) ?? null,
  );
  protected readonly status = computed(() => {
    const { status, connectionStatus, connected, recovery } = this.connection();
    if (status?.kind && (!connected || recovery)) {
      return gatewayStatusLabel(status.kind, status.queuedCount);
    }
    return connectionStatus ? t(`connection.${connectionStatus}`) : null;
  });
  protected readonly dot = computed(
    () => this.connection().connectionStatus ?? (this.connection().online ? "connected" : null),
  );
  protected readonly gatewayStatus = computed(() => this.connection().status);
  protected readonly label = computed(() => {
    const menu = t("profilePage.identity.menuButtonLabel", { name: this.name() });
    const detail = this.status() ?? this.idleDetail();
    return detail ? `${menu}: ${detail}` : menu;
  });
  protected readonly identityTitle = computed(() =>
    this.flagOpen() || this.connection().connected ? null : this.status(),
  );

  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  protected readonly flagOpen = signal(false);
  protected readonly flagShown = computed(() => this.connection().flagKind !== null);
  private readonly anchor = viewChild.required<ElementRef<HTMLElement>>("anchor");
  private readonly flag = viewChild<ElementRef<HTMLElement>>("flag");

  constructor() {
    let previous: FlagRequest | undefined;
    effect(() => {
      const { connected, flagKind, flagVisible } = this.connection();
      const request: FlagRequest = {
        kind: flagKind,
        transition: flagVisible,
        hover: !connected && this.hovered(),
        focus: !connected && this.focused(),
      };
      const flag = this.flag()?.nativeElement;
      if (request.kind && !flag) {
        // The flag renders after this, and runs the effect again.
        return;
      }
      const before = previous;
      previous = request;
      if (!flag || !request.kind || !(request.transition || request.hover || request.focus)) {
        this.flagOpen.set(false);
        return;
      }
      // It opens for something new. The end of one reason does not open it again.
      const isNew =
        !before ||
        request.kind !== before.kind ||
        (request.transition && !before.transition) ||
        (request.hover && !before.hover) ||
        (request.focus && !before.focus);
      if (isNew) {
        this.flagOpen.set(!this.flagCoversControls(flag));
      }
    });
  }

  protected toggleHome(event: MouseEvent): void {
    const { owner } = this.host;
    window.dispatchEvent(new CustomEvent(HOME_PANEL_TOGGLE_EVENT));
    if (!isMobileNavLayout() && !owner.navigationCollapsed && shouldHandleNavigationClick(event)) {
      owner.onToggleSidebar?.();
    }
  }

  protected focusLeaves({ currentTarget, relatedTarget }: FocusEvent): void {
    this.focused.set(
      currentTarget instanceof Node &&
        relatedTarget instanceof Node &&
        currentTarget.contains(relatedTarget),
    );
  }

  private idleDetail(): string | null {
    const gateway = this.nativeGateway();
    const detail = gateway
      ? [gateway.name, gateway.isPrimary ? t("nav.gateway.primaryTag") : null]
          .filter(Boolean)
          .join(", ")
      : formatSidebarBuildSubtitle(CONTROL_UI_BUILD_INFO);
    return this.connection().connected
      ? [detail, gatewayStatusLabel("connected")].filter(Boolean).join(", ")
      : detail;
  }

  private flagCoversControls(flag: HTMLElement): boolean {
    const anchor = this.anchor().nativeElement.getBoundingClientRect();
    const { width, height } = flag.getBoundingClientRect();
    return (
      this.host.owner.footerControlsOverlap?.({
        left: anchor.right,
        right: anchor.right + width,
        top: anchor.bottom - height,
        bottom: anchor.bottom,
      }) ?? false
    );
  }
}

function readConnection(owner: SidebarOwner) {
  const status = owner.gatewayStatus ?? null;
  return {
    status,
    connected: status?.kind === "connected",
    /** Without the state of the status, for the dot. */
    online: owner.connected,
    connectionStatus: owner.connectionStatus ?? null,
    recovery: owner.connectionRecovery,
    flagKind: owner.connectionFlagAllowed ? (status?.kind ?? null) : null,
    flagVisible: owner.connectionFlagVisible,
  };
}

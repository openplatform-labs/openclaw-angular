import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  DEFAULT_SETTINGS_ROUTE,
  titleForRoute,
  type NavigationRouteId,
} from "@ui/app-navigation.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { nativeGatewaysCapability } from "@ui/app/native-gateways.runtime.ts";
import { currentThemeBranding, subscribeThemeBranding } from "@ui/app/theme-branding.ts";
import type { ThemeMode } from "@ui/app/theme.ts";
import { canRetryGatewayStatus } from "@ui/components/gateway-status.ts";
import { isUpdateAttentionForced } from "@ui/components/sidebar-attention-dismissals.ts";
import { isReleaseUpdateAvailable } from "@ui/components/sidebar-attention-update.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { requestDebugOverlayToggle } from "@ui/pages/debug/debug-overlay-contract.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { BuildLabel } from "../../../shared/cards/build-label";
import type { MenuEntry, MenuItem, MenuItemContext } from "../../../shared/floating/menu";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { Kbd } from "../../../shared/ui/kbd";
import type { SidebarHost } from "../frame/sidebar-context";
import { ownerReader } from "../views/sidebar-view-host";
import {
  gatewayOf,
  gatewaysMenu,
  GATEWAY,
  HELP_LINK,
  helpMenu,
  runGatewayChoice,
} from "./identity-menu-items";
import { animateMenuContent } from "./menu-content-motion";
import { SidebarDropdown, sidebarMenuAction } from "./sidebar-dropdown";
import { menusController, type IdentityMenuPosition } from "./sidebar-menus";
import { THEME_MODE_ITEM, ThemeModeToggle } from "./theme-mode-toggle";

registerEnglishCatalog(registerUpdateActionsEnglish);

const PROFILE = "command:profile";
const PAGES: Readonly<Record<string, NavigationRouteId>> = {
  "command:about": "about",
  "command:apps": "apps",
  "command:settings": DEFAULT_SETTINGS_ROUTE,
  "command:updates": "updates",
  "command:usage": "usage",
};

/** What an account outside the Gateway adds to the menu. */
export type IdentityMenuExtension = {
  /** Shown instead of the profile on this Gateway. */
  readonly identity: { readonly name: string; readonly detail: string | null } | null;
  readonly entries: readonly MenuEntry[];
  readonly signOut: readonly MenuEntry[];
  /** Returns whether the choice was its own. */
  onSelect(id: string): boolean;
};

/** Who is signed in, the settings, the updates and the help, at the lower end of the sidebar. */
@Component({
  selector: "app-sidebar-identity-menu",
  imports: [BuildLabel, Kbd, SidebarDropdown, ThemeModeToggle, TranslatePipe, ViewerAvatar],
  template: `
    <app-sidebar-dropdown
      panelClass="sidebar-identity-menu"
      [label]="'profilePage.identity.menuLabel' | t"
      [position]="position()"
      [anchor]="menus().trigger('identity')"
      [items]="items"
      (itemSelect)="choose($event)"
      (shown)="open.set(true)"
      (closed)="menus().closePositionedMenu('identity')"
    />

    <ng-template #avatar>
      <span class="sidebar-identity-menu__avatar">
        @if (extension()?.identity) {
          <span class="sidebar-openclaw-id__initial">{{ initial() }}</span>
        } @else {
          <openclaw-viewer-avatar variant="footer" decorative [user]="avatarUser()" />
        }
      </span>
    </ng-template>
    <ng-template #profile>
      <span class="sidebar-identity-menu__identity">
        <span class="sidebar-identity-menu__name" [attr.title]="profileName()">{{
          profileName()
        }}</span>
        @if (profileDetail(); as detail) {
          <span class="sidebar-identity-menu__email" [attr.title]="detail">{{ detail }}</span>
        }
      </span>
    </ng-template>
    <ng-template #health let-item>
      <span
        class="sidebar-gateway-health"
        role="img"
        [attr.data-health]="gateway(item.id)?.health"
        [attr.aria-label]="healthLabel(item.id)"
      ></span>
    </ng-template>
    <ng-template #primary>
      <span class="sidebar-gateway-primary">{{ "nav.gateway.primaryTag" | t }}</span>
    </ng-template>
    <ng-template #space>
      <div class="sidebar-identity-menu__space" aria-hidden="true"></div>
    </ng-template>
    <ng-template #settingsKeys>
      <kbd aria-hidden="true" [appKbd]="shortcuts.appearanceSettings"></kbd>
    </ng-template>
    <ng-template #debugKeys>
      <kbd aria-hidden="true" [appKbd]="shortcuts.debugOverlay"></kbd>
    </ng-template>
    <ng-template #updateBadge>
      <span class="sidebar-identity-menu__update-badge" aria-hidden="true">{{
        "updates.sidebar.availableBadge" | t
      }}</span>
    </ng-template>
    <ng-template #footer>
      <div class="sidebar-identity-menu__footer" role="none">
        <app-build-label
          variant="identity"
          [basePath]="view().basePath"
          [gatewayVersion]="view().gatewayVersion"
        />
        <openclaw-theme-mode-toggle
          [mode]="view().themeMode"
          (modeChange)="setMode($event.mode, $event.element)"
        />
      </div>
    </ng-template>
  `,
  styleUrl: "./styles/identity-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarIdentityMenu {
  readonly host = input.required<SidebarHost>();
  readonly position = input.required<IdentityMenuPosition>();
  readonly extension = input<IdentityMenuExtension>();

  protected readonly menus = computed(() => menusController(this.host()));
  protected readonly shortcuts = KEYBOARD_SHORTCUT_COMBOS;
  protected readonly open = signal(false);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly dropdown = viewChild.required(SidebarDropdown);
  private readonly avatar = viewChild.required<TemplateRef<MenuItemContext>>("avatar");
  private readonly profile = viewChild.required<TemplateRef<MenuItemContext>>("profile");
  private readonly health = viewChild.required<TemplateRef<MenuItemContext>>("health");
  private readonly primary = viewChild.required<TemplateRef<MenuItemContext>>("primary");
  private readonly space = viewChild.required<TemplateRef<unknown>>("space");
  private readonly settingsKeys = viewChild.required<TemplateRef<MenuItemContext>>("settingsKeys");
  private readonly debugKeys = viewChild.required<TemplateRef<MenuItemContext>>("debugKeys");
  private readonly updateBadge = viewChild.required<TemplateRef<MenuItemContext>>("updateBadge");
  private readonly footer = viewChild.required<TemplateRef<unknown>>("footer");

  private readonly read = ownerReader(this.host, () => undefined);
  protected readonly view = this.read((owner) => ({
    basePath: owner.basePath,
    gatewayVersion: owner.gatewayVersion,
    themeMode: owner.themeMode,
    canRetry: canRetryGatewayStatus(owner.connectionStatus),
    gateways: owner.nativeGatewaySnapshot,
  }));
  private readonly user = subscribableSignal(
    () => this.context.gateway,
    (gateway) => gatewayPresentationScope(gateway).displayUser,
  );
  private readonly branding = subscribableSignal(
    () => ({ subscribe: subscribeThemeBranding }),
    () => currentThemeBranding(),
  );
  private readonly updateAvailable = subscribableSignal(
    () => this.context.overlays,
    ({ snapshot }) =>
      isReleaseUpdateAvailable(snapshot.updateAvailable, snapshot.updateSchedule) &&
      !snapshot.updateRunning &&
      !snapshot.updateReconciliationPending &&
      snapshot.updateSchedule?.campaign?.state !== "applying" &&
      !isUpdateAttentionForced(snapshot.updateStatusBanner?.tone),
  );

  protected readonly profileName = computed(() => {
    const user = this.user();
    return this.extension()?.identity?.name ?? user?.name ?? user?.email ?? t("nav.owner");
  });
  protected readonly profileDetail = computed(() => {
    const own = this.extension()?.identity?.detail;
    const email = this.user()?.email;
    return own ?? (email && email !== this.profileName() ? email : null);
  });
  protected readonly initial = computed(() => this.profileName().slice(0, 1).toUpperCase());
  protected readonly avatarUser = computed(() => ({
    id: "owner",
    ...this.user(),
    name: this.profileName(),
    watchedSessions: [],
  }));

  protected readonly items = computed((): MenuEntry[] => {
    const extension = this.extension();
    const { gateways, canRetry } = this.view();
    const update = this.updateAvailable();
    const space = (id: string): MenuEntry => ({ kind: "content", id, content: this.space() });
    const updates = titleForRoute("updates", t);
    return [
      {
        id: PROFILE,
        label: this.profileName(),
        class: "sidebar-identity-menu__header",
        icon: this.avatar(),
        content: this.profile(),
      },
      ...(extension?.entries ?? []),
      ...(nativeGatewaysCapability()
        ? [
            { kind: "heading", id: "gateway-title", label: t("nav.gateway.sectionLabel") } as const,
            gatewaysMenu(gateways, { health: this.health(), details: this.primary() }),
            space("gateway-separator"),
          ]
        : []),
      ...(document.documentElement.classList.contains("openclaw-native-macos")
        ? []
        : [sidebarMenuAction("command:apps", t("agentChip.getApps"), "layoutGrid")]),
      space("app-separator"),
      sidebarMenuAction("command:settings", t("nav.settings"), "settings", {
        details: this.settingsKeys(),
      }),
      sidebarMenuAction(
        "command:updates",
        update ? `${updates}. ${t("updates.sidebar.availableTitle")}` : updates,
        "download",
        update ? { content: updates, details: this.updateBadge() } : {},
      ),
      sidebarMenuAction("command:usage", titleForRoute("usage", t), "coins"),
      sidebarMenuAction("command:debug-overlay", t("debug.overlay.title"), "activity", {
        details: this.debugKeys(),
      }),
      ...(this.branding()?.communityLinks ? [helpMenu()] : []),
      ...(canRetry
        ? [
            space("retry-separator"),
            sidebarMenuAction("command:retry-connect", t("connection.retryNow"), undefined, {
              class: "sidebar-identity-menu__retry",
            }),
          ]
        : []),
      ...(extension?.signOut.length ? [space("sign-out-separator"), ...extension.signOut] : []),
      { kind: "separator", id: "footer-separator" },
      { kind: "content", id: "footer", content: this.footer() },
    ];
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const surface = () => this.dropdown().menu().overlay.surface;
    afterNextRender(() => {
      const panel = surface();
      panel.style.setProperty("--sidebar-identity-menu-min-width", `${this.position().width}px`);
      // Before the row, which would switch this window to the Gateway.
      const openWindow = (event: MouseEvent) => this.openGatewayWindow(event);
      for (const type of ["click", "contextmenu"] as const) {
        panel.addEventListener(type, openWindow, { capture: true });
        destroyRef.onDestroy(() => panel.removeEventListener(type, openWindow, { capture: true }));
      }
    });
    animateMenuContent({
      changed: () => this.extension()?.entries,
      surface: () => (this.open() ? surface() : undefined),
      rows: () => this.extensionRows(),
    });
  }

  protected gateway(itemId: string) {
    return gatewayOf(this.view().gateways, itemId);
  }

  protected healthLabel(itemId: string): string {
    switch (this.gateway(itemId)?.health) {
      case "ok":
        return t("nav.gateway.connected");
      case "error":
        return t("nav.gateway.unreachable");
      default:
        return t("nav.gateway.unknown");
    }
  }

  protected setMode(mode: ThemeMode, element: HTMLElement): void {
    this.context.theme.setMode(mode, element);
  }

  protected choose(event: CustomEvent<MenuItem>): void {
    const { id } = event.detail;
    // The browser follows the links of the help.
    if (id === THEME_MODE_ITEM || id.startsWith(HELP_LINK) || this.extension()?.onSelect(id)) {
      return;
    }
    event.preventDefault();
    this.menus().closePositionedMenu("identity");
    if (runGatewayChoice(id, nativeGatewaysCapability())) {
      return;
    }
    const { owner } = this.host();
    const page = PAGES[id];
    if (page) {
      owner.onNavigate?.(page);
    } else if (id === PROFILE) {
      owner.onNavigate?.("profile", { hash: "#settings-profile-identity" });
    } else if (id === "command:debug-overlay") {
      requestDebugOverlayToggle();
    } else if (id === "command:retry-connect") {
      owner.onRetryConnect?.();
    }
  }

  /** A Gateway chosen with the key for a new tab opens in a window of its own. */
  private openGatewayWindow(event: MouseEvent): void {
    const row = event.target instanceof Element ? event.target.closest("[data-value]") : null;
    const id = row?.getAttribute("data-value");
    const openWindow = nativeGatewaysCapability()?.openWindow;
    if (!id?.startsWith(GATEWAY) || !openWindow || !(event.metaKey || event.ctrlKey)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openWindow(decodeURIComponent(id.slice(GATEWAY.length)));
    this.menus().closePositionedMenu("identity");
  }

  private extensionRows(): Element[] {
    const rows: Element[] = [];
    let row = this.dropdown().menu().itemElement(PROFILE)?.nextElementSibling;
    const count = this.extension()?.entries.length ?? 0;
    for (let index = 0; row && index < count; index += 1) {
      rows.push(row);
      row = row.nextElementSibling;
    }
    return rows;
  }
}

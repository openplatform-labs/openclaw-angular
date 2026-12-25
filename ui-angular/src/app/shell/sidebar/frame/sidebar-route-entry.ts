import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import {
  navigationIconForRoute,
  titleForRoute,
  type NavigationRouteId,
} from "@ui/app-navigation.ts";
import { isSessionRouteId, pathForRoute } from "@ui/app-route-paths.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { isSidebarRouteActive } from "../session-data/substitutes/nav-menus";
import { SIDEBAR_HOST } from "./sidebar-context";
import { SidebarNavLink } from "./sidebar-nav-link";

/** These routes open their section of the sidebar at the page that was last open in it. */
const SECTION_ROUTES: ReadonlySet<NavigationRouteId> = new Set([
  "cron",
  "plugins",
  "systems",
  "workboard",
]);

/** The link to a page of the application, or nothing while the page is not available. */
@Component({
  selector: "app-sidebar-route-entry",
  imports: [SidebarNavLink],
  template: `
    @if (view().enabled) {
      <a
        appSidebarNavLink
        [href]="view().href"
        [label]="title()"
        [icon]="icon()"
        [active]="view().active"
        [indicator]="indicator()"
        (navigate)="open()"
      ></a>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRouteEntry {
  readonly route = input.required<NavigationRouteId>();
  /** On the rail the automations also say that one has failed. */
  readonly rail = input(false, { transform: booleanAttribute });

  private readonly host = inject(SIDEBAR_HOST);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly failed = subscribableSignal(
    () => this.context.sidebarAttention,
    (attention) => attention.hasFailedAutomation,
    { equal: Object.is },
  );
  private readonly publication = this.host.select(() => ({}));

  protected readonly icon = computed(() => navigationIconForRoute(this.route()));
  protected readonly title = computed(() => titleForRoute(this.route(), t));
  protected readonly indicator = computed(() =>
    this.rail() && this.route() === "cron" && this.failed()
      ? t("nav.automationFailure")
      : undefined,
  );
  protected readonly view = computed(
    () => {
      this.publication();
      const { owner } = this.host;
      const route = this.route();
      return {
        enabled: owner.enabledRouteIds?.includes(route) ?? true,
        active: isSidebarRouteActive(owner.activeRouteId, route),
        href: sessionTarget(owner, route)?.href ?? pathForRoute(route, owner.basePath),
      };
    },
    {
      equal: (a, b) => a.enabled === b.enabled && a.active === b.active && a.href === b.href,
    },
  );

  protected open(): void {
    const route = this.route();
    const { owner } = this.host;
    if (SECTION_ROUTES.has(route)) {
      owner.onNavigate?.(route, undefined, "sidebar-section");
    } else {
      owner.onNavigate?.(route, sessionTarget(owner, route)?.options);
    }
  }
}

/** A page that shows a session keeps the one that is open. */
function sessionTarget(owner: SidebarOwner, route: NavigationRouteId) {
  if (!isSessionRouteId(route)) {
    return null;
  }
  const sessionKey = owner.getRouteSessionKey();
  return sessionKey
    ? sessionNavigationTarget({ context: owner.sessionDataContext, face: route, sessionKey })
    : null;
}

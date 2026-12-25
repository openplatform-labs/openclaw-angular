import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { titleForRoute } from "@ui/app-navigation.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerPortalsEnglish } from "@ui/i18n/locales/en-portals.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import {
  findClosedPermanentPortal,
  permanentPortalKey,
  portalPinKey,
} from "@ui/lib/portals/portal-directory.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { portalsRouteSearch } from "@ui/pages/portals/portals-route-search.ts";
import { PortalsSidebarSource } from "../../../pages/portals/state/portals-sidebar-source.service";
import {
  ownerReader,
  type SidebarNavigationOwner,
  type SidebarViewHost,
} from "./sidebar-view-host";

registerEnglishCatalog(registerPortalsEnglish);

type PortalRow = {
  readonly id: string;
  readonly title: string;
  readonly byline: string;
  readonly current: boolean;
  readonly search: string;
};

/** The portals of the open Portals page: those that are open, then the permanent closed ones. */
@Component({
  selector: "app-sidebar-portals",
  template: `
    <nav class="sidebar-portals" [attr.aria-label]="title()">
      @for (row of rows(); track row.id) {
        <a
          class="nav-item sidebar-portals__row"
          [class.nav-item--active]="row.current"
          [attr.href]="path() + row.search"
          [attr.aria-current]="row.current ? 'page' : null"
          (click)="open($event, row.search)"
        >
          <span class="sidebar-portals__copy sidebar-row-copy">
            <span class="sidebar-portals__name text-ellipsis">{{ row.title }}</span>
            <span class="sidebar-portals__byline sidebar-row-byline text-ellipsis">{{
              row.byline
            }}</span>
          </span>
        </a>
      }
    </nav>
  `,
  styleUrls: ["../frame/styles/nav-item.css", "./styles/row-copy.css", "./styles/portals.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPortals {
  readonly host = input.required<SidebarViewHost<SidebarNavigationOwner>>();

  private readonly model = inject(PortalsSidebarSource).model;
  private readonly read = ownerReader(this.host, () => undefined);

  protected readonly title = computed(() => titleForRoute("portals", t));
  protected readonly path = this.read(({ basePath }) => pathForRoute("portals", basePath));
  protected readonly rows = computed((): PortalRow[] => {
    const model = this.model();
    if (!model) {
      return [];
    }
    const selected = model.selectedPortalId();
    const closed = model.closedPermanent();
    const requested = model.presentation().routePortalId;
    // The page then shows a closed portal, and the first one when its address names none.
    const shown = selected
      ? undefined
      : requested
        ? findClosedPermanentPortal(closed, requested)
        : closed[0];
    return [
      ...model.portals().map((portal) => ({
        id: portal.id,
        title: portal.title,
        byline: byline(portal.port, portal.permanent && t("portalsPage.permanentLabel")),
        current: selected === portal.id,
        search: searchOf(portalPinKey(portal)),
      })),
      ...closed.map((portal) => ({
        id: `closed:${portal.name}`,
        title: portal.title,
        byline: byline(portal.port, t("portalsPage.closedLabel")),
        current: shown?.name === portal.name,
        search: searchOf(permanentPortalKey(portal.name)),
      })),
    ];
  });

  protected open(event: MouseEvent, search: string): void {
    handleNavigationClick(event, () => this.host().owner.onNavigate?.("portals", { search }));
  }
}

const searchOf = (portalId: string) => portalsRouteSearch({ portalId, expanded: false });

const byline = (port: number, status: string | undefined) =>
  [t("portalsPage.portLabel", { port: String(port) }), status].filter(Boolean).join(" · ");

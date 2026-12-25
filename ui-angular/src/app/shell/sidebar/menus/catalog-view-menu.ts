import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { setStoredSessionCatalogHidden } from "@ui/components/app-sidebar-session-types.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { CatalogProjectGrouping } from "@ui/lib/sessions/catalog-project-grouping.ts";
import { SETTINGS_ROUTE_TARGETS } from "@ui/pages/config/route-data.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ToastService } from "../../../core/toasts/toast.service";
import type { MenuEntry, MenuItem } from "../../../shared/floating/menu";
import { iconFor } from "../../../shared/ui/icons";
import type { SidebarHost } from "../frame/sidebar-context";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import {
  SidebarMenuRadioItem,
  SidebarOwnerFilter,
  SidebarOwnerOptions,
} from "../sessions/sidebar-owner-filter";
import { ownerReader } from "../views/sidebar-view-host";
import { SidebarDropdown } from "./sidebar-dropdown";
import {
  menusController,
  type CatalogViewMenuPosition,
  type SidebarFilterMenuView,
} from "./sidebar-menus";

registerEnglishCatalog(registerSessionMenuEnglish);

const GROUPING = "grouping:";
const OWNER = "owner:";
const GROUPINGS: readonly { readonly grouping: CatalogProjectGrouping; labelKey: string }[] = [
  { grouping: "project", labelKey: "chat.sidebar.catalogGroupByProject" },
  { grouping: "person", labelKey: "chat.sidebar.catalogGroupByPerson" },
  { grouping: "none", labelKey: "sessionsView.groupByNone" },
];
const VIEWS: Readonly<Record<string, SidebarFilterMenuView>> = {
  "compact:open-specific-owner": "specific-owner",
  "compact:back": "root",
};

/** How the sessions of another application are grouped, whose they are, and the way to hide them. */
@Component({
  selector: "app-catalog-view-menu",
  imports: [SidebarDropdown, TranslatePipe],
  template: `
    <app-sidebar-dropdown
      [panelClass]="panelClass"
      [label]="'chat.sidebar.catalogViewOptions' | t"
      [position]="position()"
      [anchor]="menus().trigger('catalogView')"
      [items]="items()"
      (itemSelect)="choose($event)"
      (closed)="menus().closePositionedMenu('catalogView')"
    />
  `,
  styleUrl: "../sessions/styles/owner-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogViewMenu {
  readonly host = input.required<SidebarHost>();
  readonly position = input.required<CatalogViewMenuPosition>();

  protected readonly menus = computed(() => menusController(this.host()));
  /** On a small screen the owners take the place of the other rows. */
  private readonly compact = isMobileNavLayout();
  protected readonly panelClass = [
    "sidebar-session-sort-menu sidebar-catalog-view-menu",
    ...(this.compact ? ["session-menu--compact"] : []),
  ].join(" ");
  private readonly dropdown = viewChild.required(SidebarDropdown);
  private readonly toasts = inject(ToastService);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly selfUserId = subscribableSignal(
    () => this.context.gateway,
    (gateway) => gateway.snapshot.selfUser?.id ?? null,
  );

  private readonly read = ownerReader(this.host, () => undefined);
  private readonly view = this.read((owner) => ({
    grouping: owner.catalogProjectGrouping,
    owners: owner.sessionOwnershipVisibility.filters ? owner.sessionOwnerOptions : [],
    ownerFilterId: owner.sessionOwnerFilterActive ? owner.sessionOwnerFilterId : null,
    involvingMe: owner.sessionInvolvingMeFilterActive,
  }));

  protected readonly items = computed((): MenuEntry[] => {
    const { grouping, ...filter } = this.view();
    const owners = { ...filter, selfOwnerId: this.selfUserId() ?? null, compact: this.compact };
    if (this.compact && this.menus().filterMenuView === "specific-owner") {
      return [
        {
          id: "compact:back",
          label: t("common.back"),
          class: "session-menu__item session-menu__back",
          icon: iconFor("arrowLeft"),
          closeOnSelect: false,
        },
        ...SidebarOwnerOptions(owners),
      ];
    }
    return [
      { kind: "heading", id: "group-heading", label: t("sessionsView.groupBy") },
      ...GROUPINGS.map((option) =>
        SidebarMenuRadioItem({
          value: GROUPING + option.grouping,
          checked: grouping === option.grouping,
          label: t(option.labelKey),
        }),
      ),
      ...SidebarOwnerFilter(owners),
      { kind: "separator", id: "separator" },
      {
        id: "hide-catalog",
        label: t("chat.sidebar.hideFromSidebar"),
        class: "sidebar-session-sort-menu__item",
      },
    ];
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const release = this.menus().mount("catalogView", {
        focusFirst: () => {
          const menu = this.dropdown().menu();
          menu.overlay.surface.scrollTop = 0;
          menu.focusFirst();
        },
      });
      destroyRef.onDestroy(release);
    });
  }

  protected choose(event: CustomEvent<MenuItem>): void {
    const { id } = event.detail;
    const view = VIEWS[id];
    if (view) {
      this.menus().setFilterMenuView(view);
      return;
    }
    event.preventDefault();
    const { owner } = this.host();
    if (id === "hide-catalog") {
      if (this.menus().catalogViewMenuPosition === this.position()) {
        this.hideCatalog(owner);
        this.menus().closePositionedMenu("catalogView");
      }
      return;
    }
    const grouping = GROUPINGS.find((option) => id === GROUPING + option.grouping)?.grouping;
    if (grouping) {
      owner.setCatalogProjectGrouping(grouping);
    } else if (id.startsWith(OWNER)) {
      owner.setSessionOwnerFilter(id.slice(OWNER.length) || null);
    } else if (id === "involving-me") {
      owner.setSessionOwnerFilter(null, true);
    }
    this.menus().closePositionedMenu("catalogView", { restoreFocus: true });
  }

  /** Says where the group went, and lets the choice be undone. */
  private hideCatalog(owner: SidebarOwner): void {
    const { catalogId } = this.position();
    const catalog = owner.sessionData.sessionCatalogs.find(({ id }) => id === catalogId);
    setStoredSessionCatalogHidden(catalogId, true);
    this.toasts.show({
      severity: "success",
      message: hiddenMessage(owner, catalog?.label ?? catalogId),
      actionLabel: t("common.undo"),
      onAction: () => setStoredSessionCatalogHidden(catalogId, false),
      durationMs: 12_000,
    });
  }
}

/** Where the sidebar settings bring it back. */
function hiddenMessage(owner: SidebarOwner, section: string): DocumentFragment {
  const { routeId, search, hash } = SETTINGS_ROUTE_TARGETS.appearanceSidebar;
  const link = document.createElement("a");
  link.className = "session-link";
  link.href = pathForRoute(routeId, owner.basePath) + search + hash;
  link.textContent = t("chat.sidebar.sectionHiddenRecovery");
  link.addEventListener("click", (event) =>
    handleNavigationClick(event, () => owner.onNavigate?.(routeId, { search, hash })),
  );
  const message = document.createDocumentFragment();
  message.append(t("chat.sidebar.sectionHidden", { section }), " ", link);
  return message;
}

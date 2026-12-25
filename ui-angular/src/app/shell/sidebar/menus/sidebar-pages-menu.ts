import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  parseSidebarEntry,
  serializeSidebarEntry,
  SIDEBAR_NAV_ROUTES,
  titleForRoute,
  type SidebarZoneEntry,
} from "@ui/app-navigation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  navigationSectionChildren,
  navigationSectionForPage,
} from "@ui/plugins/navigation-sections.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { SidebarHost } from "../frame/sidebar-context";
import { SidebarNavigationClick } from "../frame/sidebar-navigation-click";
import { SidebarPluginEntry } from "../frame/sidebar-plugin-entry";
import { SidebarRouteEntry } from "../frame/sidebar-route-entry";
import { PortalPagesGroup } from "../views/portal-pages-group";
import { PortalPinLink } from "../views/portal-pin-link";
import { ownerReader } from "../views/sidebar-view-host";

/** One page in a list of pages: its link, which can be dragged to the rail, and the pin. */
@Component({
  selector: "app-sidebar-page-entry",
  imports: [IconDirective, PortalPinLink, SidebarPluginEntry, SidebarRouteEntry, TranslatePipe],
  template: `
    <div
      class="sidebar-zone-entry"
      [class.sidebar-zone-entry--dragging]="state().dragging"
      [attr.data-sidebar-entry]="entry()"
      [attr.draggable]="!state().cached"
      (dragstart)="startDrag($event)"
      (dragend)="endDrag()"
    >
      @if (parsed(); as page) {
        @switch (page.type) {
          @case ("route") {
            <app-sidebar-route-entry [route]="page.route" />
          }
          @case ("portal") {
            <app-portal-pin-link
              [host]="host()"
              [portalKey]="page.key"
              [current]="host().navigation.current(entry(), false)"
            />
          }
          @case ("plugin") {
            <app-sidebar-plugin-entry [key]="page.key" [tab]="state().tab" [section]="section()" />
          }
        }
      }
    </div>
    <button
      type="button"
      class="sidebar-pages__pin"
      [class.sidebar-pages__pin--pinned]="state().pinned"
      [disabled]="state().cached"
      [attr.aria-label]="(state().pinned ? 'nav.unpin' : 'nav.pin') | t"
      (click)="toggle($event)"
    >
      <svg [appIcon]="pinIcon"></svg>
    </button>
  `,
  host: { class: "sidebar-pages__entry" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPageEntry {
  readonly host = input.required<SidebarHost>();
  /** The entry of the sidebar, such as `route:usage`. */
  readonly entry = input.required<string>();
  /** The link also stands for the pages below it. */
  readonly section = input(false);

  protected readonly pinIcon = iconFor("pin");
  protected readonly parsed = computed(() => parseSidebarEntry(this.entry()));
  private readonly read = ownerReader(this.host, this.entry);
  protected readonly state = this.read(
    (owner, entry) => {
      const page = parseSidebarEntry(entry);
      return {
        pinned: owner.sidebarEntries.includes(entry),
        cached: Boolean(owner.sidebarSnapshot),
        dragging: owner.sessionOrganizer.draggingSidebarEntry === entry,
        tab: page?.type === "plugin" ? this.host().zone().pluginTabs.get(page.key) : undefined,
      };
    },
    (a, b) =>
      a.pinned === b.pinned &&
      a.cached === b.cached &&
      a.dragging === b.dragging &&
      a.tab === b.tab,
  );

  protected toggle(event: MouseEvent): void {
    event.stopPropagation();
    const { sessionOrganizer } = this.host().owner;
    if (this.state().pinned) {
      sessionOrganizer.removeSidebarEntry(this.entry());
    } else {
      sessionOrganizer.writeSidebarEntryAt(this.entry());
    }
  }

  protected startDrag(event: DragEvent): void {
    const entry = this.parsed();
    if (entry) {
      this.host().owner.sessionOrganizer.startSidebarEntryDrag(event, entry);
    }
  }

  protected endDrag(): void {
    const { owner } = this.host();
    if (!owner.sidebarSnapshot) {
      owner.sessionOrganizer.finishSidebarEntryDrag();
    }
  }
}

/** All pages of the application, of the plugins and of the open portals, with their pins. */
@Component({
  selector: "app-sidebar-pages-menu",
  imports: [
    NgTemplateOutlet,
    PortalPagesGroup,
    SidebarNavigationClick,
    SidebarPageEntry,
    TranslatePipe,
  ],
  template: `
    <nav
      class="sidebar-pages sidebar-pages-menu"
      [attr.aria-label]="'nav.pages' | t"
      appSidebarNavigationClick="a[href]"
      (sidebarNavigate)="navigated()($event)"
    >
      @for (entry of routes(); track entry) {
        <ng-container [ngTemplateOutlet]="page" [ngTemplateOutletContext]="{ $implicit: entry }" />
      }
      @if (plugins().length > 0) {
        <span class="sidebar-pages-menu__separator" aria-hidden="true"></span>
        @for (entry of plugins(); track entry) {
          <ng-container
            [ngTemplateOutlet]="page"
            [ngTemplateOutletContext]="{ $implicit: entry }"
          />
        }
      }
      <app-portal-pages-group [renderEntry]="page" />
    </nav>
    <ng-template #page let-entry>
      <app-sidebar-page-entry [host]="host()" [entry]="entry" [section]="entry !== openParent()" />
    </ng-template>
  `,
  styleUrl: "./styles/sidebar-pages.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPagesMenu {
  readonly host = input.required<SidebarHost>();
  /** Gets the entry of a page that was chosen, or null for a link that is not an entry. */
  readonly navigated = input<(entry: SidebarZoneEntry | null) => void>(() => undefined);

  private readonly read = ownerReader(this.host, () => undefined);
  protected readonly routes = this.read(
    ({ enabledRouteIds }) =>
      SIDEBAR_NAV_ROUTES.filter(
        (route) => route !== "sessions" && (enabledRouteIds?.includes(route) ?? true),
      )
        .toSorted((a, b) => titleForRoute(a, t).localeCompare(titleForRoute(b, t)))
        .map((route) => serializeSidebarEntry({ type: "route", route })),
    sameEntries,
  );
  /** A page below another one shows here only while it is open and has a pin of its own. */
  private readonly openChild = computed(() => this.host().navigation.openChildren()[0]);
  protected readonly openParent = computed(() => {
    const parent = this.openChild()?.parentKey;
    return parent && serializeSidebarEntry({ type: "plugin", key: parent });
  });
  protected readonly plugins = computed(
    () => {
      const items = this.host().navigation.destinations();
      const keys = new Set([
        ...this.host().zone().pluginTabs.keys(),
        ...items.map(({ key }) => key),
      ]);
      for (const { key, parentKey } of items) {
        if (parentKey && keys.has(parentKey) && key !== this.openChild()?.key) {
          keys.delete(key);
        }
      }
      return [...keys].map((key) => serializeSidebarEntry({ type: "plugin", key }));
    },
    { equal: sameEntries },
  );
}

/** The pages of the plugin that is open, in the place of the sessions. */
@Component({
  selector: "app-sidebar-plugin-section",
  imports: [SidebarPageEntry],
  template: `
    @if (section(); as section) {
      <nav class="sidebar-pages sidebar-plugin-section" [attr.aria-label]="section.label">
        @for (entry of section.entries; track entry) {
          <app-sidebar-page-entry [host]="host()" [entry]="entry" />
        }
      </nav>
    }
  `,
  styleUrl: "./styles/sidebar-pages.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPluginSection {
  readonly host = input.required<SidebarHost>();

  private readonly read = ownerReader(this.host, () => undefined);
  protected readonly section = this.read(
    (owner) => {
      const navigation = owner.pluginNavigation();
      const parent = navigationSectionForPage(navigation, owner.activePluginTabId);
      return (
        parent && {
          label: parent.value.label,
          entries: [parent, ...navigationSectionChildren(navigation, parent)].map(({ key }) =>
            serializeSidebarEntry({ type: "plugin", key }),
          ),
        }
      );
    },
    (a, b) => a === b || (a?.label === b?.label && sameEntries(a?.entries, b?.entries)),
  );
}

function sameEntries(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  return a?.length === b?.length && (a ?? []).every((entry, index) => entry === b?.[index]);
}

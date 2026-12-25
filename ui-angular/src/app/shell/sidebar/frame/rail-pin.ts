import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { parseSidebarEntry, titleForRoute } from "@ui/app-navigation.ts";
import { personActivityLink, personActivityRouting } from "@ui/components/person-activity-link.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { presenceViewerLabel, projectOnlinePresenceViewers } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionOwnerAvatar } from "../../../shared/identity/session-owner-chip";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { iconFor } from "../../../shared/ui/icons";
import { RailSessionGlyph } from "./rail-session-glyph";
import { SIDEBAR_HOST } from "./sidebar-context";
import { SidebarPluginEntry } from "./sidebar-plugin-entry";
import { SidebarRouteEntry } from "./sidebar-route-entry";
import { loadPortalPin } from "./slots";
import { SidebarViewBoundary } from "./sidebar-view-boundary";

const LONG_PRESS_MS = 500;
const PRESS_TOLERANCE = 8;

type TouchPress = {
  pointerId: number;
  x: number;
  y: number;
  timer?: ReturnType<typeof setTimeout>;
  opened: boolean;
};

/**
 * One pinned entry of the rail. It can be dragged to another place, and its menu opens with the
 * right button, the keyboard or a long press.
 */
@Component({
  selector: "app-rail-pin",
  imports: [
    IconDirective,
    RailSessionGlyph,
    SessionOwnerAvatar,
    SidebarPluginEntry,
    SidebarRouteEntry,
    SidebarViewBoundary,
    ViewerAvatar,
  ],
  template: `
    @if (available()) {
      <div
        #pin
        class="sidebar-rail__pin"
        tabindex="-1"
        [class]="dropClass()"
        [attr.data-sidebar-entry]="entry()"
        [attr.title]="title()"
        [attr.draggable]="!cached()"
        (contextmenu)="openMenu($event)"
        (keydown)="openMenu($event)"
        (focusin)="remember($event)"
        (pointerdown)="press($event)"
        (pointermove)="move($event)"
        (pointerup)="cancelPress($event)"
        (pointercancel)="cancelPress($event)"
        (dragstart)="startDrag($event)"
        (dragend)="organizer.finishSidebarEntryDrag()"
        (dragover)="organizer.handleSidebarZoneDragOver($event, entry())"
        (drop)="organizer.handleSidebarZoneDrop($event, entry())"
      >
        @let pinned = parsed();
        @switch (pinned.type) {
          @case ("person") {
            <a
              class="sidebar-rail__button"
              draggable="false"
              [attr.href]="person()?.href"
              [attr.aria-label]="label()"
              (click)="person()?.open($event)"
            >
              @if (personOwner(); as user) {
                <openclaw-session-owner-avatar [owner]="user" />
              } @else if (online(); as user) {
                <openclaw-viewer-avatar variant="footer" [user]="user" />
              } @else {
                <svg [appIcon]="users"></svg>
              }
            </a>
          }
          @case ("route") {
            <app-sidebar-route-entry rail [route]="pinned.route" />
          }
          @case ("portal") {
            <app-sidebar-view-boundary
              [load]="loadPortalPin"
              [inputs]="{ host, portalKey: pinned.key, current: current() }"
              [fallback]="nothing"
            />
          }
          @case ("plugin") {
            <app-sidebar-plugin-entry [key]="pinned.key" [tab]="tab()" [section]="section()" />
          }
          @case ("session") {
            @if (session(); as row) {
              <a
                class="sidebar-rail__button"
                draggable="false"
                [attr.href]="sessionHref()"
                [attr.aria-label]="label()"
                [attr.aria-current]="current() ? 'page' : null"
                (click)="openSession($event)"
              >
                <app-rail-session-glyph [session]="row" [label]="label()" />
              </a>
            }
          }
        }
      </div>
    }
    <ng-template #nothing />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RailPin {
  /** As the settings store it, for example `route:cron`. */
  readonly entry = input.required<string>();

  protected readonly host = inject(SIDEBAR_HOST);
  protected readonly organizer = this.host.owner.sessionOrganizer;
  protected readonly loadPortalPin = loadPortalPin;
  protected readonly users = iconFor("users");
  private readonly publication = this.host.select(() => ({}));
  private readonly pin = viewChild<ElementRef<HTMLElement>>("pin");
  private trigger: HTMLElement | undefined;
  private touch: TouchPress | undefined;

  protected readonly parsed = computed(() => {
    const entry = parseSidebarEntry(this.entry());
    if (!entry) {
      throw new Error(`Not an entry of the sidebar: ${this.entry()}`);
    }
    return entry;
  });
  protected readonly cached = this.host.select((owner) => Boolean(owner.sidebarSnapshot));
  protected readonly session = this.lookup("session", ({ key }) =>
    this.host.zone().sessionRows.get(key),
  );
  protected readonly tab = this.lookup("plugin", ({ key }) => this.host.zone().pluginTabs.get(key));
  private readonly plugin = this.lookup("plugin", ({ key }) =>
    this.host.owner.pluginNavigation().find((candidate) => candidate.key === key),
  );
  protected readonly personOwner = this.lookup("person", ({ profileId }) =>
    this.host.owner.sessionOwnerOptions.find(
      (candidate) => candidate.type === "human" && candidate.id === profileId,
    ),
  );
  protected readonly online = this.lookup("person", ({ profileId }) => {
    const { sidebarSnapshot, sessionData } = this.host.owner;
    return (
      sidebarSnapshot?.onlineUsers ?? projectOnlinePresenceViewers(sessionData.presencePayload)
    ).find(({ identity }) => identity?.type === "profile" && identity.id === profileId);
  });
  protected readonly person = this.lookup("person", ({ profileId }) => {
    const { owner } = this.host;
    return personActivityLink(
      profileId,
      personActivityRouting({
        basePath: owner.basePath,
        navigate: (route, options) => owner.onNavigate?.(route, options),
      }),
    );
  });
  protected readonly label = computed(() => {
    const entry = this.parsed();
    switch (entry.type) {
      case "portal":
        return entry.key;
      case "route":
        return titleForRoute(entry.route, t);
      case "person": {
        const online = this.online();
        return this.personOwner()?.label || (online ? presenceViewerLabel(online) : t("nav.owner"));
      }
      case "session":
        return this.session()?.label || t("sessionsView.openSession");
      case "plugin":
        return this.plugin()?.value.label || this.tab()?.label || t("tabs.plugin");
    }
  });
  protected readonly available = computed(() => {
    this.publication();
    const entry = this.parsed();
    switch (entry.type) {
      case "person":
      case "portal":
        return true;
      case "session":
        return Boolean(this.session());
      case "route":
        return this.host.owner.enabledRouteIds?.includes(entry.route) ?? true;
      case "plugin":
        return Boolean(this.tab() || this.plugin());
    }
  });
  protected readonly section = computed(() => {
    const entry = this.parsed();
    return entry.type === "plugin" && this.host.navigation.standsForSection(entry.key);
  });
  /** The open page or session. The links to routes and plugins know it themselves. */
  protected readonly current = computed(() => {
    const row = this.session();
    return row
      ? this.host.routeSelection().rows.get(row.key)?.active === true
      : this.host.navigation.current(this.entry(), false);
  });
  protected readonly sessionHref = computed(() => {
    const row = this.session();
    this.publication();
    return row ? this.host.owner.sidebarSessionHref(row) : null;
  });
  protected readonly title = computed(() =>
    this.host.menus.railPinMenuPosition || this.parsed().type === "portal" ? null : this.label(),
  );
  protected readonly dropClass = computed(() => {
    this.publication();
    const target = this.organizer.sidebarZoneDropTarget;
    return target?.entry === this.entry() ? `sidebar-zone-entry--drop-${target.position}` : "";
  });

  constructor() {
    effect((onCleanup) => {
      const element = this.pin()?.nativeElement;
      const entry = this.entry();
      if (!element) {
        return;
      }
      const { railPins } = this.host.menus;
      railPins.set(entry, element);
      const stop = listen(element, "click", (event) => this.swallowClick(event), true);
      onCleanup(() => {
        stop();
        if (railPins.get(entry) === element) {
          railPins.delete(entry);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.touch?.timer));
  }

  protected openSession(event: MouseEvent): void {
    const row = this.session();
    if (row) {
      handleNavigationClick(event, () => this.host.owner.selectSession(row.key, undefined, row));
    }
  }

  protected openMenu(event: MouseEvent | KeyboardEvent): void {
    if (!this.cached()) {
      handleContextMenuEvent(event, this.menuTrigger(), (trigger, x, y) =>
        this.host.menus.openRailPinMenu(this.entry(), this.label(), x, y, trigger),
      );
    }
  }

  protected remember({ target }: FocusEvent): void {
    if (target instanceof HTMLElement && target.matches("a, button")) {
      this.trigger = target;
    }
  }

  protected press(event: PointerEvent): void {
    const target =
      event.target instanceof Element ? event.target.closest<HTMLElement>("a, button") : null;
    if (target && this.pin()?.nativeElement.contains(target)) {
      this.trigger = target;
    }
    clearTimeout(this.touch?.timer);
    this.touch = undefined;
    if (this.cached() || event.pointerType !== "touch" || !event.isPrimary) {
      return;
    }
    const press: TouchPress = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      opened: false,
    };
    this.touch = press;
    press.timer = setTimeout(() => {
      press.timer = undefined;
      if (this.cached() || !this.pin()?.nativeElement.isConnected) {
        this.touch = undefined;
        return;
      }
      press.opened = true;
      this.host.menus.openRailPinMenu(
        this.entry(),
        this.label(),
        press.x,
        press.y,
        this.menuTrigger(),
      );
    }, LONG_PRESS_MS);
  }

  protected move(event: PointerEvent): void {
    const { touch } = this;
    if (touch && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > PRESS_TOLERANCE) {
      this.cancelPress(event);
    }
  }

  /** A press that has opened the menu stays until its click, which must not follow the link. */
  protected cancelPress(event: PointerEvent | DragEvent): void {
    const { touch } = this;
    if (!touch || (event instanceof PointerEvent && event.pointerId !== touch.pointerId)) {
      return;
    }
    clearTimeout(touch.timer);
    touch.timer = undefined;
    if (!touch.opened) {
      this.touch = undefined;
    }
  }

  protected startDrag(event: DragEvent): void {
    this.cancelPress(event);
    if (!this.cached()) {
      this.organizer.startSidebarEntryDrag(event, this.parsed());
    }
  }

  private swallowClick(event: MouseEvent): void {
    if (!this.touch?.opened) {
      return;
    }
    this.touch = undefined;
    if (event.detail !== 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  private menuTrigger(): HTMLElement | null {
    const pin = untracked(this.pin)?.nativeElement;
    return this.trigger?.isConnected
      ? this.trigger
      : (pin?.querySelector<HTMLElement>("a, button") ?? pin ?? null);
  }

  private lookup<K extends ParsedEntry["type"], T>(
    type: K,
    read: (entry: Extract<ParsedEntry, { type: K }>) => T,
  ) {
    return computed((): T | undefined => {
      this.publication();
      const entry = this.parsed();
      return isEntryOf(entry, type) ? read(entry) : undefined;
    });
  }
}

type ParsedEntry = NonNullable<ReturnType<typeof parseSidebarEntry>>;

function isEntryOf<K extends ParsedEntry["type"]>(
  entry: ParsedEntry,
  type: K,
): entry is Extract<ParsedEntry, { type: K }> {
  return entry.type === type;
}

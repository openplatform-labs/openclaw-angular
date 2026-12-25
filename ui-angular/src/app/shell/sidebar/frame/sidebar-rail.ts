import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
  DestroyRef,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  isRailSectionPin,
  parseSidebarEntry,
  sidebarSectionForRoute,
  titleForRoute,
  type SidebarZoneEntry,
} from "@ui/app-navigation.ts";
import { isSessionRouteId } from "@ui/app-route-paths.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { forgetSectionLocation } from "@ui/lib/section-navigation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody } from "../../../shared/floating/popover";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { RailPeek } from "./rail-peek";
import { RailPin } from "./rail-pin";
import { SidebarIdentity } from "./sidebar-agent-card";
import { SIDEBAR_HOST } from "./sidebar-context";
import { SidebarFooterBar } from "./sidebar-footer-bar";
import { SidebarNavigationClick } from "./sidebar-navigation-click";
import { SidebarViewBoundary } from "./sidebar-view-boundary";
import { loadPagesMenu } from "./slots";

type RailView = "sessions" | "online";

/** Registers the button of a view with the owner, which returns the focus to it. */
@Directive({ selector: "button[appRailView]" })
export class RailViewButton implements OnInit {
  readonly view = input.required<RailView>({ alias: "appRailView" });
  private readonly elements = inject(SIDEBAR_HOST).owner.navigationViewElements;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const { elements, element } = this;
    const view = this.view();
    elements.set(view, element);
    this.destroyRef.onDestroy(() => {
      if (elements.get(view) === element) {
        elements.delete(view);
      }
    });
  }
}

/** The narrow column of the sidebar: the agent, the two lists, the pinned pages and the footer. */
@Component({
  selector: "app-sidebar-rail",
  imports: [
    IconDirective,
    Popover,
    PopoverBody,
    RailPeek,
    RailPin,
    RailViewButton,
    SidebarFooterBar,
    SidebarIdentity,
    SidebarNavigationClick,
    SidebarViewBoundary,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-rail.html",
  styleUrls: ["./styles/sidebar-rail.css", "./styles/rail-items.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRail {
  protected readonly host = inject(SIDEBAR_HOST);
  protected readonly navigation = this.host.navigation;
  protected readonly organizer = this.host.owner.sessionOrganizer;
  protected readonly loadPagesMenu = loadPagesMenu;
  protected readonly dragWindow = beginNativeWindowDragFromTopInset;
  protected readonly moreIcon = iconFor("moreHorizontal");
  private readonly router = inject(APPLICATION_CONTEXT).router;
  private readonly pages = viewChild.required<Popover>("pages");

  private readonly pressed = this.host.select((owner): RailView | null => {
    const { navigationView: view } = owner;
    const shown = owner.navigationVisible && !owner.onExitSettings && !owner.navigationCollapsed;
    return shown && (view === "sessions" || view === "online") ? view : null;
  });
  protected readonly views = computed(() =>
    (["sessions", "online"] as const).map((view) => {
      const pressed = this.isPressed(view);
      return {
        view,
        pressed,
        title: view === "sessions" ? titleForRoute("sessions", t) : t("presence.peopleTitle"),
        icon: iconFor(view === "sessions" ? "sessions" : "users", { filled: pressed }),
      };
    }),
  );
  protected readonly sectionPins = computed(() => this.navigation.pins().filter(isRailSectionPin));
  protected readonly otherPins = computed(() =>
    this.navigation.pins().filter((entry) => !isRailSectionPin(entry)),
  );
  protected readonly dragActive = this.host.select(
    (owner) => owner.sessionOrganizer.sidebarZoneDragActive,
  );
  protected readonly pagesOpen = signal(false);
  protected readonly pagesInputs = {
    host: this.host,
    navigated: (entry: SidebarZoneEntry | null) => {
      this.pages().close();
      this.reveal(entry);
    },
  };

  protected isPressed(view: RailView): boolean {
    return this.pressed() === view && (view !== "sessions" || !this.host.contextual());
  }

  protected openView(view: RailView): void {
    const { owner } = this.host;
    const mobile = isMobileNavLayout();
    let returnsToSession = false;
    if (view === "sessions") {
      const { pendingMatches, matches } = this.router.getState();
      const [pending] = pendingMatches;
      returnsToSession =
        !mobile && !isSessionRouteId((pending ?? matches[0])?.routeId ?? owner.activeRouteId);
      if (this.isPressed(view) && !(pending && returnsToSession)) {
        return;
      }
    }
    owner.navigationView = view;
    const exitSettings = owner.onExitSettings;
    if (exitSettings) {
      exitSettings();
    } else if (!mobile && this.collapsedByChoice()) {
      owner.onToggleSidebar?.();
    }
    if (view === "online" && !mobile) {
      owner.onNavigate?.("activity");
    } else if (returnsToSession && !exitSettings) {
      if (owner.sessionKey) {
        owner.selectSession(owner.sessionKey);
      } else {
        owner.onNavigate?.("chat");
      }
    }
    owner.invalidate();
  }

  protected togglePages(button: HTMLElement): void {
    if (this.pagesOpen()) {
      this.pages().close();
    } else {
      this.pages().openFrom(button);
    }
  }

  /** A page with a section of its own in the sidebar expands the sidebar, to show the section. */
  protected reveal(entry: SidebarZoneEntry | null): void {
    const { owner } = this.host;
    const parsed = parseSidebarEntry(entry);
    const section = parsed?.type === "route" ? sidebarSectionForRoute(parsed.route) : undefined;
    if (owner.onExitSettings || !section) {
      return;
    }
    if (owner.navigationView === section && section === "automations") {
      forgetSectionLocation(section);
    }
    if (!isMobileNavLayout() && this.collapsedByChoice()) {
      owner.onToggleSidebar?.();
    }
  }

  private collapsedByChoice(): boolean {
    const { owner } = this.host;
    return owner.navigationCollapsedByChoice ?? owner.navigationCollapsed;
  }
}

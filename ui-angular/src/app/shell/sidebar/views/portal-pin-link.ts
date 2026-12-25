import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { portalDirectory } from "@ui/lib/portals/portal-directory.ts";
import { portalsRouteSearch } from "@ui/pages/portals/portals-route-search.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { SidebarNavLink } from "../frame/sidebar-nav-link";
import {
  ownerReader,
  type SidebarNavigationOwner,
  type SidebarViewHost,
} from "./sidebar-view-host";

/** The link to a pinned portal, with its picture or the first letter of its name. */
@Component({
  selector: "app-portal-pin-link",
  imports: [SidebarNavLink],
  template: `
    <a
      appSidebarNavLink
      [href]="href()"
      [label]="label()"
      [active]="current()"
      [attr.title]="label()"
      (navigate)="open()"
    >
      @if (portal()?.permanent?.icon; as icon) {
        <img
          slot="icon"
          class="sidebar-rail__monogram sidebar-portal-glyph sidebar-portal-glyph--icon"
          alt=""
          aria-hidden="true"
          draggable="false"
          [src]="icon"
        />
      } @else {
        <span slot="icon" class="sidebar-rail__monogram sidebar-portal-glyph" aria-hidden="true">{{
          initial()
        }}</span>
      }
    </a>
  `,
  styleUrl: "./styles/portal-pin.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalPinLink {
  readonly host = input.required<SidebarViewHost<SidebarNavigationOwner>>();
  /** What portalPinKey returns for the portal. */
  readonly portalKey = input.required<string>();
  readonly current = input(false, { transform: booleanAttribute });
  /** Gets the link once it is on screen. */
  readonly triggerRef = input<(element: HTMLAnchorElement) => void>();

  private readonly link = viewChild.required(SidebarNavLink);
  private readonly read = ownerReader(this.host, () => undefined);
  private readonly path = this.read(({ basePath }) => pathForRoute("portals", basePath));
  private readonly directory = portalDirectory(inject(APPLICATION_CONTEXT).gateway);
  private readonly portals = storeSignal(this.directory, () => this.directory.portals);

  protected readonly portal = computed(() => {
    this.portals();
    return this.directory.find(this.portalKey());
  });
  protected readonly label = computed(() => this.portal()?.title ?? this.portalKey());
  protected readonly initial = computed(
    () => Array.from(this.label().trim())[0]?.toLocaleUpperCase() ?? "?",
  );
  private readonly search = computed(() =>
    portalsRouteSearch({ portalId: this.portalKey(), expanded: true }),
  );
  protected readonly href = computed(() => `${this.path()}${this.search()}`);

  constructor() {
    afterNextRender(() => this.triggerRef()?.(this.link().element));
  }

  protected open(): void {
    this.host().owner.onNavigate?.("portals", { search: this.search() });
  }
}

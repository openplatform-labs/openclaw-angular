import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { subtitleForRoute, titleForRoute, type NavigationRouteId } from "@ui/app-navigation.ts";
import { isRouteId } from "@ui/app-route-paths.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { flag } from "../carbon/carbon-element";
import { type HubTab, HubTabs } from "./hub-tabs";
import { LearnMoreLink } from "./links";

registerEnglishCatalog(registerRouteSubtitlesEnglish);

export interface HubPageTabs<T extends string> {
  /** The start of the ids, see HubTabs. */
  readonly id: string;
  readonly label: string;
  readonly items: readonly HubTab<T>[];
}

/**
 * The header of a page that shares its place with others, as tabs:
 *
 *     <app-hub-page-header active="sessions" [tabs]="tabs()" (tabSelect)="go($event)">
 *       <cds-button data-header-action size="sm">…</cds-button>
 *     </app-hub-page-header>
 *
 * Title and subtitle come from the route unless they are given; `subtitle=""` leaves it out. A page
 * whose tabs are its own, and no routes, names itself with `page`.
 */
@Component({
  selector: "app-hub-page-header",
  imports: [HubTabs, LearnMoreLink],
  template: `
    <div class="hub-page-header__title">
      <h1 class="page-title">
        <ng-container>{{ heading() ?? routeTitle() }}</ng-container>
        @if (headingDetail(); as detail) {
          <span class="sr-only">{{ " " + detail }}</span>
        }
      </h1>
      <div class="page-subtitle">
        <ng-container>{{ subtitle() ?? routeSubtitle() }}</ng-container>
        @if (docsUrl(); as url) {
          {{ " " }}<app-learn-more-link [url]="url" />
        }
        <ng-content select="[data-header-subtitle]" />
      </div>
    </div>
    @if (tabs(); as strip) {
      <div class="hub-page-header__tabs">
        <app-hub-tabs
          [id]="strip.id"
          [label]="strip.label"
          [tabs]="strip.items"
          [active]="active()"
          (tabSelect)="tabSelect.emit($event)"
        />
      </div>
    }
    <div class="hub-page-header__actions"><ng-content select="[data-header-action]" /></div>
  `,
  styleUrl: "./styles/page-header.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class:
      "content-header content-header--stacked content-header--settings content-header--page hub-page-header",
    "[class.hub-page-header--untabbed]": "!tabs()",
    "[class.hub-page-header--wide]": "wide()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HubPageHeader<T extends string> {
  readonly active = input.required<T>();
  /** The route of the page, when `active` is not one. */
  readonly page = input<NavigationRouteId>();
  readonly heading = input<string>();
  /** Read out after the heading, for a page whose heading names the whole hub. */
  readonly headingDetail = input<string>();
  readonly subtitle = input<string>();
  /** Adds "Learn more" to the subtitle. */
  readonly docsUrl = input<string | null>();
  readonly tabs = input<HubPageTabs<T>>();
  /** As wide as the page around it. */
  readonly wide = input(false, { transform: flag });
  readonly tabSelect = output<T>();

  private readonly route = computed(() => {
    const id = this.page() ?? this.active();
    return isRouteId(id) ? id : undefined;
  });
  protected readonly routeTitle = computed(() => {
    const route = this.route();
    return route ? titleForRoute(route, t) : "";
  });
  protected readonly routeSubtitle = computed(() => {
    const route = this.route();
    return route ? subtitleForRoute(route, t) : "";
  });

  constructor() {
    reportShellLayout(() => ({ hubHeader: true }));
  }
}

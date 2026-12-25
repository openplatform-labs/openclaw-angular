import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { SessionGlyph, sessionRunVisibility } from "../../../shared/session-view/session-glyph";
import { SessionRowBadges } from "../../../shared/session-view/session-row-badges";
import { iconFor } from "../../../shared/ui/icons";
import { SessionTree } from "../sessions/session-tree";
import type { CatalogGroupsHost } from "./catalog-groups-host";
import { openCatalogSession, type CatalogRowView } from "./catalog-view-model";

/** A session of a catalog. Once a session of OpenClaw continues it, this is a session row. */
@Component({
  selector: "app-catalog-row",
  imports: [HoverMarquee, IconDirective, SessionGlyph, SessionRowBadges, SessionTree],
  template: `
    @if (row().session; as session) {
      <app-session-tree [host]="host()" [session]="session" [display]="display()" />
    } @else {
      <div
        class="sidebar-recent-session session-row-host sidebar-recent-session--single-line"
        role="listitem"
        data-session-row-action-count="1"
        [class.sidebar-recent-session--colored]="row().color"
        [class.sidebar-recent-session--active]="row().active"
        [class.sidebar-recent-session--catalog-project-child]="projectChild()"
        [class.session-row-host--running]="row().running"
        [class.sidebar-recent-session--menu-open]="menuOpen()"
        [style.--session-color]="row().color ? 'var(--session-color-' + row().color + ')' : null"
        [attr.data-session-key]="row().key"
        [attr.data-catalog-session-key]="row().identityKey"
        (contextmenu)="openMenuFrom($event, null)"
        (keydown)="openMenuFrom($event, actions)"
      >
        <a
          class="sidebar-recent-session__link"
          [attr.href]="row().href"
          [attr.aria-current]="row().active ? 'page' : null"
          (click)="open($event)"
        >
          <span class="sidebar-session-indicator">
            @if (row().running) {
              <app-session-glyph bare running [runVisibility]="runVisibility" />
            }
          </span>
          <span class="sidebar-recent-session__text">
            <span class="sidebar-recent-session__title-row">
              <app-hover-marquee class="sidebar-recent-session__name">{{
                row().label
              }}</app-hover-marquee>
            </span>
            <span class="sidebar-recent-session__details">
              <span class="sidebar-recent-session__details-endcap">
                <app-session-row-badges [session]="badges()" />
              </span>
            </span>
          </span>
        </a>
        <span class="sidebar-recent-session__aside session-row-aside">
          <span class="session-row-actions">
            <button
              #actions
              type="button"
              class="session-action"
              data-catalog-session-menu="true"
              aria-haspopup="menu"
              [attr.aria-label]="menuLabel()"
              [attr.aria-expanded]="menuOpen()"
              (click)="openMenuBelow($event, actions)"
            >
              <svg [appIcon]="more"></svg>
            </button>
          </span>
        </span>
      </div>
    }
  `,
  styleUrls: [
    "../sessions/styles/row.css",
    "../sessions/styles/row-text.css",
    "../sessions/styles/row-states.css",
    "../sessions/styles/row-actions.css",
    "../sessions/styles/row-touch.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogRow {
  readonly host = input.required<CatalogGroupsHost>();
  readonly row = input.required<CatalogRowView>();
  readonly projectChild = input(false, { transform: booleanAttribute });

  protected readonly more = iconFor("moreHorizontal");
  protected readonly runVisibility = sessionRunVisibility;
  protected readonly badges = computed(() => ({ pullRequest: this.row().pullRequest }));
  protected readonly display = computed(() => ({
    catalogIdentityKey: this.row().identityKey,
    pullRequest: this.row().pullRequest,
  }));
  protected readonly menuOpen = computed(() =>
    this.host().catalogMenu.isOpenFor(this.row().catalogKey),
  );
  protected readonly menuLabel = computed(
    () => `${t("chat.sidebar.openSessionMenu")}: ${this.row().label}`,
  );

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => openCatalogSession(this.host().owner, this.row()));
  }

  protected openMenuFrom(event: MouseEvent | KeyboardEvent, trigger: HTMLElement | null): void {
    handleContextMenuEvent(event, trigger, (anchor, x, y) => this.openMenu(x, y, anchor));
  }

  protected openMenuBelow(event: MouseEvent, trigger: HTMLElement): void {
    event.stopPropagation();
    const { right, bottom } = trigger.getBoundingClientRect();
    this.openMenu(right, bottom + 4, trigger);
  }

  private openMenu(x: number, y: number, trigger: HTMLElement | null): void {
    this.host().catalogMenu.open(this.row().menu, x, y, trigger);
  }
}

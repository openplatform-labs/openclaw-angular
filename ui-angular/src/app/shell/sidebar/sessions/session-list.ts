import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { readPresenceEntries, resolveCurrentSelfUser } from "@ui/app/user-profile.ts";
import type { PersonHeaders } from "@ui/components/app-sidebar-session-render-types.ts";
import { sameSidebarPresentation } from "@ui/components/sidebar-projection-cache.ts";
import { areSessionCatalogsSettled } from "@ui/components/session-data-catalog.ts";
import {
  presenceViewerActivity,
  projectPresenceViewers,
  type PresenceActivity,
} from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createIntersectionObserver } from "../../../core/adapters/observers";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import type { CatalogGroupsHost } from "../catalogs/catalog-groups-host";
import { SessionCatalogGroups } from "../catalogs/session-catalog-groups";
import { SessionListFrame } from "./session-list-frame";
import { ownerReader, type SessionListHost } from "./session-list-host";
import { SessionSection } from "./session-section";

/**
 * Loads further sessions of the Gateway: those of every section, or the end of one plain list,
 * which then also continues when the button comes into view.
 */
@Component({
  selector: "app-roster-load-more",
  imports: [SessionRunSpinner],
  template: `
    <button
      #button
      type="button"
      class="sidebar-session-pagination__button"
      [disabled]="loading()"
      [attr.aria-busy]="loading()"
      (click)="load(button)"
    >
      @if (loading()) {
        <span class="session-run-spinner" aria-hidden="true"></span>
      }
      {{ label() }}
    </button>
  `,
  styleUrl: "./styles/pagination.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "sidebar-session-pagination sidebar-session-pagination--roster" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RosterLoadMore {
  readonly host = input.required<SessionListHost>();
  readonly loading = input(false, { transform: booleanAttribute });
  /** Runs when the pressed button has gone with the last page, and this component with it. */
  readonly focusList = input.required<() => void>();

  private readonly injector = inject(EnvironmentInjector);
  private returnsFocus = false;
  private stops: (() => void)[] = [];
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");
  private readonly plain = ownerReader(
    this.host,
    () => undefined,
  )((owner) => ({
    list: owner.effectiveSessionsGrouping() === "none",
    continues:
      owner.effectiveSessionsGrouping() === "none" && owner.effectiveSessionSortMode() !== "people",
  }));
  protected readonly label = computed(() =>
    t(
      this.loading()
        ? "common.loading"
        : this.plain().list
          ? "chat.selectors.loadMoreSessions"
          : "chat.selectors.loadMoreRosterSessions",
    ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.leave());
    createIntersectionObserver(
      () => [this.button().nativeElement],
      (entries) => {
        if (this.plain().continues && entries.some((entry) => entry.isIntersecting)) {
          void this.host().owner.loadMoreSidebarSessions();
        }
      },
    );
  }

  protected async load(button: HTMLButtonElement): Promise<void> {
    if (document.activeElement === button) {
      this.keepFocus(button);
    }
    await this.host().owner.loadMoreSidebarSessions();
    // A disabled button has lost the focus.
    if (this.returnsFocus && button.isConnected && document.activeElement === document.body) {
      afterNextRender(() => this.returnsFocus && button.focus({ preventScroll: true }), {
        injector: this.injector,
      });
    }
  }

  /** The list can drop the button some time after the last page has come. */
  private keepFocus(button: HTMLButtonElement): void {
    this.returnsFocus = true;
    const forget = (event: Event): void => {
      if (event.target !== button) {
        this.returnsFocus = false;
      }
    };
    this.stops.splice(0).forEach((stop) => stop());
    this.stops = [
      listen(document, "focusin", forget, true),
      listen(document, "pointerdown", forget, true),
    ];
  }

  private leave(): void {
    this.stops.forEach((stop) => stop());
    if (!this.returnsFocus) {
      return;
    }
    this.returnsFocus = false;
    const focusList = this.focusList();
    // Needs the injector of the application: the one of this component is gone.
    afterNextRender(
      () => {
        if (document.activeElement === document.body) {
          focusList();
        }
      },
      { injector: this.injector },
    );
  }
}

/** The sessions of the sidebar in their sections, with the catalogs of other tools between them. */
@Component({
  selector: "app-session-list",
  imports: [RosterLoadMore, SessionCatalogGroups, SessionListFrame, SessionSection, TranslatePipe],
  template: `
    <app-session-list-frame [host]="host()">
      <div #list class="sidebar-recent-sessions" tabindex="-1">
        @for (section of view().sections; track section.id) {
          @if (section.id.startsWith("catalog:")) {
            @if (catalogs().get(section.id); as catalog) {
              <app-session-catalog-groups [host]="host()" [catalog]="catalog" />
            }
          } @else {
            <app-session-section
              [host]="host()"
              [section]="section"
              [personHeaders]="personHeaders()"
            />
          }
        }
        @if (view().listButton) {
          <app-roster-load-more
            [host]="host()"
            [loading]="view().loading"
            [focusList]="focusList"
          />
        }
        @if (hint(); as hint) {
          <span class="sidebar-session-empty-hint">{{ hint | t }}</span>
        }
      </div>
    </app-session-list-frame>
  `,
  styleUrl: "./styles/list.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionList {
  readonly host = input.required<CatalogGroupsHost>();

  private readonly read = ownerReader(this.host, () => this.view());
  private readonly list = viewChild.required<ElementRef<HTMLElement>>("list");
  protected readonly focusList = (): void => {
    const list = this.list().nativeElement;
    if (list.isConnected) {
      list.focus({ preventScroll: true });
    }
  };

  protected readonly view = computed(() => this.host().list());
  protected readonly catalogs = computed(
    () =>
      new Map(
        this.host()
          .catalogs()
          .map((catalog) => [catalog.sectionId, catalog]),
      ),
  );
  protected readonly personHeaders = this.read((owner): PersonHeaders | undefined => {
    if (owner.sessionsGrouping !== "person") {
      return undefined;
    }
    const { presencePayload, presenceInstanceId } = owner.sessionData;
    const self = resolveCurrentSelfUser({
      snapshotUser: owner.sessionDataContext?.gateway.snapshot.selfUser,
      presenceEntries: readPresenceEntries(presencePayload),
      presenceInstanceId,
    });
    const presence = new Map<string, PresenceActivity>();
    for (const user of projectPresenceViewers(presencePayload, self, presenceInstanceId)) {
      if (user.identity?.type === "profile") {
        presence.set(user.identity.id, presenceViewerActivity(user));
      }
    }
    return {
      presence,
      selfProfileId: self?.identity?.type === "profile" ? self.identity.id : undefined,
    };
  }, sameSidebarPresentation);
  /** Why there is nothing to see, once the Gateway has said so. */
  protected readonly hint = this.read((owner, { empty, sections, listButton }) => {
    const { sessionData, sessionsStatusFilter } = owner;
    if (!empty) {
      return undefined;
    }
    if (sessionsStatusFilter === "archived") {
      return "sessionsView.noArchivedSessions";
    }
    const settled =
      owner.connected &&
      sessionData.sessionsResult !== null &&
      !sessionData.sessionsLoading &&
      !sessionData.sessionListError &&
      !listButton &&
      this.catalogs().size === 0 &&
      areSessionCatalogsSettled(sessionData);
    return settled &&
      sessionsStatusFilter === "active" &&
      (owner.sessionOwnerFilterActive || owner.sessionInvolvingMeFilterActive) &&
      sections.every((section) => section.totalRowCount === 0)
      ? "chat.sidebar.noActiveSessionsForFilter"
      : undefined;
  });
}

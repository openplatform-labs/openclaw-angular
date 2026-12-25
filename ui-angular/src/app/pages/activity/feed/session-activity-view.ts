import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { resolveIdentityHue } from "@ui/lib/identity-avatar.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { presenceViewerLabel, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { isSessionWorking } from "@ui/lib/session-run-state.ts";
import {
  ACTIVITY_TIME_FILTERS,
  activityRowIdentity,
  defaultTimeFilter,
  projectSessionActivity,
  sessionActivityLocation,
  timeFilterDays,
  type SessionActivityFilters,
} from "@ui/pages/activity/session-activity.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { RetryAction } from "../../../shared/settings-kit/links";
import { iconFor } from "../../../shared/ui/icons";
import { SearchField } from "../../../shared/ui/search-field";
import { ActivityProfileHeader } from "../person/profile-header";
import { ActivityProfileSkeleton } from "../person/profile-skeleton";
import { injectActivityProfileViewer } from "../person/profile-viewer";
import { ActivityUsageBlock } from "../person/usage-block";
import { ActivityDaySessions } from "./day-sessions";
import { ActivityLoadingRows } from "./loading-rows";
import { ActivityPeopleControl } from "./people-control";
import { ActivityPeriodMenu } from "./period-menu";
import { injectRequestState } from "./request-state";

registerEnglishCatalog(registerActivityEnglish);

const SEARCH_DEBOUNCE_MS = 200;
const READING_SETTLE_MS = 180;

export type SessionActivityViewProps = {
  readonly filters: SessionActivityFilters;
  readonly searchInputValue: string;
  readonly presenceViewers: readonly PresenceViewer[];
  readonly presentationRevision?: number;
  readonly result?: SessionsListResult;
  readonly read?: { readonly promise: Promise<void> };
  readonly loading: boolean;
  /** Keeps the place of the rows while the person is on their way. */
  readonly reserveProfile?: boolean;
  readonly retrying: boolean;
  readonly denied?: boolean;
  readonly runningLimit?: { readonly total: number };
  /** Rows that run, but do not match the filters or the page. */
  readonly runningExtras?: ReadonlySet<string>;
  readonly runningUnavailable?: boolean;
  readonly runningRetrying?: boolean;
  readonly initialReadPending?: boolean;
  readonly recentPending?: boolean;
  readonly error?: string;
  readonly onRunningRetry?: () => void;
  readonly onRetry: () => void;
  readonly onFiltersChange: (filters: SessionActivityFilters) => void;
  readonly onSummaryRetry?: (row: GatewaySessionRow) => void;
};

type Day = { readonly key: "running" | "recent"; readonly sessions: readonly GatewaySessionRow[] };
type ReadingList = { readonly scope: string | undefined; readonly days: readonly Day[] };
type ListReturn = { readonly search: string; readonly offset: number };

/** What runs comes first, then everything else, without headings for the days. */
function groupSessions(sessions: readonly GatewaySessionRow[]): Day[] {
  const groups: Day[] = [
    { key: "running", sessions: sessions.filter(isSessionWorking) },
    { key: "recent", sessions: sessions.filter((row) => !isSessionWorking(row)) },
  ];
  return groups.filter((group) => group.sessions.length > 0);
}

/** The sessions of everybody, or the page of one person with their sessions. */
@Component({
  selector: "app-session-activity-view",
  imports: [
    ActivityDaySessions,
    ActivityLoadingRows,
    ActivityPeopleControl,
    ActivityPeriodMenu,
    ActivityProfileHeader,
    ActivityProfileSkeleton,
    ActivityUsageBlock,
    IconDirective,
    NgTemplateOutlet,
    RetryAction,
    SearchField,
    TranslatePipe,
  ],
  templateUrl: "./session-activity-view.html",
  styleUrls: ["../styles/feed.css", "../styles/person-page.css", "../styles/recap.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-feed", "[class.activity-feed--profile]": "profile()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActivityView {
  readonly view = input.required<SessionActivityViewProps>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>("main");
  private readonly peopleControl = viewChild(ActivityPeopleControl);
  protected readonly backIcon = iconFor("chevronLeft");

  private readonly filters = computed(() => this.view().filters);
  private readonly result = computed(() => this.view().result);
  protected readonly profile = computed(() => Boolean(this.filters().personId));
  protected readonly scope = computed(() => {
    const { personId, query, time } = this.filters();
    return JSON.stringify([personId, query, time]);
  });
  protected readonly projection = computed(() => projectSessionActivity(this.result()));
  private readonly groups = computed(() => groupSessions(this.projection().sessions));

  // ------------------------------------------------------------------------- What the reader sees

  /** The scope whose list somebody has scrolled: its rows keep their order. */
  protected readonly readingScope = signal<string | undefined>(undefined);
  private page: HTMLElement | null = null;
  private offset = 0;
  private readonly settleReading = createTimeout(() => {
    if (this.measureOffset() <= 1) {
      this.readingScope.set(undefined);
    }
  }, READING_SETTLE_MS);

  /** Where the list was left for a person, to come back to. */
  protected readonly listReturn = linkedSignal<string | null, ListReturn>({
    source: () => (this.profile() ? null : sessionActivityLocation(this.filters()).search),
    computation: (search, previous) => {
      const last = previous?.value;
      if (search === null) {
        return { search: last?.search ?? "", offset: this.offset };
      }
      return last?.search === search ? last : { search, offset: 0 };
    },
  });
  /** The place that the rows of a person keep while they are read again. */
  protected readonly profileOffset = computed(() => {
    this.view();
    return this.offset;
  });
  protected readonly backHref = computed(
    () => pathForRoute("activity", this.context.basePath) + this.listReturn().search,
  );

  private readonly list = linkedSignal<
    { query: string | undefined; groups: readonly Day[]; held: boolean },
    ReadingList
  >({
    source: () => {
      const query = this.view().initialReadPending ? undefined : this.scope();
      return {
        query,
        groups: this.groups(),
        held: Boolean(query && this.readingScope() === query && this.result()),
      };
    },
    computation: ({ query, groups, held }, previous) => {
      const last = previous?.value;
      if (!held || last?.scope !== query || !last?.days.length) {
        return { scope: query, days: groups };
      }
      const rows = new Map(
        groups.flatMap((group) => group.sessions.map((row) => [activityRowIdentity(row), row])),
      );
      const kept = last.days.flatMap((day) =>
        day.sessions.flatMap((row) => rows.get(activityRowIdentity(row)) ?? []),
      );
      return { scope: query, days: groupSessions(kept) };
    },
  });
  // What runs could not be read: the section stays, so that the list does not look complete.
  protected readonly days = computed((): readonly Day[] => {
    const { days } = this.list();
    return this.view().runningUnavailable && !days.some((day) => day.key === "running")
      ? [{ key: "running", sessions: [] }, ...days]
      : days;
  });
  protected readonly shownCount = computed(() => {
    const extras = this.view().runningExtras;
    return this.list()
      .days.flatMap((day) => day.sessions)
      .filter((row) => !extras?.has(activityRowIdentity(row))).length;
  });
  protected readonly emptyText = computed(() => {
    const { personId, query, time } = this.filters();
    if (query.trim() || personId) {
      return t("activityFeed.noSessions");
    }
    return t(
      time === ACTIVITY_TIME_FILTERS.at(-1)
        ? "activityFeed.noSessionsInLongestPeriod"
        : "activityFeed.noSessionsInPeriod",
      { days: String(timeFilterDays(time)) },
    );
  });

  // ------------------------------------------------------------------------- People

  private readonly onlineById = computed(
    () =>
      new Map(
        this.view().presenceViewers.flatMap((person) =>
          person.identity ? [[person.identity.id, person] as const] : [],
        ),
      ),
  );
  protected readonly people = computed(() =>
    this.projection().people.map((person) => {
      const online = this.onlineById().get(person.id);
      return online ? { ...person, ...online, count: person.count } : person;
    }),
  );
  private readonly profileReference = computed(() => {
    const { denied, result, loading, reserveProfile, error, filters } = this.view();
    return !denied && (result || loading || reserveProfile || error) ? filters.personId : null;
  });
  protected readonly identity = linkedSignal<
    { personId: string | null; known: PresenceViewer | undefined; involved: boolean },
    PresenceViewer | null
  >({
    source: () => {
      const personId = this.profileReference();
      return {
        personId,
        known: personId
          ? (this.onlineById().get(personId) ??
            this.projection().people.find((person) => person.id === personId))
          : undefined,
        involved: personId !== null && this.result()?.involvingProfileId === personId,
      };
    },
    computation: ({ personId, known, involved }, previous) => {
      if (!personId) {
        return null;
      }
      const last = previous?.value;
      return (
        known ??
        (last?.id === personId ? last : undefined) ??
        (involved
          ? { id: personId, identity: { type: "profile", id: personId }, watchedSessions: [] }
          : null)
      );
    },
  }).asReadonly();
  protected readonly pendingProfile = computed(() => {
    const { result, error } = this.view();
    return !result && !error && this.profileReference() !== null;
  });
  private readonly profileViewer = injectActivityProfileViewer(
    () => (this.result() ? (this.identity()?.id ?? null) : this.profileReference()),
    this.onlineById,
  );
  protected readonly shownPerson = computed(() => {
    const identity = this.identity();
    return identity?.name ? identity : (this.profileViewer() ?? identity);
  });
  protected readonly hue = computed(() => {
    const id = this.shownPerson()?.id;
    return id ? String(resolveIdentityHue({ id })) : null;
  });
  protected readonly viewing = computed(() => new Set(this.identity()?.watchedSessions ?? []));
  protected readonly profileSearchLabel = computed(() => {
    const person = this.shownPerson();
    return person
      ? t("activity.profile.search", { name: presenceViewerLabel(person) })
      : t("activityFeed.searchPlaceholder");
  });

  // ------------------------------------------------------------------------- Loading and errors

  private readonly request = injectRequestState(() => this.view().read);
  protected readonly feedback = computed((): { error?: string; pending: boolean } => {
    const request = this.request();
    switch (request.status) {
      case "pending":
        return { pending: true };
      case "failed":
        return { error: formatUiError(request.error), pending: false };
      default:
        return { error: this.view().error, pending: this.view().loading };
    }
  });
  protected readonly loading = computed(() => {
    const { result, denied, error, loading, reserveProfile } = this.view();
    const { status } = this.request();
    if (result || denied || error || status === "failed") {
      return undefined;
    }
    return status === "pending" || loading ? "busy" : reserveProfile ? "reserved" : undefined;
  });
  protected readonly restoring = computed(
    () =>
      this.view().initialReadPending === true && !this.profile() && this.listReturn().offset > 0,
  );
  protected readonly pendingRows = computed(
    () => this.view().recentPending === true || this.restoring(),
  );

  // ------------------------------------------------------------------------- Filters

  private pendingSearch: { query: string; scope: string } | undefined;
  private readonly searchTimer = createTimeout(() => {
    if (this.pendingSearch?.scope === this.scope()) {
      this.changeFilters({});
    }
    this.pendingSearch = undefined;
  }, SEARCH_DEBOUNCE_MS);
  private focusPeople = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Before the template: remembers the list while it is there.
    effect(() => void this.listReturn());

    afterNextRender(() => {
      const main = this.main().nativeElement;
      this.page = main.closest<HTMLElement>("main.content");
      const scroll = () => this.scrolled();
      scroll();
      destroyRef.onDestroy(listen(main, "scroll", scroll, { passive: true }));
      if (this.page) {
        destroyRef.onDestroy(listen(this.page, "scroll", scroll, { passive: true }));
      }
    });

    // A person starts at the top; the list comes back where it was left.
    let shown: boolean | undefined;
    afterRenderEffect(() => {
      const profile = this.profile();
      if (profile === shown) {
        return;
      }
      const returned = shown === true && !profile;
      shown = profile;
      untracked(() => {
        const main = this.main().nativeElement;
        const page = main.closest<HTMLElement>("main.content");
        const target = page && getComputedStyle(page).overflowY === "auto" ? page : main;
        target.scrollTop = profile ? 0 : this.listReturn().offset;
        if (returned && this.focusPeople) {
          this.focusPeople = false;
          this.peopleControl()?.focus({ preventScroll: true });
        }
      });
    });
  }

  protected changeSearch(query: string): void {
    if (!query) {
      this.changeFilters({ query });
      return;
    }
    this.pendingSearch = { query, scope: this.scope() };
    this.searchTimer.schedule();
  }

  protected selectPerson(personId: string | null): void {
    this.changeFilters({ personId, time: defaultTimeFilter(personId) });
  }

  protected selectTime(time: SessionActivityFilters["time"]): void {
    this.changeFilters({ time });
  }

  protected back(event: MouseEvent): void {
    // Pressed with the keyboard, the link gives its focus to what opened the person.
    this.focusPeople = event.detail === 0 && shouldHandleNavigationClick(event);
  }

  protected retryRunning(): void {
    const { onRunningRetry, onRetry } = this.view();
    (onRunningRetry ?? onRetry)();
  }

  private changeFilters(changes: Partial<SessionActivityFilters>): void {
    const query =
      this.pendingSearch?.scope === this.scope()
        ? this.pendingSearch.query
        : this.view().searchInputValue;
    this.pendingSearch = undefined;
    this.searchTimer.cancel();
    this.view().onFiltersChange({ ...this.filters(), query, ...changes });
  }

  private measureOffset(): number {
    this.offset = Math.max(this.main().nativeElement.scrollTop, this.page?.scrollTop ?? 0);
    return this.offset;
  }

  private scrolled(): void {
    if (this.measureOffset() > 1) {
      this.settleReading.cancel();
      this.readingScope.set(this.scope());
    } else {
      this.settleReading.schedule();
    }
  }
}

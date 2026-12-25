import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { PersonActivityData } from "@ui/components/person-activity-data.ts";
import {
  personActivityLink,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import {
  presenceMatchesProfile,
  presenceUserLabel,
  presenceViewerActivity,
  presenceViewerLastActivity,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";
import { getLocale, i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  resolveSessionPreferredFace,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import {
  canonicalUiSessionKeyForPersistence,
  normalizeAgentId,
  parseAgentSessionKey,
} from "@ui/lib/sessions/session-key.ts";
import { isSubagentsPanelSession } from "@ui/pages/chat/chat-spawned-subagent.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ElapsedTime } from "../ui/elapsed-time";
import { AvatarStatus } from "./avatar-status";
import { HoverMarquee } from "./hover-marquee";
import { ViewerAvatar } from "./viewer-avatar";

registerEnglishCatalog(registerChatComposerEnglish);

type NavigationOptions = ReturnType<typeof sessionNavigationTarget>["options"];
type ScopedSession = { readonly row: GatewaySessionRow; readonly agentId: string };
type SessionScope = Pick<PersonCardInput, "mainKey" | "globalScope" | "watchAgentId">;

export type PersonCardInput = {
  user: PresenceViewer;
  /** Names the card when it is not the name of `user`. */
  ariaName?: string;
  sessionData: PersonActivityData | undefined;
  watchAgentId: string;
  mainKey: string;
  globalScope: boolean;
  routing: PersonActivityRouting;
  openSession: (row: GatewaySessionRow, agentId: string, options: NavigationOptions) => void;
};

/** How many sessions a list of the card shows. */
const SESSIONS = 3;

function sessionIdentity(key: string, agentId: string, input: SessionScope): string {
  const parsed = parseAgentSessionKey(key);
  const scope = parsed?.agentId ?? normalizeAgentId(agentId);
  const canonical = canonicalUiSessionKeyForPersistence(
    {
      agentsList: {
        defaultId: scope,
        mainKey: input.mainKey,
        scope: input.globalScope ? "global" : "agent",
      },
    },
    parsed || key.toLowerCase() === "global" ? key : `agent:${scope}:${key}`,
  );
  return `${scope}\u0000${canonical}`;
}

const identityOf = ({ row, agentId }: ScopedSession, input: SessionScope) =>
  sessionIdentity(row.key, agentId, input);

type PersonSessions = {
  readonly viewing: readonly ScopedSession[];
  readonly recent: readonly ScopedSession[];
  /** The recent sessions keep the order in which they were shown first. */
  readonly recentKeys?: readonly string[];
};

function personSessions(input: PersonCardInput, shown?: readonly string[]): PersonSessions {
  const preview = input.sessionData?.sessions;
  if (preview?.status !== "ready") {
    return { viewing: [], recent: [], recentKeys: shown };
  }
  const sessions = new Map<string, ScopedSession>();
  for (const row of preview.result.sessions) {
    const agentId = parseAgentSessionKey(row.key)?.agentId ?? row.agentId ?? input.watchAgentId;
    const key = sessionIdentity(row.key, agentId, input);
    if (!sessions.has(key)) {
      sessions.set(key, { row, agentId });
    }
  }
  const pick = (keys: Iterable<string>) => [...keys].flatMap((key) => sessions.get(key) ?? []);
  const newestFirst = (a: ScopedSession, b: ScopedSession) =>
    (b.row.updatedAt ?? 0) - (a.row.updatedAt ?? 0) ||
    identityOf(a, input).localeCompare(identityOf(b, input));
  const watched = new Set(
    input.user.watchedSessions.map((key) => sessionIdentity(key, input.watchAgentId, input)),
  );
  const own = (shown ? pick(shown) : [...sessions.values()].toSorted(newestFirst)).filter(
    (session) =>
      !watched.has(identityOf(session, input)) &&
      !isSubagentsPanelSession(session.row) &&
      [session.row.owner?.actor, session.row.createdActor].some((actor) =>
        presenceMatchesProfile(input.user, actor?.identity),
      ),
  );
  const recent = own.slice(0, SESSIONS);
  return {
    viewing: pick(watched).toSorted(newestFirst).slice(0, SESSIONS),
    recent,
    recentKeys: recent.map((session) => identityOf(session, input)),
  };
}

/** How long ago something was. The date is the tooltip: as a name it would read "Idle for 12/25". */
@Component({
  selector: "app-person-elapsed",
  imports: [ElapsedTime],
  template: `
    <time [attr.datetime]="iso()" [attr.title]="date()"
      ><app-elapsed-time [startMs]="timestamp()" singleUnit
    /></time>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PersonElapsed {
  readonly timestamp = input.required<number>();
  protected readonly iso = computed(() => new Date(this.timestamp()).toISOString());
  protected readonly date = computed(() => new Date(this.timestamp()).toLocaleString(getLocale()));
}

/** The time where the person is, while it differs from the time here. */
@Component({
  selector: "app-person-local-time",
  template: `
    @if (phrase(); as phrase) {
      <span class="person-activity-card__clock" [attr.title]="zone()">
        <span class="person-activity-card__separator">·</span>{{ phrase.before
        }}<strong>{{ phrase.value }}</strong
        >{{ phrase.after }}
      </span>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PersonLocalTime {
  readonly zone = input.required<string>();
  private readonly now = createVisibleTime(1_000);
  private readonly formats = computed(() => {
    const options = { hour: "numeric", minute: "2-digit" } as const;
    const locale = getLocale();
    try {
      return {
        theirs: new Intl.DateTimeFormat(locale, { ...options, timeZone: this.zone() }),
        ours: new Intl.DateTimeFormat(locale, options),
      };
    } catch {
      // The browser does not know the time zone.
      return undefined;
    }
  });
  private readonly time = computed(() => {
    const formats = this.formats();
    const theirs = formats?.theirs.format(this.now());
    return theirs === formats?.ours.format(this.now()) ? undefined : theirs;
  });
  protected readonly phrase = computed(() => {
    const value = this.time();
    if (!value) {
      return undefined;
    }
    const text = t("presence.card.localTime", { time: value });
    const at = text.indexOf(value);
    return at < 0
      ? { before: text, value: "", after: "" }
      : { before: text.slice(0, at), value, after: text.slice(at + value.length) };
  });
}

@Component({
  selector: "app-person-sessions",
  imports: [HoverMarquee, PersonElapsed, TranslatePipe],
  template: `
    @if (recent() || links().length > 0) {
      <section class="person-activity-card__section">
        <h3>{{ (recent() ? "presence.card.recentSessions" : "presence.card.viewingNow") | t }}</h3>
        @if (links().length > 0) {
          <div class="person-activity-card__sessions">
            @for (link of links(); track link.key) {
              <a
                class="person-activity-card__session session-row-host"
                [attr.href]="link.href"
                (click)="link.open($event)"
              >
                <app-hover-marquee
                  class="person-activity-card__session-name"
                  [delay]="250"
                  [speed]="80"
                  >{{ link.name }}</app-hover-marquee
                >
                @if (link.updatedAt; as updatedAt) {
                  <span class="person-activity-card__session-age">
                    <app-person-elapsed [timestamp]="updatedAt" />
                  </span>
                }
              </a>
            }
          </div>
        } @else {
          <p class="person-activity-card__muted" role="status">
            @switch (input().sessionData?.sessions?.status) {
              @case ("loading") {
                <span class="sr-only">{{ "common.loading" | t }}</span>
                <span
                  class="skeleton skeleton-line--medium person-activity-card__skeleton"
                  aria-hidden="true"
                ></span>
              }
              @case ("ready") {
                {{ "presence.card.noRecentSessions" | t }}
              }
              @default {
                {{ "presence.card.recentSessionsUnavailable" | t }}
              }
            }
          </p>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PersonSessionList {
  readonly input = input.required<PersonCardInput>();
  readonly sessions = input.required<readonly ScopedSession[]>();
  /** The own sessions, and not those that the person watches. */
  readonly recent = input(false, { transform: booleanAttribute });

  protected readonly links = computed(() => {
    i18nRevision();
    const input = this.input();
    return this.sessions().map((session) => {
      const { row, agentId } = session;
      const { href, options } = sessionNavigationTarget({
        face: resolveSessionPreferredFace(row),
        sessionKey: row.key,
        fallbackAgentId: agentId,
        basePath: input.routing.basePath,
        row,
        mainKey: input.mainKey,
      });
      return {
        key: identityOf(session, input),
        name: resolveSessionDisplayName(row.key, row),
        updatedAt: row.updatedAt,
        href,
        open: (event: MouseEvent) =>
          handleNavigationClick(event, () => input.openSession(row, agentId, options)),
      };
    });
  });
}

/**
 * Who a person is, whether they are here, and the sessions they look at or worked on last. It
 * fills a hover card; `mountPersonActivityCard()` mounts it in one and names it.
 */
@Component({
  selector: "openclaw-person-activity-card",
  imports: [
    AvatarStatus,
    PersonElapsed,
    PersonLocalTime,
    PersonSessionList,
    TranslatePipe,
    ViewerAvatar,
  ],
  template: `
    @let user = input().user;
    <div class="person-activity-card">
      <header class="person-activity-card__header">
        <openclaw-avatar-status
          class="person-activity-card__avatar"
          [activity]="user.entries?.length ? activity() : undefined"
        >
          <openclaw-viewer-avatar variant="footer" decorative [user]="user" />
        </openclaw-avatar-status>
        <div class="person-activity-card__identity">
          <div class="person-activity-card__name">
            <h2 [attr.title]="label().name">{{ label().name }}</h2>
            @if (user.isGuest) {
              <span class="person-activity-card__guest">{{ "presence.card.guest" | t }}</span>
            }
          </div>
          @if (user.entries; as entries) {
            <span class="person-activity-card__status">
              @if (entries.length === 0) {
                {{ "presence.offline" | t }}
              } @else {
                @if (activity() === "active") {
                  {{ "presence.active" | t }}
                } @else if (activity() === "idle") {
                  {{ "presence.card.idleFor" | t }}
                  <app-person-elapsed [timestamp]="lastActivityAt()!" />
                } @else {
                  {{ "presence.rosterTitle" | t }}
                }
                @if (zone(); as zone) {
                  <app-person-local-time [zone]="zone" />
                }
              }
            </span>
          }
        </div>
        @if (label().isSharedOwner) {
          <p class="person-activity-card__hint">{{ "presence.sharedOwner.hint" | t }}</p>
        }
      </header>
      <app-person-sessions [input]="input()" [sessions]="sessions().viewing" />
      <app-person-sessions recent [input]="input()" [sessions]="sessions().recent" />
      @if (activityLink(); as link) {
        <a
          class="person-activity-card__activity"
          [attr.href]="link.href"
          (click)="link.open($event)"
          >{{ "presence.card.viewActivity" | t }}</a
        >
      }
    </div>
  `,
  styleUrl: "./styles/person-activity-card.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonActivityCard {
  readonly input = input.required<PersonCardInput>();

  private readonly user = computed(() => this.input().user);
  protected readonly label = computed(() => {
    i18nRevision();
    return presenceUserLabel(this.user(), t("presence.card.person"));
  });
  protected readonly activityLink = computed(() =>
    personActivityLink(this.user().identity?.id, this.input().routing, this.label().name),
  );
  protected readonly activity = computed(() => presenceViewerActivity(this.user()));
  protected readonly lastActivityAt = computed(() => presenceViewerLastActivity(this.user()));
  /** Of the place where the person was active last. */
  protected readonly zone = computed(() =>
    (this.user().entries ?? [])
      .filter((entry) => entry.timeZone?.trim())
      .toSorted((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))[0]
      ?.timeZone?.trim(),
  );
  protected readonly sessions = linkedSignal<PersonCardInput, PersonSessions>({
    source: this.input,
    computation: (input, previous) => personSessions(input, previous?.value.recentKeys),
  });
}

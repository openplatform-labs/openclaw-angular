import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  numberAttribute,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type {
  SessionParticipant,
  SessionParticipantIdentity,
} from "@openclaw/gateway-protocol/schema/session-participant";
import type { AuthenticatedUser } from "@ui/app/user-profile.ts";
import {
  personActivityLink,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import { sessionParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import { projectPresenceViewers, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { Tooltip } from "../floating/tooltip.directive";
import {
  EMPTY_VIEWER_IDENTITIES,
  registerViewerFacepile,
} from "../session-view/viewer-facepile-registry";
import { ParticipantAvatar } from "./participant-avatar";
import { viewerLabel, type FacepileUser } from "./viewer-avatar";

/** Hands a link to its owner while it is mounted, for example to open a card beside it. */
export type RegisterPersonLink = (element: HTMLAnchorElement) => (() => void) | undefined;

@Directive({ selector: "a[appRegisterPersonLink]" })
class PersonLinkRegistration {
  readonly appRegisterPersonLink = input.required<RegisterPersonLink | undefined>();

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLAnchorElement>>(ElementRef);
    effect((onCleanup) => {
      const register = this.appRegisterPersonLink();
      const release = untracked(() => register?.(nativeElement));
      onCleanup(() => release?.());
    });
  }
}

/** The names are in the document already. */
const TOOLTIP = { describe: false } as const;

/**
 * The people in a session as a stack of avatars, with "+2" for those that do not fit.
 *
 * It shows who the presence of the gateway (`presencePayload`) says is watching `sessionKey`,
 * or a list that does not change by itself: `staticParticipants` or `staticUsers`. With
 * `personActivity` a person with a profile is a link to their activity. `appearance="header"` is
 * the look of a chat's header: side by side, each with a ring in the person's colour.
 */
@Component({
  selector: "openclaw-viewer-facepile",
  imports: [ParticipantAvatar, PersonLinkRegistration, Tooltip],
  template: `
    @if (people().length > 0) {
      <span
        class="viewer-facepile viewer-facepile--session"
        role="group"
        [class.viewer-facepile--header]="appearance() === 'header'"
        [attr.data-viewer-count]="total()"
        [attr.aria-label]="names()"
      >
        @for (person of shown(); track person.key) {
          @if (person.link; as link) {
            <span class="viewer-facepile__tooltip-anchor">
              <a
                class="person-activity-avatar-link"
                [attr.href]="link.href"
                [appTooltip]="person.label"
                [appTooltipOptions]="tooltip"
                [appRegisterPersonLink]="registerLink()"
                (click)="link.open($event)"
              >
                <openclaw-participant-avatar
                  [user]="person.user"
                  [ring]="appearance() === 'header'"
                  [markAsViewer]="!staticParticipants()"
                />
              </a>
            </span>
          } @else {
            <span
              class="viewer-facepile__tooltip-anchor"
              [appTooltip]="person.label"
              [appTooltipOptions]="tooltip"
            >
              <openclaw-participant-avatar
                [user]="person.user"
                [ring]="appearance() === 'header'"
                [markAsViewer]="!staticParticipants()"
              />
            </span>
          }
        }
        @if (hidden() > 0) {
          <span
            class="viewer-facepile__tooltip-anchor"
            [appTooltip]="hiddenLabel()"
            [appTooltipOptions]="tooltip"
          >
            <span
              class="viewer-avatar viewer-avatar--overflow"
              role="img"
              [attr.aria-label]="hiddenLabel()"
              >+{{ hidden() }}</span
            >
          </span>
        }
      </span>
    }
  `,
  styleUrl: "./styles/viewer-facepile.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ViewerFacepile {
  readonly presencePayload = input<unknown>();
  readonly selfUser = input<AuthenticatedUser | null>();
  readonly selfInstanceId = input<string>();
  readonly sessionKey = input<string>();
  readonly excludeIdentities =
    input<readonly SessionParticipantIdentity[]>(EMPTY_VIEWER_IDENTITIES);
  readonly staticParticipants = input<readonly SessionParticipant[]>();
  readonly staticUsers = input<readonly PresenceViewer[]>();
  readonly maxVisible = input(3, { transform: numberAttribute });
  /** Counts "+2" as one of `maxVisible`. */
  readonly overflowInSlots = input(false, { transform: booleanAttribute });
  /** How many there are, when the list holds only some of them. */
  readonly totalCount = input<number>();
  readonly personActivity = input<PersonActivityRouting>();
  readonly registerLink = input<RegisterPersonLink>();
  readonly appearance = input<"session" | "header">("session");

  protected readonly tooltip = TOOLTIP;
  protected readonly people = computed((): readonly FacepileUser[] => {
    const participants = this.staticParticipants();
    if (participants) {
      return participants.map(({ identity, label, avatarUrl }) => ({
        identity,
        id: identity.id,
        name: label,
        avatarUrl,
        watchedSessions: [],
      }));
    }
    return (
      this.staticUsers() ??
      projectPresenceViewers(
        this.presencePayload(),
        this.selfUser(),
        this.selfInstanceId(),
        this.sessionKey(),
        this.excludeIdentities(),
      )
    );
  });
  protected readonly total = computed(() => Math.max(this.people().length, this.totalCount() ?? 0));
  private readonly visibleCount = computed(() => {
    const slots = this.maxVisible();
    return Math.min(
      this.people().length,
      this.overflowInSlots() && this.total() > slots ? slots - 1 : slots,
    );
  });
  protected readonly shown = computed(() =>
    this.people()
      .slice(0, this.visibleCount())
      .map((user) => {
        const label = viewerLabel(user);
        const { identity } = user;
        return {
          key: identity ? sessionParticipantIdentityKey(identity) : `raw:${user.id}`,
          user,
          label,
          link:
            identity?.type === "profile"
              ? personActivityLink(identity.id, this.personActivity(), label)
              : null,
        };
      }),
  );
  protected readonly names = computed(() => this.people().map(viewerLabel).join(", "));
  protected readonly hidden = computed(() => this.total() - this.visibleCount());
  protected readonly hiddenLabel = computed(() => {
    const hidden = this.people().slice(this.visibleCount());
    return hidden.length === this.hidden()
      ? hidden.map(viewerLabel).join("\n")
      : t("sessionHovercard.moreParticipantsLabel", { count: String(this.hidden()) });
  });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    inject(DestroyRef).onDestroy(
      registerViewerFacepile(nativeElement, () => untracked(this.sessionKey)),
    );
  }
}

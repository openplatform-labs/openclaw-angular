import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import type { SidebarSessionHovercardRow } from "@ui/components/app-sidebar-session-types.ts";
import {
  personActivityLink,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import { participantLabel, sessionAttribution } from "@ui/components/session-hovercard.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { sessionOwnerInitials } from "@ui/lib/session-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../floating/tooltip.directive";
import { PersonAvatarLink, PersonName } from "../../identity/person-link";
import { ViewerAvatar, type FacepileUser } from "../../identity/viewer-avatar";
import { ViewerFacepile } from "../../identity/viewer-facepile";
import { ChannelAvatar } from "../../ui/channel-avatar";

export type SessionHovercardAvatarAuth = {
  authTokens: readonly string[];
  authReady: boolean;
};

const MAX_VISIBLE_PARTICIPANTS = 4;
const OTHERS_TOOLTIP = {
  describe: false,
  openOnClick: true,
  class: "session-hovercard__participants-tooltip",
} as const;

/** Who started the session and who else is in it. */
@Component({
  selector: "app-session-hovercard-attribution",
  imports: [
    ChannelAvatar,
    PersonAvatarLink,
    PersonName,
    Tooltip,
    TranslatePipe,
    ViewerAvatar,
    ViewerFacepile,
  ],
  template: `
    @if (attribution(); as shown) {
      <div class="session-hovercard__attribution" [attr.aria-label]="label()">
        <span class="session-hovercard__attribution-copy">
          <openclaw-person-name
            class="session-hovercard__attribution-name"
            [label]="shown.primaryLabel"
            [link]="primaryLink()"
          />
          @if (shown.otherCount > 0) {
            @if (others().length > 0) {
              <button
                type="button"
                class="session-hovercard__attribution-others"
                [appTooltip]="menu"
                [appTooltipOptions]="othersTooltip"
                [attr.aria-label]="
                  'sessionHovercard.moreParticipantsLabel' | t: { count: '' + shown.otherCount }
                "
              >
                {{ othersText() }}
              </button>
            } @else {
              <span class="session-hovercard__attribution-others">{{ othersText() }}</span>
            }
          }
        </span>
        <span class="session-hovercard__attribution-avatars">
          <openclaw-person-avatar-link [link]="primaryLink()">
            @if (shown.creator && row()?.channelAvatarUrl) {
              <span class="session-hovercard__creator-avatar" aria-hidden="true">
                <app-channel-avatar
                  [routeUrl]="row()?.channelAvatarUrl"
                  [authTokens]="avatarAuth()?.authTokens ?? []"
                  [authReady]="avatarAuth()?.authReady ?? false"
                >
                  @if (creatorInitials(); as initials) {
                    <span class="session-hovercard__creator-avatar-fallback">{{ initials }}</span>
                  }
                </app-channel-avatar>
              </span>
            } @else if (primaryUser(); as user) {
              <span class="session-hovercard__creator-avatar" aria-hidden="true">
                <openclaw-viewer-avatar [user]="user" [identity]="user.identity" decorative />
              </span>
            }
          </openclaw-person-avatar-link>
          @if (others().length > 0) {
            <openclaw-viewer-facepile
              [staticParticipants]="others()"
              [totalCount]="shown.otherCount"
              [maxVisible]="visibleOthers()"
              [personActivity]="personActivity()"
            />
          }
        </span>
      </div>
      <ng-template #menu>
        <div
          class="session-hovercard__participant-menu"
          role="list"
          [attr.aria-label]="
            'sessionHovercard.moreParticipantsLabel' | t: { count: '' + shown.otherCount }
          "
        >
          @for (person of otherLinks(); track person.key) {
            <div role="listitem">
              <openclaw-person-name
                class="session-hovercard__participant-link"
                [label]="person.label"
                [link]="person.link"
              />
            </div>
          }
          @if (unresolved() > 0) {
            <div class="session-hovercard__more" role="listitem">
              {{ "sessionHovercard.moreParticipantsLabel" | t: { count: "" + unresolved() } }}
            </div>
          }
        </div>
      </ng-template>
    }
  `,
  styleUrl: "./styles/session-hovercard-attribution.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionHovercardAttribution {
  readonly row = input<SidebarSessionHovercardRow>();
  readonly selfUserId = input<string>();
  readonly avatarAuth = input<SessionHovercardAvatarAuth>();
  readonly personActivity = input<PersonActivityRouting>();

  protected readonly othersTooltip = OTHERS_TOOLTIP;
  protected readonly attribution = computed(() => {
    const row = this.row();
    return row && sessionAttribution(row, this.selfUserId());
  });
  protected readonly creatorInitials = computed(() => {
    const creator = this.attribution()?.creator;
    return creator ? sessionOwnerInitials(creator) : "";
  });
  protected readonly primaryLink = computed(() => {
    const { primaryIdentity, primaryLabel } = this.attribution() ?? {};
    return primaryIdentity?.type === "profile"
      ? personActivityLink(primaryIdentity.id, this.personActivity(), primaryLabel)
      : null;
  });
  protected readonly primaryUser = computed((): FacepileUser | undefined => {
    const shown = this.attribution();
    const person = shown?.creator ?? shown?.participants[0];
    if (!person) {
      return undefined;
    }
    const { identity } = person;
    return {
      identity,
      id: ("id" in person ? person.id : undefined) ?? identity?.id ?? "",
      name: person.label,
      avatarUrl: person.avatarUrl,
      watchedSessions: [],
    };
  });
  /** Everybody but the person who is named. */
  protected readonly others = computed((): readonly SessionParticipant[] => {
    const shown = this.attribution();
    return shown ? (shown.creator ? shown.participants : shown.participants.slice(1)) : [];
  });
  protected readonly otherLinks = computed(() =>
    this.others().map((participant) => {
      const { identity } = participant;
      const label = participantLabel(participant);
      return {
        key: JSON.stringify(identity),
        label,
        link:
          identity.type === "profile"
            ? personActivityLink(identity.id, this.personActivity(), label)
            : null,
      };
    }),
  );
  protected readonly visibleOthers = computed(() =>
    Math.min(this.others().length, MAX_VISIBLE_PARTICIPANTS),
  );
  protected readonly unresolved = computed(() =>
    Math.max(0, (this.attribution()?.otherCount ?? 0) - this.others().length),
  );
  protected readonly othersText = computed(() => {
    const count = this.attribution()?.otherCount ?? 0;
    return t(
      count === 1 ? "sessionHovercard.attributionOther" : "sessionHovercard.attributionOthers",
      { count: String(count) },
    );
  });
  protected readonly label = computed(() => {
    const shown = this.attribution();
    const count = shown?.otherCount ?? 0;
    return [
      shown?.primaryLabel,
      count > 0 ? t("sessionHovercard.moreParticipantsLabel", { count: String(count) }) : "",
    ]
      .filter(Boolean)
      .join(", ");
  });
}

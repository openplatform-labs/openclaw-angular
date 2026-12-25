import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import type { SessionParticipantIdentity } from "@openclaw/gateway-protocol/schema/session-participant";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { resolveSessionYieldWaitLabel } from "@ui/components/session-leading-indicator.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { SessionOwnerChip } from "../identity/session-owner-chip";
import { ChannelAvatar } from "../ui/channel-avatar";
import { SessionAttentionIcon } from "./session-attention-icon";
import { SessionGlyph, SessionMessageWaitIcon, type SessionRunVisibility } from "./session-glyph";
import { SessionIcon } from "./session-icon";
import { SessionUnreadDot } from "./session-unread-dot";

export type SessionLeadingProps = {
  session: SidebarRecentSession;
  ownerActor?: SessionCreatedActor | null;
  /** The row shows runs, attention and unread messages at its end. */
  trailingState?: boolean;
  /** `false` shows no icon and no owner; "own" stands for the icon that the caller draws. */
  icon?: false | "own";
};

type LeadingContent = "attention" | "message" | "own" | "icon" | "channel" | "owner";

export type SessionLeadingState = {
  /** The session, or what it waits for, is at work. */
  readonly running: boolean;
  /** The people whom the indicator already shows: leave them out of the viewers beside it. */
  readonly renderedIdentities: readonly SessionParticipantIdentity[] | undefined;
  readonly content: LeadingContent | null;
  readonly glyph: boolean;
  readonly showRun: boolean;
  readonly queued: boolean;
  readonly runningLabel: string | undefined;
  readonly circular: boolean;
  readonly ring: "circle" | "pair";
  readonly unread: boolean;
};

/** What stands at the start of a session row. It is also for facts that the row itself needs. */
export function resolveSessionLeadingState(props: SessionLeadingProps): SessionLeadingState {
  const { session, trailingState = false, icon } = props;
  const attention = session.attention.kind !== "none";
  const ownRun = session.isRunVisuallyActive ?? session.hasActiveRun;
  const ownRunQueued = ownRun && session.status === "queued";
  const childrenWork =
    !trailingState &&
    (session.subagentSummary?.runningChildCount ?? session.runningChildCount) > 0;
  const waitLabel = resolveSessionYieldWaitLabel(session.yieldWaitReasons);
  const pausedForMessage =
    !ownRun &&
    !trailingState &&
    !attention &&
    Boolean(session.yieldWaitReasons?.includes("message"));
  const running = ownRun || (!pausedForMessage && (Boolean(waitLabel) || childrenWork));
  const showRun = running && !trailingState && session.attention.kind !== "question";

  const showsAttention = attention && !trailingState;
  const hasIcon =
    showsAttention || pausedForMessage || icon !== undefined || Boolean(session.icon);
  const hasChannel = Boolean(session.channelAvatarUrl);
  const hasOwner = Boolean(props.ownerActor?.id?.trim());
  const participants = session.participantCount ?? session.participants?.length ?? 0;
  const ownerAlone = !hasIcon && !hasChannel && hasOwner;

  let content: LeadingContent | null = null;
  if (showsAttention) {
    content = "attention";
  } else if (icon === false) {
    content = null;
  } else if (pausedForMessage) {
    content = "message";
  } else if (icon) {
    content = "own";
  } else if (session.icon) {
    content = "icon";
  } else if (hasChannel) {
    content = "channel";
  } else if (hasOwner) {
    content = "owner";
  }
  return {
    running,
    renderedIdentities: ownerAlone
      ? [
          props.ownerActor?.identity,
          participants === 1 ? session.participants?.[0]?.identity : undefined,
        ].filter((identity) => identity !== undefined)
      : undefined,
    content,
    glyph: hasIcon || hasChannel || hasOwner || showRun,
    showRun,
    queued: ownRunQueued && !childrenWork,
    runningLabel:
      !ownRun && waitLabel
        ? t(waitLabel)
        : childrenWork && (!ownRun || ownRunQueued)
          ? t("sessionsView.subagentsWorking")
          : undefined,
    circular: !hasIcon && (hasChannel || hasOwner),
    ring: ownerAlone && participants > 0 ? "pair" : "circle",
    unread: session.unread && !running && !trailingState,
  };
}

/** The icon, picture or owner at the start of a session row, with its run, attention and news. */
@Component({
  selector: "app-session-leading-indicator",
  imports: [
    ChannelAvatar,
    NgTemplateOutlet,
    SessionAttentionIcon,
    SessionGlyph,
    SessionIcon,
    SessionMessageWaitIcon,
    SessionOwnerChip,
    SessionUnreadDot,
  ],
  template: `
    @let view = state();
    @if (view.glyph) {
      <app-session-glyph
        [running]="view.showRun"
        [queued]="view.queued"
        [runningLabel]="view.runningLabel"
        [runVisibility]="runVisibility()"
        [bare]="!view.content"
        [circular]="view.circular"
        [ring]="view.ring"
        [unread]="view.unread"
      >
        @switch (view.content) {
          @case ("attention") {
            <app-session-attention-icon [attention]="session().attention" [size]="15" />
          }
          @case ("message") {
            <app-session-message-wait-icon />
          }
          @case ("own") {
            <ng-container [ngTemplateOutlet]="icon() || null" />
          }
          @case ("icon") {
            <app-session-icon [icon]="session().icon!" />
          }
          @case ("channel") {
            <app-channel-avatar
              [routeUrl]="session().channelAvatarUrl"
              [authTokens]="avatarAuth()?.authTokens ?? []"
              [authReady]="avatarAuth()?.authReady ?? false"
            >
              <ng-container [ngTemplateOutlet]="owner" />
            </app-channel-avatar>
          }
          @case ("owner") {
            <ng-container [ngTemplateOutlet]="owner" />
          }
        }
      </app-session-glyph>
    } @else if (view.unread) {
      <span class="session-unread-dot"></span>
    }
    <ng-template #owner>
      @if (ownerActor()?.id?.trim()) {
        <openclaw-session-owner-chip
          [owner]="ownerActor()"
          [attribution]="attribution()"
          [viewingNow]="ownerViewing()"
          [participants]="session().participants ?? []"
          [participantCount]="session().participantCount ?? session().participants?.length"
        />
      }
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionLeadingIndicator {
  readonly session = input.required<SidebarRecentSession>();
  readonly ownerActor = input<SessionCreatedActor | null>();
  readonly attribution = input<"created" | "owned" | "archived">("created");
  readonly ownerViewing = input<boolean>();
  readonly avatarAuth = input<{ authTokens: readonly string[]; authReady: boolean }>();
  readonly trailingState = input(false, { transform: booleanAttribute });
  /** Shown instead of the icon of the session. `false` shows nothing but attention and runs. */
  readonly icon = input<TemplateRef<unknown> | false>();
  readonly runVisibility = input<SessionRunVisibility>();

  protected readonly state = computed(() => {
    const icon = this.icon();
    return resolveSessionLeadingState({
      session: this.session(),
      ownerActor: this.ownerActor(),
      trailingState: this.trailingState(),
      icon: icon ? "own" : icon,
    });
  });
}

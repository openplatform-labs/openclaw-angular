import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  resolveChannelSenderAvatarUrl,
  type ChannelSenderAvatarSource,
} from "@ui/lib/chat/channel-sender-avatar.ts";
import { formatSenderLabel } from "@ui/lib/chat/sender-label.ts";
import { resolveAvatar, type IdentityAvatarInput } from "@ui/lib/identity-avatar.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import {
  avatarGateway,
  avatarPicture,
  identityAvatarView,
} from "../../../shared/identity/avatar-picture";
import { ChannelAvatar } from "../../../shared/ui/channel-avatar";

/**
 * The small picture of who wrote something, 20 px. The element itself is the picture, and it takes
 * no place while there is no name to show.
 */
@Component({
  selector: "app-chat-author-avatar",
  imports: [AgentIdentityAvatar, ChannelAvatar, NgTemplateOutlet],
  template: `
    @if (label()) {
      @if (agent(); as agent) {
        <openclaw-agent-identity-avatar
          [agent]="agent"
          [cachedOnly]="mediaReadAllowed() === false"
        />
      } @else if (channelPhoto(); as photo) {
        <app-channel-avatar
          [routeUrl]="photo.url"
          [authTokens]="photo.tokens"
          [authReady]="photo.ready"
        >
          <ng-container [ngTemplateOutlet]="initials" />
        </app-channel-avatar>
      } @else {
        @if (picture.shown()) {
          <img
            class="chat-author-avatar__image"
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerpolicy="no-referrer"
            [attr.src]="picture.src()"
            (load)="picture.loaded()"
            (error)="picture.failed()"
          />
        }
        <ng-container [ngTemplateOutlet]="initials" />
      }
    }
    <ng-template #initials>
      <span
        class="chat-author-avatar__initials"
        aria-hidden="true"
        [class.chat-author-avatar__fallback]="picture.shown()"
        [style.--chat-author-avatar-hue]="view().fallback.colorSeed % 360"
        >{{ view().fallback.initials }}</span
      >
    </ng-template>
  `,
  styleUrl: "./styles/author-avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-author-avatar",
    role: "img",
    "[class.is-pending]": "state() === 'pending'",
    "[class.is-fallback]": "state() === 'none' || state() === 'failed'",
    "[style.display]": "label() ? null : 'none'",
    "[attr.data-avatar-state]": "state()",
    "[attr.aria-label]": "label()",
    "[attr.title]": "hideTooltip() ? null : label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAuthorAvatar {
  readonly sender = input.required<IdentityAvatarInput | null | undefined>();
  readonly agentAvatar = input<{ avatar?: string | null; textAvatar?: string | null }>();
  readonly channelAvatar = input<ChannelSenderAvatarSource>();
  readonly hideTooltip = input(false, { transform: flag });
  /** False where pictures may not be read: only those that are here already are shown. */
  readonly mediaReadAllowed = input<boolean>();

  protected readonly label = computed(() => formatSenderLabel(this.sender()));
  protected readonly agent = computed(() => {
    const sender = this.sender();
    if (sender?.identity?.type !== "agent") {
      return undefined;
    }
    avatarGateway.read();
    const own = resolveAvatar(sender);
    return {
      id: sender.identity.id,
      avatar: this.agentAvatar()?.avatar ?? (own.kind === "profile" ? own.url : null),
      textAvatar: this.agentAvatar()?.textAvatar,
    };
  });
  protected readonly channelPhoto = computed(() => {
    const sender = this.sender();
    const gateway = avatarGateway.read();
    const url =
      sender &&
      resolveChannelSenderAvatarUrl(sender, this.channelAvatar(), gateway.resourceBasePath);
    return url
      ? {
          url,
          tokens: gateway.authTokens,
          ready: this.mediaReadAllowed() !== false && Boolean(gateway.origin),
        }
      : undefined;
  });
  protected readonly view = identityAvatarView(
    () => this.sender() ?? {},
    () => this.mediaReadAllowed() === false,
  );
  protected readonly picture = avatarPicture(
    computed(() =>
      this.agent() || this.channelPhoto() ? { imageUrl: null, pending: false } : this.view(),
    ),
  );
  /** Null while another component draws the picture and has a state of its own. */
  protected readonly state = computed(() =>
    this.agent() || this.channelPhoto() ? null : this.picture.state(),
  );
}

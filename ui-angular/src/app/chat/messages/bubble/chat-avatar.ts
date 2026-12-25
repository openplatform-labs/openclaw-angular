import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  signal,
  type Signal,
  ViewEncapsulation,
} from "@angular/core";
import { resolveAvatarHat } from "@ui/components/agent-avatar-hat.ts";
import { formatSenderLabel } from "@ui/lib/chat/sender-label.ts";
import { resolveAvatar } from "@ui/lib/identity-avatar.ts";
import {
  resolveChatAvatar,
  resolveForwardedAvatar,
  type ChatAvatarModel,
  type ChatAvatarProps,
} from "../../../pages/chat/live-events/substitutes/chat-avatar-view";
import { themeBranding } from "../../../shared/brand/theme-branding";
import { AgentAvatarHat } from "../../../shared/identity/agent-avatar-hat";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import {
  avatarGateway,
  avatarPicture,
  identityAvatarView,
} from "../../../shared/identity/avatar-picture";
import { ChannelAvatar } from "../../../shared/ui/channel-avatar";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";

export type { ChatAvatarProps };

const template = `
  @if (model(); as model) {
    @switch (model.kind) {
      @case ("agent") {
        @if (picture.shown()) {
          <img
            class="chat-avatar assistant"
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerpolicy="no-referrer"
            [attr.src]="picture.src()"
            (load)="picture.loaded()"
            (error)="picture.failed()"
          />
        }
        <openclaw-agent-identity-avatar
          class="chat-avatar assistant"
          [agent]="{ id: model.agentId, textAvatar: model.textAvatar }"
        />
        @if (picture.shown() && hat(); as hat) {
          <app-agent-avatar-hat [hat]="hat" [branding]="branding()" />
        }
      }
      @case ("agent-author") {
        @if (author(); as agent) {
          <openclaw-agent-identity-avatar
            class="chat-avatar assistant"
            [agent]="agent"
            [cachedOnly]="cachedOnly()"
          />
        }
      }
      @case ("role") {
        <span class="chat-avatar" [class]="roleClass()">
          <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-hidden="true">
            @switch (roleClass()) {
              @case ("user") {
                <circle cx="12" cy="8" r="4" />
                <path d="M20 21a8 8 0 1 0-16 0" />
              }
              @case ("tool") {
                <path
                  d="M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5m7.43-2.53a7.76 7.76 0 0 0 .07-1 7.76 7.76 0 0 0-.07-.97l2.11-1.63a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.15 7.15 0 0 0-1.69-.98l-.38-2.65A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65a7.15 7.15 0 0 0-1.69.98l-2.49-1a.5.5 0 0 0-.61.22l-2 3.46a.49.49 0 0 0 .12.64L4.57 11a7.9 7.9 0 0 0 0 1.94l-2.11 1.69a.49.49 0 0 0-.12.64l2 3.46a.5.5 0 0 0 .61.22l2.49-1c.52.4 1.08.72 1.69.98l.38 2.65c.05.24.26.42.49.42h4c.23 0 .44-.18.49-.42l.38-2.65a7.15 7.15 0 0 0 1.69-.98l2.49 1a.5.5 0 0 0 .61-.22l2-3.46a.49.49 0 0 0-.12-.64z"
                />
              }
              @default {
                <circle cx="12" cy="12" r="10" />
                <text
                  x="12"
                  y="16.5"
                  text-anchor="middle"
                  font-size="14"
                  font-weight="600"
                  fill="var(--bg, #fff)"
                >
                  ?
                </text>
              }
            }
          </svg>
        </span>
      }
      @case ("local-user-text") {
        <span class="chat-avatar user">{{ model.text }}</span>
      }
      @default {
        @if (picture.shown()) {
          <img
            class="chat-avatar user"
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerpolicy="no-referrer"
            [attr.src]="picture.src()"
            (load)="picture.loaded()"
            (error)="picture.failed()"
          />
        }
        @if (person(); as person) {
          <span class="chat-avatar user chat-avatar--sender-initials" [style.background]="person.background">
            @if (channelPhoto(); as photo) {
              <app-channel-avatar
                [routeUrl]="photo.url"
                [authTokens]="photo.tokens"
                [authReady]="photo.canLoad"
                >{{ person.initials }}</app-channel-avatar
              >
            } @else {
              <ng-container>{{ person.initials }}</ng-container>
            }
          </span>
        }
      }
    }
  }
`;

/** The host element is the place of the avatar, so that a grid can lay it out. */
@Directive({
  host: {
    "[class.chat-avatar-slot]": "shown()",
    "[class.is-pending]": "state() === 'pending'",
    "[class.is-fallback]": "state() === 'failed'",
    "[style.display]": "shown() ? null : 'none'",
    "[attr.data-avatar-state]": "state()",
    "[attr.role]": "label() ? 'img' : null",
    "[attr.aria-label]": "label()",
    "[attr.title]": "model()?.kind === 'agent-author' ? label() : null",
  },
})
abstract class AvatarSlot {
  protected abstract readonly model: Signal<ChatAvatarModel | null>;
  protected abstract readonly cachedOnly: Signal<boolean>;
  /** The person as the message names them, for models of the kind "sender". */
  protected abstract readonly identity: Signal<ChatAvatarProps["sender"]>;

  protected readonly branding = themeBranding();
  protected readonly label = computed(() => {
    const model = this.model();
    switch (model?.kind) {
      case "sender":
      case "local-user":
      case "local-user-text":
        return model.label;
      case "agent":
        return model.name;
      case "agent-author":
        return formatSenderLabel(model.sender);
      default:
        return null;
    }
  });
  protected readonly shown = computed(() => {
    const model = this.model();
    return model !== null && (model.kind !== "agent-author" || Boolean(this.label()));
  });
  protected readonly roleClass = computed(() => {
    const model = this.model();
    const role = model?.kind === "role" ? model.role : "";
    return role === "user" || role === "tool" ? role : "other";
  });
  protected readonly author = computed(() => {
    const model = this.model();
    if (model?.kind !== "agent-author" || model.sender.identity?.type !== "agent") {
      return undefined;
    }
    avatarGateway.read();
    const own = resolveAvatar(model.sender);
    return { id: model.sender.identity.id, avatar: own.kind === "profile" ? own.url : null };
  });
  protected readonly hat = computed(() => {
    const model = this.model();
    return model?.kind === "agent" ? resolveAvatarHat(model.agentId, this.branding()) : null;
  });
  protected readonly channelPhoto = computed(() => {
    const model = this.model();
    const photo = model?.kind === "sender" ? model.channelPhoto : null;
    return photo && { ...photo, tokens: avatarGateway.read().authTokens };
  });
  /** The profile directory knows pictures that the message did not bring. */
  private readonly senderView = identityAvatarView(
    () => this.identity() ?? {},
    () => this.cachedOnly(),
  );
  private readonly view = computed(() => {
    const model = this.model();
    return model?.kind === "sender"
      ? this.senderView()
      : model?.kind === "local-user"
        ? model.view
        : undefined;
  });
  protected readonly person = computed(() => {
    const fallback = this.view()?.fallback;
    return (
      fallback && {
        initials: fallback.initials,
        background: `hsl(${fallback.colorSeed % 360} 48% 42%)`,
      }
    );
  });
  protected readonly picture = avatarPicture(
    computed(() => {
      const model = this.model();
      const imageUrl =
        model?.kind === "agent"
          ? model.image
          : this.channelPhoto()
            ? null
            : (this.view()?.imageUrl ?? null);
      return { imageUrl, pending: imageUrl !== null && typeof imageUrl !== "string" };
    }),
  );
  protected readonly state = computed(() => (this.picture.shown() ? this.picture.state() : null));
}

/** Who a group of messages is from: the agent, a person, you, or the kind of message. */
@Component({
  selector: "app-chat-avatar",
  imports: [AgentAvatarHat, AgentIdentityAvatar, ChannelAvatar],
  template,
  styleUrl: "./styles/avatar.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAvatar extends AvatarSlot {
  readonly role = input.required<string>();
  readonly assistant = input<ChatAvatarProps["assistant"]>();
  readonly user = input<ChatAvatarProps["user"]>();
  readonly sender = input<ChatAvatarProps["sender"]>();
  readonly channelAvatar = input<ChatAvatarProps["channelAvatar"]>();
  /** False where pictures may not be read: only those that are here already are shown. */
  readonly mediaReadAllowed = input<boolean>();

  protected readonly identity = this.sender;
  protected readonly cachedOnly = computed(() => this.mediaReadAllowed() === false);
  protected readonly model = computed(() =>
    resolveChatAvatar({
      role: this.role(),
      assistant: this.assistant(),
      user: this.user(),
      sender: this.sender(),
      channelAvatar: this.channelAvatar(),
      mediaReadAllowed: this.mediaReadAllowed(),
    }),
  );
}

/** The agent that a message came from. Nothing when this page does not know the agent. */
@Component({
  selector: "app-forwarded-avatar",
  imports: [AgentAvatarHat, AgentIdentityAvatar, ChannelAvatar],
  template,
  styleUrl: "./styles/avatar.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForwardedAvatar extends AvatarSlot {
  readonly agentId = input<string>();
  readonly options = input.required<ChatMessageGroupOptions>();

  protected readonly identity = signal(undefined).asReadonly();
  protected readonly cachedOnly = computed(() => this.options().mediaReadAllowed === false);
  protected readonly model = computed(() =>
    resolveForwardedAvatar({ agentId: this.agentId(), options: this.options() }),
  );
}

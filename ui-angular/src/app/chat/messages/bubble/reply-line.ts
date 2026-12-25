import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { clampText } from "@ui/lib/format.ts";
import {
  splitReplyName,
  type ReplyLine,
} from "@ui/pages/chat/components/chat-reply-attribution.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { flag } from "../../../shared/carbon/carbon-element";
import { iconFor } from "../../../shared/ui/icons";
import { injectPresented } from "../../tools/cards/presented";
import { ChatAuthorAvatar } from "./chat-author-avatar";
import { useMessageStyles } from "./message-styles";

const EXCERPT_LENGTH = 60;

export type ReplyLineActions = {
  onOpenReply?: (id: string) => void;
  replyNavigationId?: string | null;
  mediaReadAllowed?: boolean;
};

/** "Replying to …" above a message. The element itself is the line. */
@Component({
  selector: "app-reply-line",
  imports: [ChatAuthorAvatar, IconDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    @let reply = line();
    <span #label class="chat-reply-attribution__label">
      @if (!inline()) {
        <span class="chat-reply-attribution__mobile-icon" aria-hidden="true"
          ><svg [appIcon]="corner"></svg
        ></span>
      }
      @if (reply.externalReply; as external) {
        <span>{{ "chat.messages.replyToExternalMessage" | t: external }}</span>
      } @else {
        <span class="chat-reply-attribution__label-text">{{
          "chat.messages.replyingToLabel" | t
        }}</span>
      }
    </span>
    @if (reply.state === "named" || reply.state === "unavailable") {
      @if (open(); as open) {
        <button
          class="chat-reply-attribution__person chat-reply-attribution__target"
          type="button"
          [attr.aria-label]="'chat.messages.replyingTo' | t: { name: name() }"
          [disabled]="loading()"
          [attr.aria-busy]="loading()"
          (click)="open()"
        >
          <ng-container [ngTemplateOutlet]="person" />
        </button>
      } @else if (name()) {
        <span class="chat-reply-attribution__person">
          <ng-container [ngTemplateOutlet]="person" />
        </span>
      }
      @if (reply.state === "unavailable") {
        <span class="chat-reply-attribution__unavailable">{{
          "chat.messages.replyOriginalUnavailable" | t
        }}</span>
      } @else if (reply.text) {
        <span class="chat-reply-attribution__excerpt" [attr.title]="reply.text">{{
          excerpt()
        }}</span>
      }
    }
    <ng-template #person>
      @if (reply.state === "named") {
        <app-chat-author-avatar
          [sender]="reply.sender"
          [agentAvatar]="reply.agentAvatar"
          [mediaReadAllowed]="actions().mediaReadAllowed"
        />
      }
      <span class="chat-reply-attribution__name" [attr.title]="name()"
        >{{ parts().first
        }}<span class="chat-reply-attribution__name-rest">{{ parts().rest }}</span></span
      >
    </ng-template>
  `,
  host: {
    class: "chat-reply-attribution",
    "[class.chat-reply-attribution--inline]": "inline()",
    "[class.chat-reply-attribution--reply]": "!inline()",
    "[class.chat-reply-attribution--pending]": 'line().state === "reserved"',
    "[class.chat-reply-attribution--external]": 'line().state === "external"',
    "[attr.aria-hidden]": 'line().state === "reserved" ? "true" : null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplyLineView {
  /** Do not render the component for a line whose state is "hidden". */
  readonly line = input.required<ReplyLine>();
  readonly actions = input.required<ReplyLineActions>();
  readonly inline = input(false, { transform: flag });

  /** Where the connector ends. */
  readonly label = viewChild.required<ElementRef<HTMLElement>>("label");
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly corner = iconFor("cornerUpLeft");
  protected readonly name = computed(() => this.line().name ?? "");
  protected readonly parts = computed(() => splitReplyName(this.name()));
  protected readonly excerpt = computed(() => clampText(this.line().text ?? "", EXCERPT_LENGTH));
  protected readonly loading = computed(() => {
    const { openId } = this.line();
    return Boolean(openId) && this.actions().replyNavigationId === openId;
  });
  protected readonly open = computed(() => {
    const { state, openId } = this.line();
    const { onOpenReply } = this.actions();
    return state === "named" && openId && onOpenReply ? () => onOpenReply(openId) : undefined;
  });

  constructor() {
    useMessageStyles();
  }
}

/**
 * The curved line from the avatar to the "replying to" line above it. `group` is the element around
 * the connector and the avatar.
 */
@Component({
  selector: "app-reply-connector",
  template: `
    <svg #drawing class="chat-reply-connector" aria-hidden="true">
      <path #path fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" />
    </svg>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplyConnector {
  readonly group = input.required<HTMLElement>();
  readonly messages = input<HTMLElement>();
  readonly reply = input<ReplyLineView>();

  private readonly presented = injectPresented();
  private readonly drawing = viewChild.required<ElementRef<SVGSVGElement>>("drawing");
  private readonly path = viewChild.required<ElementRef<SVGPathElement>>("path");

  constructor() {
    createResizeObserver(
      () => {
        const messages = this.messages();
        const avatar = this.avatar();
        return this.presented()
          ? [this.group(), ...(messages ? [messages] : []), ...(avatar ? [avatar] : [])]
          : [];
      },
      () => this.draw(),
    );
    afterRenderEffect({ mixedReadWrite: () => this.draw() });
  }

  private avatar(): HTMLElement | null {
    return this.group().querySelector<HTMLElement>(":scope > .chat-avatar-slot");
  }

  private draw(): void {
    const group = this.group();
    const reply = this.reply();
    const avatar = this.avatar();
    const drawing = this.drawing().nativeElement;
    if (!this.presented() || !drawing.isConnected || !reply || !avatar) {
      return;
    }
    const bounds = group.getBoundingClientRect();
    const identity = avatar.getBoundingClientRect();
    if (identity.width === 0) {
      this.path().nativeElement.removeAttribute("d");
      return;
    }
    const text = reply.label().nativeElement.getBoundingClientRect();
    const row = reply.element.getBoundingClientRect();
    const direction = getComputedStyle(group).direction === "rtl" ? -1 : 1;
    const startX = identity.left + identity.width / 2 - bounds.left;
    const startY = identity.top - bounds.top;
    const endX = (direction === 1 ? row.left : row.right) - bounds.left - direction * 5;
    const endY = text.top + text.height / 2 - bounds.top;
    drawing.setAttribute("width", String(bounds.width));
    drawing.setAttribute("height", String(bounds.height));
    this.path().nativeElement.setAttribute(
      "d",
      `M ${startX} ${startY} V ${endY + 7} Q ${startX} ${endY} ${startX + direction * 7} ${endY} H ${endX}`,
    );
  }
}

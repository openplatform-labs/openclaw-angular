import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { controlUiParticipantPalette } from "@ui/app/control-ui-presentation.ts";
import { resolveIdentityHue } from "@ui/lib/identity-avatar.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type {
  ChatTypingActorView,
  ChatTypingOverflow,
} from "@ui/pages/chat/chat-typing-presence.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { storeSignal } from "../../../core/state/store-signal";
import { ViewerAvatar, type FacepileUser } from "../../../shared/identity/viewer-avatar";
import { ChatSearchText } from "./chat-search-text";
import { typingSentence, type TypingSentence } from "./typing-sentence";

export type TypingAvatarPlacement = "gutter" | "footer" | "none";

const typingUser = (actor: ChatTypingActorView): FacepileUser => ({
  id: actor.id,
  name: actor.label,
  identity: { type: "profile", id: actor.id },
  watchedSessions: [],
});

/** One person who types, with the draft if the person shares it. */
@Component({
  selector: "app-chat-typing-row",
  imports: [ChatSearchText, TranslatePipe, ViewerAvatar],
  template: `
    @let person = actor();
    <div
      class="agent-chat__typing-row"
      [attr.data-exiting]="person.exitDurationMs === undefined ? null : ''"
      [style.--chat-typing-exit-duration]="
        person.exitDurationMs === undefined ? null : person.exitDurationMs + 'ms'
      "
    >
      <div class="agent-chat__typing-row-content">
        <div
          class="chat-group user chat-group--peer chat-group--sender-tint chat-group--with-footer chat-group--typing"
          aria-live="off"
          [style]="tint()"
        >
          <div class="chat-group-messages">
            <div class="chat-bubble" [class.agent-chat__typing-preview-bubble]="draft()">
              <div class="chat-message-avatar-anchor">
                @if (draft(); as draft) {
                  <span
                    class="chat-text agent-chat__typing-preview-text"
                    appChatSearchText
                    dir="auto"
                    [attr.data-paused]="person.paused ? '' : null"
                    ><ng-container>{{ draft.before }}</ng-container
                    ><span class="agent-chat__typing-caret" aria-hidden="true"></span
                    ><ng-container>{{ draft.after }}</ng-container></span
                  >
                } @else {
                  <span class="agent-chat__typing-bubble" aria-hidden="true"
                    ><span></span><span></span><span></span
                  ></span>
                }
                @if (avatarPlacement() === "gutter") {
                  <openclaw-viewer-avatar
                    class="chat-avatar user"
                    variant="profile"
                    [user]="user()"
                  />
                }
              </div>
            </div>
          </div>
          <div class="chat-group-footer chat-group-footer--persistent-identity">
            <div class="chat-group-footer__meta">
              @if (avatarPlacement() === "footer") {
                <openclaw-viewer-avatar
                  class="chat-author-avatar"
                  variant="footer"
                  [user]="user()"
                />
              }
              <span class="chat-sender-name agent-chat__typing-preview-label">{{
                person.label
              }}</span>
              <span
                class="agent-chat__typing-state agent-chat__typing-text"
                [class.text-shimmer]="!person.paused"
                [attr.data-typing]="person.paused ? null : ''"
                >{{
                  (person.paused
                    ? "chat.sessionSuggestions.pausedDraftState"
                    : "chat.sessionSuggestions.typingDraftState"
                  ) | t
                }}</span
              >
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTypingRow {
  readonly actor = input.required<ChatTypingActorView>();
  readonly avatarPlacement = input.required<TypingAvatarPlacement>();

  protected readonly user = computed(() => typingUser(this.actor()));
  protected readonly draft = computed(() => {
    const { preview, cursor } = this.actor();
    if (!preview?.trim()) {
      return undefined;
    }
    const caret = Math.min(preview.length, Math.max(0, cursor ?? preview.length));
    return { before: preview.slice(0, caret), after: preview.slice(caret) };
  });
  readonly #palette = storeSignal(
    controlUiParticipantPalette,
    () => controlUiParticipantPalette.current,
    { equal: Object.is },
  );
  protected readonly tint = computed(() => {
    const { id, label } = this.actor();
    return this.#palette()?.style(
      resolveIdentityHue({ id, name: label, identity: { type: "profile", id } }),
    );
  });
}

/**
 * Who else types in this session: two people with a bubble each, five more on one line, and a
 * general sentence when there are too many to name.
 */
@Component({
  selector: "app-chat-typing-indicator",
  imports: [ChatTypingRow, ViewerAvatar],
  template: `
    @if (actors()?.length) {
      <div class="agent-chat__typing-indicator agent-chat__typing-indicator--outside">
        @for (actor of bubbles(); track actor.id) {
          <app-chat-typing-row [actor]="actor" [avatarPlacement]="placement()" />
        }
        @if (peers().length) {
          <div class="agent-chat__typing-row agent-chat__typing-group">
            <div class="agent-chat__typing-row-content">
              <div
                class="agent-chat__typing-overflow"
                [class.agent-chat__typing-overflow--no-avatars]="placement() === 'none'"
                role="group"
                aria-live="off"
                [attr.aria-label]="groupName()"
                [attr.title]="groupDescription()"
              >
                @if (placement() !== "none") {
                  <span class="agent-chat__typing-identities">
                    @for (peer of peers(); track peer.id) {
                      <span class="agent-chat__typing-person">
                        <openclaw-viewer-avatar
                          class="chat-author-avatar"
                          variant="footer"
                          [user]="userOf(peer)"
                        />
                      </span>
                    }
                  </span>
                }
                <span class="agent-chat__typing-summary">
                  <span class="agent-chat__typing-text text-shimmer" data-typing="">
                    @for (part of sentence()?.parts; track $index) {
                      @if (part.name) {
                        <bdi class="agent-chat__typing-name" [attr.title]="part.text">{{
                          part.text
                        }}</bdi>
                      } @else {
                        <ng-container>{{ part.text }}</ng-container>
                      }
                    }
                  </span>
                </span>
              </div>
            </div>
          </div>
        }
        <span class="sr-only" role="status">{{ status() }}</span>
      </div>
    }
  `,
  styleUrl: "./styles/typing.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTypingIndicator {
  readonly actors = input.required<readonly ChatTypingActorView[] | undefined>();
  readonly avatarPlacement = input<TypingAvatarPlacement>();
  readonly overflow = input<ChatTypingOverflow>();

  protected readonly userOf = typingUser;
  protected readonly placement = computed(() => this.avatarPlacement() ?? "gutter");
  protected readonly bubbles = computed(() => this.actors()?.slice(0, 2) ?? []);
  protected readonly peers = computed(() => this.actors()?.slice(2, 7) ?? []);
  protected readonly sentence = computed((): TypingSentence | undefined => {
    if (this.overflow()?.several) {
      const text = t("chat.sessionSuggestions.typingSeveral");
      return { text, parts: [{ text }] };
    }
    const peers = this.peers();
    return peers.length ? typingSentence(peers.map((actor) => actor.label)) : undefined;
  });
  protected readonly groupDescription = computed(() =>
    this.placement() === "none" && this.peers().length
      ? this.peers()
          .map((actor) => `${actor.label} — ${t("chat.sessionSuggestions.typingDraftState")}`)
          .join("; ")
      : undefined,
  );
  protected readonly groupName = computed(() => {
    const name = t("chat.sessionSuggestions.otherCollaborators");
    const description = this.groupDescription();
    return description ? `${name}: ${description}` : name;
  });
  protected readonly status = computed(() => {
    if (this.overflow()?.several) {
      return this.sentence()?.text ?? "";
    }
    const active = this.actors()?.filter((actor) => !actor.paused) ?? [];
    if (active.length === 0) {
      return "";
    }
    return active.length === 1
      ? t("chat.sessionSuggestions.typing", { name: active[0]?.label ?? "" })
      : t("chat.sessionSuggestions.typingMany", {
          names: active.map((actor) => actor.label).join(", "),
        });
  });
}

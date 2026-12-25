import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type {
  ChatMobilePeople,
  ChatMobilePeopleMention,
  ChatMobilePerson,
} from "@ui/pages/chat/chat-mobile-people.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import {
  canManageChatSessionSharing,
  ChatSessionSharingOptions,
  type PreparedChatSessionSharing,
} from "../../header/sharing";
import { ChatAuthorAvatar } from "../../messages/bubble/chat-author-avatar";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * Everybody in a session, on a phone: who owns it, and a button that mentions somebody in the
 * message. The projected content comes first.
 */
@Component({
  selector: "app-chat-mobile-people-body",
  imports: [ChatAuthorAvatar, IconDirective, TextOverflowDirective, TranslatePipe],
  template: `
    <div
      class="chat-mobile-people"
      role="group"
      [attr.aria-label]="'chat.sessionHeader.people' | t"
    >
      <ng-content />
      <ul class="chat-mobile-people__list">
        @for (person of listed(); track person.key) {
          <li class="chat-mobile-people__row">
            <app-chat-author-avatar hideTooltip [sender]="person.sender" />
            <span
              appTextOverflow
              class="chat-mobile-people__name"
              [attr.aria-label]="person.label"
              [attr.title]="person.label"
              >{{ person.label }}</span
            >
            @if (person.key === people().owner?.key) {
              <span class="chat-mobile-people__role">{{ "chat.sessionSharing.owner" | t }}</span>
            }
            @if (mentions() && person.mention; as target) {
              <button
                type="button"
                class="chat-mobile-people__mention"
                [attr.aria-label]="'chat.sessionHeader.mentionPerson' | t: { name: person.label }"
                (click)="mention.emit(target)"
              >
                <span aria-hidden="true">&#64;</span>
                <span>{{ "chat.sessionHeader.mention" | t }}</span>
                <svg [appIcon]="chevron"></svg>
              </button>
            }
          </li>
        }
      </ul>
      @if (people().unlistedParticipantCount > 0) {
        <p class="chat-mobile-people__unlisted">
          {{
            "chat.sessionHeader.morePeople" | t: { count: "" + people().unlistedParticipantCount }
          }}
        </p>
      }
    </div>
  `,
  styleUrl: "./styles/mobile-people.css",
  // The avatars are parts of another component.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMobilePeopleBody {
  readonly people = input.required<ChatMobilePeople>();
  /** The message can mention people. */
  readonly mentions = input(false, { transform: flag });
  readonly mention = output<ChatMobilePeopleMention>();

  protected readonly chevron = iconData.chevronRight;
  protected readonly listed = computed(() => {
    const { owner, creator, participants } = this.people();
    const unique = new Map<string, ChatMobilePerson>();
    for (const person of [owner, creator, ...participants]) {
      if (person && !unique.has(person.key)) {
        unique.set(person.key, person);
      }
    }
    return [...unique.values()];
  });
}

/** Whether it is known who can be mentioned, and a retry. */
@Component({
  selector: "app-chat-mobile-people-notices",
  imports: [Button, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @let state = mentions();
    @if (state?.status === "loading") {
      <app-panel-loading-skeleton compact variant="file-list" [label]="'common.loading' | t" />
    }
    @if (failure(); as failure) {
      <p class="chat-mobile-people__notice" role="alert">
        {{ failure }}
        <button appButton kind="ghost" type="button" (click)="state?.request()">
          {{ "common.retry" | t }}
        </button>
      </p>
    }
    @if (state?.truncated) {
      <p class="chat-mobile-people__notice" role="status">
        {{ "chat.sessionHeader.mentionsTruncated" | t }}
      </p>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMobilePeopleNotices {
  readonly mentions = input<ChatMobilePeopleMentions>();

  protected readonly failure = computed(() => {
    const state = this.mentions();
    switch (state?.status) {
      case "insert-rejected":
        return t("chat.sessionHeader.mentionRejected");
      case "error":
      case "unavailable":
        return state.error ?? t("chat.mentions.unavailable");
      default:
        return undefined;
    }
  });
}

/** The page with the people of a session that the header of a phone opens (`peoplePage`). */
@Component({
  selector: "app-chat-pane-mobile-people",
  imports: [ChatMobilePeopleBody, ChatMobilePeopleNotices, ChatSessionSharingOptions],
  template: `
    <div [id]="controls()">
      <app-chat-mobile-people-notices [mentions]="peopleMentions()" />
      @if (people(); as people) {
        <app-chat-mobile-people-body mentions [people]="people" (mention)="insert($event)">
          @if (sharingAvailable()) {
            <app-chat-session-sharing-options
              [visibility]="sharing()?.session?.visibility ?? 'shared'"
              [publicShare]="!!sharing()?.state?.result?.publicShare"
              [openDisabledReason]="sharing()?.openDisabledReason"
              (open)="openSharing.emit()"
            />
          }
        </app-chat-mobile-people-body>
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneMobilePeople {
  readonly people = input<ChatMobilePeople>();
  readonly peopleMentions = input<ChatMobilePeopleMentions>();
  readonly sharing = input<PreparedChatSessionSharing>();
  /** The id that the button in the header controls. */
  readonly controls = input.required<string>();
  /** Somebody was mentioned, so the page is done. */
  readonly dismiss = output();
  readonly openSharing = output();

  protected readonly sharingAvailable = computed(() => {
    const session = this.sharing()?.session;
    return Boolean(session && canManageChatSessionSharing(session));
  });

  protected insert(person: ChatMobilePeopleMention): void {
    if (this.peopleMentions()?.insert(person.profileId)) {
      this.dismiss.emit();
    }
  }
}

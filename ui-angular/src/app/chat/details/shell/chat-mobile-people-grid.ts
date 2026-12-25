import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ChatAuthorAvatar } from "../../messages/bubble/chat-author-avatar";

registerEnglishCatalog(registerChatSessionEnglish);

/** The people of a session in the header of a phone (`peopleGrid`). It opens their page. */
@Component({
  selector: "app-chat-mobile-people-grid",
  imports: [ChatAuthorAvatar, TranslatePipe],
  template: `
    @if (count() > 0) {
      <button
        #button
        type="button"
        class="chat-mobile-people-grid"
        aria-haspopup="dialog"
        [attr.aria-label]="label()"
        [attr.aria-expanded]="expanded()"
        [attr.aria-controls]="controls()"
        (click)="open.emit(button)"
      >
        <span class="chat-mobile-people-grid__canvas" [attr.data-count]="count() > 4 ? 4 : count()">
          @for (person of visible(); track person.key) {
            <span class="chat-mobile-people-grid__avatar">
              <app-chat-author-avatar hideTooltip [sender]="person.sender" />
            </span>
          }
          @if (count() > 4) {
            <span
              class="chat-mobile-people-grid__more"
              [attr.aria-label]="'chat.sessionHeader.morePeople' | t: { count: '' + (count() - 3) }"
              >+{{ count() - 3 }}</span
            >
          }
        </span>
      </button>
    }
  `,
  styleUrl: "./styles/mobile-people-grid.css",
  // The avatars are parts of another component.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMobilePeopleGrid {
  readonly people = input.required<ChatMobilePeople>();
  readonly label = input.required<string>();
  readonly expanded = input.required<boolean>();
  /** The id of the page that it opens. */
  readonly controls = input.required<string>();
  /** The button, so that the focus can come back to it. */
  readonly open = output<HTMLButtonElement>();

  protected readonly count = computed(() => this.people().header.length);
  protected readonly visible = computed(() =>
    this.people().header.slice(0, this.count() > 4 ? 3 : 4),
  );
}

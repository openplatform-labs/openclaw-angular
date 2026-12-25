import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { ChatSessionSharingState } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";

registerEnglishCatalog(registerChatSessionEnglish);

/** Warns in the header that everyone who has the link can read the session. */
@Component({
  selector: "app-chat-session-public-indicator",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (state()?.result?.publicShare) {
      <span
        class="chat-pane__public-share-indicator"
        role="status"
        [class.chat-pane__public-share-indicator--mobile]="mobile()"
        [attr.aria-label]="'chat.sessionSharing.worldReadable' | t"
        [attr.title]="'chat.sessionSharing.worldReadable' | t"
      >
        <span aria-hidden="true"><svg [appIcon]="globe"></svg></span>
        @if (!mobile()) {
          <span>{{ "chat.sessionSharing.publicIndicator" | t }}</span>
        }
      </span>
    }
  `,
  styleUrl: "./styles/public-indicator.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionPublicIndicator {
  readonly state = input<ChatSessionSharingState>();
  readonly mobile = input(false, { transform: booleanAttribute });
  protected readonly globe = iconData.globe;
}

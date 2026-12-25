import { ChangeDetectionStrategy, Component, input, untracked } from "@angular/core";
import type { PreparedChatSessionSharing } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import {
  ChatSessionAccessMobile,
  ChatSessionSharingMobile,
} from "../sharing/chat-session-sharing-mobile";
import {
  createChatSessionSharingMobileAdapter,
  type ChatSessionSharingMobileNavigation,
} from "../sharing/chat-session-sharing-mobile-adapter";

/** The sharing of the session and the page with the kinds of access, in the sheet of a phone. */
@Component({
  selector: "app-mobile-sharing-page",
  imports: [ChatSessionAccessMobile, ChatSessionSharingMobile],
  template: `
    @if (page() === "access") {
      <app-chat-session-access-mobile [access]="adapter.access()" />
    } @else {
      <app-chat-session-sharing-mobile [sharing]="adapter.sharing()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileSharingPage {
  /** Going from one to the other keeps a change that is on its way, and its error. */
  readonly page = input.required<"sharing" | "access">();
  readonly sharing = input.required<PreparedChatSessionSharing | undefined>();
  readonly navigation = input.required<ChatSessionSharingMobileNavigation>();

  protected readonly adapter = createChatSessionSharingMobileAdapter(this.sharing, {
    onOpenSharing: () => untracked(this.navigation).onOpenSharing(),
    onOpenAccess: () => untracked(this.navigation).onOpenAccess(),
    onApplied: () => untracked(this.navigation).onApplied(),
    accessTarget: () => untracked(this.navigation).accessTarget(),
  });
}

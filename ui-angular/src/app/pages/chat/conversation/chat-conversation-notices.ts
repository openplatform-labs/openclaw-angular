import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ChatComposerDisabledBanner } from "../../../chat/composer/shell/status/chat-composer-disabled-banner";
import type { ChatNotices } from "../view/chat-notices";
import { ChatProviderReviewNotice } from "./chat-provider-review";
import { ChatErrorNotice } from "./error-notice";
import { useNoticeStyles } from "./notice-styles";
import { StatusNoticeCard } from "./status-notice";
import { WorkspaceConflictNoticeCard } from "./workspace-conflict-notice";

/** What the session waits for or could not do, above its messages: `ChatNotices.conversation`. */
@Component({
  selector: "app-chat-conversation-notices",
  imports: [
    ChatComposerDisabledBanner,
    ChatErrorNotice,
    ChatProviderReviewNotice,
    StatusNoticeCard,
    WorkspaceConflictNoticeCard,
  ],
  template: `
    @if (notices(); as shown) {
      <div class="chat-conversation-notices">
        @if (shown.pendingInputError; as message) {
          <div class="chat-pending-inputs" role="status">{{ message }}</div>
        }
        @if (shown.providerReview; as owner) {
          <app-chat-provider-review-notice [owner]="owner" />
        }
        @if (shown.providerPolicy; as notice) {
          <app-chat-status-notice class="chat-provider-policy-notice" [notice]="notice" />
        }
        @if (shown.banner; as banner) {
          <app-chat-composer-disabled-banner [banner]="banner" />
        }
        @if (shown.workspaceConflict; as notice) {
          <app-workspace-conflict-notice [notice]="notice" />
        }
        @if (shown.placementFailure; as notice) {
          <app-chat-error-notice card [notice]="notice" />
        }
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatConversationNotices {
  readonly notices = input.required<ReturnType<ChatNotices["conversation"]>>();

  constructor() {
    useNoticeStyles();
  }
}

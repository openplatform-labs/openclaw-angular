import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { ChatInlineApproval } from "../../../chat/questions-approvals/approvals/chat-inline-approval";
import { ChatPublicationConfirmations } from "../../../chat/questions-approvals/delivery/views/chat-publication-confirmations";
import { ChatPullRequests } from "../../../chat/questions-approvals/delivery/views/chat-pull-requests";
import { ChatBrowserSignIn } from "../../../chat/questions-approvals/questions/views/chat-browser-sign-in";
import { ChatSessionSuggestions } from "../../../chat/tools/rich-cards/sessions/session-suggestions";
import type { ChatView } from "../view";

/**
 * What waits for the user directly above the composer: the sign-in of the shared browser, a
 * command to allow, pull requests, publications and messages that others propose. Port of
 * ChatFooterContent in ui/src/pages/chat/chat-view.tsx and of chat-footer-session-notices.tsx.
 */
@Component({
  selector: "app-chat-footer-notices",
  imports: [
    ChatBrowserSignIn,
    ChatInlineApproval,
    ChatPublicationConfirmations,
    ChatPullRequests,
    ChatSessionSuggestions,
  ],
  template: `
    @let footer = view().footer;
    @let chat = view().props();
    @if (footer.browserSignIn(); as signIn) {
      <app-chat-browser-sign-in
        [sessionKey]="signIn.sessionKey"
        [messages]="chat.messages"
        [toolMessages]="chat.toolMessages"
      />
    }
    @if (approval(); as approval) {
      <app-chat-inline-approval [approval]="approval" />
    }
    @if (pullRequests(); as rows) {
      <app-chat-pull-requests [props]="rows" />
    }
    @if (footer.publications().rows.length > 0) {
      <app-chat-publication-confirmations
        [publications]="footer.publications()"
        [presented]="view().presented()"
      />
    }
    @if (footer.suggestions(); as proposed) {
      <app-chat-session-suggestions
        [suggestions]="proposed.suggestions"
        [role]="proposed.role"
        [busyIds]="proposed.busyIds"
        [archived]="proposed.archived"
        [liveResolutions]="proposed.liveResolutions"
        [messages]="proposed.messages"
        [canResolve]="proposed.canResolve"
        [onResolve]="proposed.onResolve"
        (close)="proposed.onClose?.($event)"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatFooterNotices {
  readonly view = input.required<ChatView>();
  /** Above a composer of a plugin, which has no buttons for the activity of the session. */
  readonly companion = input(false, { transform: booleanAttribute });

  protected readonly approval = computed(() => {
    const { footer } = this.view();
    return this.companion() ? footer.companion().approval : footer.approval();
  });
  protected readonly pullRequests = computed(() => {
    const { footer } = this.view();
    return this.companion() ? footer.companion().pullRequests : footer.pullRequests();
  });
}

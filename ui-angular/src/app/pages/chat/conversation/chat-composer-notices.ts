import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ComposerStatusView } from "../../../chat/composer/shell/status/composer-status-view";
import { ChatSendStatus } from "../../../chat/messages/bubble/send-status";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { ChatNotices } from "../view/chat-notices";
import { useNoticeStyles } from "./notice-styles";
import { StatusNoticeCard } from "./status-notice";

/** What holds up the next reply, directly above the composer: `ChatNotices.composer`. */
@Component({
  selector: "app-chat-composer-notices",
  imports: [ChatSendStatus, ComposerStatusView, IconDirective, StatusNoticeCard],
  template: `
    @let shown = notices();
    @if (shown.participantApproval; as message) {
      <div class="exec-approval-warning" role="status">{{ message }}</div>
    }
    @if (shown.providerPolicy; as notice) {
      <app-chat-status-notice class="chat-provider-policy-notice" [notice]="notice" />
    }
    @if (shown.reconnecting; as turn) {
      <div class="chat-composer-neighbor-card chat-composer-neighbor-card--info" role="status">
        <span class="chat-composer-neighbor-card__icon" aria-hidden="true">
          <svg [appIcon]="info"></svg>
        </span>
        <div class="chat-composer-neighbor-card__copy">
          <app-chat-send-status [status]="turn.status" [actions]="turn.actions" />
        </div>
      </div>
    }
    @if (shown.guestWelcome; as status) {
      <app-composer-status look="chat-guest-welcome-status" [status]="status" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerNotices {
  readonly notices = input.required<ReturnType<ChatNotices["composer"]>>();
  protected readonly info = iconFor("info");

  constructor() {
    useNoticeStyles();
  }
}

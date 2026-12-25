import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ChatNotices } from "../view/chat-notices";
import { ChatErrorNotice } from "./error-notice";
import { useNoticeStyles } from "./notice-styles";
import { StatusNoticeCard } from "./status-notice";

/**
 * About the computer of the session, and the error of the last action: `ChatNotices.topbar`. It
 * floats above the conversation, or in the header while the conversation is not on screen.
 */
@Component({
  selector: "app-chat-topbar-notices",
  imports: [ChatErrorNotice, StatusNoticeCard],
  template: `
    @let shown = notices();
    @if (shown.diskSpace; as notice) {
      <app-chat-status-notice class="chat-cloud-disk-space-notice" [notice]="notice" />
    }
    @if (shown.workerRuntimeInstall; as notice) {
      <app-chat-status-notice class="chat-worker-runtime-install-notice" [notice]="notice" />
    }
    @if (shown.error; as notice) {
      <app-chat-error-notice [notice]="notice" />
    }
  `,
  host: {
    class: "chat-topbar-notices",
    "[hidden]":
      "!notices().diskSpace && !notices().workerRuntimeInstall && !notices().error",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTopbarNotices {
  readonly notices = input.required<Partial<ReturnType<ChatNotices["topbar"]>>>();

  constructor() {
    useNoticeStyles();
  }
}

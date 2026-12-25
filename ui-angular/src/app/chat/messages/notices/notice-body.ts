import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { readUndeliveredNotice } from "../../../pages/chat/platform/notice-content";
import { MarkdownHtml } from "../../../shared/content/markdown-html";
import { MarkdownStyles } from "../../../shared/content-views/markdown-styles";
import { SessionLink } from "../../../shared/session-view/session-link";
import { ChatSearchText } from "./chat-search-text";

/** The text of a notice. A message that was not delivered links to the chat it was meant for. */
@Component({
  selector: "app-notice-body",
  imports: [ChatSearchText, MarkdownHtml, MarkdownStyles, SessionLink, TranslatePipe],
  template: `
    @if (undelivered(); as notice) {
      <div class="chat-text chat-notice__body" appChatSearchText [attr.dir]="direction()">
        <p>
          <ng-container>{{ notice.before }}</ng-container>
          @if (notice.isSession) {
            <app-session-link [sessionKey]="notice.sessionKey" [label]="'tabs.chat' | t" />
          } @else {
            <ng-container>{{ "tabs.chat" | t }}</ng-container>
          }
          <ng-container>{{ notice.after }}</ng-container>
        </p>
      </div>
    } @else {
      <app-markdown-styles />
      <div
        class="chat-text chat-notice__body"
        appChatSearchText
        [attr.dir]="direction()"
        [appMarkdown]="text()"
        [appMarkdownOptions]="options"
      ></div>
    }
  `,
  styleUrl: "./styles/notice.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoticeBody {
  readonly text = input.required<string>();

  protected readonly options = { codeBlockChrome: "none" } as const;
  protected readonly undelivered = computed(() => readUndeliveredNotice(this.text()));
  protected readonly direction = computed(() => detectTextDirection(this.text()));
}

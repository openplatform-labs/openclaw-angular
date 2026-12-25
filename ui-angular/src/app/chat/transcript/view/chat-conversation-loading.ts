import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The outline of a conversation while its messages load. It waits half a second before it appears,
 * unless `route` says that a whole page loads.
 *
 * Port of ui/src/pages/chat/components/chat-conversation-loading.tsx.
 */
@Component({
  selector: "app-chat-conversation-loading",
  imports: [NgTemplateOutlet, TranslatePipe],
  template: `
    <ng-template #lines let-widths>
      <div class="chat-conversation-loading__lines">
        @for (width of widths; track $index) {
          <span class="skeleton" [style.width.%]="width"></span>
        }
      </div>
    </ng-template>
    <div
      class="chat-conversation-loading"
      [class.chat-conversation-loading--delayed]="!route()"
      role="status"
      aria-busy="true"
      [attr.aria-label]="'chat.thread.loading' | t"
    >
      <div aria-hidden="true">
        <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="outline.first" />
      </div>
      <div class="chat-conversation-loading__user" aria-hidden="true">
        <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="outline.user" />
      </div>
      <div class="chat-conversation-loading__assistant" aria-hidden="true">
        <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="outline.assistant" />
        <div class="chat-conversation-loading__list">
          @for (item of outline.list; track $index) {
            <div>
              <i></i>
              <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="item" />
            </div>
          }
        </div>
        <ng-container [ngTemplateOutlet]="lines" [ngTemplateOutletContext]="outline.last" />
      </div>
    </div>
  `,
  styleUrl: "./styles/conversation-loading.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatConversationLoading {
  readonly route = input(false, { transform: flag });

  protected readonly outline = {
    first: { $implicit: [82, 53] },
    user: { $implicit: [94, 81, 54] },
    assistant: { $implicit: [51] },
    list: [{ $implicit: [78] }, { $implicit: [63] }, { $implicit: [84] }],
    last: { $implicit: [87, 58] },
  };
}

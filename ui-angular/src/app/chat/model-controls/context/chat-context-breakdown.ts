import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { ContextBreakdown } from "./context-usage";

/**
 * The parts that fill the context, as a bar with a legend. One bar for the whole while the Gateway
 * cannot say the parts.
 *
 * Port of ui/src/pages/chat/components/chat-context-breakdown.tsx.
 */
@Component({
  selector: "app-chat-context-breakdown",
  imports: [TranslatePipe],
  template: `
    @if (breakdown().loading) {
      <div
        class="context-usage__report-skeleton"
        role="status"
        [attr.aria-label]="'chat.sessionDetails.contextLoading' | t"
      >
        <div class="context-usage__skeleton-bar"></div>
        @for (row of [0, 1, 2, 3, 4]; track row) {
          <div class="context-usage__skeleton-row"><i></i><span></span><b></b></div>
        }
      </div>
    } @else if (breakdown().total; as total) {
      <div
        class="chat-context__bar"
        role="meter"
        aria-valuemin="0"
        [attr.aria-label]="total.label"
        [attr.aria-valuemax]="total.limit"
        [attr.aria-valuenow]="total.used"
        [attr.aria-valuetext]="total.text"
      >
        <span
          class="chat-context__segment chat-context__total"
          [style.width.%]="total.percent"
        ></span>
      </div>
    } @else {
      <div class="chat-context__bar" aria-hidden="true">
        @for (category of breakdown().categories; track category.id) {
          <span
            [class]="'chat-context__segment chat-context__' + category.id"
            [style.width.%]="category.percent"
          ></span>
        }
      </div>
      <div class="chat-context__legend">
        @for (category of breakdown().categories; track category.id) {
          <div class="chat-context__row" [attr.data-context-category]="category.id">
            <span
              [class]="'chat-context__swatch chat-context__' + category.id"
              aria-hidden="true"
            ></span>
            <span class="chat-context__label">{{ category.label }}</span>
            <span class="chat-context__tokens">{{ category.tokens }}</span>
          </div>
        }
      </div>
    }
    @if (breakdown().blockedReason; as reason) {
      <p class="muted">{{ reason }}</p>
    }
  `,
  styleUrl: "./styles/context-breakdown.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-context chat-context--popover",
    "[style.display]": "'block'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextBreakdown {
  readonly breakdown = input.required<ContextBreakdown>();
}

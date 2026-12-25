import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import { resolveQuestionSummary } from "../question-summary";
import { QuestionMessage } from "./question-message";

/** What became of a question of the gateway. Nothing while it waits for an answer. */
@Component({
  selector: "app-chat-question-summary",
  imports: [QuestionMessage],
  template: `
    @if (summary(); as summary) {
      <div class="chat-question-summary" role="group" [attr.aria-label]="summary.label">
        <app-question-message [message]="summary.message" />
        @for (row of summary.rows; track row.key) {
          <div class="chat-question-summary__item">
            @if (row.prompt) {
              <div class="chat-question-summary__prompt">{{ row.prompt }}</div>
            }
            <div class="chat-question-summary__line">
              <strong>{{ row.header }}:</strong>&ngsp;<span>{{ row.answer }}</span>
            </div>
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/question-summary.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuestionSummary {
  readonly prompt = input.required<QuestionPrompt>();
  protected readonly summary = computed(() => resolveQuestionSummary(this.prompt()));
}

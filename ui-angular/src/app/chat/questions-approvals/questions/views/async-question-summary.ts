import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type {
  AsyncQuestionPresentation,
  AsyncQuestions,
} from "@ui/pages/chat/components/chat-async-question.types.ts";
import { Button } from "../../../../shared/ui/button";
import { resolveOptionalQuestionSummary } from "../question-summary";

/** Questions that an agent asked while it went on, in the conversation. */
@Component({
  selector: "app-async-question-summary",
  imports: [Button],
  template: `
    @let state = view();
    <div class="chat-question-summary chat-question-summary--async">
      <div class="chat-question-summary__announcement" role="status" aria-live="polite">
        @if (state.text) {
          <div class="chat-question-summary__prompt">{{ state.text }}</div>
        } @else {
          @for (row of state.rows; track $index) {
            <div>
              <strong>{{ row.title }}</strong>
              <div>{{ row.answer }}</div>
            </div>
          }
        }
      </div>
      @if (state.delivery) {
        <div class="chat-question-summary__delivery">
          <span role="status" aria-live="polite">{{ state.delivery }}</span>
          @if (state.retry; as retry) {
            <button appButton type="button" kind="tertiary" (click)="retry.run()">
              {{ retry.label }}
            </button>
          }
          @if (state.deliveryError) {
            <div role="status" aria-live="polite">{{ state.deliveryError }}</div>
          }
        </div>
      }
      @if (state.archivedReason) {
        <div>{{ state.archivedReason }}</div>
      }
      @if (state.storageError) {
        <div class="chat-question-summary__failure" role="alert">{{ state.storageError }}</div>
      }
      @if (state.reopen; as reopen) {
        <button
          appButton
          type="button"
          kind="tertiary"
          [disabled]="reopen.disabled"
          (click)="reopen.run()"
        >
          {{ reopen.label }}
        </button>
      }
    </div>
  `,
  styleUrl: "./styles/question-summary.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AsyncQuestionSummary {
  readonly questions = input.required<AsyncQuestions>();
  readonly presentation = input.required<AsyncQuestionPresentation>();
  protected readonly view = computed(() =>
    resolveOptionalQuestionSummary(this.questions(), this.presentation()),
  );
}

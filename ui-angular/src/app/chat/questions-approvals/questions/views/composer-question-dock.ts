import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { ChatQuestionCard } from "./chat-question-card";

/** The question above the composer: `panel` of `createComposerQuestions`. */
@Component({
  selector: "app-composer-question-dock",
  imports: [ChatQuestionCard],
  template: `
    @if (panel(); as props) {
      <div class="agent-chat__question-dock">
        <openclaw-chat-question-card [props]="props" />
      </div>
    }
  `,
  styles: `
    .agent-chat__question-dock {
      position: relative;
      z-index: 1;
      min-width: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerQuestionDock {
  readonly panel = input.required<QuestionPanelProps | null>();
}

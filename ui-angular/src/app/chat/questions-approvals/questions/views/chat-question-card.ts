import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatQuestionsEnglish } from "@ui/i18n/locales/en-chat-questions.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";

registerEnglishCatalog(registerChatQuestionsEnglish);

const questionPanel = lazyComponent(() =>
  import("./chat-question-panel").then((module) => module.ChatQuestionPanel),
);

/** Asks a question. The code of the panel loads with the first one. */
@Component({
  selector: "openclaw-chat-question-card",
  imports: [ChatImportBoundary, TranslatePipe],
  template: `
    <!-- A failure belongs to the request that needed the code. -->
    @for (key of keys(); track key) {
      <app-chat-import-boundary
        [source]="panel"
        [inputs]="inputs()"
        [subtitle]="'chat.questions.eyebrow' | t"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuestionCard {
  readonly props = input<QuestionPanelProps | null>();

  protected readonly panel = questionPanel;
  protected readonly inputs = computed(() => ({ props: this.props() ?? null }));
  protected readonly keys = computed(() => {
    const props = this.props();
    return props ? [props.model.requestKey] : [];
  });
}

import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { SessionLink } from "../../../../shared/session-view/session-link";
import { Button } from "../../../../shared/ui/button";
import { createQuestionPanel } from "../panel/question-panel";
import { ChatQuestionResource } from "./chat-question-resource";
import { QuestionFreeText } from "./question-free-text";
import { QuestionMessage } from "./question-message";
import { QuestionOptions } from "./question-options-view";
import { QUESTION_RESOURCE_VIEW } from "./question-resource-preview";
import { QuestionStore } from "./question-store-view";

/**
 * Asks the questions of one request, one after the other. A new question takes the focus on the
 * panel itself and never on a button, so that Enter sends nothing that nobody answered. Load it with
 * ChatQuestionCard.
 */
@Component({
  selector: "openclaw-chat-question-panel",
  imports: [
    Button,
    ChatQuestionResource,
    IconDirective,
    NgTemplateOutlet,
    QuestionFreeText,
    QuestionMessage,
    QuestionOptions,
    QuestionStore,
    SessionLink,
  ],
  templateUrl: "./chat-question-panel.html",
  styleUrl: "./styles/question-panel.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuestionPanel {
  readonly props = input<QuestionPanelProps | null>(null);

  private readonly section = viewChild<ElementRef<HTMLElement>>("section");
  private readonly header = viewChild<ElementRef<HTMLElement>>("header");
  private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
  private readonly expand = viewChild<ElementRef<HTMLElement>>("expand");
  private readonly freeText = viewChild(QuestionFreeText);
  private readonly store = viewChild(QuestionStore);

  protected readonly icons = iconData;
  private readonly resourceView = inject(QUESTION_RESOURCE_VIEW);
  protected readonly panel = createQuestionPanel({
    props: this.props,
    preparePreview: async () => this.resourceView?.preload?.(),
    elements: {
      panel: computed(() => this.section()?.nativeElement),
      prompt: computed(() => (this.heading() ?? this.header())?.nativeElement),
      expand: computed(() => this.expand()?.nativeElement),
      answer: computed(() => this.freeText()?.field()),
      hosts: computed(() => this.store()?.field()),
    },
  });
  protected readonly keys = computed(() => {
    const key = this.panel.requestKey();
    return key === undefined ? [] : [key];
  });
  protected readonly openSession = () => this.panel.openSession();
}

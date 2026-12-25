import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MarkdownHtml } from "../../../shared/content/markdown-html";
import { MarkdownStyles } from "../../../shared/content-views/markdown-styles";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "../../tools/cards/tool-card-styles";

registerEnglishCatalog(registerChatSessionEnglish);

export type MessageReasoningState = {
  reasoningMarkdown?: string | null;
  /** The answer itself. Without it a running message still thinks. */
  bodyMarkdown?: string | null;
};
export type MessageReasoningOptions = {
  isStreaming?: boolean;
  isUserMessageExpanded?: (messageId: string) => boolean;
  onToggleUserMessageExpanded?: (messageId: string) => void;
};

/** What the model thought before its answer: one line of it, or all when the person opens it. */
@Component({
  selector: "app-message-reasoning",
  imports: [IconDirective, MarkdownHtml, MarkdownStyles, TranslatePipe],
  template: `
    <app-markdown-styles />
    <div class="chat-reasoning">
      <button
        class="chat-inline-disclosure"
        type="button"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="'chat.view.reasoning' | t"
        (click)="toggle()"
      >
        <span class="chat-tool-msg-summary__icon" aria-hidden="true"
          ><svg [appIcon]="brain"></svg
        ></span>
        <span>{{ open() ? ("chat.view.reasoning" | t) : "" }}</span>
        <span class="chat-tool-row__chevron" aria-hidden="true"
          ><svg [appIcon]="chevron"></svg
        ></span>
      </button>
      <div
        class="chat-thinking"
        [class.chat-thinking--preview]="!open()"
        [class.text-shimmer]="!open() && thinking()"
        [attr.inert]="open() ? null : ''"
        [appMarkdown]="state().reasoningMarkdown ?? ''"
        [appMarkdownOptions]="markdown"
      ></div>
    </div>
  `,
  styleUrl: "./styles/reasoning.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageReasoning {
  readonly state = input.required<MessageReasoningState>();
  readonly options = input.required<MessageReasoningOptions>();
  readonly messageKey = input.required<string>();

  protected readonly brain = iconFor("brain");
  protected readonly chevron = iconFor("chevronRight");
  protected readonly markdown: MarkdownRenderOptions = { codeBlockInteraction: "interactive" };
  readonly #disclosure = computed(() => `reasoning:${this.messageKey()}`);
  protected readonly open = computed(
    () => this.options().isUserMessageExpanded?.(this.#disclosure()) ?? false,
  );
  protected readonly thinking = computed(
    () => this.options().isStreaming === true && !this.state().bodyMarkdown,
  );

  constructor() {
    useToolCardStyles();
  }

  protected toggle(): void {
    this.options().onToggleUserMessageExpanded?.(this.#disclosure());
  }
}

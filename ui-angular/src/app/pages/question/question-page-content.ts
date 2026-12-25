import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { ChatQuestionCard } from "../../chat/questions-approvals/questions/views/chat-question-card";
import { ChatQuestionSummary } from "../../chat/questions-approvals/questions/views/chat-question-summary";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { Button } from "../../shared/ui/button";
import { connectDocumentTitle } from "../approval/document-title";
import { createQuestionPage } from "./question-page-state";

registerEnglishCatalog(registerChatQuestionPanelEnglish);
registerEnglishCatalog(registerApprovalsEnglish);

const STATUS_LABELS = {
  answered: "chat.questions.answered",
  cancelled: "chat.questions.skipped",
  expired: "chat.questions.expired",
  pending: "chat.questions.eyebrow",
  unavailable: "chat.questions.unavailable",
} as const;
const READ_LABELS = {
  loading: "common.loading",
  connection: "chat.questions.disconnected",
  load: "chat.questions.loadFailed",
  unavailable: "chat.questions.unavailable",
} as const;

/**
 * The document of one question, without the shell: it loads the question, asks it and shows the
 * recorded answer. Whoever shows it has the main landmark.
 */
@Component({
  selector: "openclaw-question-page",
  imports: [Button, ChatQuestionCard, ChatQuestionSummary, TranslatePipe],
  template: `
    @let view = this.view();
    <section
      class="approval-page question-page"
      aria-labelledby="question-page-title"
      [attr.aria-busy]="view.kind === 'loading'"
      [attr.data-state]="view.state"
    >
      <div class="approval-page__card approval-page__card--severity-info">
        <div class="approval-page__content">
          @if (view.kind !== "ended") {
            <h1 id="question-page-title" class="sr-only" tabindex="-1">{{ title() }}</h1>
          }
          @switch (view.kind) {
            @case ("pending") {
              <openclaw-chat-question-card [props]="page.panel()" />
            }
            @case ("ended") {
              <div
                class="approval-page__state"
                role="status"
                [attr.data-question-status]="view.prompt.status"
              >
                <h1 id="question-page-title" tabindex="-1">{{ title() }}</h1>
                <app-chat-question-summary [prompt]="view.prompt" />
              </div>
            }
            @default {
              <div class="approval-page__state" role="status">
                {{ title() }}
                @if (view.kind === "load") {
                  <button appButton type="button" kind="tertiary" (click)="page.retry()">
                    {{ "common.retry" | t }}
                  </button>
                }
              </div>
            }
          }
        </div>
      </div>
      <a class="approval-page__back-link" [href]="returnHref()">{{
        "approvalPage.openControlUi" | t
      }}</a>
    </section>
  `,
  styleUrls: ["../approval/styles/approval-page.css", "./question-page.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionPageContent {
  readonly questionId = input("");

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly page = createQuestionPage({
    context: this.context,
    questionId: this.questionId,
  });

  protected readonly view = computed(() => {
    const read = this.page.read();
    const prompt = this.page.prompt();
    if (read !== "ready") {
      return { kind: read, state: prompt?.status ?? read };
    }
    if (!prompt) {
      return { kind: "unavailable" as const, state: "unavailable" };
    }
    return prompt.status === "pending"
      ? { kind: "pending" as const, state: prompt.status }
      : { kind: "ended" as const, state: prompt.status, prompt };
  });
  protected readonly title = computed(() => {
    const view = this.view();
    switch (view.kind) {
      case "pending":
        return t(STATUS_LABELS.pending);
      case "ended":
        return t(STATUS_LABELS[view.prompt.status]);
      default:
        return t(READ_LABELS[view.kind]);
    }
  });
  /** Back to the session that asked. */
  protected readonly returnHref = computed(() => {
    const prompt = this.page.prompt();
    return prompt?.sessionKey
      ? sessionNavigationTarget({
          context: this.context,
          face: "chat",
          sessionKey: prompt.sessionKey,
          agentId: prompt.agentId,
          exactKey: true,
        }).href
      : `${this.context.basePath}/chat`;
  });
  private readonly kind = computed(() => this.view().kind);

  constructor() {
    connectDocumentTitle(() => `${this.title()} — ${t("approvalPage.brandName")}`);
    this.keepFocus();
    afterNextRender(() => finishBootFrame());
  }

  /** What had the focus can go with the state it belongs to. Then the heading takes it. */
  private keepFocus(): void {
    const { host } = this;
    const { ownerDocument: document } = host;
    let focused: Element | null = null;
    // Runs before the template changes.
    effect(() => {
      this.kind();
      const active = document.activeElement;
      focused = active && host.contains(active) ? active : null;
    });
    afterRenderEffect(() => {
      this.kind();
      if (focused && !focused.isConnected) {
        host.querySelector<HTMLElement>("#question-page-title")?.focus({ preventScroll: true });
      }
      focused = null;
    });
  }
}

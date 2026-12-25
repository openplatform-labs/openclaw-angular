import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { QuestionPageContent } from "./question-page-content";

/** /ask/<id>, a document of its own. Its address does not change while it is open. */
@Component({
  selector: "app-question-page",
  imports: [QuestionPageContent],
  template: `<openclaw-question-page [questionId]="questionId" />`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionPage {
  readonly routeId = input.required<string>();

  private readonly mode = inject(APPLICATION_RUNTIME).documentMode;
  protected readonly questionId =
    this.mode?.kind === "question" ? (this.mode.questionId ?? "") : "";
}

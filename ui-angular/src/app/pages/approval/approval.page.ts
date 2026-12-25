import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { ApprovalPageContent } from "./approval-page-content";

/** /approve/<id>, a document of its own. Its address does not change while it is open. */
@Component({
  selector: "app-approval-page",
  imports: [ApprovalPageContent],
  template: `<openclaw-approval-page [approvalId]="approvalId" />`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalPage {
  readonly routeId = input.required<string>();

  private readonly mode = inject(APPLICATION_RUNTIME).documentMode;
  protected readonly approvalId =
    this.mode?.kind === "approval" ? (this.mode.approvalId ?? "") : "";
}

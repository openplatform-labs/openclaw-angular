import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { storeSignal } from "../../core/state/store-signal";
import { createPanelViews } from "../frame/panel-views";
import { ShellFrame } from "../frame/shell-frame";
import { ExecApproval, type ExecApprovalProps } from "./exec-approval";
import { ExecApprovalElement } from "./exec-approval.element";

/**
 * The approvals dialog, as the shell opens it. Load it with createShellPart():
 *
 *     createShellPart({
 *       frame,
 *       component: "approvals",
 *       load: () => import("./approvals/shell-approvals").then((m) => m.ShellApprovals),
 *     });
 */
@Component({
  selector: "app-shell-approvals",
  imports: [ExecApproval],
  template: `<openclaw-exec-approval #dialog [props]="props()" />`,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellApprovals {
  private readonly frame = inject(ShellFrame);
  private readonly dialog = viewChild.required("dialog", { read: ElementRef<HTMLElement> });
  private readonly approvals = createPanelViews(this.frame).approvals;
  private readonly sessions = untracked(() => this.frame.view().context.sessions);
  private readonly rows = storeSignal(this.sessions, () => this.sessions.state.result?.sessions);

  protected readonly props = computed((): ExecApprovalProps => {
    const { decide, ...approvals } = this.approvals();
    return { ...approvals, sessions: this.rows(), onDecision: decide };
  });

  constructor() {
    effect((onCleanup) => {
      const element: unknown = this.dialog().nativeElement;
      if (element instanceof ExecApprovalElement) {
        onCleanup(untracked(() => this.frame.mountElement("approvalOverlay", element)));
      }
    });
  }
}

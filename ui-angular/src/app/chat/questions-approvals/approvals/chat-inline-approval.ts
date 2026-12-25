import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { ExecApprovalCardProps } from "../../../shell/approvals/exec-approval-card";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";

const card = lazyComponent(() =>
  import("../../../shell/approvals/exec-approval-card").then((module) => module.ExecApprovalCard),
);

/**
 * The request to allow something, in the conversation: `ChatFooter.approval` above the composer and
 * `ChatFooter.mobileApproval` in the composer of a phone. The card itself is the one of the
 * dialog. It never takes the focus, so a key that was meant for the draft decides nothing.
 */
@Component({
  selector: "app-chat-inline-approval",
  imports: [ChatImportBoundary],
  template: `
    @if (approval(); as props) {
      <div [class.chat-inline-approval]="!composer()">
        <app-chat-import-boundary inline [source]="card" [inputs]="inputs()" />
      </div>
    }
  `,
  styles: `
    .chat-pane-cache__pane:not(.chat-pane-cache__pane--active) .chat-inline-approval {
      display: none;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatInlineApproval {
  readonly approval = input<ExecApprovalCardProps>();
  /** Inside the composer, where a hidden pane is not special. */
  readonly composer = input(false, { transform: booleanAttribute });

  protected readonly card = card;
  protected readonly inputs = computed(() => ({ props: this.approval() }));
}

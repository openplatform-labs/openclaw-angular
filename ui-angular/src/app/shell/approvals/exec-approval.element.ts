import type { ChatPaneElement } from "@ui/pages/chat/chat-pane-elements.ts";

export const EXEC_APPROVAL_TAG = "openclaw-exec-approval";

/** Where the focus goes back to, or the message field of the pane when the opener is gone. */
export type ExecApprovalFocusOrigin = {
  readonly opener: HTMLElement | null;
  readonly pane: ChatPaneElement | null;
};

/** The element behind ExecApproval: ui/src finds it by its tag, opens it and asks if it is open. */
export class ExecApprovalElement extends HTMLElement {
  controller: { isOpen(): boolean; show(origin?: ExecApprovalFocusOrigin): void } | undefined;

  get dialogOpen(): boolean {
    return this.controller?.isOpen() ?? false;
  }

  readonly show = (origin?: ExecApprovalFocusOrigin): void => {
    this.controller?.show(origin);
  };
}

if (!customElements.get(EXEC_APPROVAL_TAG)) {
  customElements.define(EXEC_APPROVAL_TAG, ExecApprovalElement);
}

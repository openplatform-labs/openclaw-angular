import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { ExecApprovalCardProps } from "../../../shell/approvals/exec-approval-card";
import {
  createApprovalContext,
  execApproval,
} from "../../../shell/approvals/testing/approval-fixture";
import { renderView } from "../testing/view-page";
import { ChatInlineApproval } from "./chat-inline-approval";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

async function mount(overrides: Partial<ExecApprovalCardProps> = {}, composer = false) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: createApprovalContext().context }],
  });
  const draft = document.createElement("textarea");
  document.body.prepend(draft);
  draft.focus();
  const onDecision = vi.fn();
  const approval: ExecApprovalCardProps = {
    approval: execApproval(),
    busy: false,
    connected: true,
    canGrant: true,
    error: null,
    variant: "inline",
    onDecision,
    ...overrides,
  };
  const page = await renderView(ChatInlineApproval, { approval, composer });
  return { ...page, approval, draft, onDecision };
}

describe("approval in the conversation", () => {
  it("takes neither the focus nor the keys of the draft, and decides only on a click", async () => {
    const page = await mount();
    expect(page.text(page.get(".chat-inline-approval"))).toContain("echo hello");
    expect(document.activeElement).toBe(page.draft);
    for (const key of ["Enter", " ", "Escape"]) {
      page.draft.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    expect(page.onDecision).not.toHaveBeenCalled();
    const [first] = page.all(".exec-approval-actions button");
    if (!first) {
      throw new Error("No decision");
    }
    await page.click(first);
    expect(page.onDecision).toHaveBeenCalledOnce();
    page.draft.remove();
  });

  it("stays the same card while its facts change, and goes with its request", async () => {
    const page = await mount({}, true);
    expect(page.query(".chat-inline-approval")).toBeNull();
    const card = page.get("openclaw-exec-approval-card");
    await page.set({ approval: { ...page.approval, busy: true } });
    expect(page.get("openclaw-exec-approval-card")).toBe(card);
    expect(page.all(".exec-approval-actions button:enabled")).toEqual([]);
    await page.set({ approval: undefined });
    expect(page.query("openclaw-exec-approval-card")).toBeNull();
    page.draft.remove();
  });
});

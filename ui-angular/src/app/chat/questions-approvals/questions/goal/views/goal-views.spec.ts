import { runInInjectionContext, signal } from "@angular/core";
import type { SessionGoal } from "@ui/api/types.ts";
import { createPageInjector } from "../../../../../core/adapters/testing/gateway-fixture";
import {
  installDialogDom,
  nativeDialog,
  openModals,
} from "../../../../../shared/dialogs/testing/dialog-dom";
import { renderView } from "../../../testing/view-page";
import { createGoalCard, type GoalCardProps } from "../goal-card";
import { ComposerGoal, GoalComposerMode } from "./composer-goal";

const goal: SessionGoal = {
  schemaVersion: 1,
  id: "goal-timing",
  objective: "Verify the deployment",
  status: "active",
  createdAt: 1_000,
  updatedAt: 61_000,
  tokenStart: 0,
  tokensUsed: 100,
  continuationTurns: 0,
};

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

async function mount(overrides: Partial<GoalCardProps> = {}) {
  const props = signal<GoalCardProps | null>({ goal, canAct: true, ...overrides });
  const card = runInInjectionContext(createPageInjector(), () => createGoalCard(props));
  return { ...(await renderView(ComposerGoal, { card }, dom.completeFrames)), props };
}

/** Port of what chat-composer-goal.test.tsx sees in the document. */
describe("goal above the composer", () => {
  it("opens its details, and nothing in closed details can be reached", async () => {
    const page = await mount();
    const toggle = page.get(".agent-chat__goal-expand");
    const detail = page.get(".agent-chat__goal-detail");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(detail.hasAttribute("inert")).toBe(true);
    await page.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(detail.hasAttribute("inert")).toBe(false);
    expect(page.text(page.get(".agent-chat__goal-detail-objective"))).toBe(goal.objective);
    page.props.set(null);
    await page.settle();
    expect(page.query(".agent-chat__goal-float")).toBeNull();
  });

  it("asks before a blocked goal goes on, with the focus on what changes nothing", async () => {
    const onGoalAction = vi.fn();
    const page = await mount({
      goal: { ...goal, status: "blocked", lastStatusNote: "The tests fail" },
      onGoalAction,
      resumeBusy: false,
    });
    await page.click(page.get(".agent-chat__goal-resume"));
    const [dialog] = openModals();
    if (!dialog) {
      throw new Error("No dialog");
    }
    expect(page.text(nativeDialog(dialog))).toContain("The tests fail");
    const [keep, retry] = page.all("openclaw-modal-actions cds-button");
    expect(document.activeElement).toBe(keep);
    expect(onGoalAction).not.toHaveBeenCalled();
    retry?.click();
    await page.settle();
    expect(onGoalAction).toHaveBeenCalledOnce();
  });
});

describe("composer that writes a goal", () => {
  it("can be left", async () => {
    const mode = { label: "Goal mode", text: "Goal", cancelLabel: "Leave", pending: false };
    const page = await renderView(GoalComposerMode, { mode }, dom.completeFrames);
    const cancel = vi.fn();
    page.view.cancelMode.subscribe(cancel);
    await page.click(page.button("Leave"));
    expect(cancel).toHaveBeenCalledOnce();
  });
});

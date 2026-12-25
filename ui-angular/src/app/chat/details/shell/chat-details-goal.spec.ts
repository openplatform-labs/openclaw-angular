import type { SessionGoal } from "@ui/api/types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import {
  installDialogDom,
  nativeDialog,
  openModals,
} from "../../../shared/dialogs/testing/dialog-dom";
import { renderDialogPage } from "../../../shared/dialogs/testing/dialog-page";
import { ChatDetailsGoal, type ChatDetailsGoalProps } from "./chat-details-goal";
import { mountDetailsPart, provideDetailsContext } from "./testing/details-fixture";

/** Port of ui/src/pages/chat/components/chat-details-goal.test.tsx. */
const goal: SessionGoal = {
  schemaVersion: 1,
  id: "goal-details",
  objective: "Review the release\nPreserve the checklist",
  status: "active",
  createdAt: 1000,
  updatedAt: 2000,
  tokenStart: 0,
  tokensUsed: 120,
  continuationTurns: 0,
};

const mountGoal = (patch: Partial<ChatDetailsGoalProps> = {}) =>
  mountDetailsPart<ChatDetailsGoalProps>(ChatDetailsGoal, "props", {
    goal,
    sessionId: "session-original",
    presented: true,
    connected: true,
    canAct: true,
    onGoalAction: () => undefined,
    ...patch,
  });

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
  provideDetailsContext();
});
afterEach(() => dom.restore());

it("keeps the mobile run label live only for active goals", () => {
  const view = mountGoal({ goalRunState: "waiting" });
  expect(view.screen.get("status").textContent).toBe("Waiting");
  view.update({ goalRunState: "idle" });
  expect(view.screen.get("status").textContent).toBe("Paused until next reply");
  view.update({ goal: { ...goal, status: "paused" } });
  expect(view.screen.query("status")).toBeNull();
});

it("retains the objective while hidden and shows Resume progress while pending", () => {
  const onAction = vi.fn();
  const view = mountGoal({ onGoalAction: onAction });
  expect(view.host.textContent).toContain(goal.objective);
  view.screen.button("Pause goal").click();
  expect(onAction).toHaveBeenCalledExactlyOnceWith(goal.id, "pause");
  view.update({ presented: false });
  expect(view.host.textContent).toContain(goal.objective);
  expect(view.screen.query("button", "Pause goal")).toBeNull();
  view.update({ presented: true, pending: { goalId: goal.id, action: "resume" } });
  expect(view.screen.get("status", "Resuming goal…")).toBeTruthy();
  expect(view.screen.query("button", "Pause goal")).toBeNull();
  view.update({ pending: undefined });
  expect(view.screen.query("status", "Resuming goal…")).toBeNull();
  expect(view.screen.button("Pause goal")).toBeTruthy();
});

it("tells the page where the goal scrolls, until it goes away", () => {
  const release = vi.fn();
  const register = vi.fn(() => release);
  const view = mountGoal({ onScrollPortRef: register });
  expect(register).toHaveBeenCalledExactlyOnceWith(view.query(".chat-details-goal__body"));
  view.unmount();
  expect(release).toHaveBeenCalledOnce();
});

async function openEditor(patch: Partial<ChatDetailsGoalProps>) {
  const page = await renderDialogPage(dom);
  const view = mountGoal(patch);
  view.screen.button("Edit goal").click();
  // Its code arrives when it is opened.
  await vi.waitFor(async () => {
    await page.settle();
    expect(openModals()[0]?.querySelector("cds-textarea")).toBeTruthy();
  });
  const modal = openModals()[0]!;
  const input = modal.querySelector("cds-textarea") as HTMLElement & {
    value: string;
    disabled: boolean;
    invalid: boolean;
  };
  const save = [...modal.querySelectorAll("cds-button")].at(-1) as HTMLElement & {
    disabled: boolean;
  };
  return { page, view, modal, input, save };
}

it("reports failed edit-dialog preparation and permits a fresh attempt", async () => {
  const page = await renderDialogPage(dom);
  const view = mountGoal({ onGoalSubmit: async () => true });
  const { dialogs } = page;
  const open = vi.spyOn(dialogs, "openCustom");
  const original = DialogService.prototype.openCustom;
  open.mockImplementationOnce(
    (options) =>
      original.call(dialogs, {
        ...options,
        content: { load: () => Promise.reject(new Error("Goal dialog unavailable. Try again.")) },
      }) as never,
  );
  view.screen.button("Edit goal").click();
  view.screen.button("Edit goal").click();
  await vi.waitFor(async () => {
    await page.settle();
    expect(view.screen.get("alert").textContent).toBe("Goal dialog unavailable. Try again.");
  });
  expect(open).toHaveBeenCalledOnce();
  expect(openModals()).toHaveLength(0);
  view.screen.button("Edit goal").click();
  await vi.waitFor(async () => {
    await page.settle();
    expect(openModals()[0]?.querySelector("cds-textarea")).toBeTruthy();
  });
  expect(view.screen.query("alert")).toBeNull();
  expect(nativeDialog(openModals()[0]!).getAttribute("aria-label")).toBe("Edit goal");
});

it.each(["session", "goal", "presentation", "retry"] as const)(
  "retains a rejected goal edit through %s",
  async (changed) => {
    const pending = Promise.withResolvers<boolean>();
    const retry = Promise.withResolvers<boolean>();
    let submissionError: string | null = null;
    const onSubmit = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValue(retry.promise);
    const { page, view, modal, input, save } = await openEditor({
      onGoalSubmit: onSubmit,
      getGoalSubmitError: () => submissionError,
    });
    expect(input.value).toBe(goal.objective);
    expect(save.disabled).toBe(true);
    const objective = `  ${goal.objective}\n`;
    input.value = objective;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await page.settle();
    expect(save.disabled).toBe(false);
    save.click();
    save.click();
    await page.settle();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      action: "edit",
      sessionId: "session-original",
      goalId: goal.id,
      objective,
    });
    expect(input.disabled).toBe(true);
    // jsdom cannot focus the field inside the element, so this looks at the call.
    const focusedWhileEnabled: boolean[] = [];
    vi.spyOn(input, "focus").mockImplementation(() => {
      focusedWhileEnabled.push(!input.shadowRoot?.querySelector("textarea")?.disabled);
    });
    nativeDialog(modal).dispatchEvent(new Event("cancel", { cancelable: true }));
    await page.settle();
    expect(openModals()).toContain(modal);

    const callbackFailure = changed === "retry";
    submissionError = callbackFailure
      ? "Goal save failed"
      : "Couldn’t update the goal. Check the objective and try again.";
    if (callbackFailure) {
      pending.reject(new Error(submissionError));
    } else {
      pending.resolve(false);
    }
    await vi.waitFor(async () => {
      await page.settle();
      expect(focusedWhileEnabled).not.toHaveLength(0);
    });
    expect(modal.querySelector('[role="alert"]')?.textContent).toBe(submissionError);
    expect(input.value).toBe(objective);
    expect(input.disabled).toBe(false);
    expect(input.invalid).toBe(!callbackFailure);
    expect(save.disabled).toBe(false);
    expect(focusedWhileEnabled).toEqual([true]);
    if (callbackFailure) {
      save.click();
      save.click();
      await page.settle();
      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(input.disabled).toBe(true);
      expect(modal.querySelector('[role="alert"]')).toBeNull();
      retry.resolve(true);
      await page.settle();
      expect(openModals()).toHaveLength(0);
      return;
    }
    view.update({ goal: { ...goal, tokensUsed: 240 } });
    await page.settle();
    expect(openModals()).toContain(modal);
    expect(input.value).toBe(objective);
    if (changed === "session") {
      view.update({ sessionId: "session-replacement" });
    } else if (changed === "goal") {
      view.update({ goal: { ...goal, id: "goal-replacement" } });
    } else {
      view.update({ presented: false });
    }
    await page.settle();
    expect(openModals()).toHaveLength(0);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  },
);

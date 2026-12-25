import { expect, it, vi } from "vitest";
import { showSessionWorkerStopDialog } from "../../../../pages/chat/session-features/substitutes/session-worker-stop-dialog";
import { press } from "../../../floating/testing/fixture";
import { renderSessionDialogs } from "../testing/dialog-fixture";

it("stays while the machine stops, refuses a second click and Escape, then allows a retry", async () => {
  const { button, find, get, isOpen, settle, trigger } = await renderSessionDialogs();
  const response = Promise.withResolvers<"close" | "retry">();
  const confirm = vi
    .fn<() => Promise<"close" | "retry">>()
    .mockReturnValueOnce(response.promise)
    .mockResolvedValue("close");
  const completed = showSessionWorkerStopDialog({
    description: "Stop the synthetic worker.",
    confirm,
  });
  await settle();
  expect(get("openclaw-session-worker-stop-dialog").textContent).toContain(
    "Stop the synthetic worker.",
  );
  expect(document.activeElement).toBe(button("Cancel"));
  const submit = get(".session-worker-stop__submit") as HTMLElement & { disabled: boolean };
  submit.click();
  submit.click();
  await settle();
  expect(confirm).toHaveBeenCalledOnce();
  expect(submit.disabled).toBe(true);
  expect(button("Cancel").disabled).toBe(true);
  expect(find("[aria-busy='true']")).not.toBeNull();
  expect(get('[role="status"]').textContent).toBeTruthy();
  press("Escape");
  await settle();
  expect(isOpen()).toBe(true);
  response.resolve("retry");
  await settle();
  expect(isOpen()).toBe(true);
  expect(submit.disabled).toBe(false);
  expect(get('[role="status"]').textContent).toBe("");
  submit.click();
  await completed;
  await settle();
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(isOpen()).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

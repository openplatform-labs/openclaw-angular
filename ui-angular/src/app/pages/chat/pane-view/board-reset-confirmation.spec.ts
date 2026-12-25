import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import { installDialogDom, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { ChatBoardResetConfirmation } from "./board-reset-confirmation";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => (dom = installDialogDom()));
afterEach(() => dom.restore());

it("resets only after a clear yes, and says that the dashboard stays", async () => {
  const fixture = TestBed.createComponent(ChatBoardResetConfirmation);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  const answers: boolean[] = [];
  fixture.componentInstance.resolved.subscribe((answer) => answers.push(answer));
  await fixture.whenStable();
  await dom.completeFrames();
  expect(openModals()).toHaveLength(1);
  expect(root.textContent).toContain("Your dashboard stays.");
  const button = (name: string) =>
    [...root.querySelectorAll("button")].find((element) => element.textContent?.trim() === name);
  expect(document.activeElement?.closest("button")).toBe(button("Cancel"));
  button("Cancel")?.click();
  button("Reset")?.click();
  expect(answers).toEqual([false, true]);
});

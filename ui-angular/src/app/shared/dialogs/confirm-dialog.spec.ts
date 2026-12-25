import { Component, input, signal } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";
import { renderDialogPage } from "./testing/dialog-page";

@Component({
  selector: "app-affected",
  template: `<ul>
    @for (name of names(); track name) {
      <li>{{ name }}</li>
    }
  </ul>`,
})
class Affected {
  readonly names = input.required<readonly string[]>();
}

let dom: ReturnType<typeof installDialogDom>;
let page: Awaited<ReturnType<typeof renderDialogPage>>;
const prompt = { title: "Archive?", message: "You can bring it back.", confirmLabel: "Archive" };

const labels = () =>
  [...document.querySelectorAll("openclaw-modal-actions cds-button")].map((element) =>
    element.textContent?.trim(),
  );
const checkbox = () => document.querySelector("openclaw-confirm-dialog cds-checkbox")!;
const check = (checked: boolean) =>
  checkbox().dispatchEvent(
    new CustomEvent("cds-checkbox-changed", { detail: { checked }, bubbles: true }),
  );
const disabled = (label: string) => (button(label) as HTMLElement & { disabled: boolean }).disabled;

beforeEach(async () => {
  dom = installDialogDom();
  page = await renderDialogPage(dom);
});
afterEach(() => dom.restore());

describe("ConfirmDialog", () => {
  it("shows its copy, starts on Cancel and returns focus", async () => {
    const result = page.dialogs.confirm({ ...prompt, details: "agents/a.json", danger: true });
    await page.settle();
    const dialog = nativeDialog(openModals()[0]!);
    expect(dialog.getAttribute("aria-label")).toBe("Archive?");
    expect(dialog.getAttribute("aria-description")).toBe("You can bring it back.");
    expect(dialog.textContent).toContain("agents/a.json");
    expect(labels()).toEqual(["Cancel", "Archive"]);
    expect(button("Archive").getAttribute("kind")).toBe("danger");
    expect(button("Cancel").hasAttribute("data-modal-primary-focus")).toBe(true);
    button("Archive").click();
    await expect(result).resolves.toBe(true);
    await page.settle();
    expect(openModals()).toEqual([]);
    expect(document.querySelector("openclaw-confirm-dialog")).toBeNull();
    expect(document.activeElement).toBe(page.trigger);
  });

  it("shows a component with its inputs as details", async () => {
    const details = { component: Affected, inputs: { names: ["daily", "weekly"] } };
    const result = page.dialogs.confirm({ ...prompt, details });
    await page.settle();
    const dialog = nativeDialog(openModals()[0]!);
    const items = [...dialog.querySelectorAll("app-affected li")].map((item) => item.textContent);
    expect(items).toEqual(["daily", "weekly"]);
    expect(dialog.querySelector(".confirm-dialog__details")).toBeNull();
    expect(document.activeElement).toBe(button("Cancel"));
    button("Archive").click();
    await expect(result).resolves.toBe(true);
  });

  it.each(["Cancel", "close button", "Escape", "backdrop"])("cancels with %s", async (way) => {
    const result = page.dialogs.confirm(prompt);
    await page.settle();
    const dialog = nativeDialog(openModals()[0]!);
    if (way === "Cancel") {
      button("Cancel").click();
    } else if (way === "close button") {
      dialog.querySelector<HTMLElement>('[aria-label="Close"]')!.click();
    } else if (way === "Escape") {
      press("Escape", dialog);
    } else {
      dialog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, detail: 1 }));
    }
    await expect(result).resolves.toBe(false);
  });

  it("waits for a required acknowledgement", async () => {
    const result = page.dialogs.confirm({ ...prompt, requiredAcknowledgement: "I have a copy" });
    await page.settle();
    expect(disabled("Archive")).toBe(true);
    button("Archive").click();
    expect(page.dialogs.dialogs()).toHaveLength(1);
    check(true);
    await page.settle();
    expect(disabled("Archive")).toBe(false);
    check(false);
    await page.settle();
    expect(disabled("Archive")).toBe(true);
    check(true);
    await page.settle();
    button("Archive").click();
    await expect(result).resolves.toBe(true);
  });

  it("remembers not to ask again only when it is confirmed", async () => {
    const remember = vi.fn();
    const skipPreference = { skipped: false, remember };
    const first = page.dialogs.confirm({ ...prompt, skipPreference });
    await page.settle();
    check(true);
    await page.settle();
    button("Cancel").click();
    await first;
    expect(remember).not.toHaveBeenCalled();
    await page.settle();
    const second = page.dialogs.confirm({ ...prompt, skipPreference });
    await page.settle();
    check(true);
    await page.settle();
    button("Archive").click();
    await expect(second).resolves.toBe(true);
    expect(remember).toHaveBeenCalledTimes(1);
  });

  it("disables its actions while the owner does not allow them", async () => {
    const allowed = signal(false);
    void page.dialogs.confirm({ ...prompt, canConfirm: allowed });
    await page.settle();
    expect(disabled("Archive")).toBe(true);
    expect(disabled("Cancel")).toBe(false);
    allowed.set(true);
    await page.settle();
    expect(disabled("Archive")).toBe(false);
  });

  it("is smaller and has no close button when compact", async () => {
    void page.dialogs.confirm({ ...prompt, compact: true });
    await page.settle();
    expect(openModals()[0]!.classList.contains("confirm-dialog--compact")).toBe(true);
    expect(document.querySelector('openclaw-dialog-header [aria-label="Close"]')).toBeNull();
    expect(button("Cancel").getAttribute("size")).toBe("sm");
  });
});

describe("a choice", () => {
  const choice = {
    ...prompt,
    title: "Delete the group?",
    alternativeLabel: "Group only",
    confirmLabel: "Everything",
  };

  it.each([
    ["Group only", "alternative"],
    ["Everything", "confirm"],
    ["Cancel", null],
  ])("answers %s with %s", async (label, answer) => {
    const result = page.dialogs.choice(choice);
    await page.settle();
    expect(labels()).toEqual(["Cancel", "Group only", "Everything"]);
    button(label).click();
    await expect(result).resolves.toBe(answer);
  });

  it("puts grouped choices first in a narrow window, also for Tab", async () => {
    void page.dialogs.choice({ ...choice, groupChoicesOnMobile: true });
    await page.settle();
    const cancel = button("Cancel");
    expect(labels()).toEqual(["Cancel", "Group only", "Everything"]);
    dom.setMedia(true);
    await page.settle();
    expect(labels()).toEqual(["Group only", "Everything", "Cancel"]);
    expect(button("Cancel")).toBe(cancel);
    dom.setMedia(false);
    await page.settle();
    expect(labels()).toEqual(["Cancel", "Group only", "Everything"]);
  });
});

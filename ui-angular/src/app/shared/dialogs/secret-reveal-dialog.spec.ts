import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";
import { renderDialogPage } from "./testing/dialog-page";

let dom: ReturnType<typeof installDialogDom>;
let page: Awaited<ReturnType<typeof renderDialogPage>>;
const token = {
  title: "Device token",
  message: "It is not shown again.",
  secret: "example-secret",
  callout: "Keep it safe.",
  dismissHint: "Copy it first.",
  note: "You can rotate it.",
  acknowledgeLabel: "I have it",
};
const hint = () => document.querySelector(".hint [role=status]")?.textContent;

beforeEach(async () => {
  dom = installDialogDom();
  page = await renderDialogPage(dom);
});
afterEach(() => dom.restore());

describe("SecretRevealDialog", () => {
  it("closes only with its button while a secret is shown", async () => {
    const closed = vi.fn();
    void page.secrets.show(token).then(closed);
    await page.settle();
    const dialog = nativeDialog(openModals()[0]!);
    expect(dialog.querySelector("code")?.textContent).toBe("example-secret");
    expect(dialog.textContent).toContain("Keep it safe.");
    expect(dialog.textContent).toContain("You can rotate it.");
    expect(dialog.querySelector('[aria-label="Close"]')).toBeNull();
    expect(hint()).toBe("");
    // Twice, because a browser forces a native dialog closed on the second Escape.
    press("Escape", dialog);
    press("Escape", dialog);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    dialog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, detail: 1 }));
    await page.settle();
    expect(dialog.open).toBe(true);
    expect(hint()).toBe("Copy it first.");
    expect(closed).not.toHaveBeenCalled();
    button("I have it").click();
    await page.settle();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(openModals()).toEqual([]);
    expect(document.body.textContent).not.toContain("example-secret");
    expect(document.activeElement).toBe(page.trigger);
  });

  it("closes in every way when there is no secret", async () => {
    const closed = page.secrets.show({ ...token, secret: undefined });
    await page.settle();
    expect(document.querySelector("code")).toBeNull();
    expect(document.querySelector('openclaw-dialog-header [aria-label="Close"]')).not.toBeNull();
    press("Escape", nativeDialog(openModals()[0]!));
    await expect(closed).resolves.toBeUndefined();
  });

  it("shows the next secret after the first one, without its refusal", async () => {
    void page.secrets.show(token);
    void page.secrets.show({ ...token, secret: "second-example" });
    await page.settle();
    press("Escape", nativeDialog(openModals()[0]!));
    await page.settle();
    expect(hint()).toBe("Copy it first.");
    button("I have it").click();
    await page.settle();
    expect(openModals()).toHaveLength(1);
    expect(document.querySelector("code")?.textContent).toBe("second-example");
    expect(hint()).toBe("");
  });
});

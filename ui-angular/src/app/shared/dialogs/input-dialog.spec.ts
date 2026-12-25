import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";
import { renderDialogPage } from "./testing/dialog-page";

type Field = HTMLElementTagNameMap["cds-text-input"];

let dom: ReturnType<typeof installDialogDom>;
let page: Awaited<ReturnType<typeof renderDialogPage>>;
const field = () => document.querySelector<Field>("openclaw-input-dialog cds-text-input")!;
const save = () => button("Save") as HTMLElement & { disabled: boolean };

async function type(value: string): Promise<void> {
  const input = field().shadowRoot!.querySelector("input")!;
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await page.settle();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((...callbacks) => ([resolve, reject] = callbacks));
  return { promise, resolve, reject };
}

beforeEach(async () => {
  dom = installDialogDom();
  page = await renderDialogPage(dom);
});
afterEach(() => dom.restore());

describe("InputDialog", () => {
  it("returns what is typed, with Enter or the button", async () => {
    const first = page.dialogs.input({ title: "Rename", label: "Name", defaultValue: "Reports" });
    await page.settle();
    expect(field().value).toBe("Reports");
    expect(field().label).toBe("Name");
    expect(field().hideLabel).toBe(false);
    expect(field().hasAttribute("data-modal-primary-focus")).toBe(true);
    await type("Weekly");
    press("Enter", field());
    await expect(first).resolves.toBe("Weekly");
    await page.settle();
    const second = page.dialogs.input({ title: "Rename" });
    await page.settle();
    // The title is the name of the field, and is not shown twice.
    expect(field().label).toBe("Rename");
    expect(field().hideLabel).toBe(true);
    await type("Daily");
    save().click();
    await expect(second).resolves.toBe("Daily");
  });

  it("leaves the Enter that ends a composition to the input method", async () => {
    const submit = vi.fn(async () => null);
    void page.dialogs.input({ title: "Rename", defaultValue: "a", submit });
    await page.settle();
    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    field().dispatchEvent(enter);
    expect(submit).not.toHaveBeenCalled();
    press("Enter", field());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("allows only values that can be saved", async () => {
    void page.dialogs.input({ title: "New group", requireValue: true });
    await page.settle();
    expect(save().disabled).toBe(true);
    await type("  ");
    expect(save().disabled).toBe(true);
    press("Enter", field());
    expect(page.dialogs.dialogs()).toHaveLength(1);
    await type("Reports");
    expect(save().disabled).toBe(false);
  });

  it("stays open and busy while it saves", async () => {
    const attempt = deferred<string | null>();
    const submit = vi.fn(() => attempt.promise);
    const result = page.dialogs.input({ title: "Rename", defaultValue: "Reports", submit });
    await page.settle();
    press("Enter", field());
    await page.settle();
    expect(submit).toHaveBeenCalledExactlyOnceWith("Reports");
    expect(document.querySelector("form")!.getAttribute("aria-busy")).toBe("true");
    expect(field().disabled).toBe(true);
    expect(save().disabled).toBe(true);
    const dialog = nativeDialog(openModals()[0]!);
    press("Escape", dialog);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    dialog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, detail: 1 }));
    press("Enter", field());
    await page.settle();
    expect(dialog.open).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
    attempt.resolve(null);
    await expect(result).resolves.toBe("Reports");
    await page.settle();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(page.trigger);
  });

  it.each(["message", "rejection"])("shows a %s and lets the person try again", async (kind) => {
    const attempts = [deferred<string | null>(), deferred<string | null>()];
    let attempt = 0;
    const submit = () => attempts[attempt++]!.promise;
    const result = page.dialogs.input({ title: "Rename", defaultValue: "Reports", submit });
    await page.settle();
    press("Enter", field());
    await page.settle();
    const focus = vi.spyOn(field(), "focus");
    if (kind === "message") {
      attempts[0]!.resolve("This name is in use.");
    } else {
      attempts[0]!.reject(new Error("This name is in use."));
    }
    await page.settle();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("This name is in use.");
    expect(field().invalid).toBe(true);
    expect(field().disabled).toBe(false);
    expect(field().value).toBe("Reports");
    expect(focus).toHaveBeenCalled();
    press("Enter", field());
    await page.settle();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    attempts[1]!.resolve(null);
    await expect(result).resolves.toBe("Reports");
  });

  it("goes away when its owner withdraws it, also while it saves", async () => {
    const owner = new AbortController();
    const result = page.dialogs.input({
      title: "Rename",
      signal: owner.signal,
      submit: () => new Promise(() => undefined),
    });
    await page.settle();
    press("Enter", field());
    owner.abort();
    await expect(result).resolves.toBeNull();
    await page.settle();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(page.trigger);
  });
});

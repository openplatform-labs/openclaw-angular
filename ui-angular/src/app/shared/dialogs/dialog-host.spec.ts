import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmDialogRef } from "../../core/dialogs/dialog-ref";
import type { SecretReveal } from "../../core/dialogs/secret-reveal.service";
import { ToastService } from "../../core/toasts/toast.service";
import { DIALOG_VIEWS } from "./dialog-host";
import { button, installDialogDom, openModals, press } from "./testing/dialog-dom";
import { renderDialogPage } from "./testing/dialog-page";

@Component({ template: `<button data-modal-primary-focus id="content">Content</button>` })
class Content {}

const prompt = { title: "Archive?", message: "It can come back.", confirmLabel: "Archive" };
let dom: ReturnType<typeof installDialogDom>;

beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

const titles = () =>
  openModals().map((host) => host.querySelector("dialog")!.getAttribute("aria-label"));

describe("DialogHost", () => {
  it("stacks dialogs and closes them from the top", async () => {
    const page = await renderDialogPage(dom);
    const { dialogs, settle } = page;
    const custom = dialogs.custom({ label: "Outer", content: Content, cancelValue: "left" });
    await settle();
    const input = dialogs.input({ title: "Name" });
    await settle();
    const confirm = dialogs.confirm(prompt);
    await settle();
    expect(titles()).toEqual(["Outer", "Name", "Archive?"]);
    press("Escape", document.body);
    await expect(confirm).resolves.toBe(false);
    await settle();
    expect(titles()).toEqual(["Outer", "Name"]);
    press("Escape", document.body);
    await expect(input).resolves.toBeNull();
    await settle();
    expect(titles()).toEqual(["Outer"]);
    expect(document.activeElement?.id).toBe("content");
    press("Escape", document.body);
    await expect(custom).resolves.toBe("left");
    await settle();
    expect(titles()).toEqual([]);
    expect(document.activeElement).toBe(page.trigger);
  });

  it("keeps the dialog on top when one below it goes away", async () => {
    const page = await renderDialogPage(dom);
    const outer = page.dialogs.openCustom({ label: "Outer", content: Content, cancelValue: 0 });
    await page.settle();
    const confirm = page.dialogs.confirm(prompt);
    await page.settle();
    outer.abort();
    await page.settle();
    expect(titles()).toEqual(["Archive?"]);
    button("Archive").click();
    await expect(confirm).resolves.toBe(true);
    await page.settle();
    expect(document.documentElement.classList.contains("oc-modal-scroll-lock")).toBe(false);
  });

  it("shows a dialog that waited, and then returns focus to the first trigger", async () => {
    const page = await renderDialogPage(dom);
    const first = page.dialogs.confirm(prompt);
    const second = page.dialogs.confirm({ ...prompt, title: "Really?", whenBusy: "queue" });
    await page.settle();
    expect(titles()).toEqual(["Archive?"]);
    button("Archive").click();
    await first;
    await page.settle();
    expect(titles()).toEqual(["Really?"]);
    button("Cancel").click();
    await expect(second).resolves.toBe(false);
    await page.settle();
    expect(document.activeElement).toBe(page.trigger);
  });

  it("fails a dialog whose code does not load, and loads it for the next one", async () => {
    @Component({ template: `<p id="view">{{ dialog().title }}</p>` })
    class View {
      readonly dialog = input.required<ConfirmDialogRef>();
    }
    const load = vi.fn<() => Promise<typeof View>>();
    load.mockRejectedValueOnce(new Error("offline"));
    load.mockResolvedValue(View);
    const never = () => Promise.reject(new Error("unused"));
    TestBed.overrideProvider(DIALOG_VIEWS, {
      useValue: { confirm: load, input: never, custom: never, secret: never },
    });
    const page = await renderDialogPage(dom);
    await expect(page.dialogs.confirm(prompt)).rejects.toThrow("offline");
    void page.dialogs.confirm(prompt);
    await page.settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(document.getElementById("view")?.textContent).toBe("Archive?");
  });
});

describe("SecretRevealHost", () => {
  it("keeps the secret and offers to try again when its code does not load", async () => {
    @Component({ template: `<p id="secret-view">{{ reveal().secret }}</p>` })
    class SecretView {
      readonly reveal = input.required<SecretReveal>();
    }
    const load = vi.fn<() => Promise<typeof SecretView>>();
    load.mockRejectedValueOnce(new Error("offline"));
    load.mockResolvedValue(SecretView);
    TestBed.overrideProvider(DIALOG_VIEWS, { useValue: { secret: load } });
    const show = vi.spyOn(TestBed.inject(ToastService), "show");
    const page = await renderDialogPage(dom);
    void page.secrets.show({
      title: "Token",
      message: "",
      secret: "example-secret",
      acknowledgeLabel: "Done",
    });
    await page.settle();
    const [toast] = show.mock.calls[0]!;
    expect(toast).toMatchObject({ severity: "error", durationMs: null, dismissible: false });
    expect(JSON.stringify(toast)).not.toContain("example-secret");
    expect(page.secrets.current()?.secret).toBe("example-secret");
    toast.onAction?.();
    expect(toast.signal?.aborted).toBe(true);
    await page.settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(document.getElementById("secret-view")?.textContent).toBe("example-secret");
  });
});

import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastService, type ToastOptions } from "../../core/toasts/toast.service";
import { ModalDialog } from "./modal-dialog";
import { installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";
import { TOAST_VIEW, ToastHost } from "./toast-host";
import { ToastView } from "./toast-view";

@Component({
  imports: [ModalDialog, ToastHost],
  template: `
    <div class="shell"><openclaw-toast-host /></div>
    <openclaw-modal-dialog label="Dialog" [(open)]="modal" (modalCancel)="cancelled()">
      <button data-modal-primary-focus id="field">Field</button>
    </openclaw-modal-dialog>
  `,
})
class Page {
  readonly modal = signal(false);
  readonly cancelled = vi.fn();
}

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => {
  vi.useRealTimers();
  dom.restore();
});

async function render() {
  const fixture = TestBed.createComponent(Page);
  document.body.append(fixture.nativeElement);
  const settle = async () => {
    for (let round = 0; round < 2; round += 1) {
      await vi.dynamicImportSettled();
      await fixture.whenStable();
      await dom.completeFrames();
    }
  };
  await settle();
  const host = document.querySelector<HTMLElement>("openclaw-toast-host")!;
  return { page: fixture.componentInstance, host, settle, toasts: TestBed.inject(ToastService) };
}

const saved: ToastOptions = { severity: "success", message: "Saved", durationMs: null };
const cards = (lane: string) =>
  [...document.querySelectorAll<HTMLElement>(`${lane} .app-toast`)].map(
    (card) => card.querySelector(".app-toast__message")!.textContent!,
  );
const pointer = (type: string, pointerType: string) =>
  Object.assign(new Event(type), { pointerType });

describe("ToastHost and ToastView", () => {
  it("shows each toast in its lane, newest first", async () => {
    const { toasts, settle, host } = await render();
    expect(host.childElementCount).toBe(0);
    const anchor = document.getElementById("field")!;
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 200, 300, 40));
    toasts.show(saved);
    toasts.show({ ...saved, message: "Copied" });
    toasts.show({ ...saved, message: "Finished", placement: "top-right" });
    toasts.show({ ...saved, message: "Here", anchor });
    await settle();
    expect(cards(".app-toast-lane--top-center")).toEqual(["Copied", "Saved"]);
    expect(cards(".app-toast-lane--top-right")).toEqual(["Finished"]);
    expect(cards(".app-toast-anchored")).toEqual(["Here"]);
    const { style } = document.querySelector<HTMLElement>(".app-toast--anchored")!;
    expect(style.getPropertyValue("--app-toast-anchor-center")).toBe("250px");
    expect(style.getPropertyValue("--app-toast-anchor-top")).toBe("200px");
    expect(style.getPropertyValue("--app-toast-anchor-width")).toBe("300px");
  });

  it("opens a stack for a mouse, focus and touch", async () => {
    const { toasts, settle } = await render();
    toasts.show(saved);
    await settle();
    const lane = document.querySelector<HTMLElement>(".app-toast-lane--top-center")!;
    const isOpen = async () => {
      await settle();
      return lane.dataset["open"] !== undefined;
    };
    lane.dispatchEvent(pointer("pointerenter", "touch"));
    expect(await isOpen()).toBe(false);
    lane.dispatchEvent(pointer("pointerenter", "mouse"));
    expect(await isOpen()).toBe(true);
    lane.dispatchEvent(pointer("pointerleave", "mouse"));
    expect(await isOpen()).toBe(false);
    const close = lane.querySelector<HTMLElement>(".app-toast__dismiss")!;
    close.focus();
    expect(await isOpen()).toBe(true);
    close.blur();
    expect(await isOpen()).toBe(false);
    lane.dispatchEvent(pointer("pointerdown", "touch"));
    expect(await isOpen()).toBe(true);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(await isOpen()).toBe(false);
  });

  it("runs an action once and removes its toast", async () => {
    const { toasts, settle } = await render();
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    toasts.show({ ...saved, actionLabel: "Undo", onAction, onDismiss });
    await settle();
    document.querySelector<HTMLElement>(".app-toast__action")!.click();
    await settle();
    expect(onAction).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(onDismiss).toHaveBeenCalledWith("action"));
    await settle();
    expect(document.querySelector(".app-toast")).toBeNull();
  });

  it("passes the focus on when the toast that has it is closed", async () => {
    const { toasts, settle } = await render();
    const origin = document.createElement("button");
    document.querySelector(".shell")!.append(origin);
    toasts.show(saved);
    toasts.show({ ...saved, message: "Copied" });
    await settle();
    origin.focus();
    const close = (message: string) =>
      [...document.querySelectorAll<HTMLElement>('.app-toast[data-active="true"]')]
        .find((card) => card.textContent!.includes(message))!
        .querySelector<HTMLElement>(".app-toast__dismiss")!;
    close("Copied").focus();
    close("Copied").click();
    await settle();
    expect(document.activeElement).toBe(close("Saved"));
    press("Escape", close("Saved"));
    await settle();
    expect(document.activeElement).toBe(origin);
  });

  it("gives the focus back after an action, unless the action has moved it", async () => {
    const { toasts, settle } = await render();
    const [origin, opened] = [document.createElement("button"), document.createElement("button")];
    document.querySelector(".shell")!.append(origin, opened);
    const run = async (onAction: () => void) => {
      toasts.show({ ...saved, actionLabel: "Open", onAction });
      await settle();
      origin.focus();
      const action = document.querySelector<HTMLElement>(".app-toast__action")!;
      action.focus();
      action.click();
      await settle();
      expect(toasts.entries()).toEqual([]);
      return document.activeElement;
    };
    expect(await run(() => undefined)).toBe(origin);
    expect(await run(() => opened.focus())).toBe(opened);
  });

  it("moves into an open dialog, where Escape closes the toast before the dialog", async () => {
    const { page, toasts, settle, host } = await render();
    toasts.show(saved);
    page.modal.set(true);
    await settle();
    const modal = openModals()[0]!;
    expect(host.parentElement).toBe(modal.getOverlayContainer());
    const close = host.querySelector<HTMLElement>(".app-toast__dismiss")!;
    close.focus();
    press("Escape", close);
    await settle();
    expect(page.cancelled).not.toHaveBeenCalled();
    expect(nativeDialog(modal).open).toBe(true);
    await vi.waitFor(() => expect(toasts.entries()).toEqual([]));
    toasts.show({ ...saved, message: "Copied" });
    await settle();
    page.modal.set(false);
    await settle();
    await vi.waitFor(() => expect(host.parentElement?.className).toBe("shell"));
    await settle();
    expect(cards(".app-toast-lane--top-center")).toEqual(["Copied"]);
  });

  it("shows the message itself when the code for toasts does not load", async () => {
    const load = vi.fn<() => Promise<typeof ToastView>>();
    load.mockRejectedValueOnce(new Error("offline"));
    load.mockResolvedValue(ToastView);
    TestBed.overrideProvider(TOAST_VIEW, { useValue: load });
    const { toasts, settle, host } = await render();
    toasts.show({ ...saved, severity: "error", message: "Not saved", description: "Disk full" });
    await settle();
    const alert = host.querySelector('[role="alert"]')!;
    expect(alert.querySelector("p")!.textContent).toBe("Not saved\nDisk full");
    const [retry, dismiss] = alert.querySelectorAll("button");
    expect(dismiss!.textContent).toBe("Dismiss");
    retry!.click();
    await settle();
    expect(cards(".app-toast-lane--top-center")).toEqual(["Not saved"]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

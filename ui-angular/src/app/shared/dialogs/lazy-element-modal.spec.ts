import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { LazyElementState } from "../ui/lazy-view-error";
import { LazyElementModal } from "./lazy-element-modal";
import { button, installDialogDom, nativeDialog, openModals } from "./testing/dialog-dom";

const element = { label: "Move the session" };

@Component({
  imports: [LazyElementModal],
  template: `<openclaw-lazy-element-modal
    [state]="state()"
    (retry)="retry()"
    (dismiss)="dismiss()"
  />`,
})
class Page {
  readonly state = signal<LazyElementState | undefined>({ status: "loading", element });
  readonly calls: string[] = [];

  retry(): void {
    this.calls.push("retry");
    this.state.set({ status: "loading", element });
  }

  dismiss(): void {
    this.calls.push("dismiss");
    this.state.set(undefined);
  }
}

let dom: ReturnType<typeof installDialogDom>;
let page: Page;
let settle: () => Promise<void>;

beforeEach(async () => {
  dom = installDialogDom();
  const fixture = TestBed.createComponent(Page);
  document.body.append(fixture.nativeElement as HTMLElement);
  page = fixture.componentInstance;
  settle = async () => {
    await fixture.whenStable();
    await dom.completeFrames();
  };
  await settle();
});
afterEach(() => dom.restore());

const shown = () => nativeDialog(openModals()[0]!);

it("shows what is loading, and can be left", async () => {
  expect(shown().getAttribute("aria-label")).toBe("Move the session");
  expect(shown().querySelector("h2")?.textContent).toBe("Move the session");
  expect(shown().querySelector('[role="status"]')?.textContent).toContain("Loading");
  shown().querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
  await settle();
  expect(page.calls).toEqual(["dismiss"]);
  expect(openModals()).toHaveLength(0);
});

it("says why it failed, and keeps the focus inside when it tries again", async () => {
  const [modal] = openModals();
  page.state.set({ status: "error", element, error: new Error("No connection"), stale: false });
  await settle();
  expect(openModals()).toEqual([modal]);
  const alert = shown().querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("Move the session");
  expect(alert?.textContent).toContain("No connection");
  const retry = button("Retry", shown());
  retry.focus();
  retry.click();
  await settle();
  expect(page.calls).toEqual(["retry"]);
  expect(openModals()).toEqual([modal]);
  expect(shown().contains(document.activeElement)).toBe(true);
  expect(shown().querySelector('[role="alert"]')).toBeNull();
});

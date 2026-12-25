import { Component, viewChild } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, focused, type Page, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { PhoneSheet, PhoneSheetTrigger } from "./phone-sheet";

prepareJsdomForPopovers();

@Component({
  imports: [PhoneSheet, PhoneSheetTrigger],
  template: `
    <form>
      <button id="open" type="button" [appPhoneSheetTrigger]="sheet">Filters</button>
      <app-phone-sheet #sheet label="Filters" (opened)="opened()" (closed)="closed()">
        <input name="owner" value="Ada" />
        <button id="last" type="button">Show</button>
      </app-phone-sheet>
    </form>
  `,
})
class Host {
  readonly sheet = viewChild.required(PhoneSheet);
  readonly opened = vi.fn();
  readonly closed = vi.fn();
}

let page: Page<Host>;
let finish: (() => void) | undefined;
const trigger = () => page.get("#open") as HTMLButtonElement;
const close = () => page.get("app-phone-sheet .header button");
const isOpen = () => page.host.sheet().isOpen();
async function show() {
  trigger().focus();
  clickOn(trigger());
  await page.settle();
}

describe("PhoneSheet", () => {
  beforeEach(async () => {
    // jsdom has no animations: these end when a test says so, or at once.
    finish = undefined;
    Element.prototype.animate = vi.fn(
      () => ({ finished: Promise.resolve() }) as unknown as Animation,
    );
    page = await renderPage(Host);
  });
  afterEach(() => {
    finish?.();
    page.fixture.destroy();
    Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("keeps its fields in the form while it is closed", () => {
    expect(isOpen()).toBe(false);
    expect(new FormData(page.root.querySelector("form")!).get("owner")).toBe("Ada");
  });

  it("is a named modal that starts away from the fields", async () => {
    expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    await show();
    const dialog = page.get('[role="dialog"]');
    expect(page.openNames("dialog")).toEqual(["Filters"]);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(trigger().getAttribute("aria-controls")).toBe(dialog.id);
    expect(focused()).toBe(close());
    expect(close().getAttribute("aria-label")).toBe("Close");
    expect(page.host.opened).toHaveBeenCalledOnce();
  });

  it("slides away by its button, its backdrop and Escape, and returns the focus", async () => {
    for (const dismiss of [
      () => close().click(),
      () => page.get("app-phone-sheet .backdrop").click(),
      () => void press("Escape"),
    ]) {
      await show();
      expect(isOpen()).toBe(true);
      dismiss();
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(focused()).toBe(trigger());
      expect(page.get("app-phone-sheet .panel").style.pointerEvents).toBe("none");
    }
    await show();
    expect(page.get("app-phone-sheet .panel").style.pointerEvents).toBe("");
    expect(page.host.closed).toHaveBeenCalledTimes(3);
  });

  it("stays open until it has slid away, and slides once", async () => {
    const animate = vi.fn(
      () =>
        ({
          finished: new Promise<void>((resolve) => (finish = resolve)),
        }) as unknown as Animation,
    );
    Element.prototype.animate = animate;
    await show();
    expect(page.host.sheet().hide()).toBe(true);
    const slides = animate.mock.calls.length;
    expect(page.host.sheet().hide()).toBe(true);
    await page.settle();
    expect(animate).toHaveBeenCalledTimes(slides);
    expect(isOpen()).toBe(true);
    finish?.();
    await page.settle();
    expect(isOpen()).toBe(false);
  });

  it("does nothing when it is asked to hide while closed", async () => {
    expect(page.host.sheet().hide()).toBe(false);
    await show();
    await page.settle();
    expect(isOpen()).toBe(true);
  });

  it("keeps Tab inside", async () => {
    await show();
    expect(press("Tab", { shiftKey: true })).toBe(true);
    expect(focused()).toBe(page.get("#last"));
    expect(press("Tab")).toBe(true);
    expect(focused()).toBe(close());
    expect(press("Tab")).toBe(false);
  });
});

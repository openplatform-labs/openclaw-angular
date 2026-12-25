import { Component, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu, type MenuEntry } from "./menu";
import { closeMenusWithin } from "./menu-registry";
import { ContextMenu, MenuTrigger } from "./menu-trigger.directive";
import { clickOn, focused, type Page, press, renderPage } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [ContextMenu, Menu, MenuTrigger],
  template: `
    <section id="one">
      <button id="first" [appMenuTrigger]="shared">First</button>
      <button id="second" [appMenuTrigger]="shared">Second</button>
    </section>
    <button id="stays" [appMenuTrigger]="other" appMenuTriggerFocus="trigger">Stays</button>
    <button id="off" disabled [appMenuTrigger]="shared">Off</button>
    <div id="area" tabindex="0" [appContextMenu]="area"><input id="field" /></div>
    <app-menu #shared label="Shared" [items]="items" />
    <app-menu #other label="Other" [items]="items" />
    <app-menu #area label="Area" [items]="items" />
  `,
})
class Host {
  readonly shared = viewChild.required<Menu>("shared");
  readonly items: MenuEntry[] = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ];
}

let page: Page<Host>;
beforeEach(async () => (page = await renderPage(Host)));
afterEach(() => TestBed.resetTestingModule());

const click = async (selector: string, detail = 1) => {
  page
    .get(selector)
    .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
  await page.settle();
};

describe("MenuTrigger", () => {
  it("describes the menu and says which trigger is in use", async () => {
    const first = page.get("#first");
    expect(first.getAttribute("aria-haspopup")).toBe("menu");
    expect(first.getAttribute("aria-controls")).toBe(page.host.shared().panelId);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    await click("#first");
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(page.get("#second").getAttribute("aria-expanded")).toBe("false");
    await click("#second");
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(page.get("#second").getAttribute("aria-expanded")).toBe("true");
    await click("#second");
    expect(page.openNames("menu")).toEqual([]);
  });

  it.each([
    ["ArrowDown", "a"],
    ["ArrowUp", "b"],
  ])("opens with %s at %s", async (key, id) => {
    page.get("#first").focus();
    expect(press(key)).toBe(true);
    await page.settle();
    expect(focused()?.dataset["value"]).toBe(id);
  });

  it("can keep the focus for the mouse, but not for the keyboard", async () => {
    await click("#stays");
    expect(page.openNames("menu")).toEqual(["Other"]);
    expect(focused()?.id).toBe("stays");
    press("ArrowDown");
    await page.settle();
    expect(focused()?.dataset["value"]).toBe("a");
    press("Escape");
    await page.settle();
    await click("#stays", 0);
    expect(focused()?.dataset["value"]).toBe("a");
  });

  it("does nothing while disabled", async () => {
    await click("#off");
    expect(page.openNames("menu")).toEqual([]);
  });

  it("closes for a press outside, and one menu closes another", async () => {
    await click("#first");
    await click("#stays");
    expect(page.openNames("menu")).toEqual(["Other"]);
    clickOn(document.body);
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
  });
});

describe("ContextMenu", () => {
  let origin: number;
  beforeEach(() => {
    origin = 0;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const { left, top } = this.style;
      return new DOMRect(origin + (parseFloat(left) || 0), origin + (parseFloat(top) || 0), 1, 1);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const contextMenu = async (selector: string, init: MouseEventInit) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...init });
    page.get(selector).dispatchEvent(event);
    await page.settle();
    return event;
  };

  it("opens at the pointer and gives the focus back", async () => {
    page.get("#area").focus();
    const event = await contextMenu("#area", { clientX: 40, clientY: 60 });
    expect(event.defaultPrevented).toBe(true);
    expect(page.openNames("menu")).toEqual(["Area"]);
    const marker = page.get(".oc-menu-point");
    expect([marker.style.left, marker.style.top]).toEqual(["40px", "60px"]);
    press("Escape");
    await page.settle();
    expect(focused()?.id).toBe("area");
  });

  it("moves to the next point", async () => {
    await contextMenu("#area", { clientX: 40, clientY: 60 });
    await contextMenu("#area", { clientX: 90, clientY: 10 });
    expect(page.openNames("menu")).toEqual(["Area"]);
    expect(page.get(".oc-menu-point").style.left).toBe("90px");
  });

  it("finds the point inside a part of the page that is moved by a transform", async () => {
    origin = 25;
    await contextMenu("#area", { clientX: 40, clientY: 60 });
    const { left, top } = page.get(".oc-menu-point").getBoundingClientRect();
    expect([left, top]).toEqual([40, 60]);
  });
});

describe("closeMenusWithin", () => {
  it("closes only the menus that belong to the part", async () => {
    await click("#stays");
    closeMenusWithin(page.get("#one"));
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Other"]);
    await click("#first");
    closeMenusWithin(page.get("#one"));
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
  });
});

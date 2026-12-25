import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Menu, type MenuEntry } from "./menu";
import { PhoneSheetLayout } from "./menu-sheet";
import { MenuTrigger } from "./menu-trigger.directive";
import { focused, type Page, renderPage } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Menu, MenuTrigger],
  template: `
    <button id="trigger" [appMenuTrigger]="menu">Open</button>
    <app-menu #menu label="Session" phoneSheet [items]="items" />
  `,
})
class Host {
  readonly menu = viewChild.required(Menu);
  readonly items: MenuEntry[] = [
    { id: "open", label: "Open" },
    { id: "move", label: "Move to", children: [{ id: "inbox", label: "Inbox" }] },
  ];
}

const phone = signal(true);
let page: Page<Host>;

beforeEach(async () => {
  phone.set(true);
  TestBed.configureTestingModule({
    providers: [{ provide: PhoneSheetLayout, useValue: { active: phone } }],
  });
  page = await renderPage(Host);
  page.get("#trigger").click();
  await page.settle();
});
afterEach(() => TestBed.resetTestingModule());

const sheets = () => [...document.querySelectorAll("[data-picker-phone-sheet]")];
const closeButton = (sheet: Element) => sheet.querySelector<HTMLElement>("[data-menu-chrome]");

describe("Menu as a sheet on a phone", () => {
  it("has a title and a named close button, which is not where the focus starts", () => {
    const [sheet] = sheets();
    expect(sheet?.querySelector(".oc-sheet__label")?.textContent).toBe("Session");
    expect(sheet && closeButton(sheet)?.getAttribute("aria-label")).toBe("Close");
    expect(focused()?.dataset["value"]).toBe("open");
  });

  it("stacks its submenus, and each sheet closes on its own", async () => {
    page.get('[data-value="move"]').click();
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session", "Move to"]);
    const [root, submenu] = sheets();
    closeButton(submenu!)?.click();
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(focused()?.dataset["value"]).toBe("move");
    closeButton(root!)?.click();
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
    expect(focused()?.id).toBe("trigger");
  });

  it("becomes a normal menu when the window grows", async () => {
    phone.set(false);
    await page.settle();
    expect(sheets()).toEqual([]);
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(document.querySelector("app-phone-sheet-chrome")).toBeNull();
  });
});

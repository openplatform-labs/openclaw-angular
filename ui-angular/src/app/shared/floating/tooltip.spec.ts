import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "./tooltip-provider";
import { focusWithoutTooltip } from "./tooltip-surface";
import { Tooltip } from "./tooltip.directive";
import { focused, type Page, point, press, renderPage, wait } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Tooltip, TooltipProvider],
  template: `
    <openclaw-tooltip-provider>
      <button id="before">Before</button>
      @if (present()) {
        <button id="text" [appTooltip]="text()">New</button>
      }
      <button id="next" appTooltip="Next hint">Next</button>
      <button #rich id="rich" [appTooltip]="details">Rich</button>
      <button id="after">After</button>
      <button id="same" appTooltip="Shown">Shown</button>
      <button id="pinned" appTooltip="Pinned" [appTooltipOptions]="pinned">Pin</button>
      <button id="off" appTooltip="Off" [appTooltipOptions]="{ disabled: true }">Off</button>
      <span id="chip" [appTooltip]="details">
        <button id="open">Open</button><button id="clear">Clear</button>
      </span>
      <ng-template #details>Uses the folder. <a id="link" href="#x">More</a></ng-template>
    </openclaw-tooltip-provider>
  `,
})
class Host {
  readonly text = signal<string | null>("Creates a session");
  readonly present = signal(true);
  readonly pinned = { openOnClick: true };
  readonly rich = viewChild.required("rich", { read: Tooltip });
}

let page: Page<Host>;
beforeEach(async () => (page = await renderPage(Host)));
afterEach(() => TestBed.resetTestingModule());

const shown = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')]
    .filter((element) => element.matches(":popover-open"))
    .map((element) => element.textContent?.trim());
const enter = async (selector: string, ms = 0, init: PointerEventInit = {}) => {
  point(page.get(selector), "pointerover", init);
  point(page.get(selector), "pointerenter", init);
  await wait(ms);
};
const leave = async (selector: string, ms = 0) => {
  point(page.get(selector), "pointerout");
  point(page.get(selector), "pointerleave");
  await wait(ms);
};
const tabTo = async (selector: string) => {
  press("Tab");
  page.get(selector).focus();
  await page.settle();
};

describe("Tooltip", () => {
  it("opens after the mouse rests, describes its trigger, and closes", async () => {
    const trigger = page.get("#text");
    expect(document.querySelector("openclaw-tooltip")).toBeNull();
    expect(trigger.getAttribute("aria-description")).toBe("Creates a session");
    await enter("#text", 20);
    expect(shown()).toEqual([]);
    await wait(250);
    expect(shown()).toEqual(["Creates a session"]);
    const description = trigger.getAttribute("aria-describedby")!;
    expect(page.get(`#${description}`).textContent).toBe("Creates a session");
    await leave("#text", 250);
    expect(shown()).toEqual([]);
  });

  it("opens at once for the next trigger, and only one at a time", async () => {
    await enter("#text", 300);
    await leave("#text");
    await enter("#next", 30);
    expect(shown()).toEqual(["Next hint"]);
  });

  it("opens for keyboard focus at once and closes with Escape", async () => {
    await tabTo("#text");
    expect(shown()).toEqual(["Creates a session"]);
    press("Escape");
    await page.settle();
    expect(shown()).toEqual([]);
    expect(focused()?.id).toBe("text");
  });

  it("does not open for focus by the mouse, for a touch, or for quiet focus", async () => {
    point(page.get("#text"), "pointerdown");
    page.get("#text").focus();
    await wait(50);
    expect(shown()).toEqual([]);
    await enter("#next", 300, { pointerType: "touch" });
    expect(shown()).toEqual([]);
    press("Shift");
    press("Tab");
    focusWithoutTooltip(page.get("#next"));
    await wait(50);
    expect(focused()?.id).toBe("next");
    expect(shown()).toEqual([]);
  });

  it("follows its text, and closes when there is none", async () => {
    await tabTo("#text");
    page.host.text.set("Creates two");
    await page.settle();
    expect(shown()).toEqual(["Creates two"]);
    page.host.text.set(null);
    await page.settle();
    expect(shown()).toEqual([]);
    expect(page.get("#text").hasAttribute("aria-description")).toBe(false);
  });

  it("leads from the trigger into its links", async () => {
    await tabTo("#rich");
    expect(shown()).toEqual(["Uses the folder. More"]);
    const follows = page.get("#rich").compareDocumentPosition(page.get("#link"));
    expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.get("#link").compareDocumentPosition(page.get("#after"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(page.get("#link").closest("[inert]")).toBeNull();
    page.get("#link").focus();
    await wait(200);
    expect(shown()).toEqual(["Uses the folder. More"]);
    expect(page.host.rich().isOpen()).toBe(true);
    page.get("#after").focus();
    await wait(200);
    expect(shown()).toEqual([]);
    expect(page.host.rich().isOpen()).toBe(false);
    expect(page.get("#link").closest("[inert]")).not.toBeNull();
  });

  it("leads into its links from the last control of a trigger that takes no focus itself", async () => {
    // Browsers put the content after the element that showPopover() names, if it can have the focus.
    const show = vi.spyOn(HTMLElement.prototype, "showPopover");
    const sources = () => show.mock.calls.map(([options]) => options?.source?.id);
    await tabTo("#open");
    expect(shown()).toEqual(["Uses the folder. More"]);
    page.get("#clear").focus();
    await wait(200);
    page.get("#link").focus();
    await wait(200);
    expect(shown()).toEqual(["Uses the folder. More"]);
    expect(sources()).toEqual(["clear"]);
    await tabTo("#rich");
    expect(sources()).toEqual(["clear", "rich"]);
    show.mockRestore();
  });

  it("is not the source of its popover while it holds only text", async () => {
    // Browsers keep one popover for a source: the text would take Tab from the menu of its trigger.
    const show = vi.spyOn(HTMLElement.prototype, "showPopover");
    await tabTo("#next");
    expect(shown()).toHaveLength(1);
    expect(show.mock.calls).toEqual([[undefined]]);
    show.mockRestore();
  });

  it("does not repeat what the trigger shows, and can be turned off", async () => {
    await enter("#same", 300);
    expect(shown()).toEqual([]);
    await enter("#off", 300);
    expect(shown()).toEqual([]);
  });

  it("stays after a click when asked to", async () => {
    const press = async (selector: string) => {
      point(page.get(selector), "pointerdown");
      page.get(selector).click();
      await wait(50);
    };
    await press("#pinned");
    expect(shown()).toEqual(["Pinned"]);
    await leave("#pinned", 250);
    expect(shown()).toEqual(["Pinned"]);
    await press("#pinned");
    expect(shown()).toEqual([]);
  });

  it("goes away with its trigger", async () => {
    await tabTo("#text");
    page.host.present.set(false);
    await page.settle();
    expect(shown()).toEqual([]);
    expect(document.querySelector("openclaw-tooltip")).toBeNull();
  });
});

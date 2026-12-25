import { Component, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TitleTooltips } from "./title-tooltips";
import { TooltipProvider } from "./tooltip-provider";
import { Tooltip } from "./tooltip.directive";
import { type Page, point, press, renderPage, wait } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Tooltip, TooltipProvider],
  template: `
    <openclaw-tooltip-provider>
      <button id="icon" [title]="title()"><svg></svg></button>
      <button id="named" title="Shift and click to add"><span id="inner">Select</span></button>
      <button id="repeated" title="Save">Save</button>
      <section title="Section hint">
        <button id="inherits">Inside</button>
        <span id="quiet" title="">Nothing</span>
      </section>
      <button id="hint" data-tooltip="From data">Data</button>
      <button id="own" title="Native" appTooltip="Ours">Own</button>
      <a id="link" href="#x" title="Link title">Link</a>
      <span id="path" tabindex="0" data-file-path="/home/claw/today.md">today.md</span>
      <p id="plain">Plain</p>
    </openclaw-tooltip-provider>
  `,
})
class Host {
  readonly titles = inject(TitleTooltips);
  readonly title = signal("Search");
}

let page: Page<Host>;
beforeEach(async () => {
  page = await renderPage(Host);
  page.host.titles.start();
});
afterEach(() => {
  page.host.titles.end();
  TestBed.resetTestingModule();
});

const shown = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')]
    .filter((element) => element.matches(":popover-open"))
    .map((element) => element.textContent?.trim());
const over = async (selector: string, ms = 300) => {
  const previous = document.querySelector("[data-hovered]");
  previous?.removeAttribute("data-hovered");
  const next = page.get(selector);
  if (previous) {
    point(previous, "pointerout", { relatedTarget: next });
    point(previous, "pointerleave", { relatedTarget: next });
  }
  next.setAttribute("data-hovered", "");
  point(next, "pointerover");
  point(next, "pointerenter");
  await wait(ms);
};

describe("TitleTooltips", () => {
  it("shows a title instead of the browser and gives it back", async () => {
    const icon = page.get("#icon");
    await over("#icon");
    expect(shown()).toEqual(["Search"]);
    expect(icon.title).toBe("");
    expect(icon.getAttribute("aria-label")).toBe("Search");
    await over("#plain");
    expect(shown()).toEqual([]);
    expect(icon.title).toBe("Search");
    expect(icon.hasAttribute("aria-label")).toBe(false);
  });

  it("does not rename what has a name, and finds the title of an outer element", async () => {
    await over("#inner");
    expect(shown()).toEqual(["Shift and click to add"]);
    expect(page.get("#named").hasAttribute("aria-label")).toBe(false);
    await over("#inherits");
    expect(shown()).toEqual(["Section hint"]);
    expect(page.get("#inherits").getAttribute("aria-describedby")).toBeTruthy();
  });

  it("stays silent for a repeated text and for an empty title", async () => {
    await over("#repeated");
    expect(shown()).toEqual([]);
    expect(page.get("#repeated").title).toBe("");
    await over("#quiet");
    expect(shown()).toEqual([]);
  });

  it("opens for keyboard focus and ends with it", async () => {
    press("Tab");
    page.get("#hint").focus();
    await wait(50);
    expect(shown()).toEqual(["From data"]);
    page.get("#hint").blur();
    await wait(50);
    expect(shown()).toEqual([]);
  });

  it("does not cover the menu or dialog that its element has open", async () => {
    const icon = page.get("#icon");
    for (const kind of ["menu", "dialog"]) {
      icon.setAttribute("aria-haspopup", kind);
      icon.setAttribute("aria-expanded", "true");
      await over("#icon");
      expect(shown()).toEqual([]);
      icon.setAttribute("aria-expanded", "false");
      await over("#plain");
      await over("#icon");
      expect(shown()).toEqual(["Search"]);
      icon.setAttribute("aria-expanded", "true");
      await wait(300);
      expect(shown()).toEqual([]);
      await over("#plain");
    }
  });

  it("follows a title that changes while it is shown", async () => {
    await over("#icon");
    page.host.title.set("Find");
    await page.settle();
    await wait(20);
    expect(shown()).toEqual(["Find"]);
    expect(page.get("#icon").title).toBe("");
    await over("#plain");
    expect(page.get("#icon").title).toBe("Find");
  });

  it("leaves an element with a tooltip of its own to that one", async () => {
    await over("#own");
    expect(shown()).toEqual(["Ours"]);
    expect(page.get("#own").title).toBe("");
  });

  it("leaves a link with a preview alone", async () => {
    const release = page.host.titles.registerLinkPreviews((link) => link.id === "link");
    await over("#link");
    expect(shown()).toEqual([]);
    expect(page.get("#link").title).toBe("");
    release();
    await over("#plain");
    await over("#link");
    expect(shown()).toEqual(["Link title"]);
  });

  it("shows a path with a button that copies it", async () => {
    await over("#path", 500);
    const [tooltip] = shown();
    expect(tooltip).toContain("/home/claw/today.md");
    expect(document.querySelectorAll(".tooltip-surface button")).toHaveLength(1);
  });

  it("gives every title back when it ends", async () => {
    await over("#icon");
    page.host.titles.end();
    expect(page.get("#icon").title).toBe("Search");
    expect(document.querySelector("openclaw-tooltip")).toBeNull();
    await over("#hint");
    expect(shown()).toEqual([]);
  });
});

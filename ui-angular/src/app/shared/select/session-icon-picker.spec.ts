import { Component, signal, viewChild } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { focused, type Page, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { type AppearanceChange, SessionIconPicker } from "./session-icon-picker";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({
  imports: [SessionIconPicker],
  template: `
    <openclaw-session-icon-picker
      sessionLabel="Weekly report"
      [icon]="icon()"
      [color]="color()"
      [layout]="layout()"
      [colorDisabled]="colorDisabled()"
      (appearanceChange)="changed($event)"
    />
  `,
})
class Host {
  readonly picker = viewChild.required(SessionIconPicker);
  readonly icon = signal<string | null>("🚀");
  readonly color = signal<string | null>(null);
  readonly layout = signal<"menu" | "page">("menu");
  readonly colorDisabled = signal<boolean | string>(false);
  readonly changed = vi.fn<(change: AppearanceChange) => void>();
}

let page: Page<Host>;
const choice = (text: string) =>
  [...page.root.querySelectorAll<HTMLButtonElement>("[data-choice]")].find(
    (button) => button.textContent.trim() === text,
  );

describe("SessionIconPicker", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("is the picker alone in a menu", async () => {
    expect(page.root.textContent).not.toContain("Weekly report");
    choice("🐛")?.click();
    expect(page.host.changed.mock.calls).toEqual([[{ icon: "🐛", color: null, changed: "icon" }]]);
    page.host.picker().focusFirst();
    await page.settle();
    expect(focused()?.hasAttribute("data-choice")).toBe(true);
  });

  it("names the session above the grids of a page, with its icon or without", async () => {
    page.host.layout.set("page");
    await page.settle();
    const identity = page.get("openclaw-session-icon-picker .identity");
    expect(identity.textContent).toContain("Weekly report");
    expect(identity.querySelector("openclaw-appearance-glyph")?.textContent.trim()).toBe("🚀");
    page.host.icon.set(null);
    await page.settle();
    expect(identity.querySelector("openclaw-appearance-glyph")).toBeNull();
    expect(identity.querySelector("svg")).not.toBeNull();
  });

  it("passes on why something cannot be changed", async () => {
    page.host.colorDisabled.set("Only the owner");
    await page.settle();
    const disabled = [...page.root.querySelectorAll<HTMLButtonElement>("[data-choice]:disabled")];
    expect(disabled.length).toBeGreaterThan(0);
    expect(choice("🐛")?.disabled).toBe(false);
  });
});

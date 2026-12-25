import { Component, signal, viewChild } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focused, type Page, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { EmojiSearchPanel } from "./emoji-search-panel";

prepareJsdomForPopovers();

const DEFAULTS = [..."🦞🚀🐬🦊🤖🌻🧠🎨"];

@Component({
  imports: [EmojiSearchPanel],
  template: `
    <app-emoji-search-panel
      searchLabel="Search emoji"
      gridLabel="Emoji"
      emptyLabel="None"
      [(query)]="query"
      [defaults]="defaults"
      [selected]="selected()"
      (picked)="picked($event)"
      (fieldKeydown)="fieldKey($event)"
    >
      <button emojiLeading id="back">Back</button>
    </app-emoji-search-panel>
  `,
})
class Host {
  readonly panel = viewChild.required(EmojiSearchPanel);
  readonly query = signal("");
  readonly selected = signal<string[]>([]);
  readonly defaults = DEFAULTS;
  readonly picked = vi.fn<(emoji: string) => void>();
  readonly fieldKey = vi.fn<(event: KeyboardEvent) => void>();
}

let page: Page<Host>;
const field = () => page.get("app-emoji-search-panel input") as HTMLInputElement;
const buttons = () => [...page.root.querySelectorAll<HTMLButtonElement>('[role="group"] > button')];
const shown = () => buttons().map((button) => button.textContent.trim());
async function type(value: string, init: InputEventInit = {}) {
  field().value = value;
  field().dispatchEvent(new InputEvent("input", { bubbles: true, ...init }));
  await page.settle();
}

describe("EmojiSearchPanel", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("starts with the emoji it is given, named and marked", async () => {
    page.host.selected.set(["🚀"]);
    await page.settle();
    expect(shown()).toEqual(DEFAULTS);
    expect(page.get('[role="group"]').getAttribute("aria-label")).toBe("Emoji");
    expect(field().getAttribute("aria-label")).toBe("Search emoji");
    const [lobster, rocket] = buttons();
    expect(lobster?.getAttribute("aria-label")).toBe("lobster");
    expect(rocket?.title).toBe("rocket");
    expect(rocket?.getAttribute("aria-pressed")).toBe("true");
    expect(buttons().filter((button) => button.tabIndex === 0)).toEqual([rocket]);
    expect(page.get(".row").firstElementChild).toBe(page.get("#back"));
  });

  it("finds names that start with the text before those that contain it, each once", async () => {
    await type("ROCKE");
    expect(shown()[0]).toBe("🚀");
    await type("heart");
    const names = buttons().map((button) => button.getAttribute("aria-label") ?? "");
    const contains = names.findIndex((name) => !name.startsWith("heart"));
    expect(contains).toBeGreaterThan(0);
    expect(names.slice(contains).some((name) => name.startsWith("heart"))).toBe(false);
    expect(new Set(shown()).size).toBe(names.length);
    await type(":red car:");
    expect(buttons()[0]?.getAttribute("aria-label")).toBe("red car");
    await type("🦞");
    expect(shown()).toEqual(["🦞"]);
    await type("a");
    expect(buttons()).toHaveLength(96);
    await type("no such thing");
    expect(buttons()).toHaveLength(0);
    expect(page.get('[role="status"]').textContent).toBe("None");
  });

  it("waits for text that is still being composed", async () => {
    await type("rock", { isComposing: true });
    expect(page.host.query()).toBe("");
    field().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    await page.settle();
    expect(page.host.query()).toBe("rock");
  });

  it("picks with a click, or the first with Enter", async () => {
    buttons()[2]?.click();
    expect(page.host.picked.mock.calls).toEqual([["🐬"]]);
    await type("rocket");
    page.host.panel().focus();
    expect(press("Enter", { isComposing: true })).toBe(false);
    expect(press("Enter")).toBe(true);
    expect(page.host.picked).toHaveBeenLastCalledWith("🚀");
  });

  it("gives its owner the first use of a key in the field", async () => {
    page.host.fieldKey.mockImplementation((event) => event.preventDefault());
    page.host.panel().focus();
    press("Enter");
    press("ArrowDown");
    expect(page.host.picked).not.toHaveBeenCalled();
    expect(focused()).toBe(field());
  });

  it("is one tab stop with arrow keys inside", async () => {
    page.host.panel().focus();
    press("ArrowDown");
    const at = () => focused()?.textContent.trim();
    expect(at()).toBe("🦞");
    const walked = ["ArrowRight", "ArrowDown", "ArrowLeft", "End", "ArrowRight", "Home"].map(
      (key) => {
        press(key);
        return at();
      },
    );
    expect(walked).toEqual(["🚀", "🎨", "🧠", "🎨", "🎨", "🦞"]);
    await page.settle();
    expect(buttons().filter((button) => button.tabIndex === 0)).toEqual([focused()]);
    press("ArrowUp");
    expect(focused()).toBe(field());
  });
});

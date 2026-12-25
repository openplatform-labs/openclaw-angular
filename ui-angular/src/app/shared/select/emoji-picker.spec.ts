import { Component, signal } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, focused, type Page, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { EmojiPicker } from "./emoji-picker";

prepareJsdomForPopovers();

@Component({
  imports: [EmojiPicker],
  template: `
    <openclaw-emoji-picker
      label="Choose an emoji"
      searchLabel="Search emoji"
      gridLabel="Emoji"
      emptyLabel="None"
      [favorites]="favorites"
      [value]="value()"
      [showValue]="showValue()"
      [disabled]="disabled()"
      (picked)="picked($event)"
    />
  `,
})
class Host {
  readonly favorites = ["🦞", "🚀"];
  readonly value = signal<string | null>("🚀");
  readonly showValue = signal(false);
  readonly disabled = signal(false);
  readonly picked = vi.fn<(emoji: string) => void>();
}

let page: Page<Host>;
const trigger = () => page.get("openclaw-emoji-picker .trigger") as HTMLButtonElement;
const field = () => page.get("app-emoji-search-panel input") as HTMLInputElement;
const open = () => page.openNames("dialog");
async function show() {
  trigger().focus();
  clickOn(trigger());
  await page.settle();
  await vi.waitFor(() => expect(focused()).toBe(field()));
}

describe("EmojiPicker", () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Playthrough });
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("opens on the search field and marks the emoji in use", async () => {
    expect(trigger().getAttribute("aria-label")).toBe("Choose an emoji");
    await show();
    expect(open()).toEqual(["Choose an emoji"]);
    expect(page.get('[aria-pressed="true"]').textContent.trim()).toBe("🚀");
  });

  it("closes with a choice and returns the focus", async () => {
    await show();
    page.get('button[aria-label="lobster"]').click();
    await page.settle();
    expect(page.host.picked.mock.calls).toEqual([["🦞"]]);
    expect(open()).toEqual([]);
    expect(focused()).toBe(trigger());
  });

  it("forgets the search when it closes", async () => {
    await show();
    field().value = "rock";
    field().dispatchEvent(new InputEvent("input", { bubbles: true }));
    await page.settle();
    press("Escape");
    await page.settle();
    expect(open()).toEqual([]);
    await show();
    expect(field().value).toBe("");
  });

  it("closes when it is disabled", async () => {
    await show();
    page.host.disabled.set(true);
    await page.settle();
    expect(open()).toEqual([]);
    expect(trigger().disabled).toBe(true);
  });

  it("can show the emoji in its button", async () => {
    expect(trigger().querySelector("svg")).not.toBeNull();
    page.host.showValue.set(true);
    await page.settle();
    expect(trigger().textContent.trim()).toBe("🚀");
    page.host.value.set(null);
    await page.settle();
    expect(trigger().querySelector("svg")).not.toBeNull();
  });
});

import { Component, signal } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, focused, type Page, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { DecisionModelPicker, type DecisionModelEntry } from "./decision-model-picker";

prepareJsdomForPopovers();

const INHERIT = "__openclaw_inherit_decision__";
const entry = (provider: string, id: string, name: string) =>
  ({ provider, id, name, pluginId: provider }) as DecisionModelEntry;

@Component({
  imports: [DecisionModelPicker],
  template: `
    <app-decision-model-picker
      pickerId="decision"
      triggerTitle="Set by the agent"
      [models]="models()"
      [value]="value()"
      [inherit]="inherit()"
      [disabled]="disabled()"
      (valueChange)="changed($event)"
      (opened)="opened()"
    />
  `,
})
class Host {
  readonly models = signal<readonly DecisionModelEntry[]>([
    entry("openai", "quick", "Quick"),
    entry("anthropic", "small", "Small"),
  ]);
  readonly value = signal<string | null | undefined>(null);
  readonly inherit = signal<{ model: string } | undefined>({ model: "openai/quick" });
  readonly disabled = signal(false);
  readonly changed = vi.fn<(value: string | null) => void>((value) => this.value.set(value));
  readonly opened = vi.fn();
}

let page: Page<Host>;
const trigger = () => page.get("#decision") as HTMLButtonElement;
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
const toggle = (index: number) =>
  [...document.querySelectorAll<HTMLElement>(".picker-select__group-toggle")][index]!;

async function open(): Promise<void> {
  if (trigger().getAttribute("aria-expanded") !== "true") clickOn(trigger());
  await page.settle();
}

async function choose(value: string): Promise<void> {
  await open();
  page.get(`[role="option"][data-value="${value}"]`).click();
  await page.settle();
}

describe("DecisionModelPicker", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("keeps an inherited model apart from none", async () => {
    expect(trigger().textContent).toContain("Use global default");
    expect(trigger().title).toBe("Set by the agent");
    await choose("");
    expect(page.host.opened).toHaveBeenCalled();
    expect(page.host.changed).toHaveBeenLastCalledWith("");
    await choose(INHERIT);
    expect(page.host.changed).toHaveBeenLastCalledWith(null);
    await choose("anthropic/small");
    expect(page.host.changed).toHaveBeenLastCalledWith("anthropic/small");
    expect(trigger().textContent).toContain("Small");
  });

  it("offers no inherited model when there is nothing to inherit", async () => {
    page.host.inherit.set(undefined);
    await open();
    expect(rows().map((row) => row.dataset["value"])).not.toContain(INHERIT);
  });

  it("closes a group for the mouse and the keyboard, but finds what is in it", async () => {
    await open();
    toggle(0).click();
    await page.settle();
    expect(toggle(0).getAttribute("aria-expanded")).toBe("false");
    const hidden = () => rows().some((row) => row.dataset["value"] === "openai/quick");
    expect(hidden()).toBe(false);
    press("End");
    press("Home");
    await page.settle();
    const active = focused()?.getAttribute("aria-activedescendant");
    expect(document.getElementById(active!)?.dataset["value"]).not.toBe("openai/quick");
    const search = page.get(".picker-select__search input, input[role='combobox']");
    (search as HTMLInputElement).value = "quick";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await page.settle();
    expect(hidden()).toBe(true);
  });

  it("keeps a model that is gone, and nothing changes while it is disabled", async () => {
    page.host.value.set("retired/model");
    await page.settle();
    expect(trigger().textContent).toContain("retired/model");
    page.host.disabled.set(true);
    await page.settle();
    expect(trigger().disabled).toBe(true);
    trigger().click();
    await page.settle();
    expect(rows()).toHaveLength(0);
    expect(page.host.changed).not.toHaveBeenCalled();
  });
});

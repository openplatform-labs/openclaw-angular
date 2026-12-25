import { Component, signal } from "@angular/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { clickOn, focused, type Page, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { type CustomModel, ModelPicker, type ModelPickerOption } from "./model-picker";
import { delegateCarbonFocus, typeInto } from "./testing/carbon-fields";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

type Field = HTMLElementTagNameMap["cds-text-input"];

const CUSTOM = "__openclaw_custom_model__";
const model = (name: string, description?: string): ModelPickerOption => ({
  value: `openai/${name.toLowerCase()}`,
  label: `Model ${name}`,
  provider: "openai",
  description,
});
const catalog = (count: number): ModelPickerOption[] =>
  Array.from({ length: count }, (_, index) => ({
    value: `fixture/model-${String(index).padStart(4, "0")}`,
    label: `Model ${index}`,
    provider: "fixture",
  }));

@Component({
  imports: [ModelPicker],
  template: `
    <app-model-picker
      label="Model"
      pickerId="model"
      [options]="options()"
      [value]="value()"
      [disabled]="disabled()"
      [groupByProvider]="grouped()"
      [showSelectedDetail]="detail()"
      [custom]="custom()"
      (valueChange)="changed($event)"
      (opened)="opened()"
    />
    <button id="after">After</button>
  `,
})
class Host {
  readonly options = signal<readonly ModelPickerOption[]>([
    { value: "", label: "Automatic" },
    model("Alpha", "API"),
    model("Beta"),
  ]);
  readonly value = signal("openai/alpha");
  readonly disabled = signal(false);
  readonly grouped = signal(false);
  readonly detail = signal(false);
  readonly custom = signal<CustomModel | undefined>(undefined);
  /** Whether the parent takes the new value over. */
  readonly follows = signal(true);
  readonly changed = vi.fn<(value: string) => void>((value) => {
    if (this.follows()) this.value.set(value);
  });
  readonly opened = vi.fn();
}

let page: Page<Host>;
const trigger = () => page.get("#model") as HTMLButtonElement;
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
const row = (value: string) => page.get(`[role="option"][data-value="${value}"]`);
const field = () => page.root.querySelector<Field>("cds-text-input");
const toggle = () => document.querySelector<HTMLElement>(".picker-select__group-toggle");

async function open(): Promise<void> {
  if (trigger().getAttribute("aria-expanded") !== "true") clickOn(trigger());
  await page.settle();
}

async function choose(value: string): Promise<void> {
  await open();
  row(value).click();
  await page.settle();
}

async function chooseCustom(): Promise<void> {
  await open();
  rows().at(-1)!.click();
  await page.settle();
  await vi.waitFor(() => expect(focused()).toBe(field()));
}

async function type(value: string): Promise<void> {
  typeInto(field()!, value);
  await page.settle();
}

describe("ModelPicker", () => {
  beforeAll(delegateCarbonFocus);
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => {
    page.fixture.destroy();
    vi.restoreAllMocks();
  });

  it("shows providers and the detail of the selected model", async () => {
    page.host.detail.set(true);
    page.host.grouped.set(true);
    await page.settle();
    expect(trigger().textContent).toMatch(/Model Alpha[\s\S]*API/u);
    expect(trigger().querySelector('[data-provider-icon="codex"]')).not.toBeNull();
    await open();
    expect(page.host.opened).toHaveBeenCalledOnce();
    const group = page.get('[role="group"][aria-label="OpenAI"]');
    expect(group.querySelector('[data-provider-icon="codex"]')).not.toBeNull();
    expect(
      [...group.querySelectorAll<HTMLElement>('[role="option"]')].map((option) => option.dataset),
    ).toMatchObject([{ value: "openai/alpha" }, { value: "openai/beta" }]);
    row("").click();
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([[""]]);
    expect(trigger().querySelector("app-provider-icon")).toBeNull();
  });

  it("opens every group again after it was disabled", async () => {
    page.host.grouped.set(true);
    await open();
    toggle()!.click();
    await page.settle();
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
    page.host.disabled.set(true);
    await page.settle();
    expect(trigger().disabled).toBe(true);
    expect(toggle()).toBeNull();
    page.host.disabled.set(false);
    await page.settle();
    await open();
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
  });

  it("puts the selected model first and leaves none out", async () => {
    page.host.options.set(catalog(300));
    page.host.value.set("fixture/model-0299");
    await open();
    expect(rows()).toHaveLength(300);
    expect(
      rows()
        .slice(0, 3)
        .map((option) => option.dataset["value"]),
    ).toEqual(["fixture/model-0299", "fixture/model-0000", "fixture/model-0001"]);
  });

  it("renders only a part of a catalog of more than 500 models", async () => {
    page.host.options.set(catalog(1200));
    page.host.value.set("fixture/model-0700");
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    await open();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
    expect(rows()[0]!.dataset["value"]).toBe("fixture/model-0700");
    expect(rows().length).toBeLessThan(200);
    expect(rows()[0]!.getAttribute("aria-setsize")).toBe("1200");
    // The last one is not rendered, but the keyboard reaches it.
    press("End");
    await page.settle();
    press("Enter");
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([["fixture/model-1199"]]);
  });

  it("keeps an unknown model in the list, and its reference out of tooltips", async () => {
    page.host.value.set("legacy/model");
    await open();
    expect(row("legacy/model").textContent).toContain("legacy/model");
    expect(rows().map((option) => option.title)).toEqual(rows().map(() => ""));
    expect(page.root.querySelector("[title]")).toBeNull();
  });

  it("reports a model while it is typed, and never the entry that opens the field", async () => {
    page.host.options.set([{ value: CUSTOM, label: "Real model" }]);
    page.host.value.set(CUSTOM);
    page.host.custom.set({ label: "Custom model" });
    await page.settle();
    expect(field()).toBeNull();
    await chooseCustom();
    expect(field()!.label).toBe("Custom model");
    expect(page.host.changed).not.toHaveBeenCalled();
    await type("vendor/own");
    expect(page.host.changed.mock.calls).toEqual([["vendor/own"]]);
    // Typing the name of a listed model must not take the field away.
    await type(CUSTOM);
    expect(focused()).toBe(field());
    await choose(CUSTOM);
    expect(field()).toBeNull();
  });

  it("reports a model at the end when the owner asks for it", async () => {
    page.host.follows.set(false);
    page.host.value.set("vendor/current");
    page.host.custom.set({ label: "Custom model", commit: "change" });
    await page.settle();
    expect(field()!.value).toBe("vendor/current");
    field()!.focus();
    await type("vendor/next");
    expect(page.host.changed).not.toHaveBeenCalled();
    press("Enter", { isComposing: true });
    expect(page.host.changed).not.toHaveBeenCalled();
    press("Enter");
    page.get("#after").focus();
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([["vendor/next"]]);
    page.host.value.set("vendor/updated");
    await page.settle();
    expect(field()!.value).toBe("vendor/updated");
  });
});

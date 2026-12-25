import { Component, signal } from "@angular/core";
import type { FastMode } from "@ui/api/types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { clickOn, type Page, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import {
  FallbackChainEditor,
  type ModelSettingsInput,
  ModelSettingsRows,
  type ModelSettingsScope,
} from "./model-settings-rows";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const OPTIONS = ["Large", "Small", "Tiny"].map((name) => ({
  value: `openai/${name.toLowerCase()}`,
  label: name,
  provider: "openai",
}));

@Component({
  imports: [FallbackChainEditor, ModelSettingsRows],
  template: `
    @if (shown()) {
      <app-model-settings-rows [scope]="scope()" [settings]="settings()">
        <span data-primary-description>For all agents</span>
        <span data-utility-description>Names sessions</span>
        @if (editable()) {
          <ng-template appFallbackChainEditor="fallback"><i id="chain">All of them</i></ng-template>
        }
        <p data-settings-message>Not saved</p>
      </app-model-settings-rows>
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly scope = signal<ModelSettingsScope>("model-providers");
  readonly editable = signal(true);
  readonly advanced = signal(true);
  readonly chosen = vi.fn<(setting: string, value: unknown) => void>();
  readonly settings = signal(this.build(["openai/small", "openai/tiny"]));

  build(fallbacks: string[], thinking = "high"): ModelSettingsInput {
    const picker = (setting: string, value: string) => ({
      value,
      options: OPTIONS,
      onChange: (next: string) => this.chosen(setting, next),
    });
    const fallback = (setting: string, models: string[]) => ({
      fallbacks: models,
      options: OPTIONS,
      isExcluded: (model: string) => model === "openai/large",
      disabled: false,
      onChange: (next: string | null) => this.chosen(setting, next),
    });
    return {
      primary: picker("primary", "openai/large"),
      thinking: {
        value: thinking,
        overridden: thinking !== "",
        disabled: false,
        onChange: (value: string) => this.chosen("thinking", value),
        onReset: () => this.chosen("thinking", null),
      },
      thinkingLevels: [
        { id: "off", label: "Off" },
        { id: "high", label: "High" },
      ],
      speed: {
        overridden: false,
        disabled: false,
        onChange: (value: FastMode) => this.chosen("speed", value),
        onReset: () => this.chosen("speed", null),
      },
      model: {
        id: "large",
        name: "Large",
        provider: "openai",
        available: true,
        supportsFastMode: true,
      } as ModelSettingsInput["model"],
      hasAdvanced: this.advanced(),
      fallback: fallback("fallback", fallbacks),
      subagent: picker("subagent", "openai/small"),
      utility: picker("utility", "openai/tiny"),
      utilityFallback: fallback("utilityFallback", []),
      decision: {
        id: "decision",
        models: [],
        value: null,
        disabled: false,
        onChange: (value) => this.chosen("decision", value),
      },
    };
  }
}

let page: Page<Host>;
const settings = () =>
  [...page.root.querySelectorAll(".settings-row")].map((element) => element.id);
const more = () => page.get("[data-models-more-settings]");
const row = (title: string) =>
  [...page.root.querySelectorAll<HTMLElement>(".settings-row")].find((element) =>
    element.textContent.trim().startsWith(title),
  )!;

async function choose(title: string, value: string): Promise<void> {
  clickOn(row(title).querySelector<HTMLElement>(".picker-select__trigger")!);
  await page.settle();
  page.get(`[role="option"][data-value="${value}"]`).click();
  await page.settle();
}

describe("ModelSettingsRows", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("shows all settings with the texts of the page", () => {
    expect(row("Model").textContent).toContain("For all agents");
    expect(row("Utility model").textContent).toContain("Names sessions");
    expect(page.root.textContent).toContain("Not saved");
    expect(settings()).toEqual([
      "agents.defaults.model.primary",
      "agents.defaults.thinkingDefault",
      "agents.defaults.fastModeDefault",
      "modelProviders.moreSettings",
      "agents.defaults.model.fallbacks",
      "agents.defaults.subagents.model",
      "agents.defaults.utilityModel.primary",
      "agents.defaults.utilityModel.fallbacks",
      "agents.defaults.decisionModel",
    ]);
  });

  it("reports each choice to its own setting", async () => {
    await choose("Model", "openai/small");
    await choose("Subagent model", "openai/tiny");
    await choose("Fallback model", "openai/tiny");
    expect(page.host.chosen.mock.calls).toEqual([
      ["primary", "openai/small"],
      ["subagent", "openai/tiny"],
      ["fallback", "openai/tiny"],
    ]);
  });

  it("lists many effort levels below each other, as they do not fit side by side", async () => {
    const effort = () => row("Effort").querySelector("cds-radio-button-group");
    expect(effort()).toHaveProperty("orientation", "horizontal");
    page.host.settings.set({
      ...page.host.build([]),
      thinkingLevels: ["off", "low", "high"].map((id) => ({ id, label: id })),
    });
    await page.settle();
    expect(effort()).toHaveProperty("orientation", "vertical");
  });

  it("leaves the model itself out of its fallbacks", async () => {
    clickOn(row("Fallback model").querySelector<HTMLElement>(".picker-select__trigger")!);
    await page.settle();
    const values = [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
    expect(values.map((option) => option.dataset["value"])).not.toContain("openai/large");
  });

  it("folds the rarer settings, and starts open only when one of them is stored", async () => {
    expect(more().getAttribute("aria-expanded")).toBe("true");
    more().click();
    await page.settle();
    expect(more().getAttribute("aria-expanded")).toBe("false");
    expect(row("Subagent model")).toBeUndefined();

    page.host.shown.set(false);
    page.host.advanced.set(false);
    page.host.settings.set(page.host.build([]));
    await page.settle();
    page.host.shown.set(true);
    await page.settle();
    expect(more().getAttribute("aria-expanded")).toBe("false");
    more().click();
    await page.settle();
    expect(row("Subagent model")).toBeDefined();
  });

  it("opens the editor for all fallbacks, where the page has one", async () => {
    const edit = () =>
      [...page.root.querySelectorAll<HTMLElement>("button")].filter(
        (button) => button.textContent.trim() === "Edit fallback chain",
      );
    expect(edit()).toHaveLength(1);
    expect(edit()[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("#chain")).toBeNull();
    edit()[0]!.click();
    await page.settle();
    expect(row("Fallback model").querySelector("#chain")).not.toBeNull();
    expect(edit()[0]!.getAttribute("aria-expanded")).toBe("true");
    page.host.editable.set(false);
    await page.settle();
    expect(edit()).toHaveLength(0);
    expect(document.querySelector("#chain")).toBeNull();
  });

  it("explains a setting, in words that fit the page", async () => {
    clickOn(page.get("#model-providers-thinking-help"));
    await page.settle();
    expect(page.openNames("dialog")).toHaveLength(1);
    const panel = () => page.get(".settings-section__help-panel").textContent;
    const forDefaults = panel();
    page.host.scope.set("agent");
    await page.settle();
    expect(document.querySelector("#model-providers-thinking-help")).toBeNull();
    expect(page.get("#agent-thinking-help").getAttribute("aria-label")).toBeTruthy();
    expect(panel()).not.toBe(forDefaults);
  });
});

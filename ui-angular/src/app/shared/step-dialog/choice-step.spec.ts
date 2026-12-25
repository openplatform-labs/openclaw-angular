import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { clickOn, focused, press } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { delegateCarbonFocus } from "../model/testing/carbon-fields";
import { option, renderStep, type StepPage } from "./testing/step-page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const THREE = [option("One", 1, "First"), option("Two", 2, "Second"), option("Three", 3, "Third")];
const CHANNELS = [option("Telegram", "telegram"), option("Discord", "discord")];

let page: StepPage;
const trigger = () => page.find<HTMLButtonElement>(".picker-select__trigger")!;
const cards = () => page.all("button[appStepOptionCard]") as HTMLButtonElement[];
const checked = () => cards().map((card) => card.getAttribute("aria-checked"));

async function choose(value: string): Promise<void> {
  clickOn(trigger());
  await page.settle();
  page.get(`[role="option"][data-value="${value}"]`).click();
  await page.settle();
}

describe("a choice", () => {
  beforeAll(delegateCarbonFocus);
  afterEach(() => page.fixture.destroy());

  it("is two buttons that answer at once, with any kind of value", async () => {
    const preset = { preset: "synthetic" };
    page = await renderStep(
      { type: "select", message: "Preset?", options: [option("One", preset), option("Two", 2)] },
      { presentation: "model-setup", cancelable: true },
    );
    const group = page.find('[role="group"]')!;
    expect(group.getAttribute("aria-label")).toBe("Preset?");
    expect(group.querySelectorAll("[data-modal-primary-focus]")).toHaveLength(1);
    page.button("One").click();
    expect(page.host.answered.mock.calls[0]![0]).toBe(preset);
    page.get("#cancel").click();
    expect(page.host.cancelled).toHaveBeenCalledOnce();
    await page.show({ busy: true });
    expect(page.button("Two").disabled).toBe(true);
  });

  it("is a picker for more options, which answers at once in a page", async () => {
    page = await renderStep({ type: "select", options: THREE });
    await choose("1");
    expect(page.host.answered.mock.calls).toEqual([[2]]);
    expect(page.all("cds-button")).toHaveLength(0);
  });

  it("waits for Continue in a dialog", async () => {
    page = await renderStep({ type: "select", options: THREE }, { presentation: "model-setup" });
    expect(page.button("Continue").disabled).toBe(true);
    await choose("2");
    expect(page.host.answered).not.toHaveBeenCalled();
    page.button("Continue").click();
    expect(page.host.answered.mock.calls).toEqual([[3]]);
  });

  it("picks a channel by its picture, or goes on with the one from before", async () => {
    page = await renderStep(
      { type: "select", options: CHANNELS },
      { presentation: "channels", channelSelect: true, value: "telegram" },
    );
    expect(trigger().querySelector("app-channel-icon")).not.toBeNull();
    page.button("Continue").click();
    expect(page.host.answered).toHaveBeenLastCalledWith("telegram");
    await choose("discord");
    page.button("Continue").click();
    expect(page.host.answered).toHaveBeenLastCalledWith("discord");
  });

  it("is a group of cards when every option is explained", async () => {
    page = await renderStep(
      { type: "select", message: "Which?", options: THREE },
      { presentation: "channels" },
    );
    expect(page.find('[role="radiogroup"]')!.getAttribute("aria-label")).toBe("Which?");
    expect(checked()).toEqual(["false", "false", "false"]);
    expect(cards().map((card) => card.tabIndex)).toEqual([0, -1, -1]);
    cards()[0]!.focus();
    press("ArrowDown");
    await page.settle();
    expect(checked()).toEqual(["false", "true", "false"]);
    expect(focused()).toBe(cards()[1]);
    press("End");
    await page.settle();
    expect(checked()).toEqual(["false", "false", "true"]);
    cards()[0]!.click();
    await page.settle();
    expect(cards().map((card) => card.tabIndex)).toEqual([0, -1, -1]);
    page.button("Continue").click();
    expect(page.host.answered.mock.calls).toEqual([[1]]);
    await page.show({ busy: true });
    press("ArrowDown");
    await page.settle();
    expect(checked()).toEqual(["true", "false", "false"]);
  });
});

describe("a multiple choice", () => {
  afterEach(() => page.fixture.destroy());

  it("is cards that are pressed, and tells the owner which one changed", async () => {
    page = await renderStep(
      { type: "multiselect", message: "Which?", options: THREE },
      { presentation: "channels", value: [1] },
    );
    const pressed = () => cards().map((card) => card.getAttribute("aria-pressed"));
    expect(pressed()).toEqual(["true", "false", "false"]);
    cards()[1]!.click();
    await page.settle();
    expect(page.host.toggled.mock.calls).toEqual([[2]]);
    expect(pressed()).toEqual(["true", "true", "false"]);
    cards()[0]!.click();
    await page.settle();
    page.button("Continue").click();
    expect(page.host.answered.mock.calls).toEqual([[[2]]]);
  });

  it("is checkboxes in cards elsewhere, and may be left empty", async () => {
    page = await renderStep({ type: "multiselect", options: THREE });
    page.button("Continue").click();
    expect(page.host.answered.mock.calls).toEqual([[[]]]);
    const card = page.find(".option")!;
    card.click();
    await page.settle();
    expect(page.host.value()).toEqual([1]);
    expect(card.querySelector<HTMLElementTagNameMap["cds-checkbox"]>("cds-checkbox")!.checked).toBe(
      true,
    );
    await page.show({ busy: true });
    card.click();
    await page.settle();
    expect(page.host.value()).toEqual([1]);
  });
});

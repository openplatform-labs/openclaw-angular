import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { focused } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { delegateCarbonFocus } from "../model/testing/carbon-fields";
import { option, renderStep, type StepPage } from "./testing/step-page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const URL_ = "https://example.test/sign-in";

let page: StepPage;
const labels = () => page.all("cds-button, button, a").map((element) => element.textContent.trim());
const text = () => page.controls.textContent.replace(/\s+/gu, " ").trim();

describe("StepControls", () => {
  beforeAll(delegateCarbonFocus);
  afterEach(() => page.fixture.destroy());

  it("asks yes or no", async () => {
    page = await renderStep(
      { type: "confirm", message: "Go on?" },
      { presentation: "channels", affirmative: "Proceed" },
    );
    expect(labels()).toEqual(["No", "Proceed"]);
    page.button("No").click();
    page.button("Proceed").click();
    expect(page.host.answered.mock.calls).toEqual([[false], [true]]);
    await page.show({ busy: true });
    expect([page.button("No").disabled, page.button("Proceed").disabled]).toEqual([true, true]);
    await page.show({ affirmative: undefined });
    expect(labels()).toEqual(["No", "Yes"]);
  });

  it("goes on after a note, without a value", async () => {
    page = await renderStep(
      { type: "note", message: "You need an account.\n\nIt is free." },
      { presentation: "model-setup", cancelable: true },
    );
    expect(page.all("app-step-message p").map((paragraph) => paragraph.textContent)).toEqual([
      "You need an account.",
      "It is free.",
    ]);
    expect(page.find("openclaw-modal-actions")!.contains(page.get("#cancel"))).toBe(true);
    page.button("Continue").click();
    expect(page.host.answered.mock.calls).toEqual([[undefined]]);
    await page.show({ presentation: "channels" });
    expect(page.all("app-step-message p")).toHaveLength(1);
  });

  it("only shows what the gateway does by itself", async () => {
    page = await renderStep({ type: "progress", executor: "gateway", message: "Checking" });
    expect(page.find('app-step-progress[role="status"]')!.getAttribute("aria-busy")).toBe("true");
    expect(text()).toBe("Checking");
    expect(labels()).toEqual([]);
    await page.show({ step: { id: "own", type: "progress", message: "Do it" } });
    expect(labels()).toEqual(["Continue"]);
  });

  it("leaves a sign-in in the browser open while the gateway waits", async () => {
    page = await renderStep(
      { type: "note", message: "Sign in", externalUrl: URL_ },
      { presentation: "model-setup" },
    );
    expect(labels()).toContain("Continue");
    await page.show({ busy: true });
    expect(labels()).not.toContain("Continue");
    expect(page.find("app-browser-sign-in a")!.textContent.trim()).toBe("Reopen browser tab");
  });

  it("shows a sign-in in a page with its code and how long that is valid", async () => {
    page = await renderStep({
      type: "action",
      externalUrl: URL_,
      deviceCode: { code: "ABCD-1234", expiresInMinutes: 10, message: "Enter this code" },
    });
    expect(text()).toContain("Enter this code");
    expect(page.find("code")!.textContent).toBe("ABCD-1234");
    expect(page.find("app-copy-text button")!.getAttribute("aria-label")).toBe("Copy code");
    expect(text()).toContain("Expires in 10 minutes");
    expect(page.find("a")!.getAttribute("href")).toBe(URL_);
    expect(labels()).toContain("Continue");
    await page.show({ step: { id: "link", type: "action", externalUrl: URL_ } });
    expect(page.find("app-copy-text button")!.getAttribute("aria-label")).toBe("Copy link");
  });

  it("keeps room for an error, and says it once", async () => {
    page = await renderStep(
      { type: "select", options: [option("One", 1), option("Two", 2), option("Three", 3)] },
      { presentation: "model-setup", error: null },
    );
    const status = page.find("app-step-status")!;
    expect(status.classList).toContain("reserved");
    expect(page.all('[role="alert"]')).toHaveLength(0);
    await page.show({ error: "Choose another one", errorId: "own-error", busy: true });
    expect(page.find("app-step-status")).toBe(status);
    expect(page.all('[role="alert"]').map(({ id }) => id)).toEqual(["own-error"]);
    expect(page.find(".picker-select__trigger")!.getAttribute("aria-describedby")).toContain(
      "own-error",
    );
    // The busy text makes way for the error.
    expect(status.textContent).not.toContain("Working");
    await page.show({
      error: undefined,
      errorId: undefined,
      busy: false,
      presentation: "embedded",
    });
    expect(page.find("app-step-status")!.classList).not.toContain("reserved");
  });

  it("gives the focus back after an answer in a page, and never takes it", async () => {
    const picks = [option("One", 1), option("Two", 2)];
    page = await renderStep({ type: "select", options: picks });
    expect(focused()).toBe(document.body);
    page.button("Two").focus();
    page.button("Two").click();
    await page.show({ busy: true });
    await page.show({ busy: false, step: { id: "next", type: "note", message: "Done" } });
    expect(focused()).toBe(page.button("Continue"));

    page.button("Continue").click();
    page.get("#before").focus();
    await page.show({ step: { id: "last", type: "confirm" } });
    expect(focused()).toBe(page.get("#before"));
  });

  it("stays usable when an answer brings another step while it is busy", async () => {
    page = await renderStep(
      { id: "key", type: "text", sensitive: true },
      { presentation: "model-setup", value: "synthetic-key" },
    );
    page.button("Submit").click();
    await page.show({ busy: true });
    expect(page.find<HTMLInputElement>("input")!.disabled).toBe(true);
    await page.show({
      step: {
        id: "compatibility",
        type: "select",
        options: [option("One", "one"), option("Two", "two"), option("Three", "three")],
      },
      value: undefined,
      busy: false,
    });
    expect(page.find<HTMLButtonElement>(".picker-select__trigger")!.disabled).toBe(false);
    expect(page.button("Continue").disabled).toBe(true);
  });
});

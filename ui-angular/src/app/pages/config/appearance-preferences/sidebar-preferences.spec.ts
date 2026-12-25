import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { SidebarPreferences } from "./sidebar-preferences";
import {
  button,
  choose,
  openPicker,
  renderAppearancePart,
  required,
} from "./testing/appearance-fixture";

const OBSERVER = "gateway.controlUi.sessionObserver";
const MODEL = "appearance.sessionObserverModel";
const models = (
  ...models: { id: string; name: string; provider: string; available?: boolean }[]
) => ({
  pending: false,
  models,
  error: undefined,
});

it("shows the hidden session sections by name and brings them back", () => {
  const { element, props, row, update } = renderAppearancePart(SidebarPreferences, {
    hiddenSessionCatalogIds: new Set(["zed", "codex"]),
    hiddenSessionCatalogLabels: {
      pending: false,
      value: new Map([["codex", "Codex"]]),
      error: undefined,
    },
  });
  expect(row("appearance.hiddenSessionSections.codex").textContent).toContain("Codex");
  expect(row("appearance.hiddenSessionSections.zed").textContent).toContain("zed");
  required(row("appearance.hiddenSessionSections.zed"), "cds-button").click();
  expect(props().setSessionCatalogHidden).toHaveBeenCalledExactlyOnceWith("zed", false);
  update({ hiddenSessionCatalogIds: new Set() });
  expect(element.querySelector(".hidden-sections")).toBeNull();
});

it("asks for the data of the lower half when the focus arrives", () => {
  const { element, props } = renderAppearancePart(SidebarPreferences, {
    appearanceDataRequested: false,
  });
  expect(element.querySelector(`[id="${OBSERVER}"]`)).toBeNull();
  required(element, "cds-toggle").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(props().onAppearanceDataNeeded).toHaveBeenCalled();
});

describe("session observer", () => {
  it("does not infer a missing utility model from an unobserved status", () => {
    const { row } = renderAppearancePart(SidebarPreferences);
    expect(row(MODEL).textContent).toContain("Utility model status not loaded");
    expect(row(MODEL).textContent).not.toContain("OpenClaw can’t show the default small model");
  });

  it("keeps auto and disabled selectable when explicit models are unavailable", () => {
    const { row } = renderAppearancePart(SidebarPreferences, {
      sessionObserverResolvedModel: { status: "unavailable" },
      sessionObserverModels: models({ id: "gpt-mini", name: "GPT Mini", provider: "openai" }),
      sessionObserverModelsUnavailable: true,
    });
    const options = openPicker(row(MODEL)).map((option) => [
      option.dataset["value"],
      option.getAttribute("aria-disabled"),
    ]);
    expect(options).toEqual([
      ["__openclaw_observer_auto__", "false"],
      ["", "false"],
      ["openai/gpt-mini", "true"],
    ]);
    expect(row(MODEL).textContent).toContain("OpenClaw can’t show the list of individual models.");
    expect(row(MODEL).textContent).toContain(
      "OpenClaw can’t show the default small model for this Gateway.",
    );
  });

  it.each([
    [{ id: "claude-cli", kind: "cli", label: "Claude CLI" }, " · Claude CLI · native"],
    [{ id: "openclaw", kind: "api", label: "OpenClaw Default" }, " · API · OpenClaw"],
    [{ id: "codex", kind: "harness", label: "OpenAI Codex" }, " · OpenAI Codex"],
    [undefined, ""],
  ] as const)("names the resolved small model's route for %o", (runtime, suffix) => {
    const model = "openai/gpt-5-mini";
    const { row } = renderAppearancePart(SidebarPreferences, {
      sessionObserverResolvedModel: { status: "auto", model, ...(runtime ? { runtime } : {}) },
    });
    expect(row(MODEL).textContent).toContain(`auto (${model}${suffix})`);
  });

  it("offers the available models once, sorted, and keeps a stored one that is unknown", () => {
    const { props, row } = renderAppearancePart(SidebarPreferences, {
      sessionObserverModels: models(
        { id: "m1", name: "Small", provider: "example" },
        { id: "m0", name: "Mini", provider: "example" },
        { id: "example/m0", name: "Duplicate", provider: "example" },
        { id: "offline", name: "Offline", provider: "example", available: false },
      ),
      sessionObserverUtilityModel: "example/saved",
    });
    const values = openPicker(row(MODEL)).map(({ dataset }) => dataset["value"]);
    expect(values.toSorted()).toEqual([
      "",
      "__openclaw_observer_auto__",
      "example/m0",
      "example/m1",
      "example/saved",
    ]);
    choose(row(MODEL), "example/m1");
    expect(props().setSessionObserverUtilityModel).toHaveBeenCalledExactlyOnceWith({
      kind: "model",
      model: "example/m1",
    });
  });

  it("holds the toggle, rolls back a rejection and clears it with a successful retry", async () => {
    const first = createDeferred<boolean>();
    const second = createDeferred<boolean>();
    const save = vi
      .fn<(enabled: boolean) => Promise<boolean>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { row, update } = renderAppearancePart(SidebarPreferences, {
      setSessionObserverEnabled: save,
    });
    const toggle = required<HTMLElementTagNameMap["cds-toggle"]>(row(OBSERVER), "cds-toggle");
    const expectToggle = (checked: boolean, saving: boolean) =>
      waitForSettled(() => {
        expect(toggle.toggled).toBe(checked);
        expect(toggle.disabled).toBe(false);
        expect(Boolean(row(OBSERVER).querySelector('[data-status="saving"]'))).toBe(saving);
      });
    row(OBSERVER).click();
    await expectToggle(false, true);
    row(OBSERVER).click();
    expect(save).toHaveBeenCalledOnce();
    first.reject(new Error("Synthetic observer save failed"));
    await expectToggle(true, false);
    const failure = required(row(OBSERVER), '[role="alert"]');
    expect(failure.textContent).toBe("Synthetic observer save failed");
    row(OBSERVER).click();
    await expectToggle(false, true);
    expect(failure.textContent).toBe("");
    second.resolve(true);
    update({ sessionObserverEnabled: false });
    await expectToggle(false, false);
    expect(failure.textContent).toBe("");
  });

  it("shows the chosen model while it is saved, and holds the toggle", async () => {
    const saved = createDeferred<boolean>();
    const { row, update } = renderAppearancePart(SidebarPreferences, {
      sessionObserverUtilityModel: "fixture/small",
      setSessionObserverUtilityModel: vi.fn(() => saved.promise),
    });
    choose(row(MODEL), "");
    const toggle = required<HTMLElementTagNameMap["cds-toggle"]>(row(OBSERVER), "cds-toggle");
    expect(required(row(MODEL), "openclaw-select-picker").textContent).toContain("Disabled");
    expect(toggle.disabled).toBe(true);
    update({ sessionObserverUtilityModel: "" });
    saved.resolve(true);
    await waitForSettled(() => expect(toggle.disabled).toBe(false));
    expect(required(row(MODEL), "openclaw-select-picker").textContent).toContain("Disabled");
  });

  it("drops an edit of a page that was left, and its late failure", async () => {
    const save = createDeferred<boolean>();
    const left = createDeferred<void>();
    const { row, update } = renderAppearancePart(SidebarPreferences, {
      setSessionObserverEnabled: vi.fn(() => save.promise),
      presentationRetired: () => left.promise,
    });
    const toggle = required<HTMLElementTagNameMap["cds-toggle"]>(row(OBSERVER), "cds-toggle");
    row(OBSERVER).click();
    await waitForSettled(() => expect(toggle.toggled).toBe(false));
    const next = new Promise<void>(() => {});
    left.resolve();
    update({ presentationRetired: () => next });
    expect(toggle.toggled).toBe(true);
    save.reject(new Error("Late synthetic observer failure"));
    await Promise.allSettled([save.promise]);
    await waitForSettled(() =>
      expect(row(OBSERVER).querySelector('[data-status="saving"]')).toBeNull(),
    );
    expect(row(OBSERVER).textContent).not.toContain("Late synthetic observer failure");
  });

  it("offers a retry when the configuration could not be read", async () => {
    const { element, props } = renderAppearancePart(SidebarPreferences, {
      configLoaded: false,
      configRead: Promise.resolve({ ok: false, error: "Synthetic read failure" } as const),
    });
    const alert = await waitForSettled(() => required(element, "app-inline-alert"));
    expect(alert.textContent).toContain("Synthetic read failure");
    button(alert, "Retry").click();
    expect(props().onRetryConfig).toHaveBeenCalledOnce();
  });

  it("is not there for a person who may not read the configuration", () => {
    const { element } = renderAppearancePart(SidebarPreferences, { configReadAccess: "denied" });
    expect(element.querySelector(`[id="${OBSERVER}"]`)).toBeNull();
  });
});

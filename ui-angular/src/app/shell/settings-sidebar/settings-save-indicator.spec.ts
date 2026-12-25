import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush, installDialogs, waitForSettled } from "../../pages/agents/state/testing/page-root";
import { SettingsSaveIndicator } from "./settings-save-indicator";
import { saveState } from "./testing/save-state";

const confirm = vi.fn(async (_options: object) => true);
let fixture: ComponentFixture<SettingsSaveIndicator>;
let indicator: HTMLElement;

type State = ReturnType<typeof saveState>;

/** Shows another state. Returns its commands. */
function update(...overrides: Parameters<typeof saveState>): State["run"] {
  const state = saveState(...overrides);
  fixture.componentRef.setInput("state", state);
  flush();
  return state.run;
}

const part = (name: string) =>
  indicator.querySelector<HTMLElement>(`.settings-save-indicator__${name}`);
const text = () => indicator.textContent?.trim();
const alert = () => indicator.querySelector('[role="alert"]');
const button = (label: string) =>
  [...indicator.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );

function mount(): void {
  fixture = TestBed.createComponent(SettingsSaveIndicator);
  fixture.componentRef.setInput("state", saveState());
  flush();
  const element: unknown = fixture.nativeElement;
  if (!(element instanceof HTMLElement)) {
    throw new Error("The indicator has no element.");
  }
  indicator = element;
}

beforeEach(() => {
  confirm.mockReset().mockResolvedValue(true);
  installDialogs({ confirm });
  mount();
});
afterEach(() => TestBed.resetTestingModule());

describe("settings save indicator", () => {
  it("only offers read-only reload and confirmed discard for a field-reported unknown outcome", () => {
    const run = update({ status: "unconfirmed" });
    expect(part("title")).toBeNull();
    expect(part("reason")).toBeNull();
    expect(button("Retry")).toBeUndefined();
    expect(button("Discard changes")).toBeDefined();
    button("Reload")?.click();
    expect(run.refresh).toHaveBeenCalledOnce();
    expect(run.retry).not.toHaveBeenCalled();
    expect(run.reload).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("stays empty while idle and reports an autosave through a brief Saved", () => {
    expect(text()).toBe("");
    expect(indicator.querySelector('[role="status"]')).toBeNull();
    update({ pending: true });
    expect(text()).toBe("Saving…");
    update({ status: "saving" });
    expect(text()).toBe("Saving…");
    update({ status: "saved", savedNotice: true });
    expect(text()).toBe("Saved");
    update({ status: "saved" });
    expect(text()).toBe("");
    expect(indicator.querySelector('[role="status"]')).toBeNull();
  });

  it("lets Saved finish before offering Apply and reports its in-flight state", () => {
    update({ status: "saving", needsApply: true });
    expect(button("Apply changes")).toBeUndefined();
    update({ status: "saved", savedNotice: true, needsApply: true });
    expect(button("Apply changes")).toBeUndefined();
    const run = update({ needsApply: true });
    expect(button("Apply changes")?.disabled).toBe(false);
    button("Apply changes")?.click();
    expect(run.apply).toHaveBeenCalledOnce();
    update({ needsApply: true, applying: true });
    expect(text()).toBe("Applying…");
    expect(part("spinner")).not.toBeNull();
    expect(button("Apply changes")).toBeUndefined();
  });

  it.each([true, false])("discards a failure only when confirmed: %s", async (confirmed) => {
    confirm.mockResolvedValueOnce(confirmed);
    const run = update({
      status: "error",
      lastError: "permission denied",
      pending: true,
      savedNotice: true,
    });
    expect(part("title")?.textContent).toBe("Settings save needs attention");
    expect(text()).not.toContain("Saving");
    expect(part("reason")?.textContent).toBe("permission denied");
    button("Discard changes")?.click();
    await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(run.reload).toHaveBeenCalledTimes(confirmed ? 1 : 0);
    expect(part("title")?.textContent).toBe("Settings save needs attention");
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Discard unsaved changes?", danger: true }),
    );
    expect(run.retry).not.toHaveBeenCalled();
  });

  it("offers only Discard when the Gateway could not restore the settings", () => {
    const lastError = "Settings could not be restored. Your draft is kept.";
    update({ status: "recovery", lastError });
    expect(part("title")?.textContent).toBe("Settings save needs attention");
    expect(part("reason")?.textContent).toBe(lastError);
    expect(button("Retry")).toBeUndefined();
    expect(button("Discard changes")).toBeDefined();
  });

  it.each([
    ["conflict", "Reload", "reload"],
    ["paused", "Save", "save"],
  ] as const)("offers %s recovery through %s, not Retry", async (status, label, command) => {
    const run = update({ status });
    if (status === "conflict") {
      expect(text()).toContain("Settings changed elsewhere");
      expect(button("Retry")).toBeUndefined();
    }
    button(label)?.click();
    await waitForSettled(() => expect(run[command]).toHaveBeenCalledOnce());
    expect(confirm).toHaveBeenCalledTimes(status === "conflict" ? 1 : 0);
    expect(run.retry).not.toHaveBeenCalled();
  });

  it.each([
    [
      "error",
      "The last configuration change could not be confirmed.",
      "Settings save needs attention",
    ],
    ["rejected", "logging.level: Invalid option", "Couldn’t apply settings. Review your changes."],
    ["deferred", "permission denied", "Saved; waiting to apply"],
  ] as const)(
    "explains %s and keeps its card while the owner synchronously admits a retry",
    async (status, lastError, title) => {
      const held = Promise.withResolvers<boolean>();
      const retry = vi.fn(() => {
        fixture.componentRef.setInput(
          "state",
          saveState({ status: "saving", saving: true, run: { retry } }),
        );
        return held.promise;
      });
      update({ status, lastError, run: { retry } });
      expect(part("title")?.textContent).toBe(title);
      expect(part("reason")?.textContent).toBe(lastError);
      expect(indicator.querySelector("[aria-expanded]")).toBeNull();
      const before = button("Retry");
      before?.click();
      expect(retry).toHaveBeenCalledOnce();
      await waitForSettled(() => expect(part("title")?.textContent).toBe("Saving…"));
      expect(part("reason")?.textContent).toBe(lastError);
      // The focus is on it.
      expect(button("Retry")).toBe(before);
      expect(before?.getAttribute("aria-disabled")).toBe("true");
      expect(before?.tabIndex).toBe(-1);
      before?.click();
      expect(retry).toHaveBeenCalledOnce();
      expect(button("Discard changes")?.disabled).toBe(status === "deferred" ? undefined : true);
      expect(indicator.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("true");

      held.reject(new Error("Synthetic retry transport failed"));
      await waitForSettled(() =>
        expect(alert()?.textContent).toContain("Synthetic retry transport failed"),
      );
      const again = vi.fn(async () => {
        if (again.mock.calls.length > 1) {
          fixture.componentRef.setInput("state", saveState({ status: "saved", savedNotice: true }));
        }
        return again.mock.calls.length > 1;
      });
      update({ status, run: { retry: again } });
      button("Retry")?.click();
      await waitForSettled(() => expect(again).toHaveBeenCalledOnce());
      await waitForSettled(() => expect(alert()).toBeNull());
      await waitForSettled(() => expect(button("Retry")?.getAttribute("aria-disabled")).toBeNull());
      button("Retry")?.click();
      await waitForSettled(() => expect(text()).toBe("Saved"));
    },
  );

  it("retires a held retry without carrying its failure into the next workspace", async () => {
    const held = Promise.withResolvers<boolean>();
    const lifetime = Promise.withResolvers<void>();
    update({
      status: "error",
      lastError: "old failure",
      presentationRetired: () => lifetime.promise,
      run: { retry: () => held.promise },
    });
    button("Retry")?.click();
    await waitForSettled(() => expect(button("Retry")?.getAttribute("aria-disabled")).toBe("true"));
    lifetime.resolve();
    update({ status: "paused" });
    await waitForSettled(() => expect(button("Save")?.disabled).toBe(false));
    expect(part("reason")).toBeNull();
    held.reject(new Error("retired failure"));
    await Promise.resolve();
    flush();
    expect(alert()).toBeNull();
    expect(button("Save")?.disabled).toBe(false);
  });

  it("retires the previous failure during a manual save and shows the same error again", () => {
    const lastError = "permission denied";
    update({ status: "error", lastError });
    expect(text()).toContain("Settings save needs attention");
    update({ status: "error", saving: true });
    expect(text()).toBe("Saving…");
    update({ status: "error", lastError });
    expect(text()).toContain("Settings save needs attention");
    expect(part("reason")?.textContent).toBe(lastError);
  });

  it("presents an admitted Save without inventing an accepted owner result", async () => {
    const held = Promise.withResolvers<boolean>();
    const run = update({ status: "paused", run: { save: vi.fn(() => held.promise) } });
    button("Save")?.click();
    await waitForSettled(() => expect(text()).toBe("Saving…"));
    expect(run.save).toHaveBeenCalledOnce();
    held.resolve(false);
    await waitForSettled(() => expect(button("Save")?.disabled).toBe(false));
    expect(text()).toContain("Autosave paused after reconnect");
    expect(text()).not.toContain("Saved");
  });
});

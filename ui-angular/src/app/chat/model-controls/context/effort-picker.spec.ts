import { runInInjectionContext, signal } from "@angular/core";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { resolveDaybreakAccessProgram } from "@ui/lib/chat/daybreak-access-program.ts";
import { resolveChatFastModeSelectState } from "@ui/lib/chat/model-select-state.ts";
import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import { describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import {
  createEffortPanel,
  resolveEffortPicker,
  resolveSpeedOptions,
  type EffortPickerOptions,
} from "./effort-picker";

const sessionKey = "effort-session";

function thinking(levels: readonly string[], session: Record<string, unknown> = {}) {
  return resolveChatThinkingSelectState({
    catalog: [],
    sessionKey,
    sessionsResult: null,
    session: {
      thinkingDefault: "high",
      thinkingLevels: levels.map((id) => ({ id, label: id })),
      ...session,
    },
  });
}

const speed = (active: boolean): EffortPickerOptions["fastMode"] => ({
  active,
  currentOverride: active ? "on" : "off",
  persistedOverride: active ? "on" : "off",
  disabled: false,
  label: active ? "On" : "Off",
  nextValue: active ? "off" : "on",
  supported: true,
});

function pickerOptions(patch: Partial<EffortPickerOptions> = {}): EffortPickerOptions {
  return {
    disabled: false,
    thinkingDisabled: false,
    sessionKey,
    thinking: thinking(["low", "high", "xhigh"]),
    fastMode: speed(false),
    onFastModeSelect: vi.fn(async () => undefined),
    onThinkingSelect: vi.fn(async () => undefined),
    ...patch,
  };
}

function mountPanel(patch: Partial<EffortPickerOptions> = {}) {
  const options = signal(pickerOptions(patch));
  const panel = runInInjectionContext(createPageInjector(), () => createEffortPanel(options));
  const press = (key: string, rightToLeft = false) => {
    const event = new KeyboardEvent("keydown", { key, cancelable: true });
    panel.keydown(event, rightToLeft);
    return event.defaultPrevented;
  };
  return {
    options,
    panel,
    press,
    update: (next: Partial<EffortPickerOptions>) =>
      options.update((current) => ({ ...current, ...next })),
  };
}

describe("effort picker", () => {
  it("keeps Ultrafast selectable while showing and clearing a provider downgrade", () => {
    const model: ModelCatalogEntry = {
      id: "model",
      name: "Model",
      provider: "openai",
      available: true,
      supportsFastMode: true,
      supportsServiceTierRecovery: true,
      serviceTiers: ["priority", "ultrafast"],
    };
    const onFastModeSelect = vi.fn(async () => undefined);
    const options = (
      fastMode: true | "ultrafast",
      serviceTierObservations?: ModelCatalogEntry["serviceTierObservations"],
    ) =>
      pickerOptions({
        thinking: resolveChatThinkingSelectState({ catalog: [], sessionKey, sessionsResult: null }),
        fastMode: resolveChatFastModeSelectState({
          catalog: [{ ...model, serviceTierObservations }],
          connected: true,
          currentModelOverride: "openai/model",
          fastModeTarget: { model: "model", modelProvider: "openai", fastMode },
          gatewayAvailable: true,
          loading: false,
          sessionsResult: null,
        }),
        onFastModeSelect,
      });
    const { options: current, panel } = mountPanel();
    const show = (...args: Parameters<typeof options>) => {
      current.set(options(...args));
      return panel.view().speeds.find((entry) => entry.value === "ultrafast");
    };
    const summary = () => resolveEffortPicker(current());
    const observation = { requestedTier: "ultrafast", responseTier: "priority" };

    expect(show("ultrafast", [observation])).toMatchObject({ disabled: false, selected: true });
    const downgrade = "Speed: Ultrafast · A recent request used priority instead of Ultrafast.";
    expect(summary()).toMatchObject({ title: downgrade, label: downgrade, gauge: null });

    expect(show("ultrafast", [{ requestedTier: "ultrafast" }])).toMatchObject({
      disabled: false,
      selected: true,
    });
    const unconfirmed = "Speed: Ultrafast · A recent request didn’t confirm Ultrafast speed.";
    expect(summary()).toMatchObject({ title: unconfirmed, label: unconfirmed });

    show(true, [observation]);
    panel.selectSpeed("ultrafast");
    expect(onFastModeSelect).toHaveBeenCalledWith("ultrafast", sessionKey);
    expect(summary()?.title).toBe("Speed: Fast");

    const independent = [
      { requestedTier: "priority", responseTier: "default" },
      { requestedTier: "ultrafast", responseTier: "fast" },
    ];
    show(true, independent);
    expect(summary()?.title).toContain("A recent request used default instead of Fast.");
    show("ultrafast", independent);
    expect(summary()?.title).toContain("A recent request used fast instead of Ultrafast.");
    expect(show("ultrafast")?.selected).toBe(true);
    expect(summary()?.title).toBe("Speed: Ultrafast");
  });

  it("keeps an uncommitted preview when other values refresh", () => {
    const { options, panel, update } = mountPanel();
    panel.preview(2);
    expect(panel.view().effort).toMatchObject({ valueText: "Extra high", previewing: true });
    update({ fastMode: speed(true) });
    expect(panel.view().effort).toMatchObject({ index: 2, position: 2, valueText: "Extra high" });
    expect(options().onThinkingSelect).not.toHaveBeenCalled();
    panel.commit(2);
    expect(options().onThinkingSelect).toHaveBeenCalledExactlyOnceWith("xhigh", sessionKey);
    // The thumb waits for the session where it was let go.
    expect(panel.view().effort).toMatchObject({ index: 1, position: 2, previewing: false });
    update({ thinking: thinking(["low", "high", "xhigh"], { thinkingLevel: "xhigh" }) });
    expect(panel.view().effort).toMatchObject({ index: 2, position: 2, inherited: false });
  });

  it("drops a preview with its session, and when the pointer is cancelled", () => {
    const { options, panel, update } = mountPanel();
    panel.preview(0);
    panel.cancelPreview();
    expect(panel.view().effort).toMatchObject({ index: 1, previewing: false });
    panel.preview(0);
    update({ sessionKey: "another" });
    expect(panel.view().effort).toMatchObject({ index: 1, previewing: false });
    expect(options().onThinkingSelect).not.toHaveBeenCalled();
  });

  it("moves by a level with the keys, mirrored for right-to-left", () => {
    const { options, panel, press, update } = mountPanel();
    const saved = vi.mocked(options().onThinkingSelect);
    expect(press("ArrowRight")).toBe(true);
    expect(saved).toHaveBeenLastCalledWith("xhigh", sessionKey);
    panel.cancelPreview();
    press("ArrowRight", true);
    expect(saved).toHaveBeenLastCalledWith("low", sessionKey);
    panel.cancelPreview();
    press("End");
    expect(saved).toHaveBeenLastCalledWith("xhigh", sessionKey);
    expect(press("a")).toBe(false);
    update({ thinkingDisabled: true });
    expect(press("Home")).toBe(false);
    panel.commit(0);
    expect(saved).toHaveBeenCalledTimes(3);
  });

  it("does not save the level that is already set", () => {
    const { options, panel } = mountPanel({
      thinking: thinking(["low", "high"], { thinkingLevel: "low" }),
    });
    panel.commit(0);
    expect(options().onThinkingSelect).not.toHaveBeenCalled();
  });

  it("saves the only level just once it is not in use", () => {
    const { options, panel, update } = mountPanel({
      thinking: thinking(["high"], { thinkingDefault: "high" }),
    });
    const saved = vi.mocked(options().onThinkingSelect);
    expect(panel.view().effort).toMatchObject({ inherited: true, unanchored: false });
    panel.commit(0);
    expect(saved).not.toHaveBeenCalled();
    update({ thinking: thinking(["high"], { thinkingLevel: "low" }) });
    expect(panel.view().effort).toMatchObject({ unanchored: true });
    panel.commit(0);
    expect(saved).toHaveBeenCalledExactlyOnceWith("high", sessionKey);
  });

  it("describes the gauge, the default and the block reason", () => {
    const view = resolveEffortPicker(pickerOptions({ disabledReason: "Offline", disabled: true }));
    expect(view).toMatchObject({
      gauge: { fraction: 0.5, angle: 0, off: false },
      text: "High",
      title: "Offline",
      disabled: true,
    });
    expect(view?.label).toContain("Default");
    const none = pickerOptions({
      thinking: thinking([]),
      fastMode: { ...speed(false), supported: false },
    });
    expect(resolveSpeedOptions(none.fastMode)).toEqual([]);
    expect(resolveEffortPicker({ ...none, reserved: true })?.reserved).toBe(true);
  });

  it("saves the access program once and blocks what the Gateway requires", async () => {
    const saving = Promise.withResolvers<void>();
    const onSelect = vi.fn(() => saving.promise);
    const { options, panel, update } = mountPanel({
      accessProgram: {
        daybreak: resolveDaybreakAccessProgram(["standard", "daybreak_blue"], "standard"),
        disabled: false,
        sessionKey,
        onSelect,
      },
    });
    expect(panel.view().access).toMatchObject({ checked: false, disabled: false });
    expect(panel.toggleAccess(true)).toBe(true);
    expect(panel.toggleAccess(true)).toBe(false);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("daybreak_blue", sessionKey);
    expect(panel.view().access).toMatchObject({ saving: true, disabled: true });
    saving.reject(new Error("refused"));
    await vi.waitFor(() => expect(panel.view().access?.saving).toBe(false));

    const program = options().accessProgram;
    if (!program) {
      throw new Error("expected an access program");
    }
    update({
      accessProgram: {
        ...program,
        daybreak: resolveDaybreakAccessProgram(["daybreak_blue"], "daybreak_blue"),
      },
    });
    expect(panel.view().access).toMatchObject({ checked: true, disabled: true });
    expect(panel.view().access?.requiredHint).toBeTruthy();
    expect(panel.toggleAccess(false)).toBe(false);
  });
});

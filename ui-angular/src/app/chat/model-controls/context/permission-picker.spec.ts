import { runInInjectionContext, signal } from "@angular/core";
import { describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { permissionModeLabel, type PermissionControl } from "../../../pages/chat/session-features";
import { createPermissionPicker, resolvePermissionPicker } from "./permission-picker";

function permission(patch: Partial<PermissionControl> = {}): PermissionControl {
  const control = {
    mode: undefined,
    defaultMode: undefined,
    canSelectFull: false,
    participant: false,
    disabled: false,
    disabledReason: undefined,
    pending: false,
    appliesNextTurn: false,
    select: vi.fn(async () => {}),
    ...patch,
  };
  return { label: permissionModeLabel(control.mode, control.defaultMode), ...control };
}

function mountPicker(patch: Partial<PermissionControl> = {}) {
  const control = signal(permission(patch));
  const open = signal(true);
  const picker = runInInjectionContext(createPageInjector(), () =>
    createPermissionPicker({ control, open, close: () => open.set(false) }),
  );
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
    return { handled: picker.keydown(event), prevented: event.defaultPrevented };
  };
  const update = (next: Partial<PermissionControl>) =>
    control.update((current) => ({ ...current, ...next }));
  return { control, open, picker, press, update };
}

const option = (control: PermissionControl, id: string) =>
  resolvePermissionPicker(control).options.find((entry) => entry.id === id);

describe("permission picker", () => {
  it("keeps the locked mode unavailable and selects with the digits", async () => {
    const { control, open, press } = mountPicker({ mode: "guarded" });
    expect(option(control(), "full")).toMatchObject({ locked: true, disabled: true });
    expect(option(control(), "full")?.label).toContain("Full access. ");

    expect(press("5")).toEqual({ handled: false, prevented: false });
    expect(control().select).not.toHaveBeenCalled();
    expect(open()).toBe(true);

    expect(press("4", { isComposing: true }).handled).toBe(false);
    expect(press("q").handled).toBe(false);
    expect(press("4")).toEqual({ handled: true, prevented: true });
    expect(control().select).toHaveBeenCalledExactlyOnceWith("workspace");
    await vi.waitFor(() => expect(open()).toBe(false));
    expect(press("4").handled).toBe(false);
  });

  it("links to the documentation in a new tab", () => {
    expect(resolvePermissionPicker(permission()).learnMore).toMatchObject({
      href: "https://docs.openclaw.ai/gateway/permission-modes",
      target: "_blank",
    });
  });

  it.each(["saved", "failed"])("keeps the menu open until the choice is %s", async (outcome) => {
    const completion = Promise.withResolvers<void>();
    const { control, open, picker, press, update } = mountPicker({
      defaultMode: "guarded",
      canSelectFull: true,
    });
    const select = vi.fn<PermissionControl["select"]>((mode) => {
      update({ mode: mode ?? undefined, pending: true });
      return completion.promise;
    });
    update({ select });
    expect(picker.view().trigger).toMatchObject({
      text: "Ask me",
      label: "Permissions: Default (Ask me)",
      busy: false,
      inherited: true,
    });
    expect(option(control(), "default")).toMatchObject({
      label: "Agent default (Ask me)",
      selected: true,
    });

    press("4");
    expect(picker.view().trigger).toMatchObject({
      text: "Auto-review",
      busy: true,
      disabled: false,
    });
    expect(option(control(), "workspace")).toMatchObject({ selected: true, pending: true });
    expect(picker.view().options.every((entry) => entry.disabled)).toBe(true);
    press("3");
    picker.select("guarded");
    expect(select).toHaveBeenCalledExactlyOnceWith("workspace");
    expect(open()).toBe(true);

    if (outcome === "saved") {
      update({ mode: "workspace", pending: false });
      completion.resolve();
    } else {
      update({ mode: undefined, pending: false });
      completion.reject(new Error("Owner-reported failure"));
    }
    await vi.waitFor(() => expect(open()).toBe(false));
    expect(picker.view().trigger.text).toBe(outcome === "saved" ? "Auto-review" : "Ask me");
  });

  it("only closes for the mode that is already set", () => {
    const { control, open, picker } = mountPicker({ mode: "guarded" });
    picker.select("guarded");
    expect(open()).toBe(false);
    expect(control().select).not.toHaveBeenCalled();
  });

  it("marks the default of the agent and explains each mode", () => {
    const control = permission({
      mode: "workspace",
      defaultMode: "guarded",
      canSelectFull: true,
    });
    expect(option(control, "default")).toMatchObject({
      title: "Agent default",
      description: "Uses this agent’s settings.",
      selected: false,
    });
    expect(option(control, "guarded")?.badge).toBe("Default");
    expect(option(control, "workspace")?.selected).toBe(true);
    expect(option(control, "full")).toMatchObject({ disabled: false, locked: false, full: true });
  });

  it("shows why the control is blocked", () => {
    const { control, picker } = mountPicker({ disabled: true, disabledReason: "Offline" });
    expect(picker.view().trigger).toMatchObject({ disabled: true, title: "Offline" });
    picker.select("read-only");
    expect(control().select).not.toHaveBeenCalled();
  });

  it.each(["guarded", "read-only"] as const)(
    "offers participants only tighter modes from %s",
    (mode) => {
      const { control, picker } = mountPicker({ mode, participant: true, canSelectFull: true });
      expect(picker.view().options.map((entry) => entry.id)).toEqual(
        mode === "guarded" ? ["read-only", "guarded"] : ["read-only"],
      );
      picker.select("full");
      picker.select("default");
      expect(control().select).not.toHaveBeenCalled();
    },
  );

  it("shows the next-turn note only while the active run keeps its mode", () => {
    const { picker, update } = mountPicker({ mode: "guarded", appliesNextTurn: true });
    expect(picker.view().note).toBe("Applies from the next turn.");
    update({ appliesNextTurn: false });
    expect(picker.view().note).toBeUndefined();
  });
});

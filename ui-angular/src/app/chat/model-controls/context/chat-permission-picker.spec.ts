import { describe, expect, it, vi } from "vitest";
import { permissionModeLabel, type PermissionControl } from "../../../pages/chat/session-features";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ChatPermissionPicker } from "./chat-permission-picker";

prepareJsdomForPopovers();

const TRIGGER = "[data-chat-permission-select]";
const option = (id: string) => `[data-chat-permission-option="${id}"]`;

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

async function mountPicker(patch: Partial<PermissionControl> = {}) {
  let control = permission(patch);
  const view = await mountView(ChatPermissionPicker, { control });
  return {
    ...view,
    control: () => control,
    async change(next: Partial<PermissionControl>) {
      control = { ...control, ...next };
      await view.update({ control });
    },
    isOpen: () => view.get(TRIGGER).getAttribute("aria-expanded") === "true",
  };
}

describe("permission picker view", () => {
  it.each([false, true])("leaves Tab and other keys to the browser (open: %s)", async (open) => {
    const view = await mountPicker({ mode: "guarded" });
    view.get(TRIGGER).focus();
    if (open) {
      await view.click(TRIGGER);
    }
    for (const key of ["Tab", "a"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      view.get(TRIGGER).dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
  });

  it("keeps the focus on the button, and chooses with a digit", async () => {
    const view = await mountPicker({ mode: "guarded" });
    view.get(TRIGGER).focus();
    await view.click(TRIGGER);
    expect(document.activeElement).toBe(view.get(TRIGGER));
    expect(view.get(option("full")).getAttribute("title")).toBeTruthy();
    expect(view.get(option("full")).matches(":disabled, [aria-disabled='true']")).toBe(true);
    await view.press("5");
    expect(view.control().select).not.toHaveBeenCalled();
    expect(view.isOpen()).toBe(true);
    await view.press("4");
    expect(view.control().select).toHaveBeenCalledExactlyOnceWith("workspace");
    expect(view.isOpen()).toBe(false);
  });

  it("chooses once with the arrow keys and Enter, or a digit, inside the menu", async () => {
    const view = await mountPicker({ mode: "guarded", canSelectFull: true });
    view.get(TRIGGER).focus();
    await view.press("ArrowDown");
    expect(view.isOpen()).toBe(true);
    const items = [view.get('a[href*="permission-modes"]'), ...view.all('[role="menuitemradio"]')];
    expect(items).toContain(document.activeElement);
    expect(view.get('a[href*="permission-modes"]').getAttribute("target")).toBe("_blank");
    await view.press("4");
    expect(view.control().select).toHaveBeenCalledExactlyOnceWith("workspace");
  });

  it.each(["saved", "failed"])("stays open and busy until the choice is %s", async (outcome) => {
    const completion = Promise.withResolvers<void>();
    const view = await mountPicker({ mode: "guarded" });
    const select = vi.fn<PermissionControl["select"]>(() => completion.promise);
    await view.change({ select });
    await view.click(TRIGGER);
    await view.click(option("workspace"));
    await view.change({ mode: "workspace", pending: true });
    expect(view.isOpen()).toBe(true);
    expect(view.get(TRIGGER).getAttribute("aria-busy")).toBe("true");
    expect(view.find(`${option("workspace")} app-spinner`)).not.toBeNull();
    if (outcome === "saved") {
      completion.resolve();
      await view.change({ pending: false });
    } else {
      completion.reject(new Error("no"));
      await view.change({ mode: "guarded", pending: false });
    }
    await view.settle();
    expect(view.isOpen()).toBe(false);
    expect(view.find("app-spinner")).toBeNull();
  });

  it("says when the choice counts from the next turn on", async () => {
    const view = await mountPicker({ mode: "guarded", appliesNextTurn: true });
    await view.click(TRIGGER);
    expect(view.text("[data-chat-permission-next-turn]")).not.toBe("");
  });

  it("explains why it cannot be changed", async () => {
    const view = await mountPicker({ disabled: true, disabledReason: "Read only" });
    const trigger = view.get<HTMLButtonElement>(TRIGGER);
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("aria-description")).toBe("Read only");
  });
});

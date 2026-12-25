import {
  nativeGatewaysCapability,
  type NativeGateway,
  type NativeGatewaysSnapshot,
} from "@ui/app/native-gateways.runtime.ts";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  IDENTITY_MENU as MENU,
  identityRow as item,
  openIdentity,
} from "./testing/identity-fixture";

const LOCAL: NativeGateway = {
  id: "local",
  name: "Local Gateway",
  kind: "local",
  isPrimary: true,
  canPromote: false,
  health: "ok",
};
const REMOTE: NativeGateway = {
  id: "profile:team",
  name: "Remote Gateway",
  kind: "remote",
  isPrimary: false,
  canPromote: true,
  health: "error",
};

describe("the Gateways of the app around the page", () => {
  const postMessage = vi.fn();
  beforeEach(() => postMessage.mockClear());
  afterAll(() => {
    Reflect.deleteProperty(window, "__OPENCLAW_NATIVE_GATEWAYS__");
    Reflect.deleteProperty(window, "webkit");
    document.documentElement.classList.remove("openclaw-native-macos");
  });

  /** The capability of ui/src is made once, so these tests have a file of their own. */
  function publish(snapshot: NativeGatewaysSnapshot | null) {
    Object.assign(window, {
      __OPENCLAW_NATIVE_GATEWAYS__: snapshot,
      webkit: { messageHandlers: { openclawGateways: { postMessage } } },
    });
    window.dispatchEvent(new CustomEvent("openclaw:native-gateways-changed", { detail: snapshot }));
  }

  it("lists them and switches, opens windows, sets the first one and opens settings", async () => {
    document.documentElement.classList.add("openclaw-native-macos");
    const unknown = { ...REMOTE, id: "unknown", name: "Unprobed", health: "unknown" as const };
    publish({ gateways: [LOCAL, REMOTE, unknown], currentId: REMOTE.id });
    expect(nativeGatewaysCapability()?.snapshot?.gateways).toHaveLength(3);
    const { get, find, click, settle, open, menus } = await openIdentity();
    const health = (value: string) =>
      get(`${item(value)} .sidebar-gateway-health`).getAttribute("aria-label");
    expect(health("command:gateways")).toBe("Unreachable");
    expect(find(item("command:apps"))).toBeNull();
    await click(item("command:gateways"));
    expect(["gateway:local", "gateway:profile%3Ateam", "gateway:unknown"].map(health)).toEqual([
      "Connected",
      "Unreachable",
      "Unknown status",
    ]);
    expect(get('[data-value="gateway:local"] .sidebar-gateway-primary').textContent).toBe(
      "primary",
    );
    expect(get('[data-value="gateway:profile%3Ateam"]').getAttribute("aria-checked")).toBe("true");
    await click('[data-value="gateway:profile%3Ateam"]');
    expect(postMessage).not.toHaveBeenCalled();
    expect(find(MENU)).toBeNull();

    for (const [value, message, init, type] of [
      ["gateway:local", { type: "select", id: "local" }],
      ["gateway:profile%3Ateam", { type: "open-window", id: REMOTE.id }, { metaKey: true }],
      ["gateway:local", { type: "open-window", id: "local" }, { ctrlKey: true }, "contextmenu"],
      ["command:gateway-set-primary", { type: "set-primary", id: REMOTE.id }],
      ["command:gateway-settings", { type: "open-settings" }],
    ] as const) {
      await open();
      await click(item("command:gateways"));
      get(`[data-value="${value}"]`).dispatchEvent(
        new MouseEvent(type ?? "click", { bubbles: true, cancelable: true, ...init }),
      );
      await settle();
      expect(postMessage).toHaveBeenLastCalledWith(message);
      expect(menus.identityMenuPosition).toBeNull();
    }
    expect(postMessage).toHaveBeenCalledTimes(5);
  });

  it("keeps the open list in place while other rows change", async () => {
    publish({ gateways: [LOCAL, REMOTE], currentId: REMOTE.id });
    const { get, click, inputs, settle, find } = await openIdentity();
    await click(item("command:gateways"));
    const switcher = get(item("command:gateways"));
    expect(switcher.getAttribute("aria-expanded")).toBe("true");
    inputs.update((value) => ({ ...value, connectionStatus: "offline" }));
    await settle();
    expect(find(item("command:retry-connect"))).not.toBeNull();
    expect(get(item("command:gateways"))).toBe(switcher);
    expect(switcher.getAttribute("aria-expanded")).toBe("true");
  });

  it.each([
    ["an empty list", []],
    ["an unknown current one", [LOCAL, REMOTE]],
  ])("keeps the settings with %s", async (_state, gateways) => {
    publish({ gateways, currentId: "missing" });
    const { get, all, click, find } = await openIdentity();
    const switcher = get(item("command:gateways"));
    expect(switcher.textContent).toContain("Gateway");
    expect(switcher.querySelector(".sidebar-gateway-health")).toBeNull();
    await click(switcher);
    expect(all('[data-value^="gateway:"]')).toHaveLength(gateways.length);
    expect(find('[data-value^="gateway:"][aria-checked="true"]')).toBeNull();
    expect(find('[data-value="command:gateway-set-primary"]')).toBeNull();
    await click('[data-value="command:gateway-settings"]');
    expect(postMessage).toHaveBeenLastCalledWith({ type: "open-settings" });
  });
});

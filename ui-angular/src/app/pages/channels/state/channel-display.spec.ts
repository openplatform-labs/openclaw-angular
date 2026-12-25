import { describe, expect, it } from "vitest";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import {
  resolveChannelDetailLabel,
  resolveChannelDisplayState,
  resolveChannelHealth,
  resolveChannelLabel,
  resolveChannelOrder,
} from "./channel-display";
import type { ChannelsProps } from "./channel-props";

function source(snapshot: Partial<ChannelsStatusSnapshot> | null, plugins: object[] = []) {
  // SAFETY: the functions only read the channel snapshot and the plugin catalog.
  return {
    channels: {
      channelsSnapshot: snapshot && { channels: {}, channelAccounts: {}, ...snapshot },
    },
    presentation: { pluginCatalog: { plugins } },
  } as unknown as ChannelsProps;
}
const account = (values: object) =>
  ({
    accountId: "default",
    ...values,
  }) as ChannelsStatusSnapshot["channelAccounts"][string][number];

describe("resolveChannelOrder", () => {
  it("puts the order of the gateway before the recommended channels, without repeats", () => {
    // SAFETY: only the ids are read.
    const snapshot = {
      channelMeta: [{ id: "matrix" }, { id: "slack" }],
    } as unknown as ChannelsStatusSnapshot;
    const order = resolveChannelOrder(snapshot);
    expect(order.slice(0, 3)).toEqual(["matrix", "slack", "whatsapp"]);
    expect(order.filter((id) => id === "slack")).toHaveLength(1);
    expect(resolveChannelOrder(null)[0]).toBe("whatsapp");
  });
});

describe("channel labels", () => {
  it("prefers the plugin name and hides a detail that repeats it", () => {
    const snapshot = {
      channelLabels: { tea: "Tea channel" },
      channelDetailLabels: { tea: "Tea" },
    };
    expect(resolveChannelLabel(source(snapshot), "tea")).toBe("Tea channel");
    expect(resolveChannelDetailLabel(source(snapshot), "tea")).toBe("Tea");
    const named = source(snapshot, [{ id: "tea", name: "Tea" }]);
    expect(resolveChannelLabel(named, "tea")).toBe("Tea");
    expect(resolveChannelDetailLabel(named, "tea")).toBeNull();
  });

  it("does not read inherited names as labels", () => {
    expect(resolveChannelLabel(source({ channelLabels: {} }), "constructor")).toBe("constructor");
    expect(resolveChannelDisplayState("constructor", source({})).status).toBeUndefined();
  });
});

describe("resolveChannelHealth", () => {
  it.each([
    ["unknown without a snapshot", null, null],
    ["not configured", {}, "notConfigured"],
    ["running", { channels: { tea: { configured: true, running: true } } }, "running"],
    ["configured", { channels: { tea: { configured: true, running: false } } }, "configured"],
    [
      "needing attention for a failed account, even while running",
      {
        channels: { tea: { configured: true, running: true } },
        channelAccounts: { tea: [account({ lastError: "token expired" })] },
      },
      "attention",
    ],
    [
      "needing attention for a failed probe",
      { channels: { tea: { configured: true, running: true, probe: { ok: false } } } },
      "attention",
    ],
  ])("is %s", (_name, snapshot, expected) => {
    expect(resolveChannelHealth("tea", source(snapshot))).toBe(expected);
  });

  it("uses the default account when the channel does not say whether it is configured", () => {
    const props = source({
      channels: { tea: {} },
      channelDefaultAccountId: { tea: "work" },
      channelAccounts: {
        tea: [account({ configured: false }), account({ accountId: "work", configured: true })],
      },
    });
    expect(resolveChannelDisplayState("tea", props).configured).toBe(true);
  });
});

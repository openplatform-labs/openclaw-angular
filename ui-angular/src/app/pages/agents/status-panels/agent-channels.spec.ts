import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { expect, it } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { eventually, openPanel, settle } from "../tools/testing/panel-fixture";
import { AgentChannels } from "./agent-channels";

prepareJsdomForCarbon();

const snapshot = (label = "Discord"): ChannelsStatusSnapshot => ({
  ts: 1,
  channelOrder: ["discord"],
  channelLabels: { discord: label },
  channels: {},
  channelAccounts: { discord: [{ accountId: "demo", connected: true, configured: true }] },
  channelDefaultAccountId: { discord: "demo" },
});
const empty: ChannelsStatusSnapshot = {
  ...snapshot(),
  channelOrder: [],
  channelLabels: {},
  channelAccounts: {},
  channelDefaultAccountId: {},
};

async function openChannels(
  options: Omit<Partial<Parameters<typeof openPanel>[1]>, "handlers"> = {},
) {
  const reads: ReturnType<typeof createDeferred<ChannelsStatusSnapshot>>[] = [];
  const view = await openPanel(AgentChannels, {
    panel: "channels",
    ...options,
    handlers: {
      "channels.status": () => {
        const read = createDeferred<ChannelsStatusSnapshot>();
        reads.push(read);
        return read.promise;
      },
    },
  });
  const refresh = () => view.button("Refresh");
  return {
    ...view,
    reads,
    refresh,
    /** Waits for the read that a click or the page started. */
    read: async (count: number) => {
      await eventually(() => expect(reads).toHaveLength(count));
      await eventually(() => expect(refresh().disabled).toBe(true));
      return reads[count - 1]!;
    },
    alert: () => view.query(".agent-channel-read-error")?.textContent ?? null,
    info: () => view.query('app-inline-alert[role="status"]')?.textContent ?? null,
  };
}

it("keeps the channels through a failure, a retry and the end of the connection", async () => {
  const view = await openChannels();
  (await view.read(1)).resolve(snapshot());
  await eventually(() => expect(view.refresh().disabled).toBe(false));
  const row = view.row("Discord");
  expect(view.text(row)).toContain("discord · 1 configured");
  expect(view.text(row)).toContain("1/1 connected");
  expect(row.querySelector("app-docs-link")).toBeNull();

  view.refresh().click();
  (await view.read(2)).reject(new Error("Synthetic channel status unavailable"));
  await eventually(() => expect(view.alert()).toBe("Synthetic channel status unavailable"));
  expect(view.refresh().disabled).toBe(false);
  view.refresh().click();
  const recovered = await view.read(3);
  expect(view.alert()).toBe("Synthetic channel status unavailable");
  expect(view.row("Discord")).toBe(row);
  recovered.resolve(snapshot("Discord recovered"));
  await eventually(() => expect(view.alert()).toBeNull());
  expect(view.row("Discord recovered")).toBe(row);

  view.refresh().click();
  const retired = await view.read(4);
  view.gateway.replaceClient();
  await eventually(() => expect(view.element.contains(row)).toBe(false));
  retired.reject(new Error("Retired channel failure"));
  await settle();
  expect(view.alert()).toBeNull();
});

it("says that there are no channels only after an answer", async () => {
  const view = await openChannels();
  const first = await view.read(1);
  expect(view.info()).toBe("Loading…");
  expect(view.text()).not.toContain("No channels yet.");
  first.reject(new Error("Synthetic channel status denied"));
  await eventually(() => expect(view.alert()).toBe("Synthetic channel status denied"));
  expect(view.info()).toBeNull();
  expect(view.text()).not.toContain("No channels yet.");
  view.refresh().click();
  (await view.read(2)).resolve(empty);
  await eventually(() => expect(view.text()).toContain("No channels yet."));
  const message = view.get("app-settings-empty");
  view.refresh().click();
  (await view.read(3)).reject(new Error("Synthetic channel status unavailable"));
  await eventually(() => expect(view.alert()).toBe("Synthetic channel status unavailable"));
  expect(view.get("app-settings-empty")).toBe(message);
});

it("links to the guide for a channel without an account, and to the files of the agent", async () => {
  const opened: string[] = [];
  const view = await openChannels({
    adjust: (page) => ({ ...page, onSelectPanel: (panel) => opened.push(panel) }),
  });
  (await view.read(1)).resolve({ ...snapshot(), channelAccounts: {} });
  await eventually(() => expect(view.text(view.row("Discord"))).toContain("No accounts yet"));
  expect(view.row("Discord").querySelector("cds-link")).toMatchObject({
    href: "https://docs.openclaw.ai/channels",
    target: "_blank",
  });
  view.get(".workspace-link").click();
  expect(opened).toEqual(["files"]);
});

it("shows the workspace as text to someone who may not open the files", async () => {
  const view = await openChannels({ methods: ["channels.status"] });
  expect(view.query(".workspace-link")).toBeNull();
  expect(view.all("dl code").length).toBeGreaterThan(2);
});

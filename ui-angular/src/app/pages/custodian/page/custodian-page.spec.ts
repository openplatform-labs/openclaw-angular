import type { SystemChangesListResult } from "@openclaw/gateway-protocol";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { channelSnapshotEntryIsActive, createChannelCapability } from "@ui/lib/channels/index.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForComposer } from "../../../chat/composer/shell/testing/composer-page";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { chatReply } from "../surface/testing/custodian-fixture";
import { createPageContext, mountPage } from "./testing/custodian-page";

prepareJsdomForCarbon();
prepareJsdomForComposer();

const NUDGE = ".custodian__nudge--channel-onboarding";
const HISTORY = "openclaw.changes.list";

function channelSnapshot(patch: Partial<ChannelsStatusSnapshot> = {}): ChannelsStatusSnapshot {
  return {
    ts: 1_700_000_000_000,
    channelOrder: ["telegram"],
    channelLabels: { telegram: "Telegram" },
    channels: { telegram: { configured: false, running: false, connected: false } },
    channelAccounts: { telegram: [] },
    channelDefaultAccountId: {},
    ...patch,
  };
}

const change = (id: string, summary: string) => ({
  id: `config-audit:${id}`,
  at: 1_700_000_000_000,
  kind: "config-write" as const,
  source: "config-rpc" as const,
  summary,
});

beforeEach(() => i18n.setLocale("en"));

/** Port of route.test.ts and custodian-page.receipts.test.ts. */
describe("page of the custodian", () => {
  it("frames the conversation, and in onboarding only its exit", async () => {
    const { context } = createPageContext(vi.fn(async () => chatReply()));
    const page = await mountPage(context, { onboarding: false });
    expect(page.text(page.find(".custodian__header p"))).toBe("System setup and care.");
    expect(page.find(".custodian__header button, .custodian__header cds-button")).toBeNull();

    await page.set({ onboarding: true });
    expect(page.find(".custodian__header--minimal")).not.toBeNull();
    expect(page.find(".custodian__identity")).toBeNull();
    expect(page.find("openclaw-sidebar-attention")).not.toBeNull();
    const exit = vi.spyOn(page.store, "exitSetup").mockResolvedValue(undefined);
    page.button("Exit setup").click();
    expect(exit).toHaveBeenCalledOnce();
  });

  it("reads a connected session again and follows a replacement store", async () => {
    let historyCalls = 0;
    const request = vi.fn(async (method: string) =>
      method === "openclaw.chat.history"
        ? { turns: [{ role: "assistant", text: `History receipt ${++historyCalls}`, at: 1 }] }
        : chatReply("Ready."),
    );
    const { context } = createPageContext(request, ["openclaw.chat", "openclaw.chat.history"]);
    const first = new CustodianSessionStore();
    first.connect(context, "caretaker");
    await waitForSettled(() => expect(first.canSend).toBe(true));
    const page = await mountPage(context, { store: first, onboarding: false });
    await waitForSettled(() => expect(page.text()).toContain("History receipt 2"));

    const replacement = new CustodianSessionStore();
    replacement.connect(context, "caretaker");
    await waitForSettled(() => expect(replacement.canSend).toBe(true));
    await page.set({ store: replacement });
    await waitForSettled(() => expect(page.text()).toContain("History receipt 4"));
    expect(page.text()).not.toContain("History receipt 2");

    first.setInput("Draft of the retired conversation");
    replacement.setInput("Current draft");
    await page.settle();
    expect(page.get<HTMLTextAreaElement>("textarea").value).toBe("Current draft");
    expect(historyCalls).toBe(4);
  });

  it("asks for the messaging apps in onboarding only, and not after it was removed", async () => {
    const harness = createPageContext(vi.fn(async () => chatReply("Ready.")));
    const { refresh } = harness.channels;
    const page = await mountPage(harness.context, { onboarding: false });
    expect(refresh).not.toHaveBeenCalled();
    await page.set({ onboarding: true });
    expect(refresh).toHaveBeenCalledOnce();

    harness.setChannelsError("Status unavailable");
    page.store.setInput("Keep this draft");
    await page.settle();
    expect(refresh).toHaveBeenCalledOnce();
    await page.click(".custodian__nudge-cta");
    expect(refresh).toHaveBeenCalledTimes(2);

    page.store.dismissChannelOnboardingNudge();
    harness.setChannelsError(null);
    await page.settle();
    expect(refresh).toHaveBeenCalledTimes(2);
    await page.set({ store: new CustodianSessionStore() });
    expect(refresh).toHaveBeenCalledTimes(3);

    page.destroy();
    harness.setChannelsError(null);
    harness.setGatewaySnapshot({ phase: "reconnecting" });
    harness.setGatewaySnapshot({ phase: "connected" });
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

/** Port of the tests of the messaging apps in custodian-page.test.ts. */
describe("messaging apps after the first model", () => {
  it("offers to connect one and stays dismissed", async () => {
    const { context, channels, setChannelsSnapshot, setChannelsConnected } = createPageContext(
      vi.fn(async () => chatReply("Your AI is ready.")),
      ["openclaw.chat"],
      { channelsSnapshot: channelSnapshot() },
    );
    const page = await mountPage(context);
    expect(page.text(page.get(NUDGE))).toContain("Reach OpenClaw outside this app");
    expect(page.text(page.get(NUDGE))).toContain("The web app already works");
    page.button("Keep using the web app").click();
    await page.settle();
    setChannelsSnapshot(null);
    setChannelsConnected(false);
    setChannelsConnected(true);
    await page.settle();
    expect(channels.refresh).not.toHaveBeenCalled();
    expect(context.replace).toHaveBeenCalledWith("custodian");
    expect(page.find(NUDGE)).toBeNull();
  });

  it("claims nothing about apps from an incomplete answer", async () => {
    const { context } = createPageContext(
      vi.fn(async () => chatReply()),
      ["openclaw.chat"],
      { channelsSnapshot: channelSnapshot({ partial: true }) },
    );
    const page = await mountPage(context);
    expect(page.find(NUDGE)).toBeNull();
  });

  it("waits for a fresh answer after a reconnect", async () => {
    const fresh = Promise.withResolvers<ChannelsStatusSnapshot>();
    let requests = 0;
    const request = vi.fn((method: string) => {
      if (method !== "channels.status") {
        return Promise.resolve(chatReply("Ready."));
      }
      requests += 1;
      return requests === 1
        ? Promise.resolve(channelSnapshot())
        : requests === 2
          ? Promise.reject(new Error("status unavailable"))
          : fresh.promise;
    });
    const { context, setGatewaySnapshot } = createPageContext(request);
    const channels = createChannelCapability(context.gateway);
    Object.assign(context, { acquireChannels: () => channels });
    await channels.refresh();
    await channels.refresh();
    const page = await mountPage(context);
    expect(page.get(NUDGE).getAttribute("role")).toBe("alert");

    setGatewaySnapshot({ phase: "reconnecting" });
    setGatewaySnapshot({ phase: "connected" });
    await waitForSettled(() => expect(requests).toBe(3));
    expect(channels.state.channelsLoading).toBe(true);
    await waitForSettled(() => expect(page.find(NUDGE)).toBeNull());
    fresh.resolve(
      channelSnapshot({
        channels: { telegram: { configured: true, running: true, connected: true } },
      }),
    );
    await waitForSettled(() => expect(channels.state.channelsLoading).toBe(false));
    expect(channelSnapshotEntryIsActive(channels.state.channelsSnapshot, "telegram")).toBe(true);
    expect(page.find(NUDGE)).toBeNull();
    channels.dispose();
  });

  it("keeps saying that it asks again until the answer is there", async () => {
    const answers = [
      Promise.withResolvers<ChannelsStatusSnapshot>(),
      Promise.withResolvers<ChannelsStatusSnapshot>(),
    ];
    let requests = 0;
    const request = vi.fn((method: string) =>
      method === "channels.status"
        ? answers[requests++]?.promise
        : Promise.resolve(chatReply("Ready.")),
    );
    const { context } = createPageContext(request);
    const channels = createChannelCapability(context.gateway);
    Object.assign(context, { acquireChannels: () => channels });
    void channels.refresh();
    const page = await mountPage(context);
    expect(page.find(NUDGE)).toBeNull();
    answers[0]?.reject(new Error("status unavailable"));
    await waitForSettled(() => expect(page.text(page.find(NUDGE))).toContain("Retry"));

    await page.click(".custodian__nudge-cta");
    expect(requests).toBe(2);
    expect(page.get(NUDGE).getAttribute("role")).toBe("alert");
    expect(page.button("Loading…").disabled).toBe(true);
    answers[1]?.resolve(
      channelSnapshot({
        channelAccounts: { telegram: [{ accountId: "work", configured: false, connected: true }] },
      }),
    );
    await waitForSettled(() => expect(channels.state.channelsLoading).toBe(false));
    await page.settle();
    expect(page.find(NUDGE)).toBeNull();
    channels.dispose();
  });
});

/** Port of custodian-history.test.ts and the tests of the history in custodian-page.test.ts. */
describe("recent changes", () => {
  const TOGGLE = ".custodian__history-toggle";
  const methods = ["openclaw.chat", HISTORY];
  const mountHistory = async (
    read: (params: Record<string, unknown>) => unknown,
    options: Parameters<typeof createPageContext>[2] = {},
  ) => {
    const request = vi.fn(async (method: string, params: Record<string, unknown>) =>
      method === HISTORY ? read(params) : chatReply("Ready."),
    );
    const harness = createPageContext(request, methods, options);
    const page = await mountPage(harness.context, { onboarding: false });
    return { ...harness, request, page };
  };

  it("offers nothing to an operator who may only read", async () => {
    const { context, setGatewaySnapshot } = createPageContext(vi.fn(), [HISTORY]);
    const { hello } = context.gateway.snapshot;
    setGatewaySnapshot({
      hello: hello && { ...hello, auth: { role: "operator", scopes: ["operator.read"] } },
    });
    const page = await mountPage(context, { onboarding: false });
    expect(page.find(`${TOGGLE}, .custodian__error`)).toBeNull();
  });

  it("shows them page by page and reads again when it is opened again", async () => {
    const first = {
      entries: [
        {
          ...change("3", "Set config gateway.port"),
          kind: "operation",
          source: "system-agent",
          changedPaths: ["gateway.port"],
        },
        {
          ...change("2", "Configuration edited outside OpenClaw"),
          kind: "external-edit",
          source: "external",
          invalid: true,
          opaqueChange: true,
        },
        { ...change("0", "Plugin installation updated"), source: "plugin-install" },
      ],
      nextCursor: "next-page",
    };
    const { page, request, context, createClient, setGatewaySnapshot } = await mountHistory(
      ({ beforeCursor }) => (beforeCursor ? { entries: [change("1", "Settings updated")] } : first),
    );
    await page.click(TOGGLE);
    expect(request).toHaveBeenCalledWith(HISTORY, { limit: 50 });
    const cards = () => page.all(".custodian__change-card");
    expect(cards()).toHaveLength(3);
    expect(page.all(".custodian__change-source").map(page.text)).toEqual(
      expect.arrayContaining(["system-agent", "plugin install"]),
    );
    expect(page.get<HTMLDetailsElement>(".custodian__change-paths").open).toBe(false);
    const invalid = page.text(page.get(".custodian__change-card.is-invalid"));
    expect(invalid).toContain("OpenClaw couldn’t validate the settings at the time.");
    expect(invalid).toContain("Formatting or comments changed");

    await page.click(".custodian__history-more");
    expect(request).toHaveBeenCalledWith(HISTORY, { limit: 50, beforeCursor: "next-page" });
    expect(cards()).toHaveLength(4);
    expect(page.find(".custodian__history-more")).toBeNull();

    await page.click(TOGGLE);
    expect(page.find(".custodian__history")).toBeNull();
    await page.click(TOGGLE);
    expect(cards()).toHaveLength(3);

    setGatewaySnapshot({ ...context.gateway.snapshot, client: createClient(request) });
    await page.settle();
    expect(page.find(".custodian__history")).toBeNull();
    expect(page.get(TOGGLE).getAttribute("aria-expanded")).toBe("false");
  });

  it("drops a late answer for the previous connection", async () => {
    const pending = Promise.withResolvers<SystemChangesListResult>();
    const { page, createClient, setGatewaySnapshot } = await mountHistory(() => pending.promise);
    await page.click(TOGGLE);
    expect(page.find("app-settings-skeleton")).not.toBeNull();
    setGatewaySnapshot({
      client: createClient(
        vi.fn(async (method: string) =>
          method === HISTORY
            ? { entries: [change("replacement", "Replacement connection")] }
            : chatReply("Ready."),
        ),
      ),
    });
    await page.settle();
    await page.click(TOGGLE);
    pending.resolve({ entries: [change("old", "Retired history")] });
    await page.settle();
    expect(page.all(".custodian__change-card")).toHaveLength(1);
    expect(page.text(page.get(".custodian__history"))).toContain("Replacement connection");
    expect(page.text(page.get(".custodian__history"))).not.toContain("Retired history");
  });

  it("keeps what is shown through a failed read and tries again", async () => {
    const reads = Array.from({ length: 3 }, () => Promise.withResolvers<SystemChangesListResult>());
    let calls = 0;
    const { page, request } = await mountHistory(() => reads[calls++]?.promise);
    await page.click(TOGGLE);
    reads[0]?.resolve({
      entries: [{ ...change("first", "Changed the port"), changedPaths: ["gateway.port"] }],
      nextCursor: "next-page",
    });
    await page.settle();
    const card = page.get(".custodian__change-card");
    page.get<HTMLDetailsElement>(".custodian__change-paths").open = true;
    await page.click(".custodian__history-more");
    page.get(".custodian__history-more").click();
    expect(calls).toBe(2);
    expect(page.get<HTMLButtonElement>(".custodian__history-more").disabled).toBe(true);
    reads[1]?.reject(new Error("synthetic failure"));
    await page.settle();
    expect(page.find(".custodian__history-error")).not.toBeNull();
    expect(page.get(".custodian__change-card")).toBe(card);
    expect(page.get<HTMLDetailsElement>(".custodian__change-paths").open).toBe(true);

    await page.click(".custodian__history-error :is(button, cds-button)");
    expect(request).toHaveBeenLastCalledWith(HISTORY, { limit: 50 });
    reads[2]?.resolve({ entries: [change("retry", "Read again")] });
    await page.settle();
    expect(page.find(".custodian__history-error")).toBeNull();
    expect(page.text(page.get(".custodian__history"))).toContain("Read again");
    expect(page.text(page.get(".custodian__history"))).not.toContain("Changed the port");
  });

  it("shows them beside the setup while no model is configured", async () => {
    const { page } = await mountHistory(
      () => ({ entries: [change("setup", "Updated the model")] }),
      {
        agentsList: {
          defaultId: "main",
          mainKey: "main",
          scope: "global",
          agents: [{ id: "main" }],
        },
      },
    );
    expect(page.find(".custodian--setup-required .custodian__setup-actions")).not.toBeNull();
    await page.click(TOGGLE);
    expect(page.all(".custodian__change-card")).toHaveLength(1);
    expect(page.find(".custodian__setup-actions")).not.toBeNull();
  });
});

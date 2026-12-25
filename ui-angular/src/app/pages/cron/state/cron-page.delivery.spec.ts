import type { ConversationListItem } from "@openclaw/gateway-protocol";
import { getCronFeedback } from "@ui/lib/cron/index.ts";
import {
  callsFor,
  createCronJob,
  cronClient,
  cronRpc,
  expectCalls,
  listResponse,
  mountCronPage,
  operatorHello,
  settle,
  waitFor,
} from "./testing/cron-fixture";

type Directory = { conversations: ConversationListItem[] };

const target = (
  value: string,
  overrides: Partial<ConversationListItem> = {},
): ConversationListItem => ({
  conversationRef: `conv_${value}`,
  channel: "telegram",
  accountId: "default",
  kind: "group",
  target: value,
  firstSeenAt: 0,
  lastSeenAt: 0,
  ...overrides,
});
const directory = (...conversations: ConversationListItem[]): Directory => ({ conversations });
const announce = { deliveryMode: "announce", deliveryChannel: "telegram" } as const;
const savedForm = {
  ...announce,
  name: "Saved task",
  payloadText: "Send the digest",
  deliveryTo: "-100saved",
};
const digest = (id = "daily", overrides: Parameters<typeof createCronJob>[1] = {}) =>
  createCronJob(id, {
    configRevision: "rev-1",
    sessionTarget: "isolated",
    payload: { kind: "agentTurn", message: "Send the digest" },
    ...overrides,
  });

function mountDirectory(handlers: Parameters<typeof cronRpc>[0]) {
  const request = cronRpc(handlers);
  const mounted = mountCronPage(request, { scopeId: "writer" });
  const targets = () => mounted.page.deliveryDirectory.conversations.map((entry) => entry.target);
  return { request, mounted, targets, patch: mounted.page.actions.onFormChange };
}

function directoryReads() {
  const stale = Promise.withResolvers<Directory>();
  const fresh = Promise.withResolvers<Directory>();
  const load = vi
    .fn<(params: unknown) => unknown>(() => fresh.promise)
    .mockReturnValueOnce(stale.promise);
  return { stale, fresh, load };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("suggests recipients of the chosen account, but not for failure alerts", async () => {
  const saved = createCronJob("saved", {
    delivery: { mode: "announce", channel: "telegram", to: "-100saved" },
  });
  const { mounted, request } = mountDirectory({
    "cron.list": () => listResponse([saved]),
    "conversations.list": () =>
      directory(
        target("-100work", { accountId: "work" }),
        target("-100personal", { accountId: "personal" }),
      ),
  });
  await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
  mounted.page.selectJob(
    digest("editing", { delivery: { mode: "announce", channel: "telegram", accountId: "work" } }),
    null,
    true,
  );
  await waitFor(() =>
    expect(mounted.view.deliveryToSuggestions).toEqual(["-100saved", "-100work"]),
  );
  expect(mounted.view.failureAlertToSuggestions).toEqual(["-100saved"]);
  expect(request).toHaveBeenCalledWith("conversations.list", {
    agentId: "writer",
    channel: "telegram",
    limit: 100,
  });
});

describe("suggestions", () => {
  const chat = "-1001234567890";
  const webhook = "https://example.test/hooks/saved";
  const accounts = ["default", "work", "ops"];

  async function openSuggestions(conversations: ConversationListItem[]) {
    const { mounted, patch } = mountDirectory({
      "cron.list": () =>
        listResponse([
          digest("telegram-job", {
            schedule: { kind: "cron", expr: "0 9 * * *", tz: "Etc/GMT+12" },
            delivery: { mode: "announce", channel: "telegram", to: chat, accountId: "default" },
          }),
          digest("webhook-job", { delivery: { mode: "webhook", to: webhook } }),
        ]),
      "conversations.list": () => directory(...conversations),
    });
    mounted.channels.state.channelsSnapshot = {
      ts: 0,
      channelOrder: ["telegram", "discord"],
      channelLabels: { telegram: "Telegram", discord: "Discord" },
      channels: {},
      channelAccounts: {
        telegram: accounts.map((accountId) => ({ accountId })),
        discord: [{ accountId: " default " }, { accountId: "discord-account" }],
      },
      channelDefaultAccountId: { telegram: "default", discord: "discord-account" },
    };
    await waitFor(() => expect(mounted.view.jobs).toHaveLength(2));
    mounted.page.actions.onOpenCreate();
    patch({ ...announce, deliveryAccountId: "default" });
    await waitFor(() =>
      expect(mounted.page.deliveryDirectory.conversations).toHaveLength(conversations.length),
    );
    return { mounted, patch };
  }

  it.each([
    { channel: "telegram", mode: "announce", saved: [chat, webhook], ids: accounts },
    {
      channel: "last",
      mode: "announce",
      saved: [chat, webhook],
      ids: [...accounts, "discord-account"],
    },
    { channel: "telegram", mode: "webhook", saved: [webhook], ids: accounts },
    { channel: "unconfigured", mode: "announce", saved: [chat, webhook], ids: [] },
  ] as const)("separate accounts and $mode recipients of $channel", async (scenario) => {
    const { channel, mode, saved, ids } = scenario;
    const found = ["-1009876543210", "https://example.test/conversation-shaped-url"];
    const { mounted } = await openSuggestions(found.map((value) => target(value)));
    mounted.cron.cronForm.deliveryChannel = channel;
    mounted.cron.cronForm.deliveryMode = mode;
    mounted.page.publish();
    expect(mounted.view).toMatchObject({
      channels: ["telegram", "discord"],
      channelLabels: { telegram: "Telegram" },
      accountSuggestions: ids,
      failureAlertToSuggestions: saved,
      deliveryToSuggestions: mode === "webhook" ? saved : [...saved, ...found].toSorted(),
    });
    expect(mounted.view.timezoneSuggestions).toContain("Etc/GMT+12");
  });

  it("offer found recipients only once an account is chosen", async () => {
    const { mounted, patch } = await openSuggestions([
      target("-100personal", { accountId: "personal" }),
      target("-100work", { accountId: "work" }),
      target("-100work", { accountId: "work", conversationRef: "topic", threadId: "42" }),
    ]);
    patch({ deliveryAccountId: " work " });
    expect(mounted.view.deliveryToSuggestions).toEqual([chat, "-100work", webhook]);
    patch({ deliveryAccountId: "" });
    expect(mounted.view.deliveryToSuggestions).toEqual([chat, webhook]);
  });
});

it("does not read the directory again for account and topic changes", async () => {
  const { mounted, request, patch } = mountDirectory({
    "conversations.list": () => directory(target("-100work", { accountId: "work" })),
  });
  patch(announce);
  await waitFor(() => expect(mounted.page.deliveryDirectory.conversations).toHaveLength(1));
  patch({ deliveryAccountId: "work" });
  patch({ deliveryTo: "-100work" });
  patch({ deliveryThreadId: "42" });
  patch({ deliveryTo: "-100new" });
  await settle();
  expectCalls(request, ["conversations.list"], 1);
  expect(mounted.view.form).toMatchObject({
    deliveryAccountId: "work",
    deliveryThreadId: undefined,
  });
});

it("clears a webhook address when delivery returns to a channel", () => {
  const { mounted, patch } = mountDirectory({});
  patch({ ...announce, deliveryTo: "-100chat" });
  patch({ deliveryMode: "none" });
  expect(mounted.view.form.deliveryTo).toBe("-100chat");
  patch({ deliveryMode: "webhook", deliveryTo: "https://example.test/hook" });
  patch({ deliveryMode: "none" });
  patch({ deliveryMode: "webhook" });
  expect(mounted.view.form.deliveryTo).toBe("");
});

it("saves the channel's default when a webhook report returns without a recipient", async () => {
  const { mounted, request, patch } = mountDirectory({
    "conversations.list": () => directory(),
    "cron.update": () => {
      throw new Error("Stop at the update boundary");
    },
  });
  mounted.page.selectJob(
    digest("daily", { delivery: { mode: "announce", channel: "telegram", to: "-100saved" } }),
  );
  patch({ deliveryMode: "webhook" });
  expect(mounted.view.form.deliveryTo).toBe("");
  patch({ deliveryTo: "https://example.test/inventory" });
  patch({ deliveryMode: "announce" });
  expect(mounted.view.form.deliveryTo).toBe("");
  mounted.page.actions.onSubmit();
  await waitFor(() =>
    expect(callsFor(request, "cron.update")[0]?.[1]).toMatchObject({
      id: "daily",
      patch: { delivery: { mode: "announce", channel: "telegram", to: null } },
    }),
  );
});

it("restores the saved agent's recipients when an edit is canceled during a read", async () => {
  const pending = Promise.withResolvers<Directory>();
  const { mounted, request, patch, targets } = mountDirectory({
    "conversations.list": (params) =>
      (params as { agentId: string }).agentId === "temporary"
        ? pending.promise
        : directory(target("-100saved")),
  });
  const job = digest("saved-route", {
    agentId: "writer",
    delivery: { mode: "announce", channel: "telegram", to: "-100saved" },
  });
  mounted.page.selectJob(job, null, true);
  await waitFor(() => expect(targets()).toEqual(["-100saved"]));
  patch({ agentId: "temporary" });
  expect(request).toHaveBeenCalledWith("conversations.list", {
    agentId: "temporary",
    channel: "telegram",
    limit: 100,
  });
  mounted.page.actions.onCancelEdit();
  pending.resolve(directory(target("-100discarded")));
  await settle();
  mounted.page.actions.onOpenJobSettings(job);
  await waitFor(() => expect(targets()).toEqual(["-100saved"]));
  expect(mounted.view.form).toMatchObject({ agentId: "writer", deliveryTo: "-100saved" });
});

it("keeps the next editor's directory when an earlier deletion finishes", async () => {
  const removal = Promise.withResolvers<object>();
  const { stale, fresh, load } = directoryReads();
  const { mounted, request, patch, targets } = mountDirectory({
    "conversations.list": load,
    "cron.remove": () => removal.promise,
  });
  const doomed = digest();
  mounted.page.selectJob(doomed);
  patch(announce);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  stale.resolve(directory(target("-100doomed")));
  const removed = mounted.page.actions.onRemove(doomed);
  await waitFor(() => expect(request).toHaveBeenCalledWith("cron.remove", { id: "daily" }));
  mounted.page.selectJob(digest("weekly", { configRevision: "rev-2" }));
  patch(announce);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  removal.resolve({});
  await removed;
  expect(mounted.view.editingJob?.id).toBe("weekly");
  fresh.resolve(directory(target("-100next")));
  await waitFor(() => expect(targets()).toEqual(["-100next"]));
  expect(mounted.page.deliveryDirectory.error).toBeNull();
});

it.each(["pending", "loaded"])("drops a %s answer when access is lost", async (phase) => {
  const { stale, load } = directoryReads();
  const { mounted, patch, targets } = mountDirectory({ "conversations.list": load });
  patch(announce);
  if (phase === "loaded") {
    stale.resolve(directory(target("-100private")));
    await waitFor(() => expect(targets()).toEqual(["-100private"]));
  }
  mounted.gateway.publish({ hello: operatorHello(["operator.read"]) });
  stale.resolve(directory(target("-100private")));
  await settle();
  expect(targets()).toEqual([]);
});

it.each(["close", "save", "delete"])("drops a late failure after %s", async (exit) => {
  const { stale, load } = directoryReads();
  const { mounted, request, patch } = mountDirectory({ "conversations.list": load });
  const job = digest();
  if (exit === "delete") {
    mounted.page.selectJob(job);
  } else {
    mounted.page.actions.onOpenCreate();
  }
  patch(savedForm);
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  if (exit === "close") {
    mounted.page.actions.onClosePanel();
  } else if (exit === "save") {
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.createOpen).toBe(false));
    expectCalls(request, ["cron.add"], 1);
  } else {
    await mounted.page.actions.onRemove(job);
    expect(mounted.view.editingJob).toBeNull();
  }
  stale.reject(new Error("late directory failure"));
  await settle();
  expect(mounted.page.deliveryDirectory).toMatchObject({ conversations: [], error: null });
});

it("puts scheduler errors first and clears the directory error after a retry", async () => {
  const load = vi
    .fn<() => unknown>(() => directory(target("-100recovered")))
    .mockImplementationOnce(() => {
      throw new Error("temporary directory failure");
    });
  const { mounted, patch, targets } = mountDirectory({ "conversations.list": load });
  patch(announce);
  await waitFor(() => expect(mounted.view.error).toContain("temporary directory failure"));
  mounted.cron.cronError = "scheduler save failed";
  mounted.page.publish();
  expect(mounted.view.error).toBe("scheduler save failed");
  mounted.cron.cronError = null;
  patch({ deliveryChannel: "discord" });
  patch({ deliveryChannel: "telegram" });
  await waitFor(() => expect(targets()).toEqual(["-100recovered"]));
  expect(mounted.view.error).toBeNull();
});

it("keeps the read when a deletion is rejected", async () => {
  const { stale, load } = directoryReads();
  const { mounted, patch, targets } = mountDirectory({
    "conversations.list": load,
    "cron.remove": () => {
      throw new Error("cron.remove rejected");
    },
  });
  const job = digest();
  mounted.page.selectJob(job);
  patch(announce);
  await mounted.page.actions.onRemove(job);
  expect(getCronFeedback(mounted.cron, "cronError")).toContain("cron.remove rejected");
  stale.resolve(directory(target("@ops-room")));
  await waitFor(() => expect(targets()).toEqual(["@ops-room"]));
});

it.each(["reconnect", "agent scope"])(
  "leaves the next editor's directory alone when a save outlives a change of %s",
  async (rotation) => {
    const save = Promise.withResolvers<{ id: string }>();
    const { stale, fresh, load } = directoryReads();
    const { mounted, request, patch, targets } = mountDirectory({
      "cron.add": () => save.promise,
      "conversations.list": load,
    });
    mounted.page.actions.onOpenCreate();
    patch(savedForm);
    stale.resolve(directory(target("-100stale")));
    await waitFor(() => expect(targets()).toEqual(["-100stale"]));
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(callsFor(request, "cron.add")).toHaveLength(1));
    const retired = mounted.cron;
    if (rotation === "reconnect") {
      mounted.gateway.publish({ phase: "stopped" });
      mounted.gateway.publish({ phase: "connected", client: cronClient(request) });
    } else {
      mounted.agentSelection.setScope("reader");
    }
    expect(mounted.cron).not.toBe(retired);
    mounted.page.actions.onOpenCreate();
    patch(announce);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    save.resolve({ id: "saved-1" });
    await settle();
    fresh.resolve(directory(target("-100fresh")));
    await waitFor(() => expect(targets()).toEqual(["-100fresh"]));
    expect(load).toHaveBeenCalledTimes(2);
    expect(mounted.view.createOpen).toBe(true);
  },
);

it.each(["save", "toggle"])("reloads when a %s conflict changes the channel", async (operation) => {
  const { stale, fresh, load } = directoryReads();
  const edited = digest("digest", {
    delivery: { mode: "announce", channel: "telegram", to: "-100original" },
  });
  const latest = digest("digest", {
    configRevision: "rev-2",
    delivery: { mode: "announce", channel: "discord", to: "-100latest" },
  });
  const { mounted, targets } = mountDirectory({
    "conversations.list": load,
    "cron.update": () => {
      throw Object.assign(new Error("changed"), { details: { code: "CRON_JOB_CHANGED" } });
    },
    "cron.get": () => latest,
  });
  mounted.page.selectJob(edited);
  if (operation === "save") {
    mounted.page.actions.onSubmit();
  } else {
    mounted.page.actions.onToggle(edited, false);
  }
  await waitFor(() => expect(mounted.view.form.deliveryChannel).toBe("discord"));
  await waitFor(() =>
    expect(load.mock.calls.map(([params]) => (params as { channel: string }).channel)).toEqual([
      "telegram",
      "discord",
    ]),
  );
  stale.resolve(directory(target("-100stale")));
  await settle();
  expect(targets()).toEqual([]);
  fresh.resolve(directory(target("-100fresh")));
  await waitFor(() => expect(targets()).toEqual(["-100fresh"]));
});

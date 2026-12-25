import { captureChatOutboxAdmission } from "@ui/lib/chat/outbox-store.ts";
import { admitStoredChatComposerQueueItemResult } from "@ui/pages/chat/composer-queue-persistence.ts";
import { mountFrame } from "./testing/frame-fixture";

it("tells the app around the page how wide its navigation is, once for each change", async () => {
  const postMessage = vi.fn();
  const { context, fixture, frame } = await mountFrame("/sessions", {
    prepare: () => {
      vi.stubGlobal("webkit", { messageHandlers: { openclawNav: { postMessage } } });
    },
  });
  const width = context.navigation.snapshot.navWidth;
  frame.invalidate();
  await fixture.whenStable();
  context.navigation.update({ navCollapsed: true });
  await fixture.whenStable();
  expect(postMessage.mock.calls).toEqual([
    [{ type: "nav-state", collapsed: false, width }],
    [{ type: "nav-state", collapsed: true, width }],
  ]);
});

it("counts the messages that wait in this browser, for the sidebar", async () => {
  const { connect, context, fixture, frame } = await mountFrame("/sessions", {
    auth: { role: "operator", scopes: ["operator.admin"], recoveryScope: "account-a" },
  });
  await connect();
  const outboxes = () => frame.sidebarInputs().storedOutboxes;
  await vi.waitFor(() => expect(outboxes()?.total).toBe(0), 5_000);
  const { client } = context.gateway.snapshot;
  const sessionKey = "agent:main:main";
  const host = {
    settings: context.gateway.connection,
    client,
    connected: true,
    sessionKey,
    chatMessage: "",
    chatQueue: [],
  };
  expect(
    admitStoredChatComposerQueueItemResult(host, captureChatOutboxAdmission(host, sessionKey), {
      id: "failed",
      text: "private queued input",
      createdAt: 1,
      sendState: "failed",
    }),
  ).toBe("admitted");
  await vi.waitFor(() => expect(outboxes()?.total).toBe(1));
  await fixture.whenStable();
  expect(outboxes()?.attentionCountForSession(sessionKey)).toBe(1);
});

it("follows the navigation that the person saved on the gateway", async () => {
  const entries = ["route:usage", "route:cron"];
  const { connect, context, frame } = await mountFrame("/sessions", {
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
      "config.get": () => ({ config: {}, hash: "one", valid: true }),
      "users.self": () => ({ profile: { id: "person", displayName: "Person", emails: [] } }),
      "users.prefs.get": () => ({ status: "ok", entries: { "ui.railShortcuts": entries } }),
      "users.prefs.set": () => ({ status: "ok" }),
    },
  });
  await connect();
  await vi.waitFor(() => expect(context.navigation.snapshot.sidebarEntries).toEqual(entries));
  await vi.waitFor(() =>
    expect(frame.sidebarInputs().sidebarEntries).toEqual(
      context.navigation.snapshot.sidebarEntries,
    ),
  );
});

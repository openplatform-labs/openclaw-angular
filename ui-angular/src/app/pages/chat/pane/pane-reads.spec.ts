import type { GatewaySessionRow } from "@ui/api/types.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

const DETAILS = [
  "sessions.branches.list",
  "session.discussion.info",
  "controlui.sessionPullRequests",
];
const said = (text: string, id: string) => ({
  role: "assistant",
  content: [{ type: "text", text }],
  timestamp: 1,
  __openclaw: { id },
});
const unread = (more: Partial<GatewaySessionRow> = {}) =>
  sessionRow({ status: "done", unread: true, updatedAt: 20, ...more });

function openUnread(
  options: {
    rows?: GatewaySessionRow[];
    scopes?: string[];
    presented?: boolean;
  } = {},
) {
  const application = createChatPaneApplication({
    rows: options.rows ?? [unread()],
    methods: ["sessions.patchMany", ...DETAILS],
  });
  if (options.scopes) {
    const { hello } = application.gateway.snapshot;
    application.publish({
      hello: hello && { ...hello, auth: { role: "operator", scopes: options.scopes } },
    });
  }
  const read = Promise.withResolvers<void>();
  const history = application.handlers["chat.history"];
  application.handlers["chat.history"] = async (params) => {
    await read.promise;
    return history?.(params);
  };
  return {
    ...application,
    ...application.openChatPane({ presented: options.presented ?? true }),
    answerHistory: () => read.resolve(),
  };
}

describe("reads after the transcript", () => {
  it("start once the transcript is on screen, and then mark the session as read", async () => {
    const page = openUnread();
    await settle();
    expect(page.core.transcriptHydrationPending()).toBe(true);
    expect(page.calls("sessions.patch", ...DETAILS)).toEqual([]);

    page.answerHistory();
    await vi.waitFor(() => expect(page.calls("sessions.patch")).toHaveLength(1));

    expect(page.core.transcriptHydrationPending()).toBe(false);
    expect(page.calls("sessions.patch")[0]?.params).toMatchObject({
      key: SESSION_KEY,
      unread: false,
    });
  });

  it("wait until a hidden pane is shown", async () => {
    const page = openUnread();
    await settle();
    page.element.presented = false;
    page.answerHistory();
    await settle();
    expect(page.calls("sessions.patch")).toEqual([]);

    page.element.presented = true;

    await vi.waitFor(() => expect(page.calls("sessions.patch")).toHaveLength(1));
  });

  it("are dropped when the connection is lost before the transcript arrived", async () => {
    const page = openUnread();
    await settle();
    page.disconnect();
    page.answerHistory();
    await settle();

    expect(page.core.transcriptHydrationPending()).toBe(false);
    expect(page.calls("sessions.patch", ...DETAILS)).toEqual([]);
  });
});

describe("read marks", () => {
  it("need the permission to change the session", async () => {
    const page = openUnread({ scopes: ["operator.read"] });
    page.answerHistory();
    await settle();
    expect(page.pane.chatProps().loading).toBe(false);
    expect(page.calls("sessions.patch", "sessions.patchMany")).toEqual([]);
  });

  it("are set for a failure that nobody has seen, even when the row is not unread", async () => {
    const page = openUnread({
      rows: [unread({ unread: false, status: "failed", endedAt: 30, lastReadAt: 10 })],
    });
    page.answerHistory();
    await vi.waitFor(() => expect(page.calls("sessions.patch")).toHaveLength(1));
  });

  it("keep a mark that the reader set while the pane was open", async () => {
    const page = openUnread({ rows: [unread({ unread: false })] });
    await settle();
    page.answerHistory();
    await vi.waitFor(() => expect(page.core.transcriptHydrationPending()).toBe(false));

    page.setRows([unread({ markedUnreadAt: 50 })]);
    await page.sessions.refresh({ force: true });
    await settle();
    expect(page.calls("sessions.patch")).toEqual([]);

    page.element.presented = false;
    page.element.presented = true;
    await vi.waitFor(() => expect(page.calls("sessions.patch")).toHaveLength(1));
    expect(page.calls("sessions.patch")[0]?.params).toMatchObject({ expectedMarkedUnreadAt: 50 });
  });
});

describe("a stored transcript", () => {
  const snapshot = {
    messages: [said("Stored", "m1")],
    sessionId: SESSION_ID,
    pagination: { hasMore: false },
  };
  const stored = async (page: ReturnType<typeof createChatPaneApplication>) => {
    const store = new SessionSnapshotStore();
    const { client, hello } = page.gateway.snapshot;
    const key = resolveChatSnapshotKey(
      {
        settings: page.gateway.connection,
        client,
        agentsList: page.context.agents.state.agentsList,
        hello,
      },
      { sessionKey: SESSION_KEY },
    );
    const read = vi.spyOn(store, "read").mockResolvedValue(snapshot);
    return { store, key, read };
  };

  it("is shown until the gateway answers", async () => {
    const page = createChatPaneApplication();
    const { store, key, read } = await stored(page);
    const answer = Promise.withResolvers<unknown>();
    page.handlers["chat.history"] = () => answer.promise;
    const { pane, element } = page.openChatPane({ sessionSnapshotStore: store });
    await settle();

    expect(read).toHaveBeenCalledWith(key);
    expect(pane.chatProps().messages).toEqual([
      expect.objectContaining({ content: [{ type: "text", text: "Stored" }] }),
    ]);
    expect(element.transcriptReady).toBe(false);

    answer.resolve({
      messages: [said("Stored", "m1"), said("New", "m2")],
      sessionId: SESSION_ID,
      sessionInfo: sessionRow({ status: "done" }),
    });
    await settle();
    expect(pane.chatProps().messages).toHaveLength(2);
    expect(element.transcriptReady).toBe(true);
  });

  it("does not replace what the gateway answered first", async () => {
    const page = createChatPaneApplication({
      handlers: {
        "chat.history": () => ({
          messages: [said("Fresh", "m2")],
          sessionId: SESSION_ID,
          sessionInfo: sessionRow({ status: "done" }),
        }),
      },
    });
    const { store, read } = await stored(page);
    const late = Promise.withResolvers<Awaited<ReturnType<typeof store.read>>>();
    read.mockReturnValue(late.promise);
    const { pane } = page.openChatPane({ sessionSnapshotStore: store });
    await settle();

    late.resolve(snapshot);
    await settle();

    expect(pane.chatProps().messages).toEqual([
      expect.objectContaining({ content: [{ type: "text", text: "Fresh" }] }),
    ]);
  });
});

import type {
  SessionCatalogSession,
  SessionsCatalogListResult,
  SessionsCatalogReadResult,
} from "@openclaw/gateway-protocol";
import { t } from "@ui/i18n/index.ts";
import { buildCatalogSessionKey, type CatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { catalogMessageId } from "@ui/pages/chat/catalog-message-id.ts";
import { consumePaneSessionHandoff } from "@ui/pages/chat/chat-pane-shared.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createChatPaneApplication, settle } from "./testing/pane-core-fixture";

const CODEX: CatalogSessionKey = {
  catalogId: "codex",
  hostId: "gateway:local",
  threadId: "thread-1",
};
/** A session that another gateway shares. Only this kind is polled. */
const SHARE: CatalogSessionKey = {
  catalogId: "openclaw",
  hostId: "gateway:remote",
  threadId: "thread-2",
};
const CONTINUED = "agent:main:continued";

type Page = Partial<SessionsCatalogReadResult>;
type Listed = { host?: Record<string, unknown>; nextCursor?: string } | "missing host";

const answers = (...ids: number[]): Page => ({
  items: ids.map((id) => ({ id: String(id), type: "agentMessage", text: `answer ${id}` })),
});

function openCatalog(
  init: {
    key?: CatalogSessionKey;
    session?: Partial<SessionCatalogSession>;
    presented?: boolean;
    read?: (params: Record<string, unknown>) => Page | Promise<Page>;
    route?: () => unknown;
  } = {},
) {
  const { key = CODEX } = init;
  const catalog = {
    listed: {} as Listed,
    session: {
      threadId: key.threadId,
      status: "idle",
      archived: false,
      canContinue: true,
      canArchive: true,
      ...init.session,
    } as SessionCatalogSession | null,
    read: init.read ?? (() => answers(1)),
  };
  const list = (): SessionsCatalogListResult => {
    const { listed, session } = catalog;
    return {
      catalogs: [
        {
          id: key.catalogId,
          label: "Catalog",
          capabilities: { continueSession: true, archive: true },
          hosts:
            listed === "missing host"
              ? []
              : [
                  {
                    hostId: key.hostId,
                    label: "Gateway",
                    kind: "gateway",
                    connected: true,
                    sessions: session ? [session] : [],
                    ...(listed.nextCursor ? { nextCursor: listed.nextCursor } : {}),
                    ...listed.host,
                  },
                ],
        },
      ],
    };
  };
  const application = createChatPaneApplication({
    methods: init.route ? ["sessions.catalog.route"] : [],
    handlers: {
      ...(init.route && { "sessions.catalog.route": init.route }),
      "sessions.catalog.list": () => list(),
      "sessions.catalog.read": async (params) => ({
        hostId: key.hostId,
        threadId: key.threadId,
        items: [],
        ...(await catalog.read(params)),
      }),
      "sessions.catalog.continue": () => ({ sessionKey: CONTINUED }),
    },
  });
  const page = application.openChatPane({
    sessionKey: buildCatalogSessionKey(key, "main"),
    presented: init.presented ?? true,
  });
  return {
    ...application,
    ...page,
    catalog,
    ids: () => page.pane.chatProps().messages.map((message) => catalogMessageId(message)),
    reads: () => application.calls("sessions.catalog.read").map(({ params }) => params),
    lists: () => application.calls("sessions.catalog.list").length,
  };
}

/** Runs the five second poll by hand. Everything else keeps the real clock. */
function usePollClock() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => void vi.useRealTimers());
  return async (milliseconds = 5_000) => {
    vi.advanceTimersByTime(milliseconds);
    await settle();
  };
}

describe("a session of a catalog", () => {
  it("shows what its catalog has, without anything of a live run", async () => {
    const page = openCatalog({ session: { sourceHomeId: "home" } });
    expect(page.pane.chatProps().loading).toBe(true);
    await settle();
    page.host.chatToolMessages = [{ role: "toolResult", content: "Unrelated" }];
    page.host.chatStream = "Unrelated";

    const props = page.pane.chatProps();
    expect(props).toMatchObject({ loading: false, toolMessages: [], stream: null, runId: null });
    expect(props.messages).toEqual([
      expect.objectContaining({ content: [{ type: "text", text: "answer 1" }] }),
    ]);
    expect(props.detailsEnabled).toBe(false);
    expect(page.reads()).toEqual([
      {
        agentId: "main",
        catalogId: "codex",
        hostId: "gateway:local",
        threadId: "thread-1",
        sourceHomeId: "home",
        limit: 50,
      },
    ]);
    expect(page.calls("chat.history", "chat.startup")).toEqual([]);
  });

  it("names the sender of a message, and leaves out items without content", async () => {
    const page = openCatalog({
      read: () => ({
        items: [
          { id: "3", type: "reasoning" },
          {
            id: "2",
            type: "userMessage",
            text: "Shared",
            timestamp: "2026-01-02T03:04:05.000Z",
            sender: { identity: { type: "profile", id: "ada" }, label: "Ada" },
          },
          { id: "1", type: "userMessage", text: "Mine" },
        ],
      }),
    });
    await settle();
    expect(page.pane.chatProps().messages).toEqual([
      expect.objectContaining({ role: "user", senderLabel: t("sessionsView.user") }),
      expect.objectContaining({
        senderLabel: "Ada",
        timestamp: Date.parse("2026-01-02T03:04:05.000Z"),
        __openclaw: expect.objectContaining({ senderId: "ada", senderName: "Ada" }),
      }),
    ]);
  });

  it("adds an older page once, and ends when the cursor repeats", async () => {
    const page = openCatalog({
      read: ({ cursor }) =>
        cursor ? { ...answers(2, 1), nextCursor: "old" } : { ...answers(3, 2), nextCursor: "old" },
    });
    await settle();
    expect(page.pane.chatProps().historyPagination).toMatchObject({ hasMore: true });

    page.pane.chatProps().historyPagination?.onShowEarlier();
    await settle();

    expect(page.ids()).toEqual(["1", "2", "3"]);
    expect(page.reads()[1]).toMatchObject({ cursor: "old" });
    expect(page.pane.chatProps().historyPagination).toBeUndefined();
  });

  it("reports an older page that failed, and keeps what is shown", async () => {
    const page = openCatalog({
      read: ({ cursor }) => {
        if (cursor) {
          throw new Error("No older page");
        }
        return { ...answers(2), nextCursor: "old" };
      },
    });
    await settle();
    page.pane.chatProps().historyPagination?.onShowEarlier();
    await settle();

    expect(page.pane.chatProps().historyPagination).toMatchObject({
      error: "No older page",
      hasMore: true,
      loading: false,
    });
    expect(page.ids()).toEqual(["2"]);
  });

  it("starts the read over when the pane is shown again", async () => {
    const first = Promise.withResolvers<Page>();
    let reads = 0;
    const page = openCatalog({ read: () => ((reads += 1) === 1 ? first.promise : answers(2)) });
    await vi.waitFor(() => expect(reads).toBe(1));
    const [, , options] = page.request.mock.calls.find(([m]) => m === "sessions.catalog.read")!;

    page.element.presented = false;
    expect(options?.signal?.aborted).toBe(true);
    first.resolve(answers(1));
    await settle();
    expect(reads).toBe(1);

    page.element.presented = true;
    await settle();
    expect(reads).toBe(2);
    expect(page.ids()).toEqual(["2"]);
    expect(page.host.lastError).toBeNull();
  });

  it("reads again on a new connection, and drops the answer of the old one", async () => {
    const stale = Promise.withResolvers<Page>();
    let reads = 0;
    const page = openCatalog({ read: () => ((reads += 1) === 1 ? stale.promise : answers(9)) });
    await vi.waitFor(() => expect(reads).toBe(1));

    page.disconnect();
    page.reconnect();
    stale.resolve(answers(1));
    await settle();

    expect(page.ids()).toEqual(["9"]);
  });

  it("forgets a restricted transcript when its route is withdrawn", async () => {
    let methods = { list: "sessions.catalog.list", read: "sessions.catalog.read" } as object;
    const page = openCatalog({ route: () => ({ catalogId: "codex", methods }) });
    await settle();
    expect(page.ids()).toEqual(["1"]);
    // This reader may write, but the route offers no way to continue the session.
    expect(page.pane.composerAccess.availability().canSend).toBe(false);

    methods = {};
    page.emit("sessions.catalog.routes.changed", {});
    expect(page.ids()).toEqual([]);
    await settle();
    expect(page.ids()).toEqual([]);
    expect(page.pane.chatProps().error).toBe(t("chat.sessionRoute.catalogShareUnavailable"));
  });

  it("asks again whether it can be continued when a terminal ends", async () => {
    const page = openCatalog({ session: { canContinue: false } });
    await settle();
    expect(page.pane.composerAccess.availability()).toMatchObject({
      canSend: false,
      disabledReason: t("chat.codexSupervisionDisabled"),
    });

    page.catalog.session = { ...page.catalog.session!, canContinue: true };
    page.emit("terminal.exit", { sessionId: "native" });
    await settle();

    expect(page.lists()).toBe(2);
    expect(page.reads()).toHaveLength(1);
    expect(page.pane.composerAccess.availability()).toMatchObject({
      canSend: true,
      disabledReason: null,
    });
  });

  it("downloads a file, and says so when what arrives is not that file", async () => {
    const file = {
      name: "notes.txt",
      mimeType: "text/plain",
      sizeBytes: 3,
      digest: "sha256:notes",
    };
    let data = btoa("abc");
    const page = openCatalog({
      read: ({ downloadAttachmentDigest: digest }) =>
        typeof digest === "string"
          ? { downloadedAttachment: { digest, data } }
          : { ...answers(1), attachments: [file] },
    });
    const url = vi.fn(() => "blob:notes");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
    onTestFinished(() => click.mockRestore());
    await settle();
    const { catalogAttachments, onDownloadCatalogAttachment } = page.pane.chatProps();
    expect(catalogAttachments).toEqual([file]);

    await onDownloadCatalogAttachment?.(catalogAttachments![0]!);
    expect(click).toHaveBeenCalledOnce();
    expect(page.host.lastError).toBeNull();

    data = btoa("other");
    await onDownloadCatalogAttachment?.(catalogAttachments![0]!);
    expect(click).toHaveBeenCalledOnce();
    expect(page.host.lastError).toBe(t("chat.sessionRoute.catalogShareUnavailable"));
  });
});

describe("a session that another gateway shares", () => {
  it("follows it without losing the older pages, one read at a time", async () => {
    const poll = usePollClock();
    const older = Promise.withResolvers<Page>();
    let latest: Page | Promise<Page> = { ...answers(3, 2), nextCursor: "first" };
    const page = openCatalog({
      key: SHARE,
      read: ({ cursor }) => (cursor ? older.promise : latest),
    });
    await settle();
    page.pane.chatProps().historyPagination?.onShowEarlier();
    await settle();
    expect(page.reads()).toHaveLength(2);
    latest = { ...answers(4, 3), nextCursor: "first" };
    await poll(10_000);
    expect(page.reads()).toHaveLength(2);
    older.resolve({ ...answers(2, 1), nextCursor: "retained" });
    await settle();
    expect(page.ids()).toEqual(["1", "2", "3"]);

    await poll();
    expect(page.ids()).toEqual(["1", "2", "3", "4"]);
    expect(page.pane.chatProps().historyPagination).toMatchObject({ hasMore: true });
    page.pane.chatProps().historyPagination?.onShowEarlier();
    await settle();
    expect(page.reads().at(-1)).toMatchObject({ cursor: "retained" });

    page.element.presented = false;
    const reads = page.reads().length;
    await poll(20_000);
    expect(page.reads()).toHaveLength(reads);
  });

  it.each([
    ["rewound", [3, 2]],
    ["changed", [6, 5, 2]],
  ])("takes over a %s end with its own cursor", async (_name, ids) => {
    const poll = usePollClock();
    let latest: Page = { ...answers(4, 3, 2, 1), nextCursor: "stale" };
    const page = openCatalog({ key: SHARE, read: ({ cursor }) => (cursor ? answers(0) : latest) });
    await settle();
    latest = { ...answers(...ids), nextCursor: "fresh" };
    await poll();
    expect(page.ids()).toEqual(ids.toReversed().map(String));

    page.pane.chatProps().historyPagination?.onShowEarlier();
    await settle();
    expect(page.reads().at(-1)).toMatchObject({ cursor: "fresh" });
  });

  it.each(["missing row", "missing host", "disconnected", "failed"])(
    "keeps the transcript while its source is gone (%s), and recovers",
    async (gone) => {
      const poll = usePollClock();
      const page = openCatalog({ key: SHARE, read: () => ({ ...answers(1), nextCursor: "old" }) });
      await settle();
      const { session } = page.catalog;
      if (gone === "missing row") {
        page.catalog.session = null;
      } else if (gone === "missing host") {
        page.catalog.listed = "missing host";
      } else {
        page.catalog.listed = {
          host:
            gone === "failed"
              ? { error: { code: "unavailable", message: "Gone" } }
              : { connected: false },
        };
      }
      await poll();
      expect(page.reads()).toHaveLength(1);
      expect(page.ids()).toEqual(["1"]);
      expect(page.pane.chatProps().error).toBeTruthy();

      Object.assign(page.catalog, { session, listed: {} });
      await poll();
      expect(page.reads()).toHaveLength(2);
      expect(page.pane.chatProps().error).toBeNull();
    },
  );

  it("does not poll a catalog of this gateway", async () => {
    const poll = usePollClock();
    const page = openCatalog();
    await settle();
    await poll(20_000);
    expect(page.lists()).toBe(1);
  });
});

describe("continuing a session of a catalog", () => {
  const write = (page: ReturnType<typeof openCatalog>, draft: string) => {
    page.host.handleChatDraftChange(draft, []);
    return page.pane.chatProps().onSend();
  };

  it("sends the draft in the session that the catalog made of it", async () => {
    const page = openCatalog({ session: { sourceHomeId: "home" } });
    await settle();
    await write(page, "Go on");
    await settle();

    expect(page.calls("sessions.catalog.continue")[0]?.params).toEqual({
      ...CODEX,
      sourceHomeId: "home",
      agentId: "main",
    });
    expect(page.inputs.onPaneSessionChange()).toHaveBeenCalledWith("single", CONTINUED);
    expect(consumePaneSessionHandoff(page.context, "single", CONTINUED)).toEqual({
      attachments: [],
      draft: "Go on",
      send: true,
    });
    expect(page.calls("chat.send")).toEqual([]);
  });

  it("needs something to send", async () => {
    const page = openCatalog();
    await settle();
    await write(page, "   ");
    await settle();
    expect(page.calls("sessions.catalog.continue")).toEqual([]);
  });

  it("leaves nothing behind when the page refuses", async () => {
    const page = openCatalog();
    page.inputs.onPaneSessionChange.set(() => false);
    await settle();
    await write(page, "Go on");
    await settle();
    expect(consumePaneSessionHandoff(page.context, "single", CONTINUED)).toBeNull();
    expect(page.host.chatSending).toBe(false);
  });

  it("reports a failure and keeps the draft", async () => {
    const page = openCatalog();
    page.handlers["sessions.catalog.continue"] = () => Promise.reject(new Error("Refused"));
    await settle();
    await write(page, "Go on");
    await settle();
    expect(page.pane.chatProps().error).toBe("Refused");
    expect(page.host.chatMessage).toBe("Go on");
    expect(page.host.chatSending).toBe(false);
  });

  it("opens nothing when the connection was lost meanwhile", async () => {
    const page = openCatalog();
    const answer = Promise.withResolvers<unknown>();
    page.handlers["sessions.catalog.continue"] = () => answer.promise;
    await settle();
    void write(page, "Go on");
    await settle();
    expect(page.host.chatSending).toBe(true);
    page.disconnect();
    page.reconnect();
    answer.resolve({ sessionKey: CONTINUED });
    await settle();
    expect(page.inputs.onPaneSessionChange()).not.toHaveBeenCalled();
    expect(page.host.chatMessage).toBe("Go on");
  });
});

describe("why a catalog session is read only", () => {
  const reason = async (
    session: Partial<SessionCatalogSession>,
    listed?: Listed,
    key: CatalogSessionKey = CODEX,
  ) => {
    const page = openCatalog({ key, session: { canContinue: false, ...session } });
    page.catalog.listed = listed ?? {};
    await settle();
    return page.pane.composerAccess.availability().disabledReason;
  };

  it("names what the reader can do about it", async () => {
    expect(
      await reason({
        continuationUnavailableReasonCode: "source-handoff-required",
        continuationUnavailableReason: "Not translated.",
      }),
    ).toBe(t("chat.catalog.sourceHandoffRequired"));
  });

  it("repeats the explanation of the provider when there is no code for it", async () => {
    expect(await reason({ continuationUnavailableReason: "Release it first." })).toBe(
      "Release it first.",
    );
  });

  it("says that a session on another computer can only be viewed", async () => {
    expect(await reason({}, { host: { kind: "node" } })).toBe(t("chat.catalog.remoteViewOnly"));
  });

  it("offers the settings of Codex, where that would help", async () => {
    const page = openCatalog({ session: { canContinue: false } });
    await settle();
    const action = page.pane.chatProps().disabledReasonAction;
    expect(action).toMatchObject({ label: t("chat.openCodexSettings") });
    action?.onNavigate();
    expect(page.context.navigate).toHaveBeenCalledWith("plugin-settings", expect.anything());
  });

  it("offers nothing where no setting would help", async () => {
    expect(await reason({ canArchive: false })).toBe(t("chat.catalog.unsupportedViewOnly"));
  });
});

import { TestBed } from "@angular/core/testing";
import type { SessionSuggestion } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { SESSION_ID, SESSION_KEY, sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPaneDouble, presenceOf, SELF, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SUGGESTION_METHODS = [
  "session.suggestions.list",
  "session.suggestions.add",
  "session.suggestions.resolve",
  "session.typing",
];

const suggestion = (id: string, patch: Partial<SessionSuggestion> = {}): SessionSuggestion => ({
  id,
  sessionKey: SESSION_KEY,
  agentId: "main",
  author: { type: "human", id: "other", label: "Other" },
  text: `Text of ${id}`,
  createdAt: 1,
  state: "pending",
  ...patch,
});

const shared = (init: PaneDoubleInit = {}) =>
  createPaneDouble({
    presence: presenceOf(["other"]),
    methods: SUGGESTION_METHODS,
    snapshot: { selfUser: SELF, ...init.snapshot },
    ...init,
    handlers: {
      "session.suggestions.list": () => ({ suggestions: [suggestion("one")], role: "owner" }),
      ...init.handlers,
    },
  });

const ids = (pane: ReturnType<typeof createPaneDouble>) =>
  pane.features.suggestions().rows.map(({ id }) => id);

describe("suggestions", () => {
  it("reads them for the selected session only while somebody else is present", async () => {
    const pane = shared({ presence: presenceOf([]) });
    await vi.waitFor(() => expect(pane.features.menu.model()).not.toBeNull());
    expect(pane.features.hasMultipleIdentities()).toBe(false);
    expect(pane.calls("session.suggestions.list")).toHaveLength(0);

    pane.presence.set(presenceOf(["other"]));
    pane.emit("presence", { presence: [] });
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    expect(pane.features.suggestions()).toMatchObject({ role: "owner", canResolve: true });
    expect(pane.calls("session.suggestions.list")[0]?.[1]).toMatchObject({
      sessionKey: SESSION_KEY,
    });

    pane.presence.set(presenceOf([]));
    pane.emit("presence", { presence: [] });
    expect(ids(pane)).toEqual([]);
  });

  it("adds the draft as a suggestion, and keeps the draft when that fails", async () => {
    let fail = true;
    const pane = shared({
      handlers: {
        "session.suggestions.add": ({ text }) => {
          if (fail) {
            throw new Error("suggestion denied");
          }
          return { suggestion: suggestion("mine", { text: String(text) }) };
        },
      },
    });
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    const report = vi.fn();
    pane.host.setRecoverableChatError = report;
    pane.host.chatMessage = "Try the other branch";
    const first = pane.features.addCurrentSessionSuggestion();
    expect(pane.features.suggestions().adding).toBe(true);
    await first;
    expect(report).toHaveBeenCalledWith("suggestion denied", expect.any(Error));
    expect(pane.host.chatMessage).toBe("Try the other branch");

    fail = false;
    await pane.features.addCurrentSessionSuggestion();
    expect(pane.host.chatMessage).toBe("");
    expect(ids(pane)).toEqual(["one", "mine"]);
    expect(pane.features.suggestions().adding).toBe(false);
  });

  it("removes a suggestion that another person resolved", async () => {
    const pane = shared();
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    pane.emit("session.suggestion", { action: "added", suggestion: suggestion("two") });
    expect(ids(pane)).toEqual(["one", "two"]);
    pane.emit("session.suggestion", {
      action: "added",
      suggestion: suggestion("elsewhere", { sessionKey: "agent:main:elsewhere" }),
    });
    expect(ids(pane)).toEqual(["one", "two"]);
    pane.emit("session.suggestion", {
      action: "resolved",
      suggestion: suggestion("one", { state: "accepted" }),
    });
    expect(ids(pane)).toEqual(["two"]);
  });

  it("puts a suggestion into the draft, and restores the draft when that is refused", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = shared({ handlers: { "session.suggestions.resolve": () => answer.promise } });
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    const report = vi.fn();
    pane.host.setRecoverableChatError = report;
    pane.host.chatMessage = "My draft";
    const resolving = pane.features.resolveSessionSuggestion(suggestion("one"), "edit");
    expect(pane.host.chatMessage).toBe("Text of one");
    expect(pane.features.suggestions().busy.has("one")).toBe(true);
    await pane.features.resolveSessionSuggestion(suggestion("one"), "edit");
    expect(pane.calls("session.suggestions.resolve")).toHaveLength(1);
    answer.reject(
      new GatewayRequestError({ code: "INVALID_REQUEST", message: "already resolved" }),
    );
    await resolving;
    expect(pane.host.chatMessage).toBe("My draft");
    expect(report).toHaveBeenCalledOnce();
    expect(pane.features.suggestions().busy.size).toBe(0);
  });

  it("hides a dismissed suggestion at once and shows it again after a failure", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = shared({ handlers: { "session.suggestions.resolve": () => answer.promise } });
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    pane.host.setRecoverableChatError = vi.fn();
    const beforeHide = vi.fn(() => expect(ids(pane)).toEqual(["one"]));
    const resolving = pane.features.resolveSessionSuggestion(
      suggestion("one"),
      "dismiss",
      beforeHide,
    );
    expect(beforeHide).toHaveBeenCalledOnce();
    expect(ids(pane)).toEqual([]);
    answer.reject(new Error("offline"));
    await resolving;
    expect(ids(pane)).toEqual(["one"]);
  });

  it("forgets the answer of a connection that ended", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = shared({ handlers: { "session.suggestions.list": () => answer.promise } });
    await vi.waitFor(() => expect(pane.calls("session.suggestions.list")).toHaveLength(1));
    pane.disconnect();
    answer.resolve({ suggestions: [suggestion("late")], role: "owner" });
    await vi.dynamicImportSettled();
    expect(ids(pane)).toEqual([]);
  });
});

describe("typing", () => {
  const typing = (id: string, more: Record<string, unknown> = {}) => ({
    sessionKey: SESSION_KEY,
    sessionId: SESSION_ID,
    agentId: "main",
    actor: { type: "human", id, label: id },
    typing: true,
    ts: 1,
    ...more,
  });

  async function start(init: PaneDoubleInit = {}) {
    const pane = shared(init);
    await vi.waitFor(() => expect(ids(pane)).toEqual(["one"]));
    vi.useFakeTimers();
    return pane;
  }

  it("shows other people until they stop, leave or fall silent", async () => {
    const pane = await start({ presence: presenceOf(["other", "third"]) });
    pane.emit("session.typing", typing("self"));
    pane.emit("session.typing", typing("other", { sessionKey: "agent:main:elsewhere" }));
    expect(pane.features.typingViews()).toEqual([]);

    pane.emit("session.typing", typing("other", { preview: "Hello", cursor: 5 }));
    pane.emit("session.typing", typing("third"));
    expect(pane.features.typingViews()).toMatchObject([
      { id: "other", preview: "Hello", cursor: 5 },
      { id: "third" },
    ]);
    pane.emit("session.typing", typing("third", { typing: false }));
    expect(pane.features.typingViews()).toHaveLength(1);

    pane.presence.set(presenceOf(["third"]));
    pane.emit("presence", { presence: [] });
    expect(pane.features.typingViews()).toEqual([]);

    pane.emit("session.typing", typing("third"));
    expect(pane.features.typingViews()).toHaveLength(1);
    vi.advanceTimersByTime(60_000);
    expect(pane.features.typingViews()).toEqual([]);
  });

  it("sends the first change at once and the latest of the following ones later", async () => {
    const pane = await start();
    pane.features.sendTypingState(true, "H", 1);
    pane.features.sendTypingState(true, "He", 2);
    pane.features.sendTypingState(true, "Hel", 3);
    expect(pane.calls("session.typing")).toHaveLength(1);
    vi.advanceTimersByTime(5_000);
    expect(pane.calls("session.typing").map(([, params]) => params)).toEqual([
      expect.objectContaining({ typing: true, preview: "H", cursor: 1 }),
      expect.objectContaining({ typing: true, preview: "Hel", cursor: 3 }),
    ]);
    pane.features.sendTypingState(false);
    expect(pane.calls("session.typing").at(-1)?.[1]).toEqual(
      expect.objectContaining({ typing: false }),
    );
    pane.features.sendTypingState(true, "late", 4);
    pane.features.sendTypingState(true, "later", 5);
    pane.close();
    vi.advanceTimersByTime(5_000);
    expect(pane.calls("session.typing")).toHaveLength(4);
  });
});

describe("sharing", () => {
  const METHODS = [
    "session.members.listEvidence",
    "session.members.add",
    "session.members.remove",
    "session.visibility.set",
    "session.publicShare.set",
  ];
  const members = (...names: string[]) => ({
    sessionKey: SESSION_KEY,
    owner: { type: "human", id: "self", label: "Self" },
    members: names.map((identityId) => ({ identityId, addedBy: "self", addedAt: 1 })),
    identities: [],
    role: "owner",
    allowedVisibilities: ["shared", "read-only"],
  });
  const row = sessionRow({ sharingRole: "owner", visibility: "shared" });

  async function start(init: PaneDoubleInit = {}) {
    const pane = createPaneDouble({
      rows: [row],
      methods: METHODS,
      snapshot: { selfUser: SELF },
      ...init,
      handlers: { "session.members.listEvidence": () => members("other"), ...init.handlers },
    });
    await pane.listSessions();
    expect(pane.features.header()?.session?.sharingRole).toBe("owner");
    return pane;
  }
  const current = (pane: Awaited<ReturnType<typeof start>>) => {
    const session = pane.features.header()?.session;
    if (!session) {
      throw new Error("no session");
    }
    return session;
  };

  it("loads the members and changes them", async () => {
    let names = ["other"];
    const pane = await start({
      handlers: {
        "session.members.listEvidence": () => members(...names),
        "session.members.add": ({ identityId }) => {
          names = [...names, String(identityId)];
          return members(...names);
        },
      },
    });
    expect(pane.features.sharing.stateOf(SESSION_KEY)).toBeUndefined();
    await pane.features.sharing.load(current(pane));
    expect(pane.features.sharing.stateOf(SESSION_KEY)?.result?.members).toHaveLength(1);
    const outcome = await pane.features.sharing.mutate(current(pane), {
      identityId: "third",
      member: true,
    });
    expect(outcome).toEqual({ status: "success" });
    expect(pane.calls("session.members.add")[0]?.[1]).toMatchObject({
      sessionKey: SESSION_KEY,
      agentId: "main",
      identityId: "third",
    });
    expect(pane.features.sharing.stateOf(SESSION_KEY)?.result?.members).toHaveLength(2);
  });

  it("keeps the members when a change fails, and reports the error", async () => {
    const pane = await start({
      handlers: {
        "session.members.remove": () => {
          throw new Error("not allowed");
        },
      },
    });
    await pane.features.sharing.load(current(pane));
    const outcome = await pane.features.sharing.mutate(current(pane), {
      identityId: "other",
      member: false,
    });
    expect(outcome).toEqual({ status: "failed", error: "not allowed" });
    expect(pane.features.sharing.stateOf(SESSION_KEY)).toMatchObject({
      loading: false,
      error: "not allowed",
    });
    expect(pane.features.sharing.stateOf(SESSION_KEY)?.result?.members).toHaveLength(1);
    expect(pane.errors).toEqual([{ message: "not allowed", expected: false }]);
  });

  it("publishes the session after a confirmation, and copies its link", async () => {
    TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    onTestFinished(() => void vi.unstubAllGlobals());
    let publicShare: unknown;
    const pane = await start({
      handlers: {
        "session.members.listEvidence": () => ({ ...members("other"), publicShare }),
        "session.publicShare.set": () => {
          publicShare = { sharedAt: 1, sharedBy: "self" };
          return { sessionKey: SESSION_KEY, sessionId: SESSION_ID, publicShare };
        },
      },
    });
    const { sharing } = pane.features;
    await sharing.load(current(pane));
    expect((await sharing.copyPublicLink(current(pane))).status).toBe("unavailable");
    const answerDialog = async (confirmed: boolean) => {
      const dialogs = TestBed.inject(DialogService);
      const publishing = sharing.setPublicShare(current(pane), true);
      await vi.waitFor(() => expect(dialogs.active()?.kind).toBe("confirm"));
      expect(sharing.stateOf(SESSION_KEY)?.loading).toBe(true);
      const dialog = dialogs.active();
      if (confirmed && dialog?.kind === "confirm") {
        dialog.confirm();
      } else {
        dialog?.cancel();
      }
      return publishing;
    };
    await answerDialog(false);
    expect(pane.calls("session.publicShare.set")).toHaveLength(0);
    expect(sharing.stateOf(SESSION_KEY)?.loading).toBe(false);
    expect(await answerDialog(true)).toEqual({ status: "success" });
    expect(pane.calls("session.publicShare.set")[0]?.[1]).toMatchObject({
      sessionKey: SESSION_KEY,
      expectedSessionId: SESSION_ID,
    });
    expect(await sharing.copyPublicLink(current(pane))).toEqual({ status: "success" });
    expect(write).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\/gateway\.test\//u));
  });

  it("does not ask for what the gateway or the role does not allow", async () => {
    const pane = await start({ methods: ["session.members.listEvidence"] });
    const denied = await pane.features.sharing.mutate(current(pane), {
      identityId: "third",
      member: true,
    });
    expect(denied.status).toBe("unavailable");
    expect(await pane.features.sharing.mutate(current(pane), { visibility: "shared" })).toEqual({
      status: "unchanged",
    });
    expect(pane.calls("session.members.add", "session.visibility.set")).toHaveLength(0);
    expect(pane.features.header()?.sharing?.memberAddDisabledReason).toBeTruthy();
  });

  it("drops an answer that arrives after the connection ended", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({
      handlers: { "session.members.listEvidence": () => answer.promise },
    });
    const loading = pane.features.sharing.load(current(pane));
    expect(pane.features.sharing.stateOf(SESSION_KEY)?.loading).toBe(true);
    pane.disconnect();
    answer.resolve(members("other"));
    await loading;
    expect(pane.features.sharing.stateOf(SESSION_KEY)?.result).toBeUndefined();
  });

  it("reads the members again on a new connection", async () => {
    let names = ["other"];
    const pane = await start({
      handlers: { "session.members.listEvidence": () => members(...names) },
    });
    await pane.features.sharing.load(current(pane));
    names = ["other", "third"];
    pane.disconnect();
    expect(pane.features.sharing.stateOf(SESSION_KEY)).toBeUndefined();
    pane.reconnect();
    await vi.waitFor(() =>
      expect(pane.features.sharing.stateOf(SESSION_KEY)?.result?.members).toHaveLength(2),
    );
  });

  it("reads the members again after a change by somebody else", async () => {
    let names = ["other"];
    const pane = await start({
      handlers: { "session.members.listEvidence": () => members(...names) },
    });
    await pane.features.sharing.load(current(pane));
    names = ["other", "third"];
    pane.emit("sessions.changed", { reason: "sharing", sessionKey: SESSION_KEY, agentId: "main" });
    await vi.waitFor(() =>
      expect(pane.features.sharing.stateOf(SESSION_KEY)?.result?.members).toHaveLength(2),
    );
  });
});

import type { SessionsPatchParams } from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { BoardSnapshot } from "@openclaw/gateway-protocol";
import { t } from "@ui/i18n/index.ts";
import { createNullBoardProvider } from "@ui/lib/board/provider.ts";
import { consumePaneSessionHandoff } from "@ui/pages/chat/chat-pane-shared.ts";
import { describe, expect, it, vi } from "vitest";
import { loadFailedReply } from "../platform/chat-failed-reply-loader";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

const NEXT = "agent:main:next";
const done = (more: Partial<GatewaySessionRow> = {}) => sessionRow({ status: "done", ...more });

function openPane(
  init: Parameters<typeof createChatPaneApplication>[0] &
    Parameters<ReturnType<typeof createChatPaneApplication>["openChatPane"]>[0] = {},
) {
  const { rows = [done()], handlers, methods = [], agentModel, ...inputs } = init;
  const application = createChatPaneApplication({
    rows,
    agentModel,
    methods: ["sessions.create", "sessions.reset", ...methods],
    handlers: {
      "sessions.create": () => ({ ok: true, key: NEXT, sessionId: "next" }),
      ...handlers,
    },
  });
  return { ...application, ...application.openChatPane(inputs) };
}

/** A dashboard with one tab. */
function dashboard() {
  const provider = createNullBoardProvider(SESSION_KEY);
  const snapshot = provider.snapshot$.value;
  const shown = { ...snapshot, tabs: [{ tabId: "main", title: "Main" }] } as BoardSnapshot;
  return Object.assign(provider, {
    snapshot$: { value: shown, subscribe: () => () => undefined },
  });
}

describe("a new session from the conversation", () => {
  it("takes along what was not sent", async () => {
    const page = openPane();
    await settle();
    page.host.handleChatDraftChange("Not sent", []);
    page.host.chatReplyTarget = { kind: "id", id: "m1" } as never;

    expect(await page.host.createChatSession?.()).toBe(true);

    expect(page.calls("sessions.create")[0]?.params).toMatchObject({ agentId: "main" });
    expect(page.inputs.onPaneSessionChange()).toHaveBeenCalledWith("single", NEXT);
    expect(consumePaneSessionHandoff(page.context, "single", NEXT)).toMatchObject({
      draft: "Not sent",
      replyTarget: { id: "m1" },
    });
  });

  it("is refused without the permission, and says why", async () => {
    const page = openPane();
    const { hello } = page.gateway.snapshot;
    page.publish({ hello: hello && { ...hello, auth: { role: "operator", scopes: [] } } });
    await settle();
    expect(await page.host.createChatSession?.()).toBe(false);
    expect(page.pane.chatProps().error).toBeTruthy();
    expect(page.calls("sessions.create")).toEqual([]);
  });

  it("waits for the run to end", async () => {
    const page = openPane({
      rows: [sessionRow({ status: "running", activeRunIds: ["run"], hasActiveRun: true })],
    });
    await settle();
    page.host.chatRunId = "run";
    expect(await page.host.createChatSession?.()).toBe(false);
    expect(page.pane.chatProps().error).toBe(t("chat.sendErrors.newSessionBusy"));
  });

  it("is not opened when the connection was lost meanwhile", async () => {
    const answer = Promise.withResolvers<unknown>();
    const page = openPane({ handlers: { "sessions.create": () => answer.promise } });
    await settle();
    const created = page.host.createChatSession?.();
    await vi.waitFor(() => expect(page.calls("sessions.create")).toHaveLength(1));
    page.disconnect();
    page.reconnect();
    answer.resolve({ ok: true, key: NEXT, sessionId: "next" });

    expect(await created).toBe(false);
    await settle();
    expect(page.inputs.onPaneSessionChange()).not.toHaveBeenCalled();
    expect(page.host.chatError).toBeNull();
  });

  it("reports a failure", async () => {
    const page = openPane({
      handlers: { "sessions.create": () => Promise.reject(new Error("No room")) },
    });
    await settle();
    expect(await page.host.createChatSession?.()).toBe(false);
    expect(page.pane.chatProps().error).toContain("No room");
    expect(page.inputs.onPaneSessionChange()).not.toHaveBeenCalled();
  });
});

describe("clearing a conversation with a dashboard", () => {
  it("asks first", async () => {
    const page = openPane({ boardProvider: dashboard() });
    await settle();
    expect(page.pane.resetConfirmation()).toBeNull();
    const answer = page.host.confirmConversationReset?.();
    expect(page.host.confirmConversationReset?.()).toBe(answer);

    page.pane.resetConfirmation()?.onResolve(true);
    expect(await answer).toBe(true);
    expect(page.pane.resetConfirmation()).toBeNull();
  });

  it("does nothing when the pane was hidden before the answer", async () => {
    const page = openPane({ boardProvider: dashboard() });
    await settle();
    const cleared = page.host.createChatSession?.();
    await vi.waitFor(() => expect(page.pane.resetConfirmation()).not.toBeNull());
    page.element.presented = false;
    expect(await cleared).toBe(false);
    expect(page.calls("sessions.reset", "sessions.create")).toEqual([]);
  });

  it("keeps the session with its dashboard", async () => {
    const page = openPane({
      boardProvider: dashboard(),
      handlers: { "sessions.reset": () => ({ ok: true, key: SESSION_KEY, entry: {} }) },
    });
    await settle();
    const cleared = page.host.createChatSession?.();
    await vi.waitFor(() => expect(page.pane.resetConfirmation()).not.toBeNull());
    page.pane.resetConfirmation()?.onResolve(true);
    await cleared;
    expect(page.calls("sessions.reset")).toHaveLength(1);
    expect(page.calls("sessions.create")).toEqual([]);
  });

  it("needs no question without a dashboard", async () => {
    const page = openPane();
    await settle();
    expect(await page.host.confirmConversationReset?.()).toBe(true);
  });
});

describe("a session that takes no messages", () => {
  it("shows a task of an agent with the way to its parent", async () => {
    const key = "agent:main:subagent:child";
    const page = openPane({
      rows: [done({ key, parentSessionKey: SESSION_KEY })],
      sessionKey: key,
    });
    await settle();
    const { disabledBanner, canSend } = page.pane.composerAccess.availability();
    expect(canSend).toBe(false);
    expect(disabledBanner).toMatchObject({
      kind: "composer-replacement",
      presentation: "compact",
      title: t("chat.subagentViewOnly"),
    });
    disabledBanner?.onAction?.();
    expect(page.inputs.onPaneSessionChange()).toHaveBeenCalledWith("single", SESSION_KEY);

    page.inputs.subagentReader.set({ onBack: () => undefined });
    expect(page.pane.composerAccess.availability().disabledBanner?.presentation).toBe("hidden");
  });

  it("has the button to stop a task once: in the notice, or in the header", async () => {
    const key = "agent:main:subagent:child";
    const page = openPane({
      rows: [
        done({
          key,
          parentSessionKey: SESSION_KEY,
          status: "running",
          hasActiveRun: true,
          activeRunIds: ["child-run"],
        }),
      ],
      sessionKey: key,
    });
    await settle();
    const banner = () => page.pane.chatProps().disabledBanner;
    expect(banner()?.stop?.onAbort).toBeTypeOf("function");
    expect(page.core.runStop()).toBeUndefined();

    page.inputs.subagentReader.set({ onBack: () => undefined });
    expect(banner()?.stop).toBeUndefined();
    expect(page.core.runStop()?.onAbort).toBeTypeOf("function");
  });

  it("restores the archived session that is on screen, and no later one", async () => {
    const page = openPane({ rows: [done({ archived: true, sharingRole: "owner" })] });
    await settle();
    const { disabledBanner } = page.pane.composerAccess.availability();
    expect(disabledBanner).toMatchObject({
      text: t("chat.archivedSessionDisabled"),
      actionLabel: t("common.unarchive"),
    });

    disabledBanner?.onAction?.();
    await settle();
    const [call] = page.calls("sessions.patch");
    expect(call?.params as Partial<SessionsPatchParams>).toMatchObject({
      key: SESSION_KEY,
      archived: false,
      expectedSessionId: SESSION_ID,
    });
  });

  it("says why an archived session cannot be restored", async () => {
    const page = openPane({ rows: [done({ archived: true })] });
    const { hello } = page.gateway.snapshot;
    page.publish({
      hello: hello && { ...hello, auth: { role: "operator", scopes: ["operator.read"] } },
    });
    await settle();
    const { disabledBanner } = page.pane.composerAccess.availability();
    expect(disabledBanner?.disabledReason).toBeTruthy();
    disabledBanner?.onAction?.();
    await settle();
    expect(page.calls("sessions.patch")).toEqual([]);
  });
});

describe("recovery of a failed run", () => {
  const failed = done({ status: "failed", lastRunId: "run-1", updatedAt: Date.now() });

  it("offers it only for a failure, once the view of a failure was loaded", async () => {
    await loadFailedReply();
    const page = openPane({ agentModel: "openai/gpt-5" });
    await settle();
    expect(page.pane.chatProps()).not.toHaveProperty("onRetryRun");

    page.setRows([failed]);
    await page.sessions.refresh({ force: true });
    await settle();
    const props = page.pane.chatProps() as { onRetryRun?: (runId: string) => void };
    expect(props.onRetryRun).toBeTypeOf("function");

    props.onRetryRun?.("another");
    await settle();
    expect(page.calls("chat.send")).toEqual([]);
    props.onRetryRun?.("run-1");
    await vi.waitFor(() => expect(page.calls("chat.send")).toHaveLength(1));
  });

  it("opens a new session that goes on after an update", async () => {
    await loadFailedReply();
    const page = openPane({ rows: [failed] });
    await settle();
    const props = page.pane.chatProps() as {
      onStartNewSession?: (runId: string, summary?: string) => void;
    };
    props.onStartNewSession?.("run-1", "What was done");
    await vi.waitFor(() =>
      expect(page.inputs.onPaneSessionChange()).toHaveBeenCalledWith("single", NEXT),
    );
    expect(page.calls("sessions.create")[0]?.params.message).toContain("What was done");

    props.onStartNewSession?.("run-1");
    expect(page.context.navigate).toHaveBeenCalledWith("new-session", expect.anything());
  });
});

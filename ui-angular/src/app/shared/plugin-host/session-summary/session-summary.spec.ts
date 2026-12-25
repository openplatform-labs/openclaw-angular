import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { AgentIdentityResult, AgentsListResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { i18n, t } from "@ui/i18n/index.ts";
import {
  type AgentIdentityCapability,
  createAgentIdentityCapability,
} from "@ui/lib/agents/identity.ts";
import type { ChatHistoryResponse } from "@ui/pages/chat/chat-history-snapshot.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { PluginSessionSummary } from "./session-summary";

type Pending = {
  readonly params: unknown;
  readonly resolve: (history: ChatHistoryResponse) => void;
  readonly reject: (error: unknown) => void;
};
const HELLO = {
  type: "hello-ok" as const,
  protocol: 1,
  auth: { role: "operator", scopes: ["operator.sessions.read"] },
};
const textBlock = (text: string, phase?: string) => ({
  type: "text",
  text,
  ...(phase ? { textSignature: JSON.stringify({ v: 1, phase }) } : {}),
});
const history = (text: string): ChatHistoryResponse => ({
  messages: [{ role: "assistant", content: [textBlock(text)] }],
});

/** A gateway that keeps every history request open until the test answers it. */
function connect(
  identity?: () => AgentIdentityResult,
  progress: () => Promise<unknown> = async () => ({ card: null }),
) {
  const requests: Pending[] = [];
  const request = vi.fn((method: string, params?: unknown): Promise<unknown> => {
    if (method === "chat.history") {
      return new Promise((resolve, reject) => requests.push({ params, resolve, reject }));
    }
    if (method === "agent.identity.get" && identity) {
      return Promise.resolve(identity());
    }
    return method === "progressCard.get"
      ? progress()
      : Promise.reject(new Error(`Unexpected method: ${method}`));
  });
  const online = (client = createTestGatewayClient(request)) =>
    createApplicationGatewaySnapshot({ client, phase: "connected", hello: HELLO });
  const source = createApplicationGateway(online());
  let seq = 0;
  const emit = (event: string, payload: unknown = {}) => {
    seq += 1;
    source.publishEvent({ type: "event", event, seq, payload });
    flush();
  };
  return {
    gateway: source.gateway,
    requests,
    emit,
    message: (event = "session.message", sessionKey = "agent:main:one", agentId = "main") =>
      emit(event, { sessionKey, agentId }),
    calls: (method: string) => request.mock.calls.filter(([name]) => name === method),
    reconnect: () => {
      source.publish(createApplicationGatewaySnapshot({ phase: "reconnecting" }));
      flush();
      Object.assign(source.gateway, {
        connectionRevision: source.gateway.connectionRevision + 1,
      });
      source.publish(online());
      flush();
    },
  };
}

function setup(...options: Parameters<typeof connect>) {
  const connection = connect(...options);
  const { gateway, requests } = connection;
  const view = mountView(PluginSessionSummary, {
    gateway: gateway as ApplicationGateway,
    agentIdentity: (options[0]
      ? createAgentIdentityCapability(gateway)
      : null) as AgentIdentityCapability | null,
    agents: [] as AgentsListResult["agents"],
    session: { sessionKey: "agent:main:one", agentId: "main" },
    presented: true,
  });
  const text = () => view.host.textContent ?? "";
  const shown = (value: string) => waitFor(() => expect(text()).toContain(value));
  const reply = async (index: number, value: string, data = history(value)) => {
    await waitFor(() => expect(requests).toHaveLength(index + 1));
    requests[index]?.resolve(data);
    await shown(value);
  };
  return {
    ...connection,
    ...view,
    text,
    shown,
    reply,
    find: <T extends Element = Element>(selector: string) => view.host.querySelector<T>(selector),
    retry: () => {
      view.host.querySelector<HTMLButtonElement>(".plugin-session-summary > button")?.click();
      flush();
    },
  };
}

const HISTORY_ERROR = ".plugin-session-summary__history [role=alert]";
const messages = (host: Element) => host.querySelectorAll(".plugin-session-summary__message");

function useClock() {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
}
const advance = async (milliseconds: number) => {
  await vi.advanceTimersByTimeAsync(milliseconds);
  flush();
};

describe("openclaw-plugin-session-summary", () => {
  beforeEach(() => i18n.setLocale("en"));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps history available while progress loads, fails, and retries", async () => {
    const pending = createDeferred<{ card: null }>();
    const retry = createDeferred<{ card: null }>();
    const read = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValueOnce(retry.promise);
    const view = setup(undefined, read);
    await view.reply(0, "Independent history");
    expect(view.text()).toContain(t("sessionProgressCard.widgetLoading"));
    pending.reject(new Error("Progress unavailable"));
    await waitFor(() =>
      expect(view.find(".plugin-session-summary__progress [role=alert]")).not.toBeNull(),
    );
    expect(view.text()).toContain("Independent history");

    view.retry();
    await view.shown(t("sessionProgressCard.widgetLoading"));
    expect(view.text()).toContain("Independent history");
    retry.resolve({ card: null });
    await waitFor(() => expect(view.find(".plugin-session-summary__progress")).toBeNull());
    expect(view.text()).toContain("Independent history");
  });

  it("refreshes visible message avatars from identity and stops hydrating while hidden", async () => {
    let avatar = "data:image/png;base64,aWRlbnRpdHk=";
    const view = setup(() => ({ agentId: "main", name: "Main", avatar }));
    view.set({
      agents: [
        { id: "main", identity: { avatarUrl: "data:image/png;base64,cm9zdGVy" } },
        { id: "unused" },
      ],
    });
    const avatarLoaded = () =>
      waitFor(() =>
        expect(view.find("openclaw-agent-avatar img")?.getAttribute("src")).toBe(avatar),
      );
    await view.reply(0, "Agent response");
    await avatarLoaded();
    const identityRequests = () => view.calls("agent.identity.get");
    expect(identityRequests().map(([, params]) => params)).toEqual([{ agentId: "main" }]);

    avatar = "data:image/png;base64,bmV3";
    const replacement = createAgentIdentityCapability(view.gateway);
    replacement.invalidate(["main"]);
    view.set({ agentIdentity: replacement });
    await avatarLoaded();
    avatar = "data:image/png;base64,bmV3ZXI=";
    replacement.invalidate(["main"]);
    await avatarLoaded();

    view.set({ presented: false });
    const before = identityRequests().length;
    replacement.invalidate(["main"]);
    await Promise.resolve();
    flush();
    expect(view.find("openclaw-agent-avatar")).toBeNull();
    expect(identityRequests()).toHaveLength(before);
  });

  it.each(["session", "agent", "connection", "gateway"] as const)(
    "does not show another owner's transcript when the %s changes",
    async (change) => {
      const view = setup();
      await view.reply(0, "Previous owner transcript");
      const drawn: string[] = [];
      const observer = new MutationObserver(() => drawn.push(view.text()));
      observer.observe(view.host, { childList: true, characterData: true, subtree: true });
      onTestFinished(() => observer.disconnect());
      let next: Pending[] = view.requests;
      let index = 1;
      if (change === "gateway") {
        const replacement = connect();
        next = replacement.requests;
        index = 0;
        view.set({ gateway: replacement.gateway });
      } else if (change === "session") {
        view.set({ session: { sessionKey: "agent:main:two", agentId: "main" } });
      } else if (change === "agent") {
        view.set({ session: { sessionKey: "agent:main:one", agentId: "other" } });
      } else {
        view.reconnect();
      }
      await waitFor(() => expect(next).toHaveLength(index + 1));
      expect(drawn.length).toBeGreaterThan(0);
      expect(drawn.every((text) => !text.includes("Previous owner transcript"))).toBe(true);
      next[index]?.resolve(history("Current owner transcript"));
      await view.shown("Current owner transcript");
    },
  );

  it("normalizes visible message text without reviving commentary or tool output", async () => {
    const view = setup();
    const context = 'Context: ⟦openclaw:ctx⟧\n{"internal": "hidden-envelope"}';
    await view.reply(0, "Visible answer", {
      messages: [
        { role: "user", content: `Visible request\n\n${context}` },
        { role: "assistant", phase: "commentary", content: "Hidden commentary" },
        { role: "toolResult", content: "Hidden tool output" },
        {
          role: "assistant",
          senderLabel: "Reviewer",
          content: [
            textBlock("Hidden legacy text"),
            textBlock("Hidden phased commentary", "commentary"),
            textBlock(
              `Visible **answer**\nMEDIA:https://example.com/proof.png\n\n${context}`,
              "final_answer",
            ),
          ],
        },
        { role: "assistant", content: context },
      ],
    });
    expect(view.text()).toContain("Visible request");
    expect(view.text()).toContain("Reviewer");
    expect(messages(view.host)).toHaveLength(2);
    expect(view.find(".sidebar-markdown strong")?.textContent).toBe("answer");
    expect(view.text()).not.toMatch(/Hidden|hidden-envelope|openclaw:ctx|MEDIA:|proof\.png/u);
  });

  it("retains its successful history and cursor when retrying a failed refresh", async () => {
    useClock();
    const view = setup();
    await view.reply(0, "Retained reply", {
      ...history("Retained reply"),
      deltaCursor: "last-successful",
    });

    view.message();
    await advance(5_000);
    await waitFor(() => expect(view.requests).toHaveLength(2));
    view.requests[1]?.reject(new Error("History read unavailable"));
    await waitFor(() => expect(view.find(HISTORY_ERROR)).not.toBeNull());
    expect(view.text()).not.toContain("Retained reply");

    view.retry();
    await advance(0);
    await waitFor(() => expect(view.requests).toHaveLength(3));
    expect(view.requests[2]?.params).toMatchObject({ cursor: "last-successful" });
    await waitFor(() => {
      expect(view.text()).toContain("Retained reply");
      expect(view.find(HISTORY_ERROR)).toBeNull();
    });
    await view.reply(2, "Recovered reply");
    expect(view.text()).not.toContain("Retained reply");
  });

  it("keeps the focus of its retry button, and gives it to the messages after a success", async () => {
    useClock();
    const view = setup();
    await waitFor(() => expect(view.requests).toHaveLength(1));
    view.requests[0]?.reject(new Error("History read unavailable"));
    await waitFor(() => expect(view.find(HISTORY_ERROR)).not.toBeNull());
    const button = view.find<HTMLButtonElement>(".plugin-session-summary > button")!;
    button.focus();
    const retryOnce = async (requests: number) => {
      view.retry();
      view.retry();
      await advance(0);
      await waitFor(() => expect(view.requests).toHaveLength(requests));
      expect(button.getAttribute("aria-busy")).toBe("true");
      expect(document.activeElement).toBe(button);
    };

    await retryOnce(2);
    view.requests[1]?.reject(new Error("Still unavailable"));
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBeNull());
    expect(document.activeElement).toBe(button);
    expect(view.find(HISTORY_ERROR)).not.toBeNull();

    await advance(15_000);
    await retryOnce(3);
    await view.reply(2, "Recovered reply");
    await waitFor(() => expect(button.isConnected).toBe(false));
    expect(document.activeElement).toBe(view.find(".plugin-session-summary__history"));
  });

  it("ignores summary-only changes and retains paced transcript catch-up", async () => {
    useClock();
    const view = setup();
    await view.reply(0, "Initial reply");

    view.message("session.message", "agent:other:one", "other");
    view.message("chat");
    view.emit("sessions.changed", {
      sessionKey: "agent:main:one",
      agentId: "main",
      reason: "activity-summary",
    });
    await advance(5_000);
    expect(view.requests).toHaveLength(1);

    view.message();
    await advance(4_000);
    expect(view.requests).toHaveLength(1);
    await advance(1_000);
    await waitFor(() => expect(view.requests).toHaveLength(2));
    expect(view.text()).toContain("Initial reply");
    view.message("sessions.changed");
    view.message("sessions.changed");
    expect(view.requests).toHaveLength(2);
    view.requests[1]?.resolve(history("Intermediate reply"));
    await advance(0);
    expect(view.requests).toHaveLength(2);
    await advance(5_000);
    await view.reply(2, "Final reply");
    expect(view.text()).not.toContain("Initial reply");

    view.set({ presented: false });
    view.message();
    await advance(10_000);
    expect(view.requests).toHaveLength(3);
    expect(view.text().trim()).toBe("");
    view.set({ presented: true });
    await view.reply(3, "Reply received while hidden");
  });

  it("catches up with cursors, keeps a bounded tail, and replaces it after a reset", async () => {
    useClock();
    const view = setup();
    const message = (seq: number) => ({
      role: "assistant",
      content: [textBlock(`Reply ${seq}.`)],
      __openclaw: { id: `reply-${seq}`, seq },
    });
    const sessionInfo = { key: "agent:main:one", sessionId: "one", kind: "direct" as const };
    await view.reply(0, "Reply 20.", {
      messages: Array.from({ length: 20 }, (_, index) => message(index + 1)),
      deltaCursor: "cursor-20",
      sessionInfo,
    });

    view.message();
    await advance(5_000);
    expect(view.requests[1]?.params).toMatchObject({ cursor: "cursor-20", maxChars: 12000 });
    await view.reply(1, "Reply 21.", {
      kind: "delta",
      deltaCursor: "cursor-21",
      sessionInfo,
      messages: [20, 21].map((seq) => ({
        sessionKey: sessionInfo.key,
        messageId: `reply-${seq}`,
        messageSeq: seq,
        message: message(seq),
      })),
    });
    expect(view.text()).toContain("Reply 2.");
    expect(view.text()).not.toContain("Reply 1.");
    expect(messages(view.host)).toHaveLength(20);

    view.message("sessions.changed");
    await advance(5_000);
    expect(view.requests[2]?.params).toMatchObject({ cursor: "cursor-21" });
    view.requests[2]?.resolve({
      kind: "delta",
      deltaCursor: "unchanged",
      sessionInfo,
      messages: [],
    });
    await advance(0);
    expect(messages(view.host)).toHaveLength(20);

    view.message("sessions.changed");
    await advance(5_000);
    expect(view.requests[3]?.params).toMatchObject({ cursor: "unchanged" });
    view.requests[3]?.resolve({ kind: "reset" });
    await waitFor(() => expect(view.requests).toHaveLength(5));
    expect(view.requests[4]?.params).not.toHaveProperty("cursor", "unchanged");
    view.requests[4]?.resolve({ ...history("Replacement branch"), deltaCursor: "replacement" });
    await view.shown("Replacement branch");
    expect(view.text()).not.toContain("Reply 21.");
  });

  it("asks for no more progress after its removal", async () => {
    const view = setup();
    await view.reply(0, "Initial reply");
    const progressRequests = () => view.calls("progressCard.get");
    expect(progressRequests()).toHaveLength(1);

    view.set({ session: { sessionKey: "agent:main:one", agentId: "main" } });
    view.unmount();
    view.emit("progressCard.changed", { sessionKey: "agent:main:one", revision: 2 });
    await Promise.resolve();
    expect(view.requests).toHaveLength(1);
    expect(progressRequests()).toHaveLength(1);
  });

  it("rejects an old session response and reloads after a reconnect", async () => {
    const view = setup();
    await waitFor(() => expect(view.requests).toHaveLength(1));
    view.set({ session: { sessionKey: "agent:main:two", agentId: "main" } });
    await view.reply(1, "Second session");
    view.requests[0]?.resolve(history("Stale first session"));
    await Promise.resolve();
    flush();
    expect(view.text()).not.toContain("Stale first session");
    view.message();
    expect(view.requests).toHaveLength(2);

    view.reconnect();
    await view.reply(2, "Reconnected session");
  });

  it("keeps the saved plan but reports unknown runtime during a failed refresh", async () => {
    useClock();
    const card = {
      sessionKey: "agent:main:one",
      revision: 1,
      updatedAt: 101,
      steps: [{ step: "Collect findings", status: "in_progress" }],
    };
    const sessionInfo = {
      key: card.sessionKey,
      sessionId: "one",
      kind: "direct" as const,
      startedAt: 100,
    };
    const view = setup(undefined, async () => ({ card }));
    await view.reply(0, "Working reply", {
      ...history("Working reply"),
      sessionInfo: { ...sessionInfo, hasActiveRun: true },
    });
    const runtime = () => view.find(".session-progress-card__runtime")?.textContent;
    await waitFor(() => expect(runtime()).toContain(t("sessionProgressCard.runtime.working")));
    view.message("sessions.changed");
    await advance(5_000);
    await waitFor(() => expect(view.requests).toHaveLength(2));
    expect(runtime()).toContain(t("sessionProgressCard.runtime.unknown"));
    expect(view.text()).toContain("Collect findings");
    view.requests[1]?.reject(new Error("Status unavailable"));
    await waitFor(() => expect(view.find(HISTORY_ERROR)).not.toBeNull());
    expect(runtime()).toContain(t("sessionProgressCard.runtime.unknown"));
    expect(view.find(".session-run-spinner")).toBeNull();
    view.retry();
    await advance(0);
    await view.reply(2, "Delegated reply", {
      ...history("Delegated reply"),
      sessionInfo: {
        ...sessionInfo,
        endedAt: 110,
        status: "done",
        hasActiveRun: false,
        hasActiveSubagentRun: true,
      },
    });
    await waitFor(() => expect(runtime()).toContain(t("sessionProgressCard.runtime.delegated")));
  });

  it("formats message times and tooltips with the UI locale", async () => {
    vi.spyOn(i18n, "getLocale").mockReturnValue("de");
    const timestamp = Date.UTC(2026, 0, 2, 12, 34, 56);
    const view = setup();
    await view.reply(0, "Dated message", {
      messages: [{ role: "assistant", timestamp, content: [textBlock("Dated message")] }],
    });
    const time = view.find<HTMLTimeElement>("time");
    expect(time?.title).toBe(new Date(timestamp).toLocaleString("de"));
    expect(time?.textContent).toBe(
      new Date(timestamp).toLocaleTimeString("de", { hour: "numeric", minute: "2-digit" }),
    );
  });
});

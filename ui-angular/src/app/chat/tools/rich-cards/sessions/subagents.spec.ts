import type { SessionObserverDigest } from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { listSubagents, type ChatHandoffSession } from "@ui/pages/chat/chat-subagent-wait.ts";
import { describe, expect, it, vi } from "vitest";
import { flush, waitFor } from "../../cards/testing/settle";
import { mountView } from "../testing/mount-view";
import { byRole } from "../testing/roles";
import { withContext } from "../testing/widget-cards";
import { ChatSubagentActivity } from "./chat-subagent-activity";
import {
  ChatContinuationActivity,
  ChatContinuationDelay,
  ChatHandoffResume,
} from "./handoff-sessions";
import { ChatSubagentCompletion } from "./subagent-completion";
import { SubagentActivity } from "./subagent-activity";
import { ChatSubagentActivityLive } from "./subagent-activity-live";

const parent = {
  key: "agent:main:parent",
  kind: "direct",
  hasActiveSubagentRun: true,
} satisfies GatewaySessionRow;
const child: GatewaySessionRow = {
  key: "agent:main:subagent:child",
  sessionId: "child-id",
  lifecycleRevision: "incarnation-1",
  kind: "direct",
  label: "Backend implementation",
  spawnedBy: parent.key,
  hasActiveRun: true,
  activeRunIds: ["child-run"],
};
const rowsFor = (session: GatewaySessionRow) =>
  listSubagents({
    selectedSession: parent,
    subagentSessions: [session],
    subagentSessionsHydrated: true,
  });

describe("live subagents", () => {
  it("keeps live child headlines scoped to their run, incarnation, and connection", () => {
    const connection = createApplicationGateway();
    connection.publish({ ...connection.gateway.snapshot, hello: gatewayHelloForMethods([]) });
    const subscriptions = vi.spyOn(connection.gateway, "subscribeEvents");
    const { host, set, unmount } = mountView(
      ChatSubagentActivityLive,
      { rows: rowsFor(child) },
      { providers: withContext({ gateway: connection.gateway }) },
    );
    const digest: SessionObserverDigest = {
      sessionKey: child.key,
      agentId: "main",
      sessionId: child.sessionId,
      lifecycleRevision: child.lifecycleRevision,
      runId: "child-run",
      revision: 2,
      updatedAt: 2_000,
      headline: "Verifying the API response",
      health: "on-track",
    };
    const publish = (event: string, payload: unknown) =>
      connection.publishEvent({ type: "event", event, payload });
    const emit = (patch: Partial<SessionObserverDigest> = {}) => {
      publish("session.observer", { ...digest, ...patch });
      flush();
    };
    publish("session.narration", {
      sessionKey: child.key,
      runId: "child-run",
      text: "Reading sources. **Checking the API response.**",
    });
    flush();
    expect(host.textContent).not.toContain("Checking the API response.");
    emit();
    expect(host.textContent).toContain(digest.headline);
    for (const patch of [
      { revision: 1 },
      { runId: "old-run" },
      { sessionId: "replaced-child" },
      { lifecycleRevision: "old-incarnation" },
      { agentId: "other" },
      { sessionKey: "agent:main:unrelated" },
    ]) {
      emit({ ...patch, headline: "Stale activity" });
      expect(host.textContent).not.toContain("Stale activity");
    }
    emit({ revision: 3, headline: "Running the backend tests" });
    expect(host.textContent).toContain("Running the backend tests");
    emit({
      revision: 4,
      headline: "Running the backend tests",
      planProgress: { completed: 1, total: 3 },
    });
    const steps = () => host.querySelector(".chat-subagent-activity__steps")?.textContent?.trim();
    expect(steps()).toBe("1/3");
    expect(host.querySelector("meter")?.value).toBe(1);
    expect(host.querySelector(".chat-subagent-activity__row")?.getAttribute("title")).toBe(
      "Backend implementation. Running. Running the backend tests. 1 of 3 steps",
    );
    emit({ revision: 5, headline: "Running the backend tests" });
    expect(steps()).toBeUndefined();
    connection.publish({ ...connection.gateway.snapshot, hello: gatewayHelloForMethods([]) });
    flush();
    expect(host.textContent).not.toContain("Running the backend tests");
    emit();
    expect(host.textContent).toContain(digest.headline);
    set({ rows: rowsFor({ ...child, activeRunIds: ["replacement-run"] }) });
    emit({ revision: 10 });
    expect(host.textContent).not.toContain(digest.headline);
    set({ rows: rowsFor(child) });
    expect(host.textContent).not.toContain(digest.headline);
    emit({ revision: 11 });
    expect(host.textContent).toContain(digest.headline);
    publish("session.observer", {
      ...digest,
      revision: 13,
      headline: "Finishing verification",
      planProgress: { completed: 2, total: 3 },
    });
    publish("session.observer", { ...digest, revision: 12, headline: "Superseded verification" });
    flush();
    expect(host.textContent).toContain("Finishing verification");
    expect(host.textContent).not.toContain("Superseded verification");
    expect(steps()).toBe("2/3");
    connection.publish({ ...connection.gateway.snapshot, hello: gatewayHelloForMethods([]) });
    emit();
    expect(host.textContent).toContain(digest.headline);
    expect(steps()).toBeUndefined();
    unmount();
    expect(subscriptions).toHaveBeenCalledTimes(1);
    emit({ runId: "replacement-run" });
    expect(host.textContent).toBe("");
  });

  it("shows the rows at once and follows them when the code is there", async () => {
    const { gateway } = createApplicationGateway();
    const { host } = mountView(
      ChatSubagentActivity,
      { rows: rowsFor(child) },
      { providers: withContext({ gateway }) },
    );
    expect(host.textContent).toContain("Backend implementation");
    await waitFor(() =>
      expect(host.querySelector("app-chat-subagent-activity-live")).not.toBeNull(),
    );
    expect(host.querySelectorAll(".chat-subagent-activity__row")).toHaveLength(1);
  });

  it("opens a listed subagent, and nothing while it only shows facts from an earlier visit", () => {
    const rows = rowsFor(child);
    const onOpenSubagent = vi.fn();
    const { host, set } = mountView(SubagentActivity, {
      rows,
      presentation: undefined,
      onOpenSubagent,
      limit: undefined,
    });
    host.querySelector<HTMLButtonElement>("button.chat-subagent-activity__row")!.click();
    expect(onOpenSubagent).toHaveBeenCalledExactlyOnceWith(child.key);
    set({ presentation: rows });
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector(".chat-subagent-activity__row")).not.toBeNull();
    set({ presentation: undefined, limit: 0 });
    expect(host.querySelector("[role=list]")).toBeNull();
  });
});

describe("handoffs", () => {
  const handoff = { yieldedAt: 1_000, resumedAt: 450_000 };
  const sessions: ChatHandoffSession[] = [
    { key: "linked", label: "Verify controller input", status: "running" },
    { key: "plain", label: "Review the findings", status: "attention", note: "Two are open" },
  ];

  it("lists the sessions of a handoff and opens the ones that have an address", () => {
    const open = vi.fn();
    const { host, set } = mountView(ChatHandoffResume, {
      handoff,
      sessions,
      links: (key: string) => (key === "linked" ? { href: "/chat/main/" + key, open } : undefined),
    });
    const toggle = byRole(host, "button", /Resumed/);
    expect(toggle.textContent).toContain("7m");
    expect(host.querySelector("ul")).toBeNull();
    toggle.click();
    flush();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(host.querySelector("ul")!.id);
    expect(host.querySelectorAll("li")).toHaveLength(2);
    expect(host.querySelectorAll("li")[1]!.title).toBe("Two are open");
    const link = byRole(host, "link", "Verify controller input");
    expect(link.getAttribute("href")).toBe("/chat/main/linked");
    link.click();
    expect(open).toHaveBeenCalledOnce();
    link.addEventListener("click", (event) => event.preventDefault());
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    expect(open).toHaveBeenCalledOnce();

    set({ sessions: sessions.map((session) => ({ ...session, status: "background" as const })) });
    expect(host.querySelectorAll('li[data-status="background"]')).toHaveLength(2);
    toggle.click();
    flush();
    expect(host.querySelector("ul")).toBeNull();
    set({ sessions: [] });
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("Resumed");
  });

  it("says what a run went on for and how long it waited", () => {
    const { host, set } = mountView(ChatContinuationActivity, { source: "exec", elapsed: 42_000 });
    expect(host.querySelector('[data-source="exec"]')).not.toBeNull();
    expect(host.textContent).toContain("42s");
    const before = host.textContent;
    set({ source: "subagent" });
    expect(host.textContent).not.toBe(before);

    const delay = mountView(ChatContinuationDelay, { elapsed: undefined });
    expect(delay.host.textContent).toBe("");
  });
});

describe("subagent completion", () => {
  const completion = (index: number, overrides: Record<string, unknown> = {}) => ({
    runId: `run-${index}`,
    sessionKey: `agent:main:subagent:${index}`,
    label: `task-${index}`,
    ...overrides,
  });
  const names = (host: HTMLElement) => [
    ...host.querySelectorAll<HTMLElement>(".chat-tool-row__subagent-link"),
  ];

  it("names two subagents, counts the others and opens a session", () => {
    const onOpenSession = vi.fn();
    const { host, set } = mountView(ChatSubagentCompletion, {
      completions: [0, 1].map((index) => completion(index)),
      elapsed: 42_000,
      onOpenSession,
    });
    expect(names(host).map((name) => name.title)).toEqual(["task-0", "task-1"]);
    expect(host.querySelector(".chat-tool-row--subagent")?.textContent).toContain(" finished");
    expect(host.querySelector(".chat-tool-row__detail")?.textContent).toContain("42s");
    names(host)[1]!.click();
    expect(onOpenSession).toHaveBeenCalledWith("agent:main:subagent:1");

    set({ completions: [0, 1, 2].map((index) => completion(index)) });
    expect(names(host)).toHaveLength(2);
    expect(host.querySelector(".chat-tool-row--subagent")?.textContent).toContain(
      "1 more finished",
    );

    set({ onOpenSession: undefined });
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("task-0");
  });

  it("does not link names when a subagent has none", () => {
    const { host } = mountView(ChatSubagentCompletion, {
      completions: [completion(0), completion(1, { label: undefined })],
      elapsed: undefined,
      onOpenSession: vi.fn(),
    });
    expect(names(host)).toHaveLength(0);
    expect(host.querySelector(".chat-tool-msg-summary__icon")).not.toBeNull();
    expect(host.querySelector(".chat-tool-row__detail")).toBeNull();
  });
});

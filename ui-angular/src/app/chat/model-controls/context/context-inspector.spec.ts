import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  buildContextBudgetCategories,
  buildDeferredContextGroups,
} from "@openclaw-src/shared/context-budget-categories.js";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { sessionContextReportsForGateway } from "@ui/lib/session-context-report.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import {
  createContextInspector,
  type ContextInspectorDetails,
  type ContextInspectorRow,
} from "./context-inspector";
import {
  contextReportFixture,
  measuredPrompt,
  sessionRow,
  usageGateway,
  usageResult,
  useFakeClock,
  workspaceFile,
} from "./testing/context-fixture";

function mountInspector(
  gateway: ApplicationGateway,
  options: { key?: string; empty?: boolean; messages?: readonly unknown[] } = {},
) {
  const { key = "first", empty, messages } = options;
  const presented = signal(true);
  const details = signal<ContextInspectorDetails>({
    currentAgentId: "main",
    gateway,
    messages,
    runActive: false,
    onCompact: vi.fn(),
    selectedSession: sessionRow({
      key: `agent:main:${key}`,
      sessionId: key,
      ...(empty
        ? { totalTokens: undefined, contextTokens: undefined }
        : { totalTokens: 50_000, totalTokensFresh: true, contextTokens: 100_000 }),
    }),
  });
  const inspector = runInInjectionContext(createPageInjector(), () =>
    createContextInspector({ details, presented }),
  );
  TestBed.tick();
  const ready = () => {
    const view = inspector.view();
    if (view.state !== "ready") {
      throw new Error(`expected the parts, got: ${view.message}`);
    }
    return view;
  };
  const row = (id: ContextInspectorRow["id"]) => {
    const found = ready().rows.find((entry) => entry.id === id);
    if (!found) {
      throw new Error(`no row ${id}`);
    }
    return found;
  };
  return {
    details,
    presented,
    inspector,
    ready,
    row,
    entries: (id: ContextInspectorRow["id"]) =>
      row(id).list?.groups.flatMap((group) => group.entries) ?? [],
    settled: () =>
      vi.waitFor(() => {
        TestBed.tick();
        expect(row("system").tokens).not.toBe("—");
      }),
    setMessages: (next: readonly unknown[]) => {
      details.update((current) => ({ ...current, messages: next }));
      TestBed.tick();
    },
  };
}

const refresh = (gateway: ApplicationGateway) =>
  sessionContextReportsForGateway(gateway).refresh({
    sessionKey: "agent:main:first",
    agentId: "main",
    sessionId: "first",
    used: 50_000,
  });

describe("context categories", () => {
  it("subtracts embedded prompt sections once and leaves unmeasured sizes unknown", () => {
    const tokens = (report = contextReportFixture, used = 50_000) =>
      buildContextBudgetCategories(report, used).map((category) => category.tokens);
    expect(tokens()).toEqual([36_900, 4_000, 3_100, 2_000, 4_000]);
    expect(tokens(contextReportFixture, 1_000)[0]).toBeNull();
    expect(
      tokens({
        ...contextReportFixture,
        injectedWorkspaceFiles: [
          {
            ...workspaceFile("/private/AGENTS.md"),
            injectionStatus: "native_unverified",
            injectedChars: null,
            truncated: null,
          },
        ],
      }),
    ).toEqual([null, null, 3_100, 2_000, null]);
  });

  it("groups files by their origin and keeps deferred schemas outside the usage", () => {
    const grouped: typeof contextReportFixture = {
      ...contextReportFixture,
      injectedWorkspaceFiles: [
        {
          ...workspaceFile("/private/workspace/AGENTS.md"),
          origin: { kind: "agent-workspace", rootPath: "/private/workspace" },
        },
        {
          ...workspaceFile("/project/AGENTS.md", 4_000),
          origin: { kind: "execution-project", rootPath: "/project" },
        },
      ],
      tools: {
        ...contextReportFixture.tools,
        deferred: {
          schemaChars: 40_000,
          entries: [
            { name: "search", source: "mcp", serverName: "Docs", schemaChars: 40_000 },
            { name: "remote", source: "client", schemaChars: null },
          ],
        },
      },
    };
    const files = buildContextBudgetCategories(grouped, 50_000).find(({ id }) => id === "files");
    expect(files?.groups?.map((group) => [group.kind, group.tokens])).toEqual([
      ["agent-workspace", 4_000],
      ["execution-project", 1_000],
    ]);
    expect(buildDeferredContextGroups(grouped).map((group) => [group.kind, group.tokens])).toEqual([
      ["mcp", 10_000],
      ["client", null],
    ]);
  });
});

describe("context inspector", () => {
  it("offers retry after a rejected read and keeps loading until recovery settles", async () => {
    const first = Promise.withResolvers<unknown>();
    const retry = Promise.withResolvers<unknown>();
    const request = vi
      .fn<RequestHandler>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValue(retry.promise);
    const { gateway } = usageGateway(request);
    const { inspector, ready, row, entries } = mountInspector(gateway);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(ready()).toMatchObject({ loading: true, refresh: { disabled: true } });
    first.reject(new Error("Context read failed"));
    await vi.waitFor(() =>
      expect(inspector.view()).toMatchObject({
        state: "empty",
        message: "Couldn’t load the context breakdown. Try again.",
        retry: { label: "Retry" },
      }),
    );
    const failed = inspector.view();
    if (failed.state === "empty") {
      failed.retry?.run();
    }
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(ready()).toMatchObject({ loading: true, refresh: { disabled: true } });
    retry.resolve(usageResult("first"));
    await vi.waitFor(() => expect(ready().loading).toBe(false));
    expect(ready().refresh.disabled).toBe(false);
    inspector.toggle("files");
    expect(row("files").expanded).toBe(true);
    expect(entries("files")[0]).toMatchObject({ name: "AGENTS.md", folder: "/private/workspace" });
  });

  it("reports only the current manual refresh failure after reconnect", async () => {
    const stale = Promise.withResolvers<unknown>();
    const denied = new GatewayProtocolRequestError({
      code: "FORBIDDEN",
      message: "Access changed",
    });
    const request = vi
      .fn<RequestHandler>()
      .mockResolvedValueOnce(usageResult("first"))
      .mockReturnValueOnce(stale.promise)
      .mockRejectedValue(denied);
    const { gateway, publish, client } = usageGateway(request);
    const toasts = toastRecorder();
    const { inspector, settled } = mountInspector(gateway);
    await settled();
    inspector.refresh();
    const pendingRefresh = refresh(gateway);
    publish({ phase: "reconnecting" });
    publish({ phase: "connected", client });
    TestBed.tick();
    await vi.waitFor(() =>
      expect(inspector.view()).toMatchObject({ state: "empty", retry: { label: "Retry" } }),
    );
    stale.resolve(usageResult("first"));
    await pendingRefresh;
    expect(toasts()).toHaveLength(0);
    inspector.refresh();
    await vi.waitFor(() => expect(toasts()).toHaveLength(1));
  });

  it("opens one row, closes it on Escape, and follows the pointer with a delay", async () => {
    const { gateway } = usageGateway(async () => usageResult("first"));
    const { inspector, ready, row, settled } = mountInspector(gateway);
    await settled();
    useFakeClock();
    inspector.point("files");
    vi.advanceTimersByTime(59);
    expect(ready().highlighting).toBe(false);
    vi.advanceTimersByTime(1);
    expect(row("files").highlighted).toBe(true);
    inspector.toggle("files");
    inspector.point("tools");
    expect(row("tools").highlighted).toBe(true);
    inspector.toggle("tools");
    expect(ready().rows.filter((entry) => entry.list)).toHaveLength(1);
    expect(inspector.closeRow()).toBe("tools");
    expect(row("tools").expanded).toBe(false);
    expect(inspector.closeRow()).toBeNull();
    inspector.point(null);
    vi.advanceTimersByTime(139);
    expect(row("tools").highlighted).toBe(true);
    vi.advanceTimersByTime(1);
    expect(row("tools").highlighted).toBe(false);
  });

  it.each([20, 21])(
    "shows a short list, or eight of a long one (%i entries), and keeps the search on refresh",
    async (count) => {
      const skills = Array.from({ length: count }, (_, index) => ({
        name: index === 20 ? "skill-21-Jose\u0301" : `skill-${index + 1}`,
        blockChars: 100,
      }));
      const report = (extra: typeof skills = []) => ({
        ...contextReportFixture,
        generatedAt: 1 + extra.length,
        skills: { promptChars: 8_000, entries: [...skills, ...extra] },
      });
      const request = vi
        .fn<RequestHandler>()
        .mockResolvedValueOnce(usageResult("first", "first", report()));
      const { gateway } = usageGateway(request);
      const { inspector, ready, row, entries, settled } = mountInspector(gateway);
      await settled();
      inspector.toggle("skills");
      expect(entries("skills")).toHaveLength(count > 20 ? 8 : count);
      expect(row("skills").list?.search).toBeNull();
      if (count === 20) {
        expect(row("skills").list?.showAll).toBeUndefined();
        return;
      }
      expect(row("skills").list?.showAll).toBe("Show all 21");
      inspector.showAll();
      expect(entries("skills")).toHaveLength(count);
      inspector.search("Skill-21-Jos\u00e9");
      expect(entries("skills")).toHaveLength(1);
      const update = Promise.withResolvers<unknown>();
      request.mockReturnValueOnce(update.promise);
      inspector.refresh();
      const refreshed = refresh(gateway);
      expect(request).toHaveBeenCalledTimes(2);
      expect(ready()).toMatchObject({ loading: false, refresh: { running: true } });
      expect(entries("skills")).toHaveLength(1);
      update.resolve(
        usageResult(
          "first",
          "first",
          report([{ name: "skill-21-Jos\u00e9-new", blockChars: 200 }]),
        ),
      );
      await refreshed;
      expect(entries("skills")).toHaveLength(2);
      expect(row("skills").list?.search?.query).toBe("Skill-21-Jos\u00e9");
      inspector.search("nothing like this");
      expect(row("skills").list?.noMatches).toBeTruthy();
      inspector.closeRow();
      inspector.toggle("skills");
      expect(row("skills").list?.search).toBeNull();
    },
  );

  it.each([
    { options: { empty: true }, message: "Send a message to capture context usage." },
    { options: { offline: true }, message: "Reconnect to load the context breakdown." },
    { options: { missing: true }, message: "No matching context report" },
    { options: { restricted: true }, message: "This connection doesn’t have read access" },
  ])("shows only the empty state for $message", async ({ options, message }) => {
    const request = vi.fn(async () => (options.missing ? { sessions: [] } : usageResult("first")));
    const { gateway } = options.offline
      ? createGatewayFixture({ phase: "reconnecting", client: null, hello: null })
      : usageGateway(request, options.restricted ? ["operator.sessions.read"] : undefined);
    const { inspector } = mountInspector(gateway, { empty: options.empty });
    await vi.waitFor(() => {
      const view = inspector.view();
      expect(view.state).toBe("empty");
      expect(view.state === "empty" && view.message).toContain(message);
      expect(view.state === "empty" && view.retry).toBeUndefined();
    });
    expect(request).toHaveBeenCalledTimes(options.missing ? 1 : 0);
  });

  it("keeps what it showed while hidden and starts again for another session", async () => {
    const request = vi.fn(async () => usageResult("first"));
    const { gateway } = usageGateway(request);
    const { details, inspector, presented, ready, row, settled } = mountInspector(gateway);
    await settled();
    inspector.toggle("files");
    presented.set(false);
    TestBed.tick();
    details.update((current) => ({
      ...current,
      selectedSession: current.selectedSession && {
        ...current.selectedSession,
        totalTokens: 60_000,
      },
    }));
    TestBed.tick();
    expect(ready().used).toBe("50k");
    presented.set(true);
    TestBed.tick();
    expect(ready().used).toBe("60k");
    expect(row("files").expanded).toBe(true);
    details.update((current) => ({
      ...current,
      selectedSession: current.selectedSession && {
        ...current.selectedSession,
        key: "agent:main:second",
        sessionId: "second",
      },
    }));
    TestBed.tick();
    expect(ready().rows.every((entry) => entry.list === null)).toBe(true);
  });

  const toolStep = (path: string, delta: number, meta?: Record<string, unknown>) => [
    {
      role: "assistant",
      __openclaw: meta,
      content: [{ type: "toolCall", id: "reused", name: "read", arguments: { path } }],
      usage: measuredPrompt(100),
    },
    { role: "assistant", content: [], usage: measuredPrompt(100 + delta) },
  ];
  const user = { role: "user", content: "Check again." };

  it("groups the measured steps by turn, largest first", async () => {
    const { gateway } = usageGateway(async () => usageResult("first"));
    const messages = Array.from({ length: 25 }, (_, index) => [
      user,
      ...toolStep(`step-${index}.txt`, index + 1),
    ]).flat();
    const { inspector, row, entries, settled, setMessages } = mountInspector(gateway, { messages });
    await settled();
    inspector.toggle("messages");
    const headings = () => row("messages").list?.groups.map((group) => group.heading);
    expect(headings()).toEqual(["Since your last message", "Earlier in this chat"]);
    expect(entries("messages")).toHaveLength(8);
    expect(entries("messages")[0]).toMatchObject({ name: "Read step-24.txt", tokens: "25" });
    setMessages([...messages, user]);
    expect(headings()).toEqual(["Earlier in this chat"]);
    expect(row("messages").expanded).toBe(true);
  });

  it("keeps the keys of measured steps when older ones with reused call IDs are loaded", async () => {
    const { gateway } = usageGateway(async () => usageResult("first"));
    const a = toolStep("A.txt", 7);
    const b = toolStep("B.txt", 7, { id: "message-b" });
    const c = toolStep("C.txt", 9, { seq: 37 });
    const { inspector, row, settled, setMessages } = mountInspector(gateway, {
      messages: [user, ...a, ...b, user, ...c],
    });
    await settled();
    inspector.toggle("messages");
    const groups = () =>
      row("messages").list?.groups.map((group) => [
        group.heading,
        ...group.entries.map((entry) => `${entry.name} ${entry.tokens}`),
      ]);
    const keys = () =>
      new Map(
        row("messages").list?.groups.flatMap((group) =>
          group.entries.map((entry) => [entry.name, entry.key] as const),
        ),
      );
    expect(groups()).toEqual([
      ["Since your last message", "Read C.txt 9"],
      ["Earlier in this chat", "Read A.txt 7", "Read B.txt 7"],
    ]);
    const before = keys();
    setMessages([
      user,
      ...toolStep("Older.txt", 2),
      user,
      ...a,
      ...structuredClone(b),
      user,
      ...structuredClone(c),
      user,
    ]);
    expect(groups()).toEqual([
      ["Earlier in this chat", "Read C.txt 9", "Read A.txt 7", "Read B.txt 7", "Read Older.txt 2"],
    ]);
    const after = keys();
    for (const [name, key] of before) {
      expect(after.get(name)).toBe(key);
    }
  });
});

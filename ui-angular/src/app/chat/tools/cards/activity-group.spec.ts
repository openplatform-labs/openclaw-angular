import type { AgentActivityItem } from "@openclaw/gateway-protocol";
import { projectAgentActivityItem } from "@openclaw-src/agents/agent-activity-presentation.js";
import { extractToolCardsCached } from "@ui/lib/chat/tool-cards.ts";
import { attachHistoryActivity } from "@ui/pages/chat/chat-history-snapshot.ts";
import { agentEvent, createHost } from "@ui/pages/chat/tool-stream.test-helpers.ts";
import { handleAgentEvent } from "@ui/pages/chat/tool-stream.ts";
import { expect, it, vi } from "vitest";
import {
  createAssistantMessage,
  createMessageEntry,
  createToolCall,
  createToolGroup,
  createToolResultMessage,
  groupsOf,
  type TestMessage,
} from "./testing/message-fixtures";
import { createActivityHarness, type ActivityOptions } from "./testing/mount-activity";
import { query, textOf } from "./testing/mount-card";
import { button, settle } from "./testing/settle";

const expandedTools = { isToolExpanded: () => true, isToolMessageExpanded: () => true };
const words = (element: Element | null) => element?.textContent?.replace(/\s+/gu, " ").trim();
const png = (alt: string) => ({ type: "image", data: "cG5n", mimeType: "image/png", alt });

async function showGroups(
  groups: Parameters<ReturnType<typeof createActivityHarness>["render"]>[0],
  options: ActivityOptions = {},
  harness = createActivityHarness(),
) {
  harness.render(groups, options);
  await settle();
  return harness.container;
}

const resultGroup = (id: string, name: string, content: unknown, extra: TestMessage = {}) =>
  createToolGroup(id, [
    createMessageEntry(`${id}:entry`, createToolResultMessage(id, name, content, extra)),
  ]);

it.each([
  ["failed", "failed"],
  ["blocked", "Blocked"],
  ["skipped", "Skipped"],
  [undefined, "Outcome unknown"],
] as const)("reconciles %s live/history outcomes", async (status, label) => {
  const item = projectAgentActivityItem({
    itemId: "collaboration-call",
    toolCallId: "collaboration-call",
    kind: "tool",
    name: "subagents",
    title: "Delegate task",
    phase: "end",
    ...(status ? { status } : { summary: "Outcome unknown" }),
  } satisfies AgentActivityItem);
  const host = createHost({ chatRunId: "run-outcome" });
  handleAgentEvent(host, agentEvent("run-outcome", 1, "item", item));
  const live = host.chatToolMessages[0];
  expect(live).toBeDefined();
  const saved = {
    role: "assistant",
    messageId: "stored-call",
    content: [
      {
        type: "toolCall",
        id: "collaboration-call",
        name: "subagents",
        arguments: { task: "Check the report" },
      },
    ],
  };
  const history = attachHistoryActivity({
    messages: [saved],
    activity: [{ messageId: "stored-call", items: [item] }],
  });
  const harness = createActivityHarness();
  for (const [message, runActive] of [
    [live, true],
    [history.messages[0], false],
  ] as const) {
    const group = createToolGroup("outcome", [createMessageEntry("call", message)]);
    await showGroups([group], { runActive, isToolMessageExpanded: () => false }, harness);
    await showGroups([group], { runActive, ...expandedTools }, harness);
    expect(textOf(harness.container, ".chat-tool-card__outcome")).toBe(label);
    expect(query(harness.container, ".chat-tool-row--running")).toBeNull();
    const card = extractToolCardsCached(message)[0]!;
    expect([card.outputText, card.isError]).toEqual([undefined, undefined]);
    expect(card.completed === true).toBe(message === live);
  }
  expect(live).toMatchObject({ __openclawToolStreamResultReceived: false });
  expect(saved).not.toHaveProperty("activity");
});

it("distinguishes missing results from unknown outcomes in raw command history", async () => {
  const call = createAssistantMessage([
    createToolCall("check", "exec", { command: "check-workspace" }),
    createToolCall("list", "exec", { command: "list-workspace" }),
  ]);
  const completed = createToolResultMessage("list", "exec", "Files listed.", {
    timestamp: 2,
    isError: false,
  });
  const harness = createActivityHarness();
  const { container } = harness;
  await showGroups(groupsOf([call, completed]), { runActive: false, ...expandedTools }, harness);
  expect(textOf(container, ".chat-activity-group__summary")).toContain("Ran commands");
  expect(textOf(container, ".chat-activity-group__summary")).not.toContain("Outcome unknown");
  expect(container.textContent).toContain("No result available.");

  const unknown = createToolResultMessage("check", "exec", "Execution response.", {
    timestamp: 3,
    __openclaw: {
      toolOutput: { source: "execution", modelInput: "unverified", outcome: "unknown" },
    },
  });
  await showGroups(
    groupsOf([call, completed, unknown]),
    { runActive: false, ...expandedTools },
    harness,
  );
  expect(textOf(container, ".chat-activity-group__summary")).toContain("Outcome unknown");
});

it("keeps aggregate expansion and accessibility ids stable when groups append", async () => {
  const groups = ["first", "second", "third"].map((key, index) =>
    resultGroup(`stable-${key}`, "read_file", key, { toolCallId: `call-${index}` }),
  );
  const options = { isToolMessageExpanded: (id: string) => id === "activity:stable-first" };
  const harness = createActivityHarness();
  const { container } = harness;
  await showGroups(groups.slice(0, 2), options, harness);
  const summary = query(container, ".chat-activity-group__summary")!;
  const bodyId = summary.getAttribute("aria-controls");
  expect(summary.getAttribute("aria-expanded")).toBe("true");
  expect(bodyId).toMatch(/^activity-body-[0-9a-f]+$/u);
  expect(query(container, `[id="${bodyId}"]`)?.hidden).toBe(false);

  await showGroups(groups, options, harness);
  expect(query(container, ".chat-activity-group__summary")).toBe(summary);
  expect(summary.getAttribute("aria-controls")).toBe(bodyId);
  expect(container.querySelectorAll(".chat-activity-group__body .chat-bubble")).toHaveLength(3);
});

it("reports a click on a group, a message and a nested call by their own ids", async () => {
  const onToggleToolMessageExpanded = vi.fn();
  const container = await showGroups(
    [resultGroup("first", "read_file", "one"), resultGroup("second", "read_file", "two")],
    {
      onToggleToolMessageExpanded,
      isToolMessageExpanded: (id: string) => id === "activity:first",
    },
  );
  query(container, ".chat-activity-group__summary")?.click();
  expect(onToggleToolMessageExpanded).toHaveBeenLastCalledWith("activity:first", true);
  query(container, ".chat-tool-msg-summary")?.click();
  expect(onToggleToolMessageExpanded).toHaveBeenLastCalledWith("toolmsg:first:entry", false);
});

it("keeps one readable label for standalone tool results with duplicate names", async () => {
  const container = await showGroups(
    [
      resultGroup("call-heartbeat", "heartbeat_respond", [
        { type: "tool_result", name: "heartbeat_respond", text: "Acknowledged" },
      ]),
    ],
    { isToolMessageExpanded: () => false },
  );
  const summary = query(container, ".chat-tool-msg-summary");
  expect(words(summary)).toBe("Heartbeat Respond");
  expect(query(summary, "[role=img]")?.getAttribute("aria-label")).toBe("heartbeat_respond");
  expect(query(summary, ".chat-tool-msg-summary__names")).toBeNull();
});

it.each([undefined, 0, 7])(
  "keeps the standalone failure footer and neutral disclosure with exit code %s",
  async (exitCode) => {
    const output = '{\n  "status": "error"\n}';
    const group = resultGroup("status-error", "sessions_spawn", output, { details: { exitCode } });
    const harness = createActivityHarness();
    const { container } = harness;
    for (const expanded of [false, true]) {
      await showGroups(
        [group],
        { isToolMessageExpanded: () => expanded, isToolExpanded: () => expanded },
        harness,
      );
      expect(textOf(container, ".chat-tool-msg-summary")).toContain("Couldn't launch subagent");
      expect(Boolean(query(container, ".chat-tool-msg-body"))).toBe(expanded);
    }
    expect(textOf(container, ".chat-tool-card__outcome")).toBe(
      exitCode ? `Exit code ${exitCode}` : "failed",
    );
    expect(textOf(container, ".chat-tool-msg-body pre code")).toBe(output);
  },
);

it("opens the matching result from a group of image inspections", async () => {
  let timestamp = 0;
  const inspect = (id: string) => [
    createAssistantMessage([createToolCall(id, "view_image", { path: `/tmp/${id}.png` })], {
      timestamp: ++timestamp,
    }),
    createToolResultMessage(
      id,
      "view_image",
      [{ type: "text", text: "Inspection completed" }, png(id)],
      { timestamp: ++timestamp, isError: false },
    ),
  ];
  const onOpenSidebar = vi.fn();
  const container = await showGroups(groupsOf([...inspect("first"), ...inspect("second")]), {
    isToolMessageExpanded: () => true,
    onOpenSidebar,
  });
  const actions = container.querySelectorAll<HTMLElement>(
    '.chat-activity-group__body [aria-label="Open tool details in side panel"]',
  );
  expect(actions).toHaveLength(2);
  actions[1]?.click();
  expect(onOpenSidebar.mock.calls[0]?.[0]).toMatchObject({
    kind: "tool-output",
    card: { args: { path: "/tmp/second.png" } },
  });
});

it("shows the inspected picture of an open row and what the history left out", async () => {
  const groups = groupsOf([
    createAssistantMessage([createToolCall("inspect", "view_image", { path: "/tmp/a.png" })]),
    createToolResultMessage(
      "inspect",
      "view_image",
      [{ type: "text", text: "Loaded 3 images." }, png("one"), png("two"), png("three")],
      { timestamp: 2 },
    ),
  ]);
  const harness = createActivityHarness();
  await showGroups(groups, { isToolMessageExpanded: () => false }, harness);
  expect(harness.container.querySelectorAll("img.chat-message-image")).toHaveLength(0);
  await showGroups(groups, { isToolMessageExpanded: () => true }, harness);
  expect(words(query(harness.container, ".chat-tool-msg-summary"))).toBe("Viewed 3 images");
  expect(harness.container.querySelectorAll("img.chat-message-image")).toHaveLength(3);
  // Without a side panel the details open in place.
  expect(textOf(harness.container, ".chat-tool-wrapper-details summary")).toBe("Open details");

  const omitted = await showGroups(
    [
      resultGroup("history-image", "read_file", [
        { type: "tool_result", name: "read_file", text: "Read completed" },
        { type: "image", omitted: true, bytes: 2048 },
      ]),
    ],
    { isToolMessageExpanded: () => false },
  );
  expect(query(omitted, ".chat-tool-msg-summary")).not.toBeNull();
  expect(omitted.textContent).toContain("Omitted from history");
  expect(omitted.textContent).toContain("2.0 KB");
});

const spawn = (id: string, label: string, timestamp: number) => {
  const childSessionKey = `agent:main:subagent:${id}`;
  return [
    createAssistantMessage([createToolCall(id, "sessions_spawn", { label, task: "Review." })], {
      timestamp,
      runId: "run-1",
    }),
    createToolResultMessage(
      id,
      "sessions_spawn",
      JSON.stringify({ status: "accepted", runId: `child-${id}`, childSessionKey }),
      { timestamp: timestamp + 1, isError: false, runId: "run-1" },
    ),
  ];
};

it("joins subagents that started one after the other in one row", async () => {
  const onOpenSession = vi.fn();
  const onToggleToolExpanded = vi.fn();
  const groups = groupsOf([
    ...spawn("a", "Researcher", 1),
    ...spawn("b", "Reviewer", 3),
    ...spawn("c", "Writer", 5),
  ]);
  const options = { runActive: false, onToggleToolExpanded, subagents: { onOpenSession } };
  const harness = createActivityHarness();
  const { container } = harness;
  await showGroups(groups, options, harness);
  const rows = container.querySelectorAll(".chat-tool-msg-summary");
  expect(rows).toHaveLength(1);
  expect(words(rows[0] ?? null)).toBe("Launched Researcher, Reviewer, and 1 more");
  const toggle = query(container, ".chat-tool-row__toggle");
  expect(toggle?.getAttribute("aria-label")).toBe("Launched Researcher Reviewer Writer");
  button(container, "Reviewer").click();
  expect(onOpenSession).toHaveBeenCalledWith("agent:main:subagent:b");
  expect(onToggleToolExpanded).not.toHaveBeenCalled();
  toggle?.click();
  expect(onToggleToolExpanded).toHaveBeenCalledWith(expect.stringMatching(/^lifecycle:/u), false);
  await showGroups(
    groups,
    { ...options, isToolExpanded: (id: string) => id.startsWith("lifecycle:") },
    harness,
  );
  expect(container.querySelectorAll(".chat-tool-msg-collapse--lifecycle > *")).toHaveLength(4);
  expect(container.textContent).toContain("Writer");
});

it("frames a standalone group and leaves a continuation to its message", async () => {
  const group = resultGroup("framed", "read_file", "one");
  const harness = createActivityHarness();
  harness.render([group], {});
  await settle();
  expect(query(harness.container, ".chat-group--activity")?.dataset["chatRowKey"]).toBe("framed");
  harness.render([group], {}, "continuation");
  await settle();
  expect(query(harness.container, ".chat-group--activity")).toBeNull();
  expect(query(harness.container, ".chat-activity-group")).not.toBeNull();
});

it("shows a summary of older messages with what it saved", async () => {
  const group = createToolGroup("compaction", [], {
    compaction: {
      kind: "compaction",
      key: "compaction",
      phase: "complete",
      label: "Compacted context",
      tokensBefore: 120_000,
      tokensAfter: 30_000,
      durationMs: 2_345,
      timestamp: 1,
    },
  } as Parameters<typeof createToolGroup>[2]);
  const container = await showGroups([group], { isToolMessageExpanded: () => true });
  const details = query(container, ".chat-compaction-activity") as HTMLDetailsElement;
  expect(textOf(details, ".chat-tool-row__title")).toBe("Compacted context");
  expect(textOf(details, ".chat-tool-msg-body")).toBeUndefined();
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  await settle();
  expect(textOf(details, ".chat-tool-msg-body")).toContain("saved 90k tokens (75%)");
  expect(textOf(details, ".chat-tool-msg-body")).toContain("2.3s");
});

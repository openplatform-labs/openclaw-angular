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
  toolActivity,
  type TestMessage,
} from "./testing/message-fixtures";
import { createActivityHarness, type ActivityOptions } from "./testing/mount-activity";
import { mountCard, query, textOf } from "./testing/mount-card";
import { button, settle } from "./testing/settle";

// Tests of chat-message.tools.test.tsx whose history the gateway prepares. That code needs Node
// packages, so the prepared activity is written down here.
const expandedTools = { isToolExpanded: () => true, isToolMessageExpanded: () => true };
const words = (element: Element | null) => element?.textContent?.replace(/\s+/gu, " ").trim();
const png = (alt: string) => ({ type: "image", data: "cG5n", mimeType: "image/png", alt });

function harness() {
  const activity = createActivityHarness();
  return {
    container: activity.container,
    async show(groups: Parameters<typeof activity.render>[0], options: ActivityOptions = {}) {
      activity.render(groups, options);
      await settle();
    },
  };
}

it.each([
  [2, "completed", false, "Exit code 2"],
  [0, "error", true, "failed"],
  [undefined, "error", true, "failed"],
] as const)("shows prepared failure (%s)", async (exitCode, status, isError, label) => {
  const host = createHost({ chatRunId: "command-run" });
  const args = { command: "check-report" };
  const result = {
    content: [{ type: "text", text: "Validation report" }],
    details: { status, exitCode },
  };
  const tool = { toolCallId: "check", name: "exec" };
  const end = { phase: "result" as const, ...tool, isError, result };
  handleAgentEvent(host, agentEvent("command-run", 1, "tool", { phase: "start", ...tool, args }));
  handleAgentEvent(host, agentEvent("command-run", 2, "tool", end));
  const item = toolActivity({ ...tool, args, phase: "result", status: "failed" });
  handleAgentEvent(host, agentEvent("command-run", 3, "item", item));
  const card = extractToolCardsCached(host.chatToolMessages[0])[0]!;
  expect(card).toMatchObject({
    isError,
    completed: true,
    outputText: "Validation report",
    details: result.details,
  });
  expect(card.exitCode).toBe(exitCode);

  const container = await mountCard(card, { runActive: true, expanded: false });
  expect(textOf(container, ".chat-tool-msg-summary")).toContain(label);
  expect(textOf(container, ".chat-tool-row__prompt")).toBe(exitCode === undefined ? "Run" : "Ran");
  await mountCard(card, { runActive: true }, container);
  expect(textOf(container, ".chat-tool-card__outcome")).toBe(label);
  expect(query(container, ".chat-tool-row--running")).toBeNull();
  expect(container.textContent).toContain("Validation report");
  expect(container.textContent).toContain("check-report");
});

it("counts exec and wait once across history and live snapshots", async () => {
  const messages: TestMessage[] = [];
  const toolMessages: TestMessage[] = [];
  const runId = "run-count";
  for (const [index, name] of ["exec", "wait"].entries()) {
    const id = `call-${name}`;
    const args: Record<string, unknown> =
      name === "exec" ? { command: "echo ready" } : { runId: "cell-1" };
    const activity = [
      toolActivity({ toolCallId: id, name, args, phase: "result", isError: false }),
    ];
    const text = `${name} finished`;
    const call = createToolCall(id, name, args);
    const timestamp = index * 10 + 1;
    messages.push(
      createAssistantMessage([call], { runId, timestamp, activity }),
      createToolResultMessage(id, name, text, { runId, activity, timestamp: timestamp + 1 }),
    );
    toolMessages.push(
      createAssistantMessage([call, { type: "toolresult", name, id, text }], {
        runId,
        activity,
        toolCallId: id,
        timestamp,
        __openclawToolStreamLive: true,
        __openclawToolStreamResultReceived: true,
      }),
    );
  }
  messages.push({ ...messages.at(-1), timestamp: 30 });
  const groups = groupsOf(messages, {
    paneId: "counting",
    runId,
    toolMessages,
    streamSegments: [{ text: "Resuming the cell", ts: 8, itemId: "between", runId }],
  });
  const { container, show } = harness();
  await show(groups, { isToolMessageExpanded: () => true });
  expect(textOf(container, ".chat-activity-group__label")).toBe("Ran commands");
  expect(container.querySelectorAll(".chat-tool-row")).toHaveLength(2);
});

it("marks a call without a result as interrupted only in the run that was stopped", async () => {
  const args = { command: "check-workspace" };
  const { container, show } = harness();
  const showCall = (interrupted: readonly string[], result?: TestMessage) => {
    const { status: _status, ...provisional } = toolActivity({
      toolCallId: "orphan",
      name: "exec",
      args,
      phase: "result",
      status: "completed",
    });
    const history = attachHistoryActivity({
      messages: [
        createAssistantMessage([createToolCall("orphan", "exec", args)], {
          messageId: "orphan-call",
          __openclaw: { id: "orphan-call", runId: "historic-run" },
        }),
        ...(result ? [result] : []),
      ],
      activity: [
        {
          messageId: "orphan-call",
          items: [
            result
              ? { ...provisional, status: "completed" as const }
              : { ...provisional, unpairedCall: true },
          ],
        },
      ],
    });
    return show(groupsOf(history.messages as TestMessage[]), {
      runActive: false,
      interruptedRunIds: new Set(interrupted),
      ...expandedTools,
    } as ActivityOptions);
  };
  await showCall([]);
  expect(textOf(container, ".chat-activity-group__label")).toBe("Commands");
  expect(container.textContent).toContain("No result available.");
  expect(container.textContent).not.toContain("Outcome unknown");
  expect(container.textContent).not.toContain("interrupted");
  expect(query(container, ".chat-tool-row--running")).toBeNull();

  await showCall(["historic-run"]);
  expect(textOf(container, ".chat-activity-group__label")).toBe("Interrupted actions");
  expect(textOf(container, ".chat-tool-msg-collapse--manual")).toContain("interrupted");
  expect(textOf(container, ".chat-tool-card__outcome")).toBe("No result available.");

  await showCall(
    ["historic-run"],
    createToolResultMessage("orphan", "exec", "Workspace checked.", {
      isError: false,
      __openclaw: { id: "orphan-result", runId: "historic-run" },
    }),
  );
  expect(query(container, ".chat-activity-group__summary")).toBeNull();
  expect(textOf(container, ".chat-tool-row__cmd")).toBe("check-workspace");
  expect(container.textContent).toContain("Workspace checked.");
  expect(container.textContent).not.toContain("interrupted");
  expect(container.querySelectorAll(".chat-tool-row")).toHaveLength(1);
});

it("cleans collapsed tool connector copy while preserving expanded raw input", async () => {
  const group = createToolGroup("string", [
    createMessageEntry(
      "assistant-string-tool",
      createAssistantMessage(
        [createToolCall("call-string-tool", "presentation_create", "with Example Deck")],
        { id: "assistant-string-tool", toolCallId: "call-string-tool" },
      ),
    ),
  ]);
  const { container, show } = harness();
  await show([group], { isToolExpanded: () => false });
  expect(textOf(container, ".chat-tool-row__title")).toBe("Presentation Create");
  expect(query(container, ".chat-tool-msg-summary__names")).toBeNull();
  expect(textOf(container, ".chat-tool-msg-summary")).not.toContain("with Example Deck");
  await show([group], { isToolExpanded: () => true });
  expect(textOf(container, ".chat-tool-msg-body")).not.toContain("presentation_create");
  expect(textOf(container, ".chat-tool-card__block code")).toBe("with Example Deck");
});

it("keeps an image inspection waiting for approval outside command activity", async () => {
  const command = { command: "ls preview.png" };
  const messages = [
    createAssistantMessage([createToolCall("command", "exec", command)], {
      activity: [
        toolActivity({
          toolCallId: "command",
          name: "exec",
          args: command,
          phase: "result",
          status: "completed",
        }),
      ],
    }),
    createToolResultMessage("command", "exec", "preview.png", {
      timestamp: 2,
      details: { exitCode: 0 },
    }),
    createAssistantMessage([createToolCall("inspect", "view_image", { path: "preview.png" })], {
      timestamp: 3,
      activity: [
        toolActivity({
          toolCallId: "inspect",
          name: "view_image",
          args: { path: "preview.png" },
          phase: "result",
          status: "blocked",
        }),
      ],
    }),
    createToolResultMessage("inspect", "view_image", "Inspection awaits approval.", {
      timestamp: 4,
      isError: true,
      details: { status: "approval-pending", approvalId: "inspect-approval" },
    }),
  ];
  const { container, show } = harness();
  await show(groupsOf(messages));
  const [commandRow, row] = container.querySelectorAll<HTMLElement>(".chat-tool-msg-summary");
  expect(words(commandRow!)).toBe("Ranls preview.png");
  expect(textOf(row!, ".chat-tool-row__title")).toBe("View image");
  expect(textOf(row!, '[role="status"]')).toBe("Blocked");
  expect(row!.closest(".chat-activity-group")).not.toBe(
    commandRow!.closest(".chat-activity-group"),
  );
});

it("names subagent lifecycle rows", async () => {
  const runId = "run-1";
  const sessionKey = "agent:main:subagent:w";
  const calls = [
    [
      "spawn",
      "sessions_spawn",
      { label: "Worker01", task: "Review." },
      { status: "accepted", runId: "child", childSessionKey: sessionKey },
    ],
    ["roster", "subagents", { action: "list" }, { status: "ok", action: "list" }],
    [
      "cancel",
      "subagents",
      { action: "cancel", runId: "child" },
      {
        found: true,
        killed: true,
        sessionKey,
        targetState: { state: "terminal", task: { status: "cancelled" } },
      },
    ],
  ] as const;
  const messages = calls.flatMap(([id, name, args, output], index) => [
    createAssistantMessage([createToolCall(id, name, args)], {
      timestamp: index * 2 + 1,
      runId,
      activity: [
        toolActivity({ toolCallId: id, name, args, phase: "result", status: "completed" }),
      ],
    }),
    createToolResultMessage(id, name, [{ type: "text", text: JSON.stringify(output) }], {
      timestamp: index * 2 + 2,
      isError: false,
      runId,
    }),
  ]);
  messages.push(
    createAssistantMessage([{ type: "subagent_completion" }], {
      timestamp: 10,
      runId,
      subagentCompletions: [{ runId: "child", sessionKey, label: "Worker01", outcome: "killed" }],
    }),
  );
  const { container, show } = harness();
  await show(groupsOf(messages), { runActive: false });
  expect(
    [...container.querySelectorAll(".chat-tool-msg-summary, .chat-activity-group__summary")].map(
      words,
    ),
  ).toEqual(["Launched Worker01", "Listed subagents", "Stopped Worker01"]);
});

it.each([false, true])(
  "keeps a collection wait visible when an ID returned an error (persisted: %s)",
  async (persisted) => {
    const worker = {
      runId: "done",
      sessionKey: "agent:main:subagent:worker",
      label: "Worker",
      status: "done",
    };
    const output = {
      completed: [worker],
      pending: [],
      errors: [{ runId: "gone", error: "not_found" }],
    };
    const groups = groupsOf([
      createAssistantMessage([createToolCall("wait", "agents_wait", { ids: ["done", "gone"] })]),
      createToolResultMessage(
        "wait",
        "agents_wait",
        persisted ? "[output truncated]" : JSON.stringify(output),
        persisted ? { subagentCompletions: [worker], subagentCollectionErrors: 1 } : {},
      ),
    ]);
    const { container, show } = harness();
    await show(groups);
    expect(container.querySelectorAll("button.chat-tool-msg-summary")).toHaveLength(1);
    expect(words(container)).toBe("Waited for agents");
    await show(groups, expandedTools);
    expect(textOf(container, ".chat-tool-msg-body")).toContain(
      persisted ? "[output truncated]" : "not_found",
    );
  },
);

it("keeps text visible beside an orphan tool-result image", async () => {
  const { container, show } = harness();
  await show(
    [
      createToolGroup("orphan-image", [
        createMessageEntry(
          "orphan-image:entry",
          createToolResultMessage("call-image", "image", [
            { type: "text", text: "Generated image" },
            png("Generated preview"),
          ]),
        ),
      ]),
    ],
    { isToolMessageExpanded: () => true },
  );
  expect(textOf(container, ".chat-text")).toContain("Generated image");
  expect(query(container, ".chat-message-image")?.getAttribute("src")).toBe(
    "data:image/png;base64,cG5n",
  );
  expect(query(container, ".chat-tool-msg-body .chat-tool-msg-summary")).not.toBeNull();
});

it("opens generic tool details instead of a canvas preview from tool rows", async () => {
  const onOpenSidebar = vi.fn();
  const canvas = JSON.stringify({
    kind: "canvas",
    view: {
      backend: "canvas",
      id: "cv_inline_sidebar",
      url: "/__openclaw__/canvas/documents/cv_inline_sidebar/index.html",
      title: "Inline demo",
      preferred_height: 360,
    },
    presentation: { target: "tool_card" },
  });
  const { container, show } = harness();
  await show(
    [
      createToolGroup("artifact", [
        createMessageEntry(
          "artifact:entry",
          createToolResultMessage("call-artifact-sidebar", "canvas_render", canvas),
        ),
      ]),
    ],
    { ...expandedTools, onOpenSidebar },
  );
  button(container, "Open tool details in side panel").click();
  expect(query(container, ".chat-tool-card__preview-frame")).toBeNull();
  expect(onOpenSidebar).toHaveBeenCalledTimes(1);
  expect(onOpenSidebar).toHaveBeenCalledWith(expect.objectContaining({ kind: "tool-output" }));
});

it.each([true, false])(
  "keeps browser results without preview cards (bubbles: %s)",
  async (bubbleMode) => {
    const result = (id: string, targetId: string) =>
      createToolResultMessage(
        id,
        "browser",
        [{ type: "text", text: "Inspected the requested page." }],
        {
          isError: false,
          details: {
            action: "snapshot",
            targetId,
            url: "https://example.com/pull/1",
            title: "Pull",
          },
        },
      );
    const group = createToolGroup("browser", [
      createMessageEntry("verify-a", result("verify-a", "tab-1")),
      createMessageEntry("verify-b", result("verify-b", "tab-2")),
    ]);
    const { container, show } = harness();
    await show([group], { ...expandedTools, bubbleMode } as ActivityOptions);
    expect(container.querySelectorAll(".chat-tool-msg-body")).toHaveLength(2);
    expect(container.textContent).toContain("Inspected the requested page.");
    expect(query(container, "openclaw-browser-tab-card")).toBeNull();
  },
);

it("keeps the row, its focus and its command while the card changes", async () => {
  const direct = {
    id: "retained-row",
    name: "exec",
    args: { command: "export DEMO=1; cd /tmp; printf first" } as Record<string, unknown>,
  };
  const onToggleExpanded = vi.fn();
  const options = { messageKey: "dedicated-row", expanded: false, onToggleExpanded };
  const container = await mountCard(direct, options);
  const row = query(container, ".chat-tool-row")!;
  const command = () => textOf(container, ".chat-tool-row__cmd");
  const icon = () => query(container, '[role="img"]')?.getAttribute("aria-label");
  expect([command(), icon()]).toEqual(["printf first", "exec"]);
  row.focus();
  await mountCard(
    {
      ...direct,
      name: "dispatch_action",
      args: { id: "openclaw:core:exec", args: { command: "cd /tmp && printf wrapped" } },
    },
    options,
    container,
  );
  expect([command(), icon()]).toEqual(["printf wrapped", "exec"]);
  expect(query(container, ".chat-tool-row")).toBe(row);
  expect(document.activeElement).toBe(row);
  for (const path of ["src/first-widget.ts", "src/updated-widget.ts"]) {
    await mountCard({ ...direct, name: "inspect_widget", args: { path } }, options, container);
    expect(row.textContent).toContain(path);
    expect(icon()).toBe("inspect_widget");
    expect(query(container, ".chat-tool-row")).toBe(row);
  }
  await mountCard({ ...direct, args: { command: "printf returned" } }, options, container);
  expect(command()).toBe("printf returned");
  row.click();
  expect(onToggleExpanded).toHaveBeenCalledWith("retained-row");
});

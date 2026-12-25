import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  createNestedToolActivity,
  nestedToolActivityContent,
  readNestedToolActivity,
} from "@openclaw-src/sessions/nested-tool-activity.js";
import { expect, it, vi } from "vitest";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { TOOL_CARD_NEIGHBOURS } from "./neighbour-views";
import {
  createAssistantMessage,
  createMessageEntry,
  createToolCall,
  createToolGroup,
  createToolResultBlock,
  createToolResultMessage,
  groupsOf,
  toolActivity,
  withRecordedActivity,
  type TestMessage,
} from "./testing/message-fixtures";
import { createActivityHarness, type ActivityOptions } from "./testing/mount-activity";
import { query, textOf } from "./testing/mount-card";
import { button, settle } from "./testing/settle";

// Port of chat-activity-disclosure.test.ts. What only a whole message group shows is left to it.
const permissionMissing = {
  nodeId: "test-mac",
  command: "screen.capture",
  capabilities: ["screenRecording"],
  state: "denied",
};

@Component({
  template: `<section class="chat-permission-card">{{ request().command }}</section>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Permission {
  readonly request = input.required<{ command: string }>();
  readonly onRetry = input<unknown>();
}

const providePermissionCard = () =>
  TestBed.configureTestingModule({
    providers: [
      {
        provide: TOOL_CARD_NEIGHBOURS,
        useValue: { permissionCard: lazyComponent(async () => Permission) },
      },
    ],
  });

function harness() {
  const activity = createActivityHarness();
  return {
    container: activity.container,
    async show(groups: Parameters<typeof activity.render>[0], options: ActivityOptions = {}) {
      activity.render(groups, { showReasoning: true, ...options });
      await settle();
    },
  };
}

const groupOf = (key: string, messages: readonly TestMessage[], recorded = true) =>
  createToolGroup(
    key,
    (recorded ? withRecordedActivity(messages) : messages).map((message, index) =>
      createMessageEntry(`${key}-${index}`, message),
    ),
  );

const read = (id: string, extra: TestMessage = {}) =>
  createToolCall(id, "read", { path: `/repo/${id}.ts` }, extra);

const preparedOutcome = (
  status = "completed",
  toolCallId: string | null = "prepared",
  extra: TestMessage = {},
) => ({
  itemId: `tool:${toolCallId}`,
  toolCallId: toolCallId ?? undefined,
  kind: "tool",
  phase: "end",
  name: "read",
  title: "Read",
  status,
  ...extra,
});

it("shows a recorded outcome at once, without its failure while it is closed", () => {
  const { container, render } = createActivityHarness();
  const message = createAssistantMessage([], { activity: [preparedOutcome("failed")] });
  render([groupOf("cached", [message])], {});
  const row = query(container, '[data-chat-row-key="cached"]');
  expect(textOf(row!, ".chat-activity-group__summary")).toContain("File reads");
  expect(query(row, ".chat-tool-failure")).toBeNull();
});

it.each([true, false])(
  "keeps parallel tool activity expandable without hover text (recorded: %s)",
  async (recorded) => {
    const onToggleToolMessageExpanded = vi.fn();
    const { container, show } = harness();
    const message = createAssistantMessage([
      read("call-a"),
      read("call-b"),
      createToolResultBlock("call-a", "read", "File A", { isError: false }),
      createToolResultBlock("call-b", "read", "File B", { isError: false }),
    ]);
    await show([groupOf("history", [message], recorded)], { onToggleToolMessageExpanded });
    const summary = query(container, ".chat-activity-group__summary");
    expect(summary?.textContent).toContain("Read files");
    expect(query(summary, "[title], [data-tooltip]")).toBeNull();
    expect(summary?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelectorAll(".chat-activity-group")).toHaveLength(1);
    expect(query(container, ".chat-tool-msg-body")).toBeNull();
    summary?.click();
    expect(onToggleToolMessageExpanded).toHaveBeenCalledOnce();
  },
);

it.each(["anonymous", "missing-card", "matched"] as const)(
  "keeps a prepared failure visible in activity (%s)",
  async (pairing) => {
    const matched = pairing === "matched";
    const message = createAssistantMessage(
      pairing === "missing-card"
        ? [{ type: "text", text: "Operation details unavailable" }]
        : [
            read("call-failed"),
            createToolResultBlock("call-failed", "read", "Permission denied", { isError: true }),
          ],
      {
        activity: [
          preparedOutcome("failed", matched ? "call-failed" : null, {
            itemId: "prepared-failure",
            title: "Read file",
            error: "Permission denied",
          }),
        ],
      },
    );
    const { container, show } = harness();
    for (const expanded of [false, true]) {
      await show([groupOf("history", [message])], { isToolMessageExpanded: () => expanded });
      const summary = query(container, ".chat-activity-group__summary");
      if (matched) {
        expect(summary).toBeNull();
        expect(textOf(container, ".chat-tool-row")).toContain("call-failed.ts");
      } else {
        expect(summary?.textContent).toContain("File reads");
      }
      expect(query(container, ".chat-tool-failure") !== null).toBe(expanded || matched);
      if (expanded && !matched) {
        expect(textOf(container, ".chat-activity-group__body")).toContain("Permission denied");
      }
    }
  },
);

it("uses current prepared outcomes in activity summaries", async () => {
  const completed = preparedOutcome("completed", "one", { itemId: "call:one" });
  const other = (id: string, extra: TestMessage) => ({
    ...completed,
    itemId: id,
    toolCallId: id,
    ...extra,
  });
  const message = createAssistantMessage(
    [
      read("one"),
      createToolResultBlock("one", "read", "Older error projection", { isError: true }),
    ],
    {
      activity: [
        { ...completed, status: "failed" },
        completed,
        other("suppressed", { status: "failed", suppressChannelProgress: true }),
        other("quiet", { hideFromChannelProgress: true }),
      ],
    },
  );
  const { container, show } = harness();
  await show([groupOf("history", [message])]);
  expect(query(container, ".chat-activity-group__summary")).toBeNull();
  expect(textOf(container, ".chat-tool-row")).toContain("one.ts");
  expect(query(container, ".chat-tool-failure")).toBeNull();
});

it.each([
  { outcome: "completed", isError: false },
  { outcome: "failed", isError: true },
])("draws a settled $outcome step whose nested calls are all routine", async ({ isError }) => {
  const runId = "step-run";
  const title = "Observe long check progress";
  const args = {
    title,
    code: "return await process({action: 'poll', sessionId: 'long-check'});",
  };
  const poll = { action: "poll", sessionId: "long-check" };
  const nested = createNestedToolActivity({
    runId,
    scopeId: "step-scope",
    afterEntryId: "step-call",
    startOrder: 1,
    parentToolCallId: "step",
    toolCallId: "poll",
    toolName: "process",
    input: poll,
    result: { content: [{ type: "text", text: "Verified batch 3" }] },
    isError: false,
    startedAt: 2_100,
    timestamp: 2_200,
  });
  const [call, result] = nestedToolActivityContent(readNestedToolActivity(nested)!);
  const groups = groupsOf([
    createAssistantMessage([createToolCall("step", "exec", args, { runId })], {
      runId,
      timestamp: 2_000,
      activity: [
        toolActivity({ toolCallId: "step", name: "exec", args, phase: "result", isError }),
      ],
    }),
    {
      ...nested,
      runId,
      __openclaw: { runId },
      content: [call, { ...result, role: "toolResult" }],
      activity: [
        {
          ...toolActivity({
            toolCallId: "poll",
            name: "process",
            args: poll,
            phase: "result",
            isError: false,
          }),
          hideFromChannelProgress: true,
        },
      ],
    },
    createToolResultMessage("step", "exec", [{ type: "text", text: "Checked" }], {
      runId,
      isError,
      timestamp: 3_000,
    }),
  ]);
  const { container, show } = harness();
  await show(groups, { isToolExpanded: () => false });
  expect(query(container, ".chat-activity-group__summary")).toBeNull();
  if (!isError) {
    expect(query(container, ".chat-tool-row")).toBeNull();
    await show(groups, { isToolExpanded: () => true });
    expect(query(container, ".chat-tool-row")).toBeNull();
    return;
  }
  expect(textOf(container, ".chat-tool-disclosure__content")).toBe(title);
  expect(query(container, ".chat-tool-failure")).not.toBeNull();
  expect(query(container, ".chat-tool-children")).toBeNull();
  await show(groups, { isToolExpanded: () => true });
  expect(container.querySelectorAll(".chat-tool-children .chat-tool-row")).toHaveLength(1);
  expect(container.querySelectorAll(".chat-tool-children .chat-tool-wrapper-details")).toHaveLength(
    1,
  );
});

it("says that recorded activity was blocked", async () => {
  const { container, show } = harness();
  const message = createAssistantMessage([], { activity: [preparedOutcome("blocked")] });
  await show([groupOf("blocked", [message])]);
  expect(container.textContent).toContain("Has blocked activity");
});

it("keeps child operations visible beside their execution's missing permission", async () => {
  providePermissionCard();
  const runId = "permission-after-read";
  const nested = { runId, parentToolCallId: "parent" };
  const group = groupOf("permission", [
    createAssistantMessage(
      [
        createToolCall(
          "parent",
          "exec",
          { code: "await tools.read({path: 'retained.ts'}); await tools.screen_capture();" },
          { runId },
        ),
        read("retained", nested),
        createToolResultBlock("retained", "read", "Retained result", { ...nested, isError: false }),
        createToolResultBlock("parent", "exec", "Permission needed", {
          runId,
          isError: true,
          details: { permissionMissing },
        }),
      ],
      { runId },
    ),
  ]);
  const { container, show } = harness();
  await show([group], { isToolMessageExpanded: () => true });
  const card = query(container, ".chat-permission-card");
  expect(card?.textContent).toBe("screen.capture");
  expect(card?.closest(".chat-activity-group")).toBeNull();
  expect(textOf(container, ".chat-tool-row")).toContain("retained.ts");
});

it("retires a live row hidden by its history without dropping its image", async () => {
  const runId = "live-nested";
  const { container, show } = harness();
  const draw = (hidden: boolean, expanded = false) => {
    const args = { action: "poll", sessionId: "check" };
    const message = createAssistantMessage(
      [
        createToolCall("live", "process", args, { runId }),
        { type: "image", data: "cG5n", mimeType: "image/png", alt: "Poll preview" },
      ],
      {
        runId,
        __openclawToolStreamLive: true,
        __openclawToolStreamItemEnded: hidden,
        activity: hidden
          ? []
          : [
              {
                itemId: "tool:live",
                toolCallId: "live",
                name: "process",
                kind: "tool",
                title: "Process",
                phase: "start",
                status: "running",
              },
            ],
      },
    );
    return show([groupOf("live", [message])], {
      runActive: true,
      activityRunId: runId,
      isToolMessageExpanded: () => expanded,
      isToolExpanded: () => expanded,
    });
  };
  await draw(false);
  expect(textOf(container, ".chat-activity-group__summary")).toContain("Using tools");
  for (const expanded of [false, true]) {
    await draw(true, expanded);
    expect(query(container, ".chat-activity-group__summary")).toBeNull();
    expect(query(container, ".chat-tool-row")).toBeNull();
    expect(query(container, ".chat-message-image")?.getAttribute("src")).toBe(
      "data:image/png;base64,cG5n",
    );
  }
});

it("keeps recorded outcomes and an open group when a permission row arrives", async () => {
  providePermissionCard();
  const first = createAssistantMessage([], {
    activity: [
      preparedOutcome("failed", "without-card", { error: "Permission denied" }),
      preparedOutcome("completed", "another-call"),
    ],
  });
  const permission = createAssistantMessage([
    createToolCall(
      "permission",
      "exec",
      { code: "await tools.screen_capture()" },
      { details: { permissionMissing } },
    ),
  ]);
  const last = createAssistantMessage([], {
    activity: [preparedOutcome("blocked", "also-without-card")],
  });
  const expanded = new Set<string>();
  const { container, show } = harness();
  const draw = (messages: readonly TestMessage[]) =>
    show([groupOf("retained-group", messages, false)], {
      isToolMessageExpanded: (key: string) => expanded.has(key),
      onToggleToolMessageExpanded: (key: string) => expanded.add(key),
    });
  await draw([first]);
  const initial = query(container, ".chat-activity-group__summary")!;
  const bodyId = initial.getAttribute("aria-controls");
  initial.click();
  await draw([first, permission, last]);
  const summaries = [...container.querySelectorAll<HTMLElement>(".chat-activity-group__summary")];
  expect(summaries.map((summary) => summary.getAttribute("aria-expanded"))).toEqual([
    "true",
    "false",
  ]);
  expect(summaries[0]?.getAttribute("aria-controls")).toBe(bodyId);
  expect(container.querySelectorAll(`#${bodyId} .chat-tool-row`)).toHaveLength(2);
  expect(summaries[1]?.textContent).toContain("Has blocked activity");
  const card = query(container, ".chat-permission-card")!;
  const follows = (a: Node, b: Node) =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  expect([follows(summaries[0]!, card), follows(card, summaries[1]!)]).toEqual([true, true]);
});

it("keeps expanded historical launches when a new launch refreshes activity", async () => {
  const launch = (id: string, runId: string, completed: boolean) =>
    createAssistantMessage(
      [
        createToolCall(id, "sessions_spawn", { label: id, task: `Review ${id}` }),
        ...(completed
          ? [
              createToolResultBlock(
                id,
                "sessions_spawn",
                JSON.stringify({
                  status: "accepted",
                  childSessionKey: `agent:main:subagent:${id}`,
                }),
                { isError: false },
              ),
            ]
          : []),
      ],
      { runId },
    );
  const { container, show } = harness();
  const draw = (later?: boolean) => {
    const earlier = groupOf("earlier", [
      createAssistantMessage([
        read("retained"),
        createToolResultBlock("retained", "read", "", { isError: false }),
      ]),
      ...["Alfa", "Beta", "Gama"].map((label) => launch(label, "first-run", true)),
    ]);
    const next = groupOf("later", [launch("Delta", "second-run", later === true)]);
    return show(later === undefined ? [earlier] : [earlier, next], {
      isToolMessageExpanded: () => true,
      isToolExpanded: () => true,
      runActive: later === false,
      activityRunId: "second-run",
    });
  };
  const alfa = () =>
    [...container.querySelectorAll(".chat-tool-row")].find((row) =>
      row.textContent?.includes("Alfa"),
    );
  await draw();
  const historical = alfa();
  expect(historical).toBeDefined();
  for (const later of [false, true]) {
    await draw(later);
    expect(query(container, '[role="alert"]')).toBeNull();
    expect(alfa()).toBe(historical);
    for (const label of ["retained.ts", "Gama", "Delta"]) {
      expect(container.textContent).toContain(label);
    }
  }
});

it("groups child-chat openings with file activity and keeps launches separate", async () => {
  const childKey = "agent:main:dashboard:child";
  const launch = (id: string, visible: boolean) =>
    createAssistantMessage([
      createToolCall(id, "sessions_spawn", { label: id, task: "Read the sources.", visible }),
      createToolResultBlock(
        id,
        "sessions_spawn",
        JSON.stringify({
          status: "accepted",
          childSessionKey: visible ? childKey : "agent:main:subagent:worker",
        }),
        { isError: false },
      ),
    ]);
  const group = groupOf("mixed-work", [
    createAssistantMessage([read("source")]),
    launch("Child", true),
    createAssistantMessage([
      createToolCall("write", "write", { path: "/repo/result.ts", content: "done" }),
    ]),
    launch("Worker", false),
  ]);
  const onOpenSession = vi.fn();
  const { container, show } = harness();
  const draw = (expanded: boolean) =>
    show([group], { isToolMessageExpanded: () => expanded, subagents: { onOpenSession } });
  await draw(false);
  expect(container.querySelectorAll(".chat-activity-group__summary")).toHaveLength(1);
  expect(container.textContent).not.toContain("Opened child chat");
  expect(textOf(container, ".chat-tool-msg-summary")?.replace(/\s+/gu, " ")).toContain("Worker");
  await draw(true);
  for (const text of ["Opened child chat", "source.ts", "result.ts"]) {
    expect(container.textContent).toContain(text);
  }
  button(container, "Child").click();
  expect(onOpenSession).toHaveBeenCalledExactlyOnceWith(childKey);
});

it.each([
  { status: "answered", grouped: true, wrapped: false },
  { status: "answered", grouped: true, wrapped: true },
  { status: "ready_to_verify", grouped: true, wrapped: false },
  { status: "pending", grouped: false, wrapped: false },
  { status: "cancelled", grouped: false, wrapped: false },
  { status: "expired", grouped: false, wrapped: false },
  { status: "action_unresolved", grouped: false, wrapped: false },
  { status: undefined, grouped: false, wrapped: false },
])(
  "groups only answered questions ($status, wrapped=$wrapped)",
  async ({ status, grouped, wrapped }) => {
    const args = {
      questions: [{ questionId: "format", header: "Format", question: "Which format?" }],
    };
    const details = {
      status,
      ...(status === "answered" ? { answers: { answers: { format: ["Markdown"] } } } : {}),
    };
    const output = status === "answered" ? "Format: Markdown" : (status ?? "Requested");
    const result = { content: [{ type: "text", text: output }], details };
    const name = wrapped ? "tool_call" : "ask_user";
    const group = groupOf("question-work", [
      createAssistantMessage([read("before")]),
      createAssistantMessage([
        createToolCall("ask", name, wrapped ? { id: "openclaw:core:ask_user", args } : args),
        createToolResultBlock(
          "ask",
          name,
          wrapped ? JSON.stringify({ tool: { name: "ask_user" }, result }) : output,
          { isError: false, ...(wrapped ? {} : { details }) },
        ),
      ]),
      createAssistantMessage([read("after")]),
    ]);
    const { container, show } = harness();
    const draw = (expanded: boolean) =>
      show([group], {
        isToolMessageExpanded: () => expanded,
        isToolExpanded: () => expanded,
      });
    await draw(false);
    expect(container.querySelectorAll(".chat-activity-group__summary")).toHaveLength(
      grouped ? 1 : 2,
    );
    await draw(true);
    expect(container.textContent).toContain("Which format?");
    expect(container.textContent).toContain(output);
  },
);

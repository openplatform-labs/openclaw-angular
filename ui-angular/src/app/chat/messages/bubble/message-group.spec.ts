import { Component, EnvironmentInjector, getDebugNode, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  type AgentRunFrameRenderItem,
  coalesceAgentRunFrames,
} from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { groupMessages } from "@ui/pages/chat/chat-thread-grouping.ts";
import { collapseCompletedTurnWork } from "@ui/pages/chat/chat-turn-presentation.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import type { BindPluginActions, PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import {
  createToolCall,
  createToolGroup,
  createToolResultBlock,
  withRecordedActivity,
} from "../../tools/cards/testing/message-fixtures";
import { flush, settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import type { TranscriptStreamOptions } from "../../transcript/engine/transcript-props";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import { dismissConfirmedActionPopovers } from "../../transcript/view/rewind-confirmation";
import { MessageMeta } from "./chat-timestamp";
import { MESSAGE_BUBBLE_NEIGHBOURS } from "./neighbours";
import { provideRewindConfirmationView } from "./rewind-confirmation-view";
import { createMessageGroup, createUserMessage, PNG } from "./testing/message-fixtures";
import { showFrame } from "./testing/mount-frame";
import {
  type GroupOptions,
  groupRow,
  mountMessages,
  openMeta,
  stubMedia,
} from "./testing/mount-messages";

// Port of ui/src/pages/chat/components/chat-message-group.solid.test.tsx. The frame itself is
// neutral code of ui/src with its own tests; the replacements by plugins need the plugin host.

const PHONE =
  "(max-width: 768px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)";

afterEach(() => vi.restoreAllMocks());

const labels = (root: ParentNode, name: string) => [
  ...root.querySelectorAll<HTMLElement>(`button[aria-label="${name}"]`),
];

it("adds usage and duration to a time, and takes them away again", () => {
  const view = mountView(MessageMeta, { timestamp: 1000, meta: null, durationMs: undefined });
  const time = () => view.host.querySelector("time");
  const button = () => view.host.querySelector("button");
  expect(button()).toBeNull();
  view.set({
    meta: {
      input: 21,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cost: 0,
      model: null,
      contextPercent: null,
    },
  });
  expect(openMeta(view.host)?.textContent).toContain("↑21");
  view.set({ meta: null });
  expect(button()).toBeNull();
  expect(time()).not.toBeNull();
  view.set({ durationMs: 13_000 });
  expect(openMeta(view.host)?.querySelector(".msg-meta__duration")?.textContent?.trim()).toBe(
    "Worked for 13s",
  );
  for (const durationMs of [undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    view.set({ durationMs });
    expect(button()).toBeNull();
  }
});

it("asks for the size of the window only for the buttons of earlier messages, and once", () => {
  const media = stubMedia((query) => query === PHONE);
  const asked = () => media.calls.filter((query) => query === PHONE).length;
  const message = createUserMessage("First message");
  const group = createMessageGroup(message, "user", {
    messages: [
      { key: "first", message },
      { key: "second", message: createUserMessage("Second message", { timestamp: 1001 }) },
    ],
  });
  const options = { showReasoning: false, onReply: vi.fn() };
  const mounted = mountMessages([groupRow(createMessageGroup(message, "user"), options)]);
  expect(mounted.one(".chat-message-actions-row")).toBeNull();
  expect(asked()).toBe(0);

  mounted.show(groupRow(group, options), groupRow({ ...group, key: "another-group" }, options));
  expect(mounted.all(".chat-message-actions-row")).toHaveLength(0);
  expect(mounted.all(".chat-message-footer")).toHaveLength(2);
  expect(asked()).toBe(1);
  media.set(PHONE, false);
  mounted.show(groupRow(group, options), groupRow({ ...group, key: "another-group" }, options));
  expect(mounted.all(".chat-message-actions-row")).toHaveLength(2);
  expect(mounted.all(".chat-message-footer")).toHaveLength(0);
  expect(asked()).toBe(1);
});

it("shows a group of only reasoning as quiet work", () => {
  const message = {
    role: "assistant",
    content: [{ type: "thinking", thinking: "Checking the evidence." }],
    timestamp: 1000,
  };
  const mounted = mountMessages([
    groupRow({
      kind: "group",
      key: "reasoning-group",
      role: "assistant",
      messages: [{ key: "reasoning-1", message, hasVisibleContent: false }],
      visibleContent: "none",
      timestamp: 1000,
      isStreaming: false,
    }),
  ]);
  expect(mounted.one(".chat-group--turn-block")).not.toBeNull();
  expect(mounted.one(".chat-group-footer")).toBeNull();
});

it.each([false, true])(
  "adds up what the answers used, unless one is not known (%s)",
  (unavailable) => {
    const first = {
      role: "assistant",
      content: "First answer.",
      timestamp: 1000,
      usage: {
        input: 100,
        output: 20,
        cost: { total: 1 },
        contextUsage: { state: "available", promptTokens: 100, totalTokens: 120 },
      },
    };
    const second = {
      ...first,
      content: "Second answer.",
      usage: {
        input: 50,
        output: 50,
        cost: { total: 2 },
        ...(unavailable ? { usageReport: { state: "unavailable" } } : {}),
      },
    };
    const mounted = mountMessages([
      groupRow(
        createMessageGroup(first, "assistant", {
          messages: [
            { key: "first", message: first },
            { key: "second", message: second },
          ],
        }),
        { contextWindow: 1000 },
      ),
    ]);
    const details = openMeta(mounted.view)!;
    expect(
      [...details.querySelectorAll(".msg-meta__tokens")].map((item) => item.textContent?.trim()),
    ).toEqual(unavailable ? ["Token usage and cost unavailable"] : ["↑150", "↓70"]);
    expect(details.querySelector(".msg-meta__cost") === null).toBe(unavailable);
    expect(details.querySelector(".msg-meta__ctx") === null).toBe(unavailable);
  },
);

it.each([true, false])(
  "offers a reply to the answer, not to the work before it (%s)",
  (answered) => {
    const progress = (text: string, timestamp: number) => ({
      role: "assistant",
      content: [
        { type: "text", text },
        { type: "toolCall", id: `call-${timestamp}`, name: "exec", arguments: {} },
      ],
      stopReason: "toolUse",
      timestamp,
    });
    const answer = {
      role: "assistant",
      content: "The fix is ready.",
      stopReason: "stop",
      timestamp: 3000,
    };
    const messages: { key: string; message: unknown }[] = [
      { key: "progress-1", message: progress("Checking the tests first:", 1000) },
      { key: "progress-2", message: progress("Now applying the fix:", 2000) },
      ...(answered ? [{ key: "answer", message: answer }] : []),
    ];
    const onReply = vi.fn();
    const mounted = mountMessages([
      groupRow(createMessageGroup(messages[0]!.message, "assistant", { messages }), {
        showReasoning: false,
        onReply,
      }),
    ]);
    expect(mounted.all(".chat-message-actions-row")).toHaveLength(0);
    const replies = labels(
      mounted.one(".chat-group-footer-actions") ?? mounted.view,
      "Reply to message",
    );
    expect(replies).toHaveLength(answered ? 1 : 0);
    replies[0]?.click();
    expect(onReply.mock.calls.map(([target]) => target.messageId)).toEqual(
      answered ? ["answer"] : [],
    );
  },
);

it.each([false, true])(
  "keeps the buttons of an answer that came with tool calls (bubbles: %s)",
  async (bubbleMode) => {
    const native = (role: string, content: unknown, timestamp: number, id: string) => ({
      role,
      content,
      timestamp,
      __openclaw: { id, runId: "mixed-run" },
    });
    const messages = [
      native("user", "Check the files", 1000, "prompt"),
      native(
        "assistant",
        [
          { type: "toolCall", id: "read-a", name: "read", arguments: {} },
          { type: "toolCall", id: "read-b", name: "read", arguments: {} },
          { type: "text", text: "Both files are correct." },
        ],
        2000,
        "mixed-answer",
      ),
    ];
    const frame = coalesceAgentRunFrames(
      collapseCompletedTurnWork(
        groupMessages(
          messages.map((message, index) => ({ kind: "message", key: String(index), message })),
        ),
        { sessionKey: "agent:main:dashboard:mixed", runWorking: false, bubbleMode },
      ),
      { messages },
    ).find((item) => item.kind === "agent-run-frame");
    if (!frame) {
      throw new Error("The answer has no frame.");
    }
    const onReply = vi.fn();
    const { host } = showFrame(
      frame,
      { bubbleMode },
      {
        bubbleMode,
        onReply,
        onReact: vi.fn(),
        messageReactions: new Map([
          ["mixed-answer", [{ emoji: "👍", count: 1, identities: [{ id: "peer" }] }]],
        ]),
      },
    );
    await settle();
    expect(host.textContent).toContain("Both files are correct.");
    const [reply] = labels(host, "Reply to message");
    reply!.click();
    expect(onReply.mock.calls[0]?.[0]).toMatchObject({
      sourceMessageId: "mixed-answer",
      text: "Both files are correct.",
    });
    expect(labels(host, "Copy as markdown")).toHaveLength(1);
    expect(host.querySelector(".chat-reaction-action")).not.toBeNull();
    expect(host.querySelectorAll(".chat-message-reactions")).toHaveLength(1);
  },
);

it("keeps a running answer while its parts and options change", async () => {
  const openFirst = vi.fn();
  const openLatest = vi.fn();
  const first: TranscriptStreamOptions = {
    startupLabel: "Starting the first command",
    runningSubagents: 1,
    onOpenSubagents: openFirst,
    firstBubbleKey: "not-the-frame-key",
  };
  const latest = {
    ...first,
    startupLabel: "Starting the next command",
    onOpenSubagents: openLatest,
  };
  const reading = {
    kind: "reading-indicator" as const,
    key: "reading",
    startedAt: Date.now(),
  };
  const frame: AgentRunFrameRenderItem = {
    kind: "agent-run-frame",
    key: "live-frame",
    runId: "live-run",
    boundaryId: "live-boundary",
    outcome: { kind: "active" },
    parts: [
      createMessageGroup(
        { role: "assistant", content: "Checking the command.", timestamp: 1 },
        "assistant",
      ),
      { kind: "stream-run", key: "streams", parts: [reading] },
    ],
  };
  const { host, set } = showFrame(frame, first);
  await settle();
  const one = (selector: string) => host.querySelector<HTMLElement>(selector);
  const indicator = one(".chat-working-indicator")!;
  expect(indicator.textContent).toContain("Starting the first command");
  const subagents = one(".chat-working-indicator__subagents")!;
  subagents.click();
  expect(openFirst).toHaveBeenCalledOnce();
  set(frame, latest);
  expect(one(".chat-working-indicator")).toBe(indicator);
  expect(indicator.textContent).toContain("Starting the next command");
  expect(one(".chat-working-indicator__subagents")).toBe(subagents);
  subagents.click();
  expect(openFirst).toHaveBeenCalledOnce();
  expect(openLatest).toHaveBeenCalledOnce();

  const part = {
    kind: "stream" as const,
    key: "first-stream",
    text: "",
    thinking: "",
    startedAt: 2,
    isStreaming: true,
  };
  const withStreams = (text: string): AgentRunFrameRenderItem => ({
    ...frame,
    parts: [
      {
        kind: "stream-run",
        key: "streams",
        parts: [
          { ...part, text },
          { ...part, key: "answer-stream", text: "The live answer." },
          reading,
        ],
      },
    ],
  });
  set(withStreams(""), latest);
  const bubble = (key: string) => one(`.chat-bubble[data-message-id="${key}"]`);
  const answer = bubble("answer-stream")!;
  expect(one(".chat-avatar.assistant")).not.toBeNull();
  expect(answer.classList).toContain("chat-bubble--first");
  set(withStreams("An earlier live item."), latest);
  expect(bubble("answer-stream")).toBe(answer);
  expect(answer.classList).not.toContain("chat-bubble--first");
  expect(bubble("first-stream")?.classList).toContain("chat-bubble--first");
});

it("keeps the avatars, the pictures and the focus of a person's messages", async () => {
  const message = (alt: string) =>
    createUserMessage([
      { type: "text", text: "A retained paragraph." },
      { type: "image", data: PNG, mimeType: "image/png", alt },
    ]);
  const group = createMessageGroup(message("Peer image"), "user", {
    key: "peer-group",
    senderLabel: "Peer",
    sender: {
      id: "peer",
      name: "Peer",
      identity: { type: "profile", id: "peer" },
      profileAvatarUrl: "/api/users/peer/avatar?v=1",
    },
    messages: [
      { key: "peer-first", message: message("Peer image") },
      { key: "peer-second", message: createUserMessage("Another message.", { timestamp: 1001 }) },
    ],
  });
  const options = { userId: "viewer", showReasoning: false, showToolCalls: false };
  const mounted = mountMessages([groupRow(group, { ...options, userName: "Viewer" })]);
  await waitFor(() => {
    expect(mounted.all(".chat-bubble .chat-avatar-slot")).toHaveLength(2);
    expect(labels(mounted.view, "Open image Peer image")).toHaveLength(1);
    expect(mounted.text(".chat-text p")).toBe("A retained paragraph.");
  });
  const bubbles = mounted.all(".chat-bubble");
  expect(bubbles).toHaveLength(2);
  const avatars = mounted.all(".chat-bubble .chat-avatar-slot");
  avatars.forEach((avatar, index) => {
    expect(avatar.closest(".chat-bubble")).toBe(bubbles[index]);
    expect(avatar.getAttribute("aria-label")).toBe("Peer");
  });
  const [control] = labels(mounted.view, "Open image Peer image");
  const image = control!.querySelector("img")!;
  const paragraph = mounted.one(".chat-text p");
  image.dispatchEvent(new Event("load"));
  control!.focus();

  mounted.show(
    groupRow(
      {
        ...group,
        senderLabel: "Peer Updated",
        sender: { ...group.sender!, name: "Peer Updated" },
        messages: [
          { ...group.messages[0]!, message: message("Updated peer image") },
          { ...group.messages[1]! },
        ],
      },
      { ...options, userName: "Updated Viewer" },
    ),
  );
  await waitFor(() => {
    expect(labels(mounted.view, "Open image Updated peer image")).toEqual([control]);
    expect(mounted.text(".chat-sender-name")).toBe("Peer Updated");
  });
  expect(document.activeElement).toBe(control);
  expect(control!.querySelector("img")).toBe(image);
  expect(mounted.one(".chat-text p")).toBe(paragraph);
  expect(mounted.all(".chat-bubble")).toEqual(bubbles);
  expect(
    mounted.all(".chat-bubble .chat-avatar-slot").map((item) => item.getAttribute("aria-label")),
  ).toEqual(["Peer Updated", "Peer Updated"]);
});

it("keeps the open list of tool calls and the focus in it", async () => {
  const messages = ["one", "two"].map((key, index) => ({
    key,
    message: {
      role: "assistant",
      content: [
        { type: "tool_use", id: `call-${key}`, name: "read", input: { path: `${key}.md` } },
      ],
      timestamp: 1000 + index,
    },
  }));
  const group = createMessageGroup(messages[0]!.message, "tool", { key: "activity", messages });
  const row = (extra: Partial<GroupOptions>) => ({
    kind: "activity" as const,
    groups: [group],
    options: {
      showReasoning: false,
      showToolCalls: true,
      isToolMessageExpanded: () => true,
      ...extra,
    },
  });
  const mounted = mountMessages([row({})]);
  await waitFor(() =>
    expect(mounted.all(".chat-activity-group__body .chat-tool-row:not([aria-busy])")).toHaveLength(
      2,
    ),
  );
  const summary = mounted.one(".chat-activity-group__summary")!;
  const control = mounted.one(".chat-activity-group__body .chat-tool-msg-collapse button")!;
  control.focus();
  mounted.show(row({ assistantName: "Updated assistant" }));
  expect(document.activeElement).toBe(control);
  summary.focus();
  mounted.show(row({ userName: "Updated viewer" }));
  expect(document.activeElement).toBe(summary);
  expect(mounted.one(".chat-activity-group__summary")).toBe(summary);
});

describe("controls of a message", () => {
  beforeEach(() => localStorage.removeItem("openclaw:skip-rewind-confirm"));
  afterEach(() => dismissConfirmedActionPopovers(document.body));

  it("keeps the opened context of a message that was read again", () => {
    const mounted = mountMessages();
    const show = (title: string) =>
      mounted.message(
        buildLocalUserMessage({
          text: "Explain this selection",
          createdAt: 1000,
          workContext: { title, page: "chat" },
        }),
        "user",
      );
    show("Before");
    const disclosure = mounted.one<HTMLDetailsElement>("details.chat-context-attachment")!;
    disclosure.open = true;
    show("After");
    expect(mounted.one(".chat-context-attachment")).toBe(disclosure);
    expect(disclosure.open).toBe(true);
    expect(disclosure.textContent).toContain("After");
  });

  it("asks once, and rewinds with what is current then", () => {
    const previous = vi.fn();
    const current = vi.fn();
    const prompt = createMessageGroup(createUserMessage("Prompt"), "user");
    const mounted = mountMessages([groupRow(prompt, { onRewind: previous })]);
    const stop = provideRewindConfirmationView(TestBed.inject(EnvironmentInjector));
    const [trigger] = labels(mounted.view, "Rewind");
    trigger!.click();
    const confirmation = document.querySelector<HTMLElement>(".chat-confirm-popover")!;
    mounted.show(groupRow(prompt, { onRewind: current }));
    expect(labels(mounted.view, "Rewind")).toEqual([trigger]);
    expect(document.querySelector(".chat-confirm-popover")).toBe(confirmation);
    confirmation.querySelector<HTMLButtonElement>(".chat-confirm-popover__yes")!.click();
    expect(previous).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledOnce();
    stop();
  });

  it("keeps the focus on a time that changes", () => {
    const answerAt = (timestamp: number, input: number) =>
      groupRow(
        createMessageGroup(undefined, "assistant", {
          key: "answer-group",
          timestamp,
          messages: [
            {
              key: "answer",
              message: {
                role: "assistant",
                content: "Answer",
                timestamp,
                usage: { input, output: 10 },
              },
            },
          ],
        }),
      );
    const mounted = mountMessages([answerAt(1001, 100)]);
    const timestamp = mounted.one(".msg-meta__summary")!;
    timestamp.focus();
    mounted.show(answerAt(2001, 200));
    expect(mounted.one(".msg-meta__summary")).toBe(timestamp);
    expect(document.activeElement).toBe(timestamp);
  });
});

it("leaves the attributes of a time alone when only the usage changes", () => {
  const now = Date.now();
  const answer = (input: number) =>
    groupRow(
      createMessageGroup(undefined, "assistant", {
        key: "answer-group",
        timestamp: now - 300_000,
        messages: [
          {
            key: "answer",
            message: {
              role: "assistant",
              content: "Answer",
              timestamp: now - 300_000,
              usage: { input, output: 10 },
            },
          },
        ],
      }),
    );
  const mounted = mountMessages([answer(100)]);
  const time = mounted.one<HTMLTimeElement>(".chat-group-timestamp")!;
  const summary = mounted.one(".msg-meta__summary")!;
  expect(time.textContent?.trim()).toBe("5m ago");
  const observer = new MutationObserver(() => undefined);
  observer.observe(time, { attributes: true });
  observer.observe(summary, { attributes: true });
  mounted.show(answer(200));
  expect(observer.takeRecords()).toEqual([]);
  observer.disconnect();
  expect(openMeta(mounted.view)?.querySelector(".msg-meta__tokens")?.textContent?.trim()).toBe(
    "↑200",
  );
});

describe("what plugins add", () => {
  @Component({ selector: "app-test-contributions", template: "" })
  class TestContributions {
    readonly kind = input<string>();
    readonly presented = input<boolean>();
    readonly sessionKey = input<string>();
    readonly agentId = input<string>();
    readonly messageId = input<string>();
    readonly bindActionMenu = input.required<BindPluginActions>();
  }

  it("stands only below saved answers, with their session", async () => {
    const presented = signal(true);
    const mounted = mountMessages(
      [],
      [
        {
          provide: MESSAGE_BUBBLE_NEIGHBOURS,
          useValue: {
            pluginContributions: lazyComponent(() => Promise.resolve(TestContributions)),
          },
        },
        {
          provide: TranscriptRowContext,
          useValue: { presented, messageElementRef: () => () => undefined },
        },
      ],
    );
    const options = { showReasoning: false, sessionKey: "agent:main:fixture" };
    const answer = { role: "assistant", content: "An earlier answer", timestamp: 1000 };
    const saved = { ...answer, __openclaw: { id: "saved-answer" } };
    mounted.show(
      groupRow(createMessageGroup(saved, "assistant"), options),
      groupRow(createMessageGroup(answer, "assistant"), options),
      groupRow(createMessageGroup({ ...saved, role: "user" }, "user"), options),
    );
    await settle();
    const slots = mounted.all("app-test-contributions");
    expect(slots).toHaveLength(1);
    const slot = getDebugNode(slots[0]!)!.componentInstance as TestContributions;
    const inputs = () => [slot.kind(), slot.messageId(), slot.sessionKey(), slot.presented()];
    expect(inputs()).toEqual(["message", "saved-answer", options.sessionKey, true]);

    const run = vi.fn();
    const actions = signal<PluginActionItem[]>([
      {
        key: "one",
        pluginId: "fixture",
        pluginName: "Fixture",
        label: "Share",
        icon: "externalLink",
        disabled: false,
        running: false,
        run,
      },
    ]);
    const release = slot.bindActionMenu()(actions);
    flush();
    labels(mounted.view, "Share")[0]!.click();
    expect(run).toHaveBeenCalledOnce();
    actions.update((items) => [...items, { ...items[0]!, key: "two", label: "Archive" }]);
    flush();
    expect(labels(mounted.view, "Share")).toHaveLength(0);
    expect(mounted.one(".chat-footer-btn[data-menu-trigger], [aria-haspopup=menu]")).not.toBeNull();
    release?.();
    flush();
    expect(mounted.one("[aria-haspopup=menu]")).toBeNull();

    // The row is only kept: the plugin stays, and knows that nobody sees it.
    presented.set(false);
    flush();
    expect(mounted.all("app-test-contributions")).toEqual(slots);
    expect(inputs().at(-1)).toBe(false);
  });
});

// Port of the part of chat-message-inline-commands.test.tsx that shows messages between calls.
it("keeps the text and picture of a message whose tool call stands below another call", async () => {
  const operation = (
    key: string,
    name: string,
    args: unknown,
    parentToolCallId?: string,
    more: readonly unknown[] = [],
  ) => ({
    role: "custom",
    runId: "inline-run",
    timestamp: 1_000,
    content: [
      createToolCall(key, name, args, {
        runId: "inline-run",
        ...(parentToolCallId ? { parentToolCallId } : {}),
      }),
      createToolResultBlock(key, name, "Checked"),
      ...more,
    ],
  });
  const messages = withRecordedActivity([
    operation("parent", "tool_search", { query: "Inspect source" }),
    operation("unrelated", "exec", { command: "printf unrelated" }),
    operation("child", "exec", { command: "printf nested-media" }, "parent", [
      { type: "text", text: "Supplemental child note" },
      { type: "image", data: PNG, mimeType: "image/png", alt: "Nested result image" },
    ]),
  ]);
  const mounted = mountMessages([
    {
      kind: "activity",
      groups: [
        createToolGroup(
          "activity",
          messages.map((message, index) => ({
            key: ["parent", "unrelated", "child"][index]!,
            message,
          })),
        ),
      ],
      options: {
        showReasoning: false,
        isToolMessageExpanded: () => true,
        isToolExpanded: (id) => id === "parent:toolcard:0",
      },
    },
  ]);
  await settle();
  await waitFor(() => expect(mounted.all('img[alt="Nested result image"]')).toHaveLength(1));
  expect(mounted.view.textContent).toContain("Supplemental child note");
  expect(
    mounted.all(".chat-tool-row").filter((row) => row.textContent?.includes("printf nested-media")),
  ).toHaveLength(1);
  expect(mounted.text(".chat-tool-children")).toContain("printf nested-media");
});

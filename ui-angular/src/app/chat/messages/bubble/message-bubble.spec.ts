import {
  createPendingSteerLookup,
  type PendingSteer,
} from "@ui/pages/chat/chat-pending-input-display.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flush, settle } from "../../tools/cards/testing/settle";
import {
  createAssistantMessage,
  createMessageEntry,
  createMessageGroup,
  createUserMessage,
  PNG,
  prepareMessageGroup,
} from "./testing/message-fixtures";
import {
  type GroupOptions,
  groupRow,
  type MountedMessages,
  mountMessages,
} from "./testing/mount-messages";

// Port of ui/src/pages/chat/components/chat-message.test.tsx. Its tests of notices are in ../notices.

afterEach(() => vi.useRealTimers());

const counts = (mounted: MountedMessages, ...selectors: string[]) =>
  selectors.map((selector) => mounted.all(selector).length);

it("calls an agent without a name agent", () => {
  const mounted = mountMessages();
  mounted.message(createAssistantMessage("Ready"), "assistant", { assistantName: undefined });
  expect(mounted.text(".chat-sender-name")).toBe("Agent");
});

describe("a conflict in the cloud workspace", () => {
  const conflict = (paths: readonly string[], ref: string, totalCount?: number) => ({
    role: "custom",
    customType: "cloud-workspace-conflict",
    content: "fallback summary that should not render as plain text",
    details: { paths, stagedResultRef: ref, ...(totalCount === undefined ? {} : { totalCount }) },
    timestamp: 1,
  });

  it("lists five files and the number of the others", () => {
    const mounted = mountMessages();
    const paths = ["one", "two", "three", "four", "five", "six"].map((name) => `src/${name}.ts`);
    mounted.message(conflict(paths, "refs/openclaw/worker-results/claim-456", 7), "custom");
    expect(mounted.one(".chat-group.workspace-conflict")).not.toBeNull();
    const card = mounted.one(".chat-workspace-conflict-event")!;
    expect(card.textContent).toContain("7 cloud workspace conflicts");
    expect(card.querySelectorAll(".chat-workspace-conflict-paths li")).toHaveLength(5);
    expect(card.textContent).toContain("+2 more paths");
    expect(card.textContent).toContain("refs/openclaw/worker-results/claim-456");
    expect(card.querySelector(".chat-text")).toBeNull();
    expect(mounted.text(".chat-sender-name")).toBe("Cloud workspace");
  });

  it("writes control characters of a file name out", () => {
    const mounted = mountMessages();
    mounted.message(
      conflict(["src/line\nbreak.ts"], "refs/openclaw/worker-results/claim-control"),
      "custom",
    );
    expect(mounted.text(".chat-workspace-conflict-paths code")).toBe("src/line\\u{000a}break.ts");
  });
});

describe("a message that steers the running turn", () => {
  const steerInput = (status: "available" | "blocked", tools: string[] = []) => ({
    id: "steer",
    runId: "send",
    acceptedAt: 1,
    state: "queued" as const,
    message: {},
    steerNow: { status, tools },
  });
  const show = (mounted: MountedMessages, steer: PendingSteer, canSteer = true) =>
    mounted.message(createUserMessage("Use the shorter approach."), "user", {
      pendingSteer: () => steer,
      onSteerNow: canSteer ? vi.fn() : undefined,
      onRewind: vi.fn(),
    });

  it.each([
    { tools: ["upload"], canSteer: true, label: "Steering…" },
    { tools: [], canSteer: false, available: true, label: "Steering…" },
    { tools: [], canSteer: true, label: "Steering…" },
    { tools: [], canSteer: true, queued: true },
    { tools: [], canSteer: true, refused: true },
  ])("says so until it arrived (%j)", ({ tools, canSteer, queued, available, refused, label }) => {
    const mounted = mountMessages();
    show(
      mounted,
      {
        ...steerInput(available ? "available" : "blocked", tools),
        queued: queued || undefined,
        sendNow: available || undefined,
        steerOutcome: refused ? { status: "queued", reason: "unavailable" } : undefined,
      } as PendingSteer,
      canSteer,
    );
    expect(mounted.one('.chat-bubble[aria-busy="true"]')).not.toBeNull();
    expect(mounted.text(".chat-pending-description.sr-only")).toBe("Waiting to send");
    expect(mounted.text(".chat-group-footer--send-status .chat-steer-now")).toBe(label);
    expect(mounted.one(".chat-group-footer [role=status], .chat-steer-now button")).toBeNull();
    const bubble = mounted.one(".chat-bubble");
    mounted.message(
      createUserMessage("Use the shorter approach.", {
        __openclaw: { idempotencyKey: "send:user", seq: 3, steerTargetRunId: "active-run" },
      }),
      "user",
    );
    expect(mounted.one(".chat-bubble")).toBe(bubble);
    expect(
      counts(
        mounted,
        '.chat-bubble[aria-busy="true"]',
        ".chat-pending-description",
        ".chat-steer-now",
      ),
    ).toEqual([0, 0, 0]);
  });

  it("can be sent now when nothing holds it", () => {
    const mounted = mountMessages();
    show(mounted, { ...steerInput("available"), sendNow: true } as PendingSteer);
    expect(mounted.one('.chat-bubble[aria-busy="true"]')).not.toBeNull();
    expect(mounted.text(".chat-group-footer .chat-steer-now button")).toBe("Send now");
    expect(mounted.text(".chat-steer-now__label")).toBe("Steering…");
  });

  it("has its usual footer after it arrived", () => {
    const mounted = mountMessages();
    mounted.message(
      createUserMessage("Use the shorter approach.", {
        __openclaw: { idempotencyKey: "send:user", seq: 3, steerTargetRunId: "active-run" },
      }),
      "user",
      { pendingSteer: createPendingSteerLookup([steerInput("blocked")]), onRewind: vi.fn() },
    );
    expect(mounted.one(".chat-group-footer .chat-group-footer-actions")).not.toBeNull();
    expect(mounted.one(".chat-steer-now")).toBeNull();
  });
});

it.each([
  ["run-failed-before-reply", "Error"],
  ["system-notice", "System"],
])("names a %s message %s", async (customType, label) => {
  const mounted = mountMessages();
  mounted.message(
    { role: "custom", customType, content: "Notice details", display: true, timestamp: Date.now() },
    "custom",
  );
  await settle();
  expect(mounted.text(".chat-sender-name")).toBe(label);
  expect(mounted.view.textContent).toContain("Notice details");
});

describe("a message on its way", () => {
  const pending = (id: string, state: string, extra: Record<string, unknown> = {}) =>
    createUserMessage("Attempted message", {
      __openclaw: { id, kind: "pending-send", state, ...extra },
    });

  it.each(["sending", "waiting-model"])("looks sent while %s takes long", (state) => {
    vi.useFakeTimers();
    const mounted = mountMessages();
    mounted.message(pending("slow", state), "user");
    expect(mounted.one(".chat-bubble")).not.toBeNull();
    vi.advanceTimersByTime(5_000);
    flush();
    expect(
      counts(
        mounted,
        ".chat-send-status",
        '.chat-bubble[aria-busy="true"]',
        ".chat-pending-description",
      ),
    ).toEqual([0, 0, 0]);
    expect(mounted.one<HTMLTimeElement>(".chat-group-timestamp")?.dateTime).toBe(
      new Date(1_000).toISOString(),
    );
  });

  it("says nothing when the answer comes before the delay ends", () => {
    vi.useFakeTimers();
    const mounted = mountMessages();
    mounted.message(pending("fast", "submitting"), "user");
    expect(mounted.one(".chat-send-status")).toBeNull();
    const bubble = mounted.one(".chat-bubble");
    mounted.message(createUserMessage("Attempted message"), "user");
    vi.advanceTimersByTime(500);
    flush();
    expect(counts(mounted, ".chat-send-status", '.chat-bubble[aria-busy="true"]')).toEqual([0, 0]);
    expect(mounted.one(".chat-group-timestamp")).not.toBeNull();
    expect(mounted.one(".chat-bubble")).toBe(bubble);
  });

  it.each([
    { state: "failed", label: "Not sent", action: "Check failure", retry: true, discard: false },
    { state: "held", label: "Needs review", retry: true, discard: true },
    {
      state: "waiting-reconnect",
      label: "Waiting for reconnect",
      retry: false,
      discard: true,
      connected: false,
    },
    { state: "submitting", label: "Waiting to send", retry: false, discard: true },
    { state: "waiting-reconnect", label: "Waiting to send", retry: false, discard: false },
    { state: "waiting-idle", label: "Waiting to send", retry: false, discard: false },
  ])("shows $label with what can be done for $state", (expected) => {
    vi.useFakeTimers();
    const onRetryQueuedMessage = vi.fn();
    const onDiscardQueuedMessage = vi.fn();
    const mounted = mountMessages();
    mounted.message(
      pending("attempted-send", expected.state, { error: "Delivery diagnostic" }),
      "user",
      {
        connected: expected.connected ?? true,
        onRetryQueuedMessage,
        onDiscardQueuedMessage,
        queuedMessageAction: expected.action
          ? { id: "attempted-send", label: expected.action }
          : undefined,
      },
    );
    if (expected.label === "Waiting to send") {
      expect(counts(mounted, ".chat-send-status", ".chat-group-timestamp")).toEqual([0, 0]);
      vi.advanceTimersByTime(350);
      flush();
    }
    if (expected.state === "failed" || expected.state === "held") {
      expect(mounted.one('.chat-bubble[aria-busy="true"]')).toBeNull();
    }
    const status = mounted.one(".chat-send-status")!;
    expect(status.textContent?.trim()).not.toMatch(/^·/u);
    expect(status.title).toBe("Delivery diagnostic");
    const announcement = status.querySelector('[role="status"]')!;
    expect(announcement.textContent).toBe(expected.label);
    expect(announcement.querySelector("button")).toBeNull();
    expect(mounted.one(".chat-group-timestamp")).toBeNull();

    const retry = status.querySelector<HTMLButtonElement>(".chat-send-status__retry");
    expect(Boolean(retry)).toBe(expected.retry);
    retry?.click();
    expect(onRetryQueuedMessage.mock.calls).toEqual(expected.retry ? [["attempted-send"]] : []);
    const discard = status.querySelector<HTMLButtonElement>(".chat-send-status__discard");
    expect(Boolean(discard)).toBe(expected.discard);
    if (discard) {
      discard.click();
      expect(onDiscardQueuedMessage).toHaveBeenCalledWith("attempted-send");
      // The second click of a double click must not reach what is there after the first.
      discard.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
      expect(onDiscardQueuedMessage).toHaveBeenCalledTimes(1);
    }

    const bubble = mounted.one(".chat-bubble");
    mounted.message(createUserMessage("Attempted message"), "user");
    expect(mounted.one(".chat-send-status")).toBeNull();
    expect(mounted.one(".chat-bubble")).toBe(bubble);
    expect(mounted.one<HTMLTimeElement>(".chat-group-timestamp")?.dateTime).toBe(
      new Date(1_000).toISOString(),
    );
  });
});

it("cuts a long message with a picture and opens it on request", async () => {
  const tail = "Full prompt tail after the disclosure boundary.";
  const text = ["Inspect AGENTS.md:188 first.", "a".repeat(1_201), tail].join("\n");
  const message = createUserMessage([
    { type: "text", text },
    { type: "image", url: `data:image/png;base64,${PNG}`, alt: "Sent image" },
  ]);
  const onToggleUserMessageExpanded = vi.fn();
  const mounted = mountMessages();
  for (const expanded of [false, true]) {
    mounted.message(message, "user", {
      isUserMessageExpanded: () => expanded,
      onToggleUserMessageExpanded,
    });
    await settle();
    const disclosure = mounted.one(".chat-message-disclosure")!;
    const toggle = disclosure.querySelector<HTMLButtonElement>(".chat-message-disclosure__toggle")!;
    const link = disclosure.querySelector<HTMLAnchorElement>(".chat-text a.markdown-file-link")!;
    expect(mounted.one(".chat-bubble")!.classList).toContain("chat-bubble--with-images");
    expect(mounted.one(".chat-message-image")).not.toBeNull();
    expect(disclosure.classList.contains("is-expanded")).toBe(expanded);
    expect(disclosure.textContent).toContain(tail);
    expect(link.dataset).toMatchObject({ filePath: "AGENTS.md", fileLine: "188" });
    expect(toggle.textContent?.trim()).toBe(expanded ? "Show less" : "Show more");
    expect(toggle.getAttribute("aria-expanded")).toBe(String(expanded));
    if (!expanded) {
      toggle.click();
      expect(onToggleUserMessageExpanded).toHaveBeenCalledWith("user-message:user-message");
    }
  }
});

describe("a running answer", () => {
  it("shows whom it answers", async () => {
    const mounted = mountMessages([
      {
        kind: "stream",
        parts: [
          {
            kind: "stream",
            key: "stream:participant",
            text: "Reviewing the checklist.",
            startedAt: 1,
            isStreaming: true,
            replyToSender: { name: "Alice Chen", identity: { type: "profile", id: "alice" } },
            replyToMessage: {
              key: "prompt",
              message: { role: "user", content: "Review the release checklist.", id: "prompt" },
            },
          },
        ],
        options: {},
      },
    ]);
    await settle();
    expect(mounted.all(".chat-reply-attribution--reply")).toHaveLength(1);
    expect(mounted.text(".chat-reply-attribution__name")).toBe("Alice Chen");
    expect(mounted.all(".chat-reply-connector")).toHaveLength(1);
    expect(mounted.one(".chat-group--reply")).not.toBeNull();
  });

  it("ends as one group without a summary of tokens", () => {
    const message = createAssistantMessage("First result is ready.", { timestamp: 1_000 });
    const mounted = mountMessages();
    mounted.message(message, "assistant", {
      activeContinuation: {
        parts: [{ kind: "reading-indicator", key: "reading", startedAt: 1_000 }],
        options: {},
      },
    });
    expect(mounted.all(".chat-group.assistant")).toHaveLength(1);
    expect(mounted.one(".chat-reading-indicator")).toBeNull();
    expect(mounted.one(".chat-working-indicator--continuation")).not.toBeNull();
    expect(mounted.text(".chat-working-indicator__status")).toContain("Working");
    expect(mounted.one(".chat-group-footer")?.querySelector("button, time, span")).toBeNull();

    mounted.message(message);
    expect(mounted.all(".chat-group.assistant")).toHaveLength(1);
    expect(counts(mounted, ".chat-working-indicator", ".chat-turn-recap")).toEqual([0, 0]);
    expect(mounted.one(".chat-group-footer .chat-group-timestamp")).not.toBeNull();
  });

  it("says that it waits for an approval", () => {
    const mounted = mountMessages([
      {
        kind: "stream",
        parts: [{ kind: "reading-indicator", key: "reading", startedAt: 1_000 }],
        options: {
          startupLabel: "Waiting for a response",
          waitingApproval: true,
          runOutputTokens: 5_500,
        },
      },
    ]);
    expect(mounted.text(".chat-working-indicator__status")).toContain("Waiting for approval");
    expect(mounted.one(".chat-working-indicator__elapsed")).toBeNull();
    expect(mounted.text(".chat-working-indicator__tokens")).toBe("5.5k output tokens");
  });
});

describe("who sent a message", () => {
  const renderSource = (metadata: Record<string, unknown>, options: Partial<GroupOptions>) => {
    const message = createUserMessage("Follow up on the current task.", { __openclaw: metadata });
    return mountMessages([
      groupRow(prepareMessageGroup(createMessageEntry("source-message", message)), options),
    ]);
  };

  it("is the reader, without the app that they used", () => {
    const mounted = renderSource(
      {
        senderId: "profile-buns",
        senderIdentity: { type: "profile", id: "profile-buns" },
        transport: { clients: [{ id: "openclaw-macos", mode: "ui" }] },
      },
      { userId: "profile-buns", userName: "Buns" },
    );
    expect(mounted.text(".chat-group.user .chat-sender-name")).toBe("Buns");
    expect(mounted.one(".chat-message-source")).toBeNull();
    expect(mounted.one(".chat-avatar.user")).not.toBeNull();
  });

  it("is a person and the tool that sent it", () => {
    const mounted = renderSource(
      {
        senderId: "profile-1",
        senderName: "Recorded Name",
        senderIdentity: { type: "profile", id: "profile-1" },
        transport: { clients: [{ id: "cli", mode: "cli", displayName: "Task helper" }] },
      },
      { userId: "profile-1", userName: "Current Name" },
    );
    expect(mounted.text(".chat-group.user .chat-sender-name")).toBe("Current Name");
    expect(mounted.text(".chat-message-source")).toBe("via CLI (Task helper)");
  });

  it("is only a tool when no person is known", () => {
    const mounted = renderSource(
      {
        transport: {
          clients: [
            { id: "openclaw-control-ui", mode: "webchat" },
            { id: "cli", mode: "cli", displayName: "Release helper" },
            { id: "gateway-client", mode: "backend", displayName: "Build helper" },
          ],
        },
      },
      {
        avatarPlacement: "gutter",
        userName: "Unrelated Viewer",
        userAvatar: "https://example.test/viewer.png",
      },
    );
    expect(mounted.one(".chat-sender-name")).toBeNull();
    expect(mounted.view.textContent).not.toContain("Unrelated Viewer");
    expect(mounted.one(".chat-avatar, .chat-author-avatar")).toBeNull();
    expect(mounted.text(".chat-message-source")).toBe(
      "via CLI (Release helper), RPC (Build helper)",
    );
  });

  it("is the person who approved a suggestion, with its author", () => {
    const mounted = renderSource(
      {
        senderId: "profile-josh",
        senderName: "Josh",
        senderIdentity: { type: "profile", id: "profile-josh" },
        suggestedBy: { id: "profile-jason", name: "Jason" },
      },
      { userId: "profile-josh", userName: "Josh" },
    );
    expect(mounted.one(".chat-group--peer")).toBeNull();
    expect(mounted.text(".chat-group.user .chat-sender-name")).toBe("Josh");
    expect(mounted.text(".chat-message-source")).toBe("Suggested by Jason");
    expect(mounted.one(".chat-group-footer--persistent-identity")).not.toBeNull();
  });

  it("links to the activity of other people only", () => {
    const navigate = vi.fn();
    const mounted = mountMessages();
    const showSender = (id: string, profile = true) => {
      mounted.show(
        groupRow(
          createMessageGroup(createUserMessage("hello"), "user", {
            key: `sender-link-${id}`,
            senderLabel: "Alice Example",
            sender: {
              id,
              name: "Alice Example",
              ...(profile ? { identity: { type: "profile" as const, id } } : {}),
            },
          }),
          { userId: "me", userName: "Local User", personActivity: { basePath: "", navigate } },
        ),
      );
      return mounted.one<HTMLAnchorElement>("a.chat-sender-name, a.person-activity-link");
    };
    const link = showSender("profile-alice")!;
    expect(link.textContent?.trim()).toBe("Alice Example");
    expect(link.getAttribute("href")).toBe("/activity/profile-alice");
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(navigate).toHaveBeenCalledWith("profile-alice", "Alice Example");

    expect(showSender("me")).toBeNull();
    expect(mounted.text(".chat-sender-name")).toBe("Local User");
    expect(showSender("me", false)).toBeNull();
    expect(mounted.text(".chat-sender-name")).toBe("Alice Example");
    expect(showSender("profile-alice", false)).toBeNull();
  });
});

it("opens the message that a reply answers as soon as it was found", () => {
  const onOpenReply = vi.fn();
  const preview = { senderLabel: "Marie", text: "The original answer" };
  const message = createUserMessage("Follow up", {
    __openclaw: { replyToId: "transcript-123", replyToPreview: preview },
  });
  const mounted = mountMessages();
  const show = (loading: boolean) =>
    mounted.message(message, "user", {
      onOpenReply,
      replyNavigationId: loading ? "transcript-123" : null,
      resolveReplyPreview: () =>
        loading
          ? undefined
          : { ...preview, messageId: "source-message", sourceMessageId: "transcript-123" },
    });
  show(true);
  const button = mounted.one<HTMLButtonElement>(".chat-reply-attribution__target")!;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  button.click();
  expect(onOpenReply).not.toHaveBeenCalled();
  show(false);
  expect(mounted.one(".chat-reply-attribution__target")).toBe(button);
  expect(button.disabled).toBe(false);
  expect(button.getAttribute("aria-label")).toBe("Replying to Marie");
  expect(button.textContent).not.toContain("The original answer");
  button.click();
  expect(onOpenReply).toHaveBeenCalledWith("transcript-123");
  expect(mounted.text(".chat-text")).toBe("Follow up");
});

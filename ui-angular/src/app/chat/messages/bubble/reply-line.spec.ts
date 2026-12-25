import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import {
  createReplyPreviewResolver,
  type LoadedReplySource,
} from "@ui/pages/chat/components/chat-reply-preview.ts";
import { expect, it, vi } from "vitest";
import { showFrame } from "./testing/mount-frame";
import { groupRow, mountMessages } from "./testing/mount-messages";

// Port of ui/src/pages/chat/components/chat-reply-attribution.test.ts.

type Snapshot = { senderLabel: string; text: string };
type Message = Record<string, unknown>;

const alice = { id: "alice", name: "Alice" };
const jordan = { id: "jordan", name: "Jordan" };
const profile = (id: string) => ({ type: "profile" as const, id });
const native = (role: string, content: string, recorded: Message): Message => ({
  role,
  content,
  __openclaw: recorded,
});
const userPrompt = (id: string, content: string, senderId: string, senderName: string) =>
  native("user", content, { id, senderId, senderName });
const reply = (id: string, snapshot?: Snapshot) =>
  native("assistant", "Answer", { replyToId: id, replyToPreview: snapshot });
const prompt = userPrompt("prompt", "Original question", "alice", "Alice");
const jordanSnapshot: Snapshot = { senderLabel: "Jordan", text: "" };

const groupOf = (
  key: string,
  role: string,
  messages: readonly unknown[],
  extra: Partial<MessageGroup> = {},
): MessageGroup => ({
  kind: "group",
  key,
  role,
  timestamp: 1,
  isStreaming: false,
  visibleContent: "text",
  ...extra,
  messages: messages.map((message, index) => ({
    message,
    key: `${key}-${index}`,
    hasVisibleContent: true,
  })),
});

type Context = Partial<MessageGroup> & {
  fetched?: Message;
  missing?: string[];
  oversized?: string[];
  pending?: string[];
  sources?: Record<string, { message: unknown; senderLabel: string }>;
};

function draw(
  source: unknown = prompt,
  replies: readonly unknown[] = [{ role: "assistant", content: "Answer" }],
  loaded = true,
  presentation: "group" | "frame" = "group",
  {
    fetched = {},
    missing = [],
    oversized = [],
    pending = [],
    sources = {},
    ...extra
  }: Context = {},
) {
  const group = groupOf("answer", "assistant", replies, {
    senderLabel: "Alice",
    replyToSender: alice,
    replyToMessage: { key: "prompt-render-key", message: source },
    ...extra,
  });
  const known = Object.entries({
    ...(loaded ? { prompt: { message: source, senderLabel: "Alice" } } : {}),
    ...sources,
  }).map(([id, item]): [string, LoadedReplySource] => [
    id,
    { ...item, messageId: `${id}-render-key` },
  ]);
  const onOpenReply = vi.fn();
  const options = {
    showReasoning: false,
    showToolCalls: false,
    avatarPlacement: "none" as const,
    onOpenReply,
    resolveReplyPreview: createReplyPreviewResolver(new Map(known), {
      assistantName: "Assistant",
      replyMessageAccess: {
        read: (id: string) => fetched[id],
        status: (id: string) =>
          missing.includes(id)
            ? "missing"
            : oversized.includes(id)
              ? "oversized"
              : pending.includes(id)
                ? "pending"
                : undefined,
      },
    }),
  };
  const view =
    presentation === "group"
      ? mountMessages([groupRow(group, options)]).view
      : showFrame(
          {
            kind: "agent-run-frame",
            key: "frame",
            runId: "run",
            boundaryId: "prompt",
            outcome: { kind: "completed", actionOwner: group.messages.at(-1) ?? null },
            parts: group.messages.map((entry, index) => ({
              ...group,
              key: `frame-part-${index}`,
              messages: [entry],
            })),
          },
          {},
          options,
        ).host;
  const row = view.querySelector<HTMLElement>(".chat-reply-attribution--reply");
  const find = <T extends Element = HTMLElement>(selector: string) =>
    row?.querySelector<T>(selector) ?? null;
  return {
    view,
    row,
    find,
    onOpenReply,
    name: find(".chat-reply-attribution__name")?.textContent?.trim(),
    unavailable: find(".chat-reply-attribution__unavailable")?.textContent?.trim(),
  };
}

it("names a message of another app, which cannot be opened", () => {
  const resolveReplyPreview = vi.fn();
  const { one, text } = mountMessages([
    groupRow(
      groupOf(
        "incoming",
        "user",
        [
          native("user", "My reply", {
            id: "42",
            externalReply: { channelLabel: "Nextcloud", messageId: "41" },
          }),
        ],
        { sender: alice, senderLabel: "Alice", replyShared: true },
      ),
      { resolveReplyPreview, onOpenReply: vi.fn() },
    ),
  ]);
  expect(text(".chat-reply-attribution")).toBe("Reply to Nextcloud message #41");
  expect(
    one(".chat-reply-attribution")!.querySelector("a, button, .chat-author-avatar"),
  ).toBeNull();
  expect(resolveReplyPreview).not.toHaveBeenCalled();
});

it("shows whom a group answers once, and opens that message", () => {
  const { view, find, onOpenReply } = draw(prompt, [
    { role: "assistant", content: "First answer" },
    { role: "assistant", content: "Second answer", __openclaw: { replyToId: "prompt" } },
  ]);
  expect(view.querySelectorAll(".chat-reply-attribution--reply")).toHaveLength(1);
  expect(view.querySelector(".chat-reply-attribution--inline")).toBeNull();
  expect(find(".chat-reply-attribution__excerpt")?.textContent?.trim()).toBe("Original question");
  const target = find<HTMLButtonElement>("button")!;
  expect(target.getAttribute("aria-label")).toBe("Replying to Alice");
  expect(target.querySelector(".chat-author-avatar")).not.toBeNull();
  expect(target.querySelector(".chat-reply-attribution__name")?.textContent?.trim()).toBe("Alice");
  target.click();
  expect(onOpenReply).toHaveBeenCalledWith("prompt");
});

const typedJordan = { ...jordan, identity: profile("jordan") };
it.each([
  {
    who: "a person to the agent",
    role: "user",
    sender: jordan,
    original: native("assistant", "Earlier answer", { id: "earlier" }),
    strip: "OpenClaw",
    senderName: "Jordan",
  },
  {
    who: "the agent to itself",
    role: "assistant",
    original: native("assistant", "Earlier answer", { id: "earlier" }),
    strip: "OpenClaw",
    senderName: undefined,
  },
  {
    who: "the agent to a person of the same name",
    role: "assistant",
    original: native("user", "Earlier question", {
      id: "earlier",
      senderId: "namesake",
      senderName: "OpenClaw",
      senderIdentity: profile("namesake"),
    }),
    strip: "OpenClaw",
    senderName: "OpenClaw",
  },
  {
    who: "a person to themselves",
    role: "user",
    sender: typedJordan,
    original: native("user", "Earlier question", {
      id: "earlier",
      senderId: "jordan",
      senderName: "Jordan",
      senderIdentity: typedJordan.identity,
    }),
    strip: "Jordan",
    senderName: "Jordan",
  },
])("names the sender of a reply unless the line does: $who", (expected) => {
  const { text } = mountMessages([
    groupRow(
      groupOf(
        "reply-group",
        expected.role,
        [native(expected.role, "Reply", { id: "reply", replyToId: "earlier" })],
        {
          replyShared: true,
          ...(expected.sender
            ? { sender: expected.sender, senderLabel: expected.sender.name }
            : {}),
        },
      ),
      {
        showToolCalls: false,
        avatarPlacement: "none",
        userId: "alice",
        resolveReplyPreview: createReplyPreviewResolver(
          new Map([
            [
              "earlier",
              {
                message: expected.original,
                messageId: "earlier-key",
                senderLabel: expected.strip,
              },
            ],
          ]),
          { assistantName: "OpenClaw", userId: "alice" },
        ),
      },
    ),
  ]);
  expect(text(".chat-reply-attribution--reply .chat-reply-attribution__name")).toBe(expected.strip);
  expect(text(".chat-sender-name")).toBe(expected.senderName);
});

it.each([
  { status: undefined, snapshot: undefined, reserve: false },
  { status: undefined, snapshot: { ...jordanSnapshot, text: "Earlier question" }, reserve: false },
  { status: "missing", snapshot: jordanSnapshot, reserve: false },
  { status: "pending", snapshot: undefined, reserve: true },
  { status: "missing", snapshot: undefined, reserve: true },
  { status: "missing", snapshot: jordanSnapshot, reserve: true },
  { status: "oversized", snapshot: jordanSnapshot, reserve: true },
  { status: "oversized", snapshot: undefined, reserve: true },
] as const)("shows a $status source ($snapshot, space: $reserve)", (expected) => {
  const { status, snapshot, reserve } = expected;
  const { view, row, find, name, unavailable } = draw(
    prompt,
    [reply("deleted", snapshot)],
    false,
    "group",
    {
      ...(reserve
        ? status === "oversized"
          ? { replyTurnSource: { key: "prompt-render-key", message: prompt } }
          : { replyShared: true }
        : {}),
      ...(status ? { [status]: ["deleted"] } : {}),
    },
  );
  if (!reserve) {
    expect(view.querySelector(".chat-reply-attribution")).toBeNull();
    expect(view.textContent).not.toContain("Original message unavailable");
    return;
  }
  const lost = status === "missing" || (status === "oversized" && !snapshot);
  expect(row!.classList.contains("chat-reply-attribution--pending")).toBe(status === "pending");
  expect(name).toBe(snapshot?.senderLabel);
  expect(find(".chat-reply-attribution__person") !== null).toBe(snapshot !== undefined);
  expect(unavailable).toBe(lost ? "Original message unavailable" : undefined);
  expect(find(".chat-author-avatar, button, a") !== null).toBe(status === "oversized" && !lost);
});

it.each([
  { presentation: "group", shared: true, snapshotIndex: 0, text: "" },
  { presentation: "group", shared: false, snapshotIndex: 1, text: "" },
  { presentation: "frame", shared: false, snapshotIndex: 0, text: "" },
  { presentation: "frame", shared: false, snapshotIndex: 1, text: "Earlier question" },
] as const)(
  "takes the best snapshot of the replies ($presentation, $snapshotIndex, $text)",
  ({ presentation, shared, snapshotIndex, text }) => {
    const replies = [0, 1].map((index) =>
      reply(
        "older",
        index === snapshotIndex
          ? { ...jordanSnapshot, text }
          : text
            ? { senderLabel: "Name-only snapshot", text: "" }
            : undefined,
      ),
    );
    const pending = draw(prompt, replies, false, presentation, {
      replyTurnSource: { key: "prompt-render-key", message: prompt },
      replyShared: shared || undefined,
      pending: ["older"],
    });
    expect(pending.row!.classList).not.toContain("chat-reply-attribution--pending");
    expect(pending.name).toBe("Jordan");
    expect(pending.unavailable).toBeUndefined();
    expect(pending.find(".chat-author-avatar")).not.toBeNull();
    expect(pending.view.querySelector(".chat-reply-attribution--inline")).toBeNull();
    pending.find<HTMLButtonElement>("button.chat-reply-attribution__target")!.click();
    expect(pending.onOpenReply).toHaveBeenCalledWith("older");
  },
);

it.each([
  { finalTarget: "prompt", recipient: "Alice" },
  { finalTarget: "current-prompt", recipient: "Bob" },
  { finalTarget: "current", recipient: "Bob" },
  { finalTarget: "older", recipient: "Jordan" },
  { finalTarget: undefined, recipient: undefined },
])("shows whom the last answer of a run answers ($finalTarget)", ({ finalTarget, recipient }) => {
  const currentPrompt = userPrompt("current-prompt", "Bob's current question", "bob", "Bob");
  const older = userPrompt("older", "Earlier question", "jordan", "Jordan");
  const current = {
    role: "assistant",
    content: "Answer",
    openclawDelivery: { replyToCurrent: true },
  };
  const bob = { key: "current-prompt-render-key", message: currentPrompt };
  const explicitOlder = finalTarget === "older" || !finalTarget;
  const { view, name } = draw(
    prompt,
    [
      explicitOlder ? reply("older") : finalTarget === "current" ? reply("prompt") : current,
      finalTarget === "current"
        ? current
        : finalTarget
          ? reply(finalTarget)
          : { role: "assistant", content: "Final answer" },
    ],
    true,
    "frame",
    explicitOlder
      ? {
          replyShared: true,
          replyToSender: undefined,
          replyToMessage: undefined,
          sources: { older: { message: older, senderLabel: "Jordan" } },
        }
      : {
          runId: "run",
          replyToSender: { id: "bob", name: "Bob" },
          replyToMessage: bob,
          replyCurrentSource: bob,
          sources: { "current-prompt": { message: currentPrompt, senderLabel: "Bob" } },
        },
  );
  expect(view.querySelectorAll(".chat-reply-attribution--reply")).toHaveLength(recipient ? 1 : 0);
  expect(name).toBe(recipient);
  expect(view.querySelector(".chat-reply-attribution--inline")).toBeNull();
});

it("only names a person whose message is not known", () => {
  const { find, name, unavailable } = draw(null);
  expect(name).toBe("Alice");
  expect(find("button, a")).toBeNull();
  const label = find(".chat-reply-attribution__label")!;
  expect(label.textContent?.trim()).toBe("Replying to");
  expect(
    label.querySelector(".chat-reply-attribution__mobile-icon")?.getAttribute("aria-hidden"),
  ).toBe("true");
  expect(unavailable).toBeUndefined();
});

it.each([
  {
    role: "assistant",
    identity: { type: "agent", id: "main" },
    name: "OpenClaw",
    label: "OpenClaw",
  },
  { role: "user", identity: profile("alice"), name: "Alice", label: "You" },
  { role: "user", identity: profile("jordan"), name: "Jordan", label: "Jordan" },
])("shows the reader's own reply to $label in the bubble", ({ role, identity, name, label }) => {
  const source = native(role, "The original answer", {
    id: "inline-source",
    senderIdentity: identity,
    senderId: identity.id,
    senderName: name,
  });
  const onOpenReply = vi.fn();
  const { one } = mountMessages([
    groupRow(
      groupOf(
        "inline-user",
        "user",
        [native("user", "Follow up", { id: "inline-user", replyToId: "inline-source" })],
        { sender: { ...alice, identity: profile("alice") } },
      ),
      {
        showToolCalls: false,
        userId: "alice",
        onOpenReply,
        resolveReplyPreview: createReplyPreviewResolver(
          new Map([
            ["inline-source", { message: source, messageId: "inline-source", senderLabel: name }],
          ]),
          { assistantName: "OpenClaw", userId: "alice", userName: "Alice" },
        ),
      },
    ),
  ]);
  const row = one<HTMLButtonElement>(
    ".chat-bubble .chat-reply-attribution--inline .chat-reply-attribution__target",
  )!;
  expect(row.getAttribute("aria-label")).toBe(`Replying to ${label}`);
  expect(row.querySelector(".chat-reply-attribution__name")?.textContent?.trim()).toBe(label);
  expect(row.querySelector(".chat-author-avatar")).not.toBeNull();
  expect(row.querySelector(".identity-avatar--agent") !== null).toBe(role === "assistant");
  expect(one(".chat-reply-connector")).toBeNull();
  const words = one(".chat-reply-attribution__label")!;
  expect(row.contains(words)).toBe(false);
  words.click();
  expect(onOpenReply).not.toHaveBeenCalled();
  row.click();
  expect(onOpenReply).toHaveBeenCalledWith("inline-source");
});

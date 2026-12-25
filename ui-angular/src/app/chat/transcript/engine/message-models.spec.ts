import { describe, expect, it, vi } from "vitest";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import { resolveChatDefaultAvatarPlacement } from "./author-avatar-placement";
import { prepareChatStreamRender, resolveMessageActionDetails } from "./message-markdown-model";
import { extractGroupMeta } from "./message-meta-model";

const group = (messages: unknown[], extra: Partial<MessageGroup> = {}): MessageGroup => ({
  kind: "group",
  key: "group",
  role: "assistant",
  visibleContent: "text",
  messages: messages.map((message, index) => ({
    key: `message-${index}`,
    message,
    hasVisibleContent: true,
  })),
  timestamp: 1,
  isStreaming: false,
  ...extra,
});
const reply = (extra: Record<string, unknown> = {}) => ({
  role: "assistant",
  visibleContent: "text",
  model: "large",
  usage: {
    input: 10,
    output: 20,
    cacheRead: 3,
    cacheWrite: 4,
    generationTokensPerSecond: 50,
    cost: { total: 0.5 },
    contextUsage: { state: "available", promptTokens: 250 },
  },
  ...extra,
});

describe("usage of a group of replies", () => {
  it("adds up what the replies used", () => {
    expect(extractGroupMeta(group([reply(), { role: "user" }, reply()]), 1000)).toEqual({
      input: 20,
      output: 40,
      cacheRead: 6,
      cacheWrite: 8,
      cost: 1,
      model: "large",
      contextPercent: 25,
      generationTokensPerSecond: 50,
    });
  });

  it("shows no speed for a reply that did not finish, and at most a full context", () => {
    const failed = extractGroupMeta(group([reply({ stopReason: "error" })]), 100);
    expect(failed?.generationTokensPerSecond).toBeUndefined();
    expect(failed?.contextPercent).toBe(100);
    expect(extractGroupMeta(group([reply()], { isStreaming: true }), null)).toMatchObject({
      generationTokensPerSecond: undefined,
      contextPercent: null,
    });
  });

  it("says when usage or a part of the cost is not known", () => {
    const partial = reply({ usage: { input: 1, cost: { total: 1, status: "partial" } } });
    expect(extractGroupMeta(group([partial]), null)).toMatchObject({ cost: 1, costPartial: true });
    const unknown = reply({ usage: { usageReport: { state: "unavailable" } } });
    expect(extractGroupMeta(group([reply(), unknown]), 1000)).toMatchObject({
      usageUnavailable: true,
      input: 0,
      cost: 0,
      contextPercent: null,
    });
    expect(extractGroupMeta(group([{ role: "assistant" }]), null)).toBeNull();
  });
});

describe("actions of a message", () => {
  const details = (message: unknown, extra = {}) =>
    resolveMessageActionDetails(prepareChatMessageRender(message), {
      messageId: "key",
      senderLabel: "Molty",
      ...extra,
    });
  const message = (role: string, text: string, id = "entry-1") => ({
    role,
    content: [{ type: "text", text }],
    timestamp: 1,
    __openclaw: { id, seq: 1 },
  });

  it("offers copying, reading aloud, reactions and an answer for a reply", () => {
    expect(details(message("assistant", "**Hello**"), { onReply: vi.fn() })).toMatchObject({
      copyMarkdown: "**Hello**",
      markdown: "**Hello**",
      readAloudText: "**Hello**",
      reactionMessageId: "entry-1",
      replyTarget: {
        messageId: "key",
        text: "**Hello**",
        senderLabel: "Molty",
        sourceMessageId: "entry-1",
      },
    });
    expect(details(message("user", "Hi"))).not.toHaveProperty("readAloudText");
    expect(details(message("user", "Hi"))).not.toHaveProperty("replyTarget");
  });

  it("quotes at most 500 characters, and offers nothing for an empty message", () => {
    const long = details(message("user", "a".repeat(600)), { onReply: vi.fn() });
    expect(long?.replyTarget?.text).toHaveLength(500);
    expect(long?.copyMarkdown).toHaveLength(600);
    expect(details({ role: "assistant", content: [], timestamp: 1 })).toBeNull();
  });

  it("prepares a part of a stream once", () => {
    const part = {
      kind: "stream" as const,
      key: "stream",
      text: "Hello",
      startedAt: 1,
      isStreaming: true,
    };
    const prepared = prepareChatStreamRender(part);
    expect(prepared.displayMarkdown).toBe("Hello");
    expect(prepareChatStreamRender(part)).toBe(prepared);
    expect(prepareChatStreamRender({ ...part, text: "Hello you" }).displayMarkdown).toBe(
      "Hello you",
    );
  });
});

it("places the avatar below messages only in a direct chat without other people", () => {
  expect(resolveChatDefaultAvatarPlacement(true)).toBe("footer");
  expect(resolveChatDefaultAvatarPlacement(true, "ada")).toBe("gutter");
  expect(resolveChatDefaultAvatarPlacement(false)).toBe("gutter");
});

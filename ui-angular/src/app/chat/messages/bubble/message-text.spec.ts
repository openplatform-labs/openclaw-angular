import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import { i18n } from "@ui/i18n/index.ts";
import { signal } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubManualIntersectionObserver } from "../../media/players/testing/player-page";
import { settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import type { TranscriptStreamPart } from "../../transcript/engine/transcript-props";
import { GroupedMessage } from "./grouped-message";
import { MessageMarkdown } from "./message-markdown";
import { createAssistantMessage, createMessageGroup } from "./testing/message-fixtures";
import {
  type GroupOptions,
  groupRow,
  type MountedMessages,
  mountMessages,
  stubClipboard,
} from "./testing/mount-messages";

// Port of chat-message-markdown.test.tsx, chat-message.markdown.test.tsx and
// chat-message-stream.solid.test.tsx of ui/src/pages/chat/components, without the parts that test
// neutral code.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const markdownView = (markdown: string, options: Record<string, unknown>) =>
  mountView(MessageMarkdown, {
    markdown,
    messageKey: "message",
    options: { role: "user", isStreaming: false, ...options },
    markdownOptions: {},
  });

describe("a long message of a person", () => {
  const lines = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`);
  it.each([
    ["1200 characters", "a".repeat(1_200), false],
    ["1201 characters", "a".repeat(1_201), true],
    ["forty lines", lines.join("\n"), false],
    ["forty lines of Windows", lines.join("\r\n"), false],
    ["forty-one old lines", ["first", ...lines].join("\r"), true],
    ["forty-one mixed lines", `first\r${lines.join("\n")}`, true],
  ])("is cut or not at %s", async (_, markdown, folded) => {
    const { host } = markdownView(markdown, { onToggleUserMessageExpanded: vi.fn() });
    await settle();
    expect(host.querySelector(".chat-message-disclosure") !== null).toBe(folded);
    for (const line of markdown.split(/[\r\n]+/u)) {
      expect(host.textContent).toContain(line);
    }
  });

  it("is measured again only when something changed, and only while it is shown", async () => {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
    const ownFonts = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    const waiting = new Set<() => void>();
    const observers = new Set<() => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private readonly targets = new Set<Element>();
        constructor(private readonly callback: ResizeObserverCallback) {}
        private readonly notify = () =>
          this.callback(
            [...this.targets].map((target) => ({ target }) as ResizeObserverEntry),
            this as unknown as ResizeObserver,
          );
        observe(target: Element) {
          this.targets.add(target);
          waiting.add(this.notify);
          observers.add(this.notify);
        }
        unobserve(target: Element) {
          this.targets.delete(target);
        }
        disconnect() {
          this.targets.clear();
          waiting.delete(this.notify);
          observers.delete(this.notify);
        }
      },
    );
    const presented = signal(true);
    const long = "A long prompt with unchanged layout. ".repeat(50);
    const options = (expanded: boolean) => ({
      role: "user",
      isStreaming: false,
      isUserMessageExpanded: () => expanded,
      onToggleUserMessageExpanded: vi.fn(),
    });
    const view = mountView(
      MessageMarkdown,
      { markdown: long, messageKey: "first", options: options(false), markdownOptions: {} },
      { providers: [{ provide: TranscriptRowContext, useValue: { presented } }] },
    );
    // The browser reports the new size of a text that changed.
    const measured = async (resized = false) => {
      for (const notify of [...(resized ? observers : waiting)]) {
        notify();
      }
      waiting.clear();
      await settle();
    };
    try {
      const measure = vi.fn(() => 300);
      const content = view.host.querySelector(".chat-message-disclosure__content")!;
      Object.defineProperties(content, {
        scrollHeight: { get: measure },
        clientHeight: { get: () => 100 },
      });
      await measured();
      expect(measure).toHaveBeenCalled();
      measure.mockClear();
      view.set({ options: options(false) });
      await measured();
      expect(measure).not.toHaveBeenCalled();

      view.set({ markdown: `${long}Updated content.` });
      await measured(true);
      expect(measure).toHaveBeenCalled();
      measure.mockClear();
      fonts.dispatchEvent(new Event("loadingdone"));
      await measured();
      expect(measure).toHaveBeenCalled();

      view.set({ options: options(true) });
      await measured();
      expect(view.host.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
      presented.set(false);
      view.set({ markdown: `${long}Not shown.` });
      measure.mockClear();
      await measured(true);
      fonts.dispatchEvent(new Event("loadingdone"));
      await measured();
      expect(measure).not.toHaveBeenCalled();
      presented.set(true);
      await measured();
      expect(measure).toHaveBeenCalled();
    } finally {
      if (ownFonts) {
        Object.defineProperty(document, "fonts", ownFonts);
      } else {
        Reflect.deleteProperty(document, "fonts");
      }
    }
  });
});

describe("the text of a message", () => {
  const show = (message: unknown, options: Record<string, unknown> = {}) =>
    mountView(GroupedMessage, {
      preparation: prepareChatMessageRender(message),
      messageKey: "message",
      options: { isStreaming: false, showReasoning: false, ...options },
    }).host;

  it.each(["user", "assistant"])("keeps code at the start (%s)", async (role) => {
    for (const source of ["    *literal*", "\t*literal*", "\n\n    *literal*"]) {
      const host = show({ role, content: [{ type: "text", text: source }] });
      await settle();
      expect(host.querySelector("pre code")?.textContent).toBe("*literal*\n");
      expect(host.querySelector("em")).toBeNull();
    }
  });

  const text = "@Ada Lovelace cc @Ada Lovelace";
  const humanMentions = [{ profileId: "profile-ada", start: 0, end: 13 }];
  it.each([
    ["a message", "user", text, { humanMentions }, true],
    ["a block", "user", [{ type: "text", text }], { humanMentions }, true],
    ["an answer", "assistant", [{ type: "text", text }], { humanMentions }, true],
    ["a tool", "toolResult", text, { humanMentions }, false],
    ["a cut one", "user", text, { humanMentions, truncated: true, reason: "oversized" }, false],
    ["plain text", "user", text, undefined, false],
    ["a replaced one", "user", text, { humanMentions }, false, "@Different Person"],
  ] as const)(
    "names people who were chosen, in %s",
    async (_, role, content, recorded, selected, replacement = undefined) => {
      const host = show(
        { role, content, __openclaw: recorded },
        replacement ? { messageActions: { markdown: replacement } } : {},
      );
      await settle();
      const people = host.querySelectorAll("openclaw-person-reference");
      expect(people).toHaveLength(selected ? 1 : 0);
      if (selected) {
        expect(people[0]?.getAttribute("profile-id")).toBe("profile-ada");
        expect(people[0]?.getAttribute("label")).toBe("@Ada Lovelace");
        expect(host.querySelector(".chat-bubble")?.getAttribute("data-message-text")).toBe(text);
      }
      if (replacement) {
        expect(host.textContent).toContain(replacement);
      }
    },
  );

  it.each(["annotation only", "additional prompt", "additional file"])(
    "quotes a selection only when nothing else was sent (%s)",
    async (scenario) => {
      const quote = "<strong>Selected text</strong>\nSecond selected line.";
      const payload = `Selected text:\n${quote}\n\nUser comment:\nKeep the full context.\n\nSource session: agent:main:fixture\nSelected text UTF-16 length: ${quote.length}\nDOM text UTF-16 range: [0, ${quote.length})`;
      const file = (label: string, body: string) => ({
        type: "attachment",
        attachment: {
          kind: "document",
          label,
          mimeType: "text/plain",
          url: `data:text/plain;base64,${btoa(body)}`,
        },
      });
      const host = show({
        role: "user",
        content: [
          file("selection-comment.txt", payload),
          ...(scenario === "additional prompt"
            ? [{ type: "text", text: "Please explain this." }]
            : []),
          ...(scenario === "additional file" ? [file("notes.txt", "File contents")] : []),
        ],
      });
      await settle();
      if (scenario === "annotation only") {
        await waitFor(() =>
          expect(host.querySelector("blockquote button")?.textContent?.trim()).toBe(quote),
        );
        expect(host.textContent).toContain("Keep the full context.");
        expect(host.querySelector("blockquote strong")).toBeNull();
        expect(host.querySelector(".chat-bubble--with-images")).toBeNull();
      } else {
        await waitFor(() =>
          expect(host.querySelector(".chat-selection-annotations__chip")).not.toBeNull(),
        );
        expect(host.querySelector("blockquote")).toBeNull();
        expect(host.textContent).not.toContain("Keep the full context.");
      }
    },
  );
});

describe("pictures between the text of an answer", () => {
  beforeEach(() =>
    stubManualIntersectionObserver((_target, notify) => queueMicrotask(() => notify(true))),
  );

  const answer = async (content: unknown) => {
    const mounted = mountMessages();
    mounted.message(createAssistantMessage(content));
    await settle();
    return mounted;
  };
  const pictures = (mounted: MountedMessages) => mounted.all(".chat-message-image");

  it("does not break a list", async () => {
    const mounted = await answer("1. First\nMEDIA:https://example.com/first.png\n1. Second");
    const list = mounted.one(".chat-text ol")!;
    expect(list.querySelectorAll(":scope > li")).toHaveLength(2);
    await waitFor(() =>
      expect(list.querySelector("li:first-child .chat-message-image")).not.toBeNull(),
    );
    expect(list.querySelector("li:last-child")?.textContent).toBe("Second");
  });

  it("does not show pictures of hidden reasoning", async () => {
    const mounted = await answer([
      { type: "text", text: "<thinking>Hidden before" },
      { type: "image", url: "https://example.com/hidden-before.png" },
      { type: "text", text: "Hidden middle" },
      { type: "image", url: "https://example.com/hidden-after.png" },
      { type: "text", text: "Hidden after</thinking>\n\nVisible answer" },
    ]);
    expect(mounted.text(".chat-text")).toBe("Visible answer");
    expect(pictures(mounted)).toHaveLength(0);
  });

  it("does not take a text for the place of a picture", async () => {
    const mounted = await answer(
      "Literal OPENCLAWMEDIASLOT0END\n\nMEDIA:https://example.com/real.png\n\nDone",
    );
    expect(mounted.view.textContent).toContain("Literal OPENCLAWMEDIASLOT0END");
    expect(mounted.view.textContent).not.toContain("OPENCLAWMEDIASLOTX");
    await waitFor(() => expect(pictures(mounted)).toHaveLength(1));
  });

  it("stay while the text after them is written", async () => {
    const mounted = mountMessages();
    const show = (tail: string, isStreaming: boolean) =>
      mounted.show(
        groupRow(
          createMessageGroup(
            createAssistantMessage(`**Before**\nMEDIA:https://example.com/stream.png\n\n${tail}`, {
              timestamp: 1000,
            }),
            "assistant",
            { key: "stream-media", isStreaming },
          ),
        ),
      );
    show("Checking", true);
    await waitFor(() => expect(pictures(mounted)).toHaveLength(1));
    const [image] = pictures(mounted);
    expect(mounted.one(".chat-bubble")!.classList).not.toContain("fade-in");
    expect(mounted.one(".chat-group")!.dataset["chatRowKey"]).toBeTruthy();
    for (const isStreaming of [true, false]) {
      show("Checking the result.", isStreaming);
      expect(pictures(mounted)).toEqual([image]);
    }
    expect(mounted.text(".chat-text")).toContain("Checking the result.");
  });

  it("does not change the direction of the visible text", async () => {
    const mounted = await answer(
      "MEDIA:https://example.com/preview.png\n\n<thinking>Hidden English</thinking>שלום",
    );
    expect(mounted.one(".chat-text")?.getAttribute("dir")).toBe("rtl");
    expect(mounted.text(".chat-text")).toBe("שלום");
  });
});

describe("an answer that the history cut", () => {
  const show = (
    options: Partial<GroupOptions>,
    message: Record<string, unknown> = {},
    text = "Assistant preview\n...(truncated)...",
  ) => {
    const mounted = mountMessages();
    mounted.message(
      createAssistantMessage(text, {
        __openclaw: { id: "cut-answer", seq: 1, truncated: true },
        ...message,
      }),
      "assistant",
      {
        sessionKey: "agent:main:main",
        loadFullAssistantMessage: async () => null,
        onToggleAssistantMessageExpanded: vi.fn(),
        ...options,
      },
    );
    return mounted;
  };

  it("offers the whole text to copy and a part of it to answer, without reasoning", async () => {
    const writeText = stubClipboard();
    const onReply = vi.fn();
    const visible = `${"a".repeat(499)}😀 full loaded answer`;
    const mounted = show({
      onReply,
      getAssistantMessageExpansion: () => ({
        status: "loaded",
        markdown: `<thinking>private loaded reasoning</thinking>${visible}`,
        revision: 1,
      }),
    });
    mounted.one('.chat-group-footer-actions button[aria-label="Copy as markdown"]')!.click();
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(visible));
    mounted.one('.chat-group-footer-actions [aria-label="Reply to message"]')!.click();
    expect(onReply).toHaveBeenCalledWith({
      messageId: "assistant-message",
      senderLabel: "OpenClaw",
      sourceMessageId: "cut-answer",
      text: "a".repeat(499),
    });
    expect(mounted.one(".chat-bubble")?.dataset["messageText"]).toBe(visible);
  });

  it("offers nothing when the whole text is only reasoning", async () => {
    const toggle = vi.fn();
    const mounted = show({
      onReply: vi.fn(),
      onToggleAssistantMessageExpanded: toggle,
      getAssistantMessageExpansion: () => ({
        status: "loaded",
        markdown: "<thinking>private expanded reasoning only</thinking>",
        revision: 1,
      }),
    });
    expect(mounted.text(".chat-text") ?? "").toBe("");
    expect(mounted.view.textContent).not.toMatch(/private expanded|Assistant preview/u);
    expect(
      mounted.one(
        '.chat-group-footer-actions .chat-copy-btn, [aria-label="Reply to message"], .chat-message-disclosure__toggle',
      ),
    ).toBeNull();
    expect(mounted.one(".chat-bubble")?.hasAttribute("data-message-text") ?? false).toBe(false);
    await settle();
    expect(toggle).not.toHaveBeenCalled();
  });

  it("is loaded once for several parts", async () => {
    let loading = false;
    const toggle = vi.fn(() => {
      loading = true;
    });
    const messages = ["First projection", "Updated projection"].map((text, index) => ({
      key: `part-${index}`,
      message: createAssistantMessage(text, {
        __openclaw: { id: "shared-source", truncated: true },
      }),
    }));
    const mounted = mountMessages([
      groupRow(createMessageGroup(messages[0]!.message, "assistant", { messages }), {
        sessionKey: "global",
        loadFullAssistantMessage: async () => null,
        getAssistantMessageExpansion: () =>
          loading ? { status: "loading", revision: 1 } : undefined,
        onToggleAssistantMessageExpanded: toggle,
      }),
    ]);
    await settle();
    expect(toggle.mock.calls).toEqual([["shared-source"]]);
    expect(mounted.all(".chat-text").map((item) => item.textContent?.trim())).toEqual([
      "First projection",
      "Updated projection",
    ]);
  });

  it("is asked for again while attempts remain", async () => {
    const toggle = vi.fn();
    show({
      getAssistantMessageExpansion: () => ({ status: "error", revision: 2 }),
      onToggleAssistantMessageExpanded: toggle,
    });
    await settle();
    expect(toggle).toHaveBeenCalledWith("cut-answer");
  });

  it("is not asked for when the message tool sent the same text", async () => {
    const toggle = vi.fn();
    const mounted = show(
      { getAssistantMessageExpansion: () => undefined, onToggleAssistantMessageExpanded: toggle },
      { openclawMessageToolMirror: { toolName: "message", toolCallId: "call-1" } },
      "mirrored text\n...(truncated)...",
    );
    await settle();
    expect(mounted.one(".chat-message-disclosure__toggle")).toBeNull();
    expect(toggle).not.toHaveBeenCalled();
  });

  it("says so when it cannot be loaded, and tries again on request", async () => {
    const toggle = vi.fn();
    const mounted = show(
      {
        getAssistantMessageExpansion: () => ({ status: "error", revision: 6 }),
        onToggleAssistantMessageExpanded: toggle,
      },
      { __openclaw: { id: "oversized", truncated: true, reason: "oversized" } },
      "[chat.history omitted: message too large]",
    );
    expect(mounted.text(".chat-text")).toContain("This message is too large to display here.");
    expect(mounted.view.textContent).not.toContain("[chat.history omitted");
    expect(mounted.text(".chat-message-load-error")).toContain(
      "Couldn’t load the full message. Try again.",
    );
    await settle();
    expect(toggle).not.toHaveBeenCalled();
    mounted.one(".chat-message-load-error__retry")!.click();
    expect(toggle).toHaveBeenCalledWith("oversized");
  });
});

describe("a running answer", () => {
  const part: Extract<TranscriptStreamPart, { kind: "stream" }> = {
    kind: "stream",
    key: "stream:answer",
    startedAt: 1,
    isStreaming: true,
    text: "A completed paragraph.\n\nA growing",
    thinking: "",
  };
  const row = (next: Partial<typeof part> = {}) => ({
    kind: "stream" as const,
    parts: [{ ...part, ...next }],
    options: {},
  });

  it("keeps what was written when more arrives and when it ends", async () => {
    const mounted = mountMessages([row()]);
    await settle();
    const bubble = mounted.one(".chat-bubble");
    const completed = mounted.one(".chat-text p");
    expect(completed?.textContent).toBe("A completed paragraph.");
    for (const [suffix, isStreaming] of [
      [" reply", true],
      [" reply that settled.", false],
    ] as const) {
      mounted.show(row({ text: part.text + suffix, isStreaming }));
      expect(mounted.one(".chat-bubble")).toBe(bubble);
      expect(mounted.one(".chat-text p")).toBe(completed);
      expect(mounted.text(".chat-text")).toContain(`A growing${suffix}`);
    }
    expect(bubble?.classList).not.toContain("streaming");
  });

  it("names an agent without a name in the language of the reader", () => {
    const translate = vi.spyOn(i18n, "t");
    const mounted = mountMessages([row({ text: "Answer" })]);
    expect(translate.mock.calls.some(([key]) => key === "sessionsView.assistant")).toBe(true);
    expect(mounted.one(".chat-bubble")).not.toBeNull();
  });
});

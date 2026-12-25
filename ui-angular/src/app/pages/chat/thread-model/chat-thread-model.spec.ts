import { createEnvironmentInjector, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readInlineToolExpansion } from "@ui/pages/chat/chat-activity-segments.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import {
  createChatThreadModel,
  type ChatThreadDisclosures,
  type ChatThreadInput,
  type RenderChatItem,
} from "./chat-thread-model";
import { compileTranscriptSearch } from "./chat-transcript-query";

type Row = Record<string, unknown>;

const text = (value: string) => ({ type: "text", text: value });
const row = (role: string, id: string, content: unknown, timestamp: number, extra: Row = {}) => ({
  role,
  content,
  timestamp,
  __openclaw: { id, ...extra },
});
const user = (id: string, timestamp: number, extra?: Row) =>
  row("user", id, `${id} text`, timestamp, extra);
const assistant = (id: string, timestamp: number, content: unknown = `${id} text`) =>
  row("assistant", id, content, timestamp);
const toolCall = (id: string, name = "browser.open", args: Row = {}) => ({
  type: "toolcall",
  id,
  name,
  arguments: args,
});

const base: ChatThreadInput = {
  sessionKey: "agent:main:thread",
  runId: null,
  messages: [],
  toolMessages: [],
  streamSegments: [],
  stream: null,
  streamStartedAt: null,
  showToolCalls: true,
  canResend: true,
};
const running = {
  runId: "run",
  runActive: true,
  runWorking: true,
  streamStartedAt: 100,
} satisfies Partial<ChatThreadInput>;

function groups(items: readonly RenderChatItem[]) {
  return items.filter((item) => item.kind === "group");
}

function messageIds(items: readonly RenderChatItem[]) {
  return groups(items).flatMap((group) =>
    group.messages.map(({ message }) => (message as { __openclaw?: Row }).__openclaw?.["id"]),
  );
}

let visibility: DocumentVisibilityState;
function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function mount(overrides: Partial<ChatThreadInput> = {}, paneId = "pane") {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  const input = signal<ChatThreadInput>({ ...base, ...overrides });
  const presented = signal(true);
  const disclosures = signal<ChatThreadDisclosures>({ autoExpandToolCalls: false });
  const model = createChatThreadModel({
    paneId,
    input,
    presented,
    disclosures: () => disclosures(),
    injector,
  });
  const patch = (next: Partial<ChatThreadInput>) =>
    input.update((current) => ({ ...current, ...next }));
  return { model, patch, presented, disclosures, destroy: () => injector.destroy() };
}

beforeEach(() => {
  resetChatThreadState();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => vi.restoreAllMocks());

describe("transcript items", () => {
  it("keeps unchanged items and their keys when a message arrives", () => {
    const messages = [user("ask", 1), assistant("answer", 2)];
    const { model, patch } = mount({ messages });
    const before = model.items();
    const generation = model.generation();
    patch({ messages: [...messages, user("next", 3)] });
    const after = model.items();
    expect(messageIds(after)).toEqual(["ask", "answer", "next"]);
    expect(after.slice(0, before.length)).toEqual(before);
    before.forEach((item, index) => expect(after[index]).toBe(item));
    expect(model.generation()).toBeGreaterThan(generation);
  });

  it("does not publish when an equal input object replaces the previous one", () => {
    const { model, patch } = mount({ messages: [user("ask", 1)] });
    const before = model.snapshot();
    patch({});
    expect(model.snapshot()).toBe(before);
  });

  it("keeps loaded rows when an older page is placed before them", () => {
    const messages = [user("ask", 10), assistant("answer", 20)];
    const { model, patch } = mount({ messages });
    const before = groups(model.items());
    patch({ messages: [user("older", 1), assistant("older-answer", 2), ...messages] });
    expect(messageIds(model.items())).toEqual(["older", "older-answer", "ask", "answer"]);
    expect(
      groups(model.items())
        .slice(-2)
        .map(({ key }) => key),
    ).toEqual(before.map(({ key }) => key));
    expect(groups(model.items()).at(-1)).toBe(before.at(-1));
  });

  it("shows a queued send once it was submitted, after the saved messages", () => {
    const { model, patch } = mount({ messages: [assistant("ready", 1)] });
    const queued = { id: "send", text: "see attached", createdAt: 2 };
    patch({ queue: [{ ...queued, sendState: "waiting-idle", sendSubmittedAtMs: 10 }] });
    expect(groups(model.items()).map(({ role }) => role)).toEqual(["assistant"]);
    patch({ queue: [{ ...queued, sendState: "sending", sendSubmittedAtMs: 10 }] });
    expect(groups(model.items()).map(({ role }) => role)).toEqual(["assistant", "user"]);
    expect(groups(model.items())[1]?.messages[0]?.message).toMatchObject({
      content: [text("see attached")],
    });
  });

  it("separates sessions and drops the pane's cache when it is destroyed", () => {
    const messages = [user("ask", 1)];
    const first = mount({ messages });
    const items = first.model.items();
    first.patch({ sessionKey: "agent:main:other", messages: [user("other", 1)] });
    expect(messageIds(first.model.items())).toEqual(["other"]);
    first.patch({ sessionKey: base.sessionKey, messages });
    expect(first.model.items()).toBe(items);
    first.destroy();
    expect(mount({ messages }).model.items()).not.toBe(items);
  });
});

describe("live reply", () => {
  it("publishes growing text through live only", () => {
    const { model, patch } = mount({ ...running, messages: [user("ask", 1)] });
    expect(model.live()).toBeUndefined();
    expect(model.items().some(({ kind }) => kind === "reading-indicator")).toBe(true);
    patch({ stream: "Hel" });
    const started = model.snapshot();
    const first = model.live()!;
    expect(first).toMatchObject({ text: "Hel", isStreaming: true });
    expect(started.items.map(({ key }) => key)).toContain(first.key);
    patch({ stream: "Hello" });
    expect(model.snapshot()).toBe(started);
    expect(model.live()).toMatchObject({ key: first.key, text: "Hello" });
    expect(model.resolveLive(first).text).toBe("Hello");
    const other = { ...first, key: "other" };
    expect(model.resolveLive(other)).toBe(other);
  });

  it("ends the live reply when its saved message replaces it", () => {
    const { model, patch } = mount({ ...running, messages: [user("ask", 1)], stream: "Hello" });
    expect(model.live()).toBeDefined();
    patch({
      messages: [user("ask", 1), assistant("final", 101, "Hello")],
      stream: null,
      streamStartedAt: null,
      runId: null,
      runActive: false,
      runWorking: false,
    });
    expect(model.live()).toBeUndefined();
    expect(messageIds(model.items())).toEqual(["ask", "final"]);
  });
});

describe("hidden panes", () => {
  it.each(["pane", "document"])("freezes a session while the %s is hidden", (hidden) => {
    const { model, patch, presented } = mount({ ...running, stream: "One" });
    const show = (value: boolean) =>
      hidden === "pane" ? presented.set(value) : setVisibility(value ? "visible" : "hidden");
    expect(model.live()?.text).toBe("One");
    show(false);
    patch({ stream: "One two" });
    expect(model.live()?.text).toBe("One");
    show(true);
    expect(model.live()?.text).toBe("One two");
  });

  it("reads a newly selected session even while hidden", () => {
    const { model, patch, presented } = mount({ messages: [user("ask", 1)] });
    model.items();
    presented.set(false);
    patch({ sessionKey: "agent:main:other", messages: [user("other", 1)] });
    expect(messageIds(model.items())).toEqual(["other"]);
  });
});

describe("transcript search", () => {
  const messages = [user("needle", 1), assistant("reply", 2), user("haystack", 3)];
  const searchQuery = compileTranscriptSearch("needle text");

  it("narrows items while unfiltered keeps everything loaded", () => {
    const { model, patch } = mount({ messages });
    patch({ searchOpen: true, searchQuery });
    expect(model.searchFiltering()).toBe(true);
    expect(messageIds(model.items())).toEqual(["needle"]);
    expect(messageIds(model.unfiltered().items)).toEqual(["needle", "reply", "haystack"]);
    patch({ searchOpen: false });
    expect(model.searchFiltering()).toBe(false);
    expect(model.unfiltered().items).toBe(model.items());
  });

  it("does not filter for a blank query", () => {
    const { model } = mount({ messages, searchOpen: true, searchQuery: { query: "  " } });
    expect(model.searchFiltering()).toBe(false);
    expect(messageIds(model.items())).toHaveLength(3);
  });

  it("keeps open cards that a search hides", () => {
    const card = { ...assistant("card", 2, [toolCall("call")]) };
    const { model, patch } = mount({ messages: [user("needle", 1), card] });
    const group = groups(model.items()).find(({ role }) => role !== "user")!;
    const id = `${group.messages[0]!.key}:toolcard:0`;
    model.toggleToolCard(id);
    patch({ searchOpen: true, searchQuery });
    expect(messageIds(model.items())).toEqual(["needle"]);
    patch({ searchOpen: false });
    expect(model.isToolCardExpanded(id)).toBe(true);
  });
});

describe("disclosures", () => {
  const source = assistant("tools", 1, [
    toolCall("command", "exec", { command: "npm test" }),
    toolCall("page"),
  ]);
  const cardIds = (items: readonly RenderChatItem[]) => {
    const key = groups(items)[0]!.messages[0]!.key;
    return [`${key}:toolcard:0`, `${key}:toolcard:1`] as const;
  };

  it("toggles tool cards, activity and user messages reactively", () => {
    const { model } = mount({ messages: [source] });
    const [, page] = cardIds(model.items());
    const seen: boolean[] = [];
    TestBed.tick();
    expect(model.isToolCardExpanded(page)).toBe(false);
    expect(model.explicitExpansion(page)).toBeUndefined();
    model.toggleToolCard(page);
    seen.push(model.isToolCardExpanded(page));
    model.toggleToolCard(page);
    seen.push(model.isToolCardExpanded(page));
    expect(seen).toEqual([true, false]);
    expect(model.explicitExpansion(page)).toBe(false);
    model.toggleActivity("activity:one", false);
    expect(model.isActivityExpanded("activity:one")).toBe(true);
    model.setExpanded("activity:one", false);
    expect(model.isActivityExpanded("activity:one")).toBe(false);
    model.toggleUserMessage("ask");
    expect(model.isUserMessageExpanded("ask")).toBe(true);
    expect(model.isActivityExpanded("ask")).toBe(false);
  });

  it("applies auto-expand to defaults but not to the reader's choices", () => {
    const { model, disclosures } = mount({ messages: [source] });
    const [command, page] = cardIds(model.items());
    model.setExpanded(command, false);
    disclosures.set({ autoExpandToolCalls: true });
    expect(model.isToolCardExpanded(command)).toBe(false);
    expect(model.isToolCardExpanded(page)).toBe(true);
  });

  it("keeps inline commands compact until the reader opens them", () => {
    const { model, disclosures } = mount({ messages: [source] });
    disclosures.set({ autoExpandToolCalls: true, inlineCommands: { readInlineToolExpansion } });
    const [command, page] = cardIds(model.items());
    const card = { id: "command", name: "exec", args: { command: "npm test" } };
    expect(model.isToolCardExpanded(command, card)).toBe(false);
    expect(model.isToolCardExpanded(page)).toBe(true);
    model.toggleToolCard(command, false);
    expect(model.isToolCardExpanded(command, card)).toBe(true);
  });

  it("shares choices between panes and keeps them after a pane closes", () => {
    const first = mount({ messages: [source] }, "first");
    const second = mount({ messages: [source] }, "second");
    const [, page] = cardIds(first.model.items());
    expect(second.model.isToolCardExpanded(page)).toBe(false);
    TestBed.tick();
    first.model.toggleToolCard(page);
    first.model.toggleUserMessage("ask");
    expect(second.model.isToolCardExpanded(page)).toBe(true);
    expect(second.model.isUserMessageExpanded("ask")).toBe(true);
    first.destroy();
    second.destroy();
    expect(mount({ messages: [source] }).model.isToolCardExpanded(page)).toBe(true);
  });
});

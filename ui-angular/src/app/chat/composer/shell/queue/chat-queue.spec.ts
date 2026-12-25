import { TestBed } from "@angular/core/testing";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import type { ChatQueueItem, HumanMention } from "@ui/lib/chat/chat-types.ts";
import { replaceSlashCommands, SLASH_COMMANDS } from "@ui/lib/chat/commands.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { buildPendingInputQueueItems } from "@ui/pages/chat/chat-pending-input-presentation.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { renderView } from "../../../questions-approvals/testing/view-page";
import { prepareJsdomForComposer, provideComposerApplication } from "../testing/composer-page";
import { ChatQueue } from "./chat-queue";
import { QUEUE_DRAG_MIME } from "./chat-queue-item";
import type { ChatQueueControls } from "./chat-queue-model";

prepareJsdomForComposer();
registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerSessionNavigationEnglish);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const waiting = (
  id: string,
  createdAt: number,
  item: Partial<ChatQueueItem> = {},
): ChatQueueItem => ({ id, text: id, createdAt, sendState: "waiting-reconnect", ...item });
const items = (ids: string, sendState: ChatQueueItem["sendState"] = "waiting-reconnect") =>
  [...ids].map((id, index) => waiting(id, index + 1, { sendState }));

const find = (root: ParentNode | undefined, part: string) =>
  root?.querySelector<HTMLElement>(`.chat-queue__${part}`) ?? null;
const textOf = (root: ParentNode | undefined, part: string) =>
  find(root, part)?.textContent?.replaceAll(/\s+/gu, " ").trim();
const all = (root: ParentNode, part: string) => [
  ...root.querySelectorAll<HTMLElement>(`.chat-queue__${part}`),
];
const keydown = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
/** jsdom has no drag events. */
function drag(target: Element, type: string, properties: object): Event {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), properties);
  target.dispatchEvent(event);
  return event;
}

async function renderQueue(
  options: Omit<ChatQueueControls, "onQueueRemove"> & Partial<ChatQueueControls>,
) {
  provideComposerApplication();
  let controls: ChatQueueControls = { onQueueRemove: vi.fn(), ...options };
  const page = await renderView(ChatQueue, { controls });
  return {
    ...page,
    update: (next: Partial<ChatQueueControls>) =>
      page.set({ controls: (controls = { ...controls, ...next }) }),
    rows: () => all(page.root, "item"),
  };
}

async function editFixture(editingText?: string, editingMentions?: readonly HumanMention[]) {
  const calls = { change: vi.fn(), submit: vi.fn(), cancel: vi.fn() };
  const edit = (text = editingText, mentions = editingMentions) => ({
    editingId: "a",
    editingText: text,
    editingMentions: mentions,
    onEditChange: calls.change,
    onEditSubmit: calls.submit,
    onCancel: calls.cancel,
  });
  const page = await renderQueue({ queue: [waiting("a", 1)], queuedEdit: edit() });
  return {
    ...page,
    ...calls,
    editor: page.get<HTMLTextAreaElement>(".chat-queue__edit-input"),
    publishDraft: (text: string, mentions?: readonly HumanMention[]) =>
      page.update({ queuedEdit: edit(text, mentions) }),
  };
}

describe("the messages that wait", () => {
  it("draws nothing for an empty queue", async () => {
    const page = await renderQueue({ queue: [] });
    expect(page.root.childElementCount).toBe(0);
  });

  it("highlights selected people and known skills without promoting plain tokens", async () => {
    const commands = [...SLASH_COMMANDS];
    onTestFinished(() => replaceSlashCommands(commands));
    const source = "  @Alex check $review-pr, not `$review-pr`, $unknown, or @Alex  ";
    const mentions = [{ profileId: "alex", start: 2, end: 7 }];
    const page = await renderQueue({ queue: [waiting("a", 1, { text: source, mentions })] });
    const preview = page.get(".chat-queue__text");
    expect(preview.title).toBe(source.trim());
    expect(all(preview, "mention").map((node) => node.textContent)).toEqual(["@Alex"]);
    expect(preview.textContent).toBe(source.trim());

    replaceSlashCommands([
      ...commands,
      {
        key: "review-pr",
        name: "review-pr",
        description: "Review a pull request",
        source: "skill",
        skillDisplayName: "PR Review",
        skillReferenceable: true,
      },
    ]);
    await page.settle();
    expect(preview.querySelectorAll(".chat-composer-skill")).toHaveLength(1);
    expect(preview.textContent).toBe("@Alex check PR Review, not `$review-pr`, $unknown, or @Alex");
  });

  it("keeps inline mentions on the server-backed queue without editing controls", async () => {
    const page = await renderQueue({
      queue: [],
      displayQueue: buildPendingInputQueueItems([
        {
          id: "server",
          acceptedAt: 1,
          state: "queued",
          queued: true,
          runId: "server-run",
          message: {
            role: "user",
            content: "  Ask @Alex about the plan",
            __openclaw: { humanMentions: [{ profileId: "alex", start: 6, end: 11 }] },
          },
        },
      ]),
      queuedEdit: { editingId: null, onEdit: vi.fn(), onCancel: vi.fn() },
    });
    expect(textOf(page.root, "mention")).toBe("@Alex");
    expect(textOf(page.root, "text")).toBe("Ask @Alex about the plan");
    expect(find(page.root, "more")).toBeNull();
  });

  it("keeps held messages inline while failed local commands retain retry and discard", async () => {
    const onQueueRetry = vi.fn();
    const onQueueRemove = vi.fn();
    const page = await renderQueue({
      queue: [
        waiting("message", 1, { sendState: "held", sendAttempts: 1 }),
        waiting("reset", 2, {
          text: "/reset",
          localCommandName: "reset",
          sendState: "failed",
          sendError: "The command was rejected.",
          sendAttempts: 1,
        }),
      ],
      onQueueRetry,
      onQueueRemove,
    });
    const rows = page.rows();
    expect(rows.map((row) => row.dataset["chatQueueItem"])).toEqual(["reset"]);
    expect(textOf(page.root, "global-state")).toBe(
      "Queue paused. Review or discard the earlier held message in the conversation.",
    );
    expect(textOf(rows[0], "badge")).toBe(t("common.failed"));
    find(rows[0], "retry")?.click();
    find(rows[0], "remove")?.click();
    expect(onQueueRetry).toHaveBeenCalledWith("reset");
    expect(onQueueRemove).toHaveBeenCalledWith("reset");
  });

  it("renders one actionable steer control without a duplicate state badge", async () => {
    const onQueueSteer = vi.fn();
    const page = await renderQueue({
      canAbort: true,
      queue: [waiting("steer-1", 1, { queueMode: "steer", sendState: "waiting-idle" })],
      onQueueSteer,
    });
    expect(find(page.root, "badge")).toBeNull();
    expect(textOf(page.root, "steer")).toBe(t("chat.queue.steer"));
    find(page.root, "steer")?.click();
    expect(onQueueSteer).toHaveBeenCalledWith("steer-1");
    expect(find(page.root, "state")).toBeNull();
    expect(find(page.root, "global-state")).toBeNull();
  });

  it("keeps the queue identifier on failed and held rows", async () => {
    const page = await renderQueue({
      queue: [
        waiting("failed", 1, { queueMode: "steer", sendState: "failed", sendError: "rejected" }),
        waiting("held", 2, { sendState: "held" }),
      ],
    });
    const rows = page.rows();
    expect(rows.map((row) => row.dataset["chatQueueItem"])).toEqual(["failed", "held"]);
    expect(rows[0]?.classList.contains("chat-queue__item--failed")).toBe(true);
    expect(textOf(rows[0], "error .chat-queue__badge")).toBe(t("common.failed"));
  });

  it("lists a send waiting on settings only until the conversation shows it", async () => {
    const page = await renderQueue({
      canAbort: true,
      queue: [
        waiting("a", 1, { queueMode: "steer", sendState: "waiting-model" }),
        waiting("b", 2, { sendState: "waiting-model", sendSubmittedAtMs: 2 }),
      ],
      onQueueSteer: vi.fn(),
    });
    expect(all(page.root, "global-state")).toHaveLength(0);
    expect(page.rows().map((row) => row.dataset["chatQueueItem"])).toEqual(["a"]);
    expect(all(page.root, "steer").map((button) => button.hasAttribute("disabled"))).toEqual([
      true,
    ]);
    expect(all(page.root, "badge--steered")).toHaveLength(1);
  });

  it("says which messages stopped, and resumes or clears them", async () => {
    const onQueueResume = vi.fn();
    const onQueueClear = vi.fn();
    const page = await renderQueue({
      queue: items("ab", "waiting-idle"),
      pausedQueueIds: new Set(["a"]),
      onQueueResume,
      onQueueClear,
    });
    const paused = page.get('[data-chat-queue-global-state="paused"]');
    expect(textOf(paused, "paused-title")).toBe(
      t("chat.queue.states.somePausedByStop", { count: "1" }),
    );
    expect(textOf(paused, "resume")).toBe(t("chat.queue.resumePaused"));
    find(paused, "resume")?.click();
    find(paused, "clear")?.click();
    expect(onQueueResume).toHaveBeenCalledOnce();
    expect(onQueueClear).toHaveBeenCalledOnce();
    await page.update({ pausedQueueIds: new Set(["a", "b"]) });
    expect(textOf(page.root, "paused-title")).toBe(
      t("chat.queue.states.pausedByStop", { count: "2" }),
    );
    expect(textOf(page.root, "resume")).toBe(t("chat.queue.resume"));
  });

  it("removes one message for a double click", async () => {
    const onQueueRemove = vi.fn();
    const page = await renderQueue({ queue: items("ab"), onQueueRemove });
    const remove = page.get(".chat-queue__remove");
    remove.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    remove.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    expect(onQueueRemove).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("offers a message that was not sent for copying, also without permission to send", async () => {
    const onQueueCopy = vi.fn();
    const page = await renderQueue({
      queue: [],
      displayQueue: [{ ...waiting("revoked", 1), serverQueued: true, cancelled: true }],
      canRemoveServerQueued: false,
      onQueueCopy,
    });
    const [row] = page.rows();
    expect(textOf(row, "state")).toBe(t("chat.queue.notSent"));
    expect(find(row, "remove")?.hasAttribute("disabled")).toBe(false);
    page.button(t("common.copy")).click();
    expect(onQueueCopy).toHaveBeenCalledExactlyOnceWith("revoked");
  });
});

describe("the order of the messages that wait", () => {
  it("caps long queues and records both scroll boundaries", async () => {
    const page = await renderQueue({ queue: items("abcd") });
    const scroll = page.get(".chat-queue__scroll");
    Object.defineProperties(scroll, {
      clientHeight: { configurable: true, value: 149 },
      scrollHeight: { configurable: true, value: 220 },
    });
    const scrollTo = (top: number) => {
      scroll.scrollTop = top;
      scroll.dispatchEvent(new Event("scroll"));
      TestBed.tick();
    };
    expect(scroll.dataset).toMatchObject({ scrollable: "true", atStart: "true", atEnd: "false" });
    scrollTo(24);
    expect(scroll.dataset).toMatchObject({ atStart: "false", atEnd: "false" });
    scrollTo(71);
    expect(scroll.dataset["atEnd"]).toBe("true");
  });

  it("auto-scrolls a long queue while a drag stays near its edge", async () => {
    const page = await renderQueue({ queue: items("abcd"), onQueueMove: vi.fn() });
    const frames: FrameRequestCallback[] = [];
    const cancelFrame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);
    const scroll = page.get(".chat-queue__scroll");
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
    scroll.scrollTop = 10;
    drag(scroll, "dragover", { clientY: 99, dataTransfer: { types: [QUEUE_DRAG_MIME] } });
    expect(frames).not.toHaveLength(0);
    // The others are of Angular.
    frames.at(-1)?.(0);
    expect(scroll.scrollTop).toBeGreaterThan(10);
    drag(scroll, "dragleave", { relatedTarget: null });
    expect(cancelFrame).toHaveBeenCalled();
  });

  it("moves with the arrow keys, not with Enter", async () => {
    const onQueueMove = vi.fn();
    const page = await renderQueue({ queue: items("ab"), onQueueMove });
    const grip = page.get(".chat-queue__grip");
    const enter = keydown("Enter");
    grip.dispatchEvent(enter);
    expect(onQueueMove).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
    const down = keydown("ArrowDown");
    grip.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(onQueueMove.mock.calls).toEqual([["a", "b"]]);
  });

  it("reports the row that the message was dropped on", async () => {
    const onQueueMove = vi.fn();
    const page = await renderQueue({ queue: items("abc"), onQueueMove });
    drag(page.rows()[0]!, "drop", {
      dataTransfer: { types: [QUEUE_DRAG_MIME], getData: () => "c", dropEffect: "none" },
    });
    expect(onQueueMove.mock.calls).toEqual([["c", "a"]]);
  });
});

describe("the text of a message that waits", () => {
  it("is edited in its row while the other rows stay actionable", async () => {
    const onQueueRemove = vi.fn();
    const onQueueMove = vi.fn();
    const page = await renderQueue({
      canAbort: true,
      queue: items("abc", "waiting-idle"),
      queuedEdit: { editingId: "b", onEdit: vi.fn(), onCancel: vi.fn() },
      onQueueSteer: vi.fn(),
      onQueueMove,
      onQueueRemove,
    });
    const rows = page.rows();
    const grips = rows.map((row) => find(row, "grip")!);
    expect(grips.map((grip) => grip.hasAttribute("disabled"))).toEqual([true, true, true]);
    expect(rows[1]?.classList.contains("chat-queue__item--editing")).toBe(true);
    const event = keydown("ArrowUp");
    grips[1]!.dispatchEvent(event);
    expect(onQueueMove).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);

    const has = (part: string) => rows.map((row) => find(row, part) !== null);
    expect(has("overflow")).toEqual([true, false, true]);
    expect(has("action")).toEqual([true, false, true]);
    const disabled = (part: string) =>
      rows.map((row) => find(row, part)?.hasAttribute("disabled") ?? false);
    expect(disabled("more")).toEqual([true, false, true]);
    expect(disabled("remove")).toEqual([false, false, false]);
    for (const part of ["edit-input", "edit-submit", "edit-cancel"]) {
      expect(find(rows[1], part)).not.toBeNull();
    }
    find(rows[2], "remove")?.click();
    expect(onQueueRemove).toHaveBeenCalledWith("c");
  });

  it("opens with a double click on the row", async () => {
    const onEdit = vi.fn();
    const page = await renderQueue({
      queue: items("ab"),
      queuedEdit: { editingId: null, onEdit, onCancel: vi.fn() },
    });
    const text = page.get(".chat-queue__text");
    text.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    text.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, detail: 2 }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("a");
  });

  it.each([false, true])("is sent with Enter except on a phone (mobile=%s)", async (mobile) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(mobile ? "Android" : "Windows");
    const { publishDraft, root, editor, change, submit, cancel, get } =
      await editFixture("a draft");
    expect(editor.value).toBe("a draft");
    expect(document.activeElement).toBe(editor);
    expect(editor.selectionStart).toBe(editor.value.length);
    editor.value = "updated draft";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    expect(change).toHaveBeenCalledWith("updated draft");
    const writes = vi.spyOn(editor, "value", "set");
    await publishDraft("updated draft");
    expect(find(root, "edit-input")).toBe(editor);
    expect(writes).not.toHaveBeenCalled();
    await publishDraft("recovered draft");
    expect(writes).toHaveBeenCalledExactlyOnceWith("recovered draft");
    editor.dispatchEvent(keydown("Escape"));
    expect(cancel).toHaveBeenCalledOnce();
    editor.dispatchEvent(keydown("Enter", { shiftKey: true }));
    expect(submit).not.toHaveBeenCalled();
    const enter = keydown("Enter");
    editor.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(!mobile);
    expect(submit).toHaveBeenCalledTimes(mobile ? 0 : 1);
    if (mobile) {
      get(".chat-queue__edit-submit").click();
      expect(submit).toHaveBeenCalledOnce();
    }
  });

  it("leaves the keys to an input method until it is done", async () => {
    const { editor, submit, cancel } = await editFixture();
    const composing = keydown("Enter", { isComposing: true });
    const legacy = keydown("Escape", { keyCode: 229 });
    editor.dispatchEvent(composing);
    editor.dispatchEvent(legacy);
    const end = new CompositionEvent("compositionend", { bubbles: true });
    editor.dispatchEvent(end);
    const confirming = keydown("Enter", { keyCode: 13 });
    Object.defineProperty(confirming, "timeStamp", { value: end.timeStamp - 1 });
    editor.dispatchEvent(confirming);
    expect([composing, legacy, confirming].map((event) => event.defaultPrevented)).toEqual([
      false,
      false,
      false,
    ]);
    expect(submit).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    editor.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    editor.dispatchEvent(keydown("Enter"));
    expect(submit).toHaveBeenCalledOnce();
  });

  it("keeps and removes the people of a message without confusing equal names", async () => {
    const { editor, change, publishDraft, button } = await editFixture("@Alex @Alex", [
      { profileId: "first-alex", start: 0, end: 5 },
      { profileId: "second-alex", start: 6, end: 11 },
    ]);
    editor.setSelectionRange(0, 6);
    const init = { bubbles: true, inputType: "deleteContentBackward" };
    editor.dispatchEvent(new InputEvent("beforeinput", init));
    editor.value = "@Alex";
    editor.dispatchEvent(new InputEvent("input", init));
    const kept = [{ profileId: "second-alex", start: 0, end: 5 }];
    expect(change).toHaveBeenLastCalledWith("@Alex", kept);
    await publishDraft("@Alex", kept);
    button(t("chat.mentions.remove")).click();
    expect(change).toHaveBeenLastCalledWith("@Alex", []);
    expect(editor.value).toBe("@Alex");
  });
});

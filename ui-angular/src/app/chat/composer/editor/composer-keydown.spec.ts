import { signal } from "@angular/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComposerEditorProps } from "./composer-editor-options";
import { handleQueueEditKeydown } from "./composer-keydown";
import { createEditorPage } from "./testing/editor-page";

afterEach(() => vi.restoreAllMocks());

const phone = () =>
  vi
    .spyOn(navigator, "userAgent", "get")
    .mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148");

const queued = (id: string) => ({ id, text: id, createdAt: 1 });

describe("Enter", () => {
  it.each([
    ["enter", {}, true],
    ["enter", { shiftKey: true }, false],
    ["modifier-enter", {}, false],
    ["modifier-enter", { ctrlKey: true }, true],
    ["modifier-enter", { metaKey: true }, true],
    ["modifier-enter", { metaKey: true, shiftKey: true }, false],
  ] as const)("with %s and %j sends: %s", (sendShortcut, modifiers, sends) => {
    const { key, onSend, composer } = createEditorPage({ draft: "Hello", props: { sendShortcut } });
    expect(key("Enter", modifiers).defaultPrevented).toBe(sends);
    expect(onSend).toHaveBeenCalledTimes(sends ? 1 : 0);
    expect(composer.draft()).toBe("Hello");
  });

  it("starts a new line on a phone", () => {
    phone();
    const { key, onSend, textarea } = createEditorPage({ draft: "Hello" });
    expect(key("Enter").defaultPrevented).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea().hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("commits what is in the field before it sends", () => {
    const { key, onSend, textarea, composer, onTypingChange } = createEditorPage();
    onSend.mockImplementation(() => {
      expect(composer.draft()).toBe("Just typed");
      composer.setDraft("");
      return undefined;
    });
    textarea().value = "Just typed";
    key("Enter");
    expect(onSend).toHaveBeenCalledOnce();
    expect(textarea().value).toBe("");
    expect(onTypingChange).toHaveBeenLastCalledWith(false);
  });

  it.each<[string, string, Partial<ComposerEditorProps>]>([
    ["without permission", "Hello", { canSend: false, canCompose: true }],
    ["after the history failed", "/compact", { submitDisabledReason: "History failed." }],
    ["without a model", "Hello", { modelRequiredReason: "Choose a model." }],
  ])("does nothing %s", (_name, draft, props) => {
    const { key, onSend, textarea } = createEditorPage({ draft, props });
    expect(key("Enter").defaultPrevented).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea().value).toBe(draft);
  });

  it.each([
    ["queue this", true],
    ["/stop", true],
    [" /STOP ", true],
    ["/status", false],
    ["/stop later", false],
  ])("offline, sends %j: %s", (draft, allowed) => {
    const { key, onSend } = createEditorPage({ draft, props: { connected: false } });
    expect(key("Enter").defaultPrevented).toBe(allowed);
    expect(onSend).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });

  it("does not repeat, and waits for a menu that inserts", () => {
    const page = createEditorPage({ draft: "Hello" });
    const menus = page.addMenus();
    expect(page.key("Enter", { repeat: true }).defaultPrevented).toBe(true);
    menus.inserting.set(true);
    expect(page.key("Enter").defaultPrevented).toBe(true);
    menus.inserting.set(false);
    menus.blocksSubmit.set(true);
    page.key("Enter");
    expect(page.onSend).not.toHaveBeenCalled();
  });

  it.each([
    ["steer", "queue"],
    ["queue", "steer"],
    ["interrupt", undefined],
  ] as const)("with Command during a run, turns %s into %s", (followUpMode, other) => {
    const props = { canAbort: true, onAbort: vi.fn(), followUpMode };
    const { key, onSend } = createEditorPage({ draft: "Also", props });
    key("Enter");
    expect(onSend.mock.lastCall?.[0]).toBeUndefined();
    key("Enter", { metaKey: true });
    expect(onSend.mock.lastCall?.[0]).toBe(other);
  });

  it("hurries up the first queued message when nothing is written", () => {
    const onQueueSteer = vi.fn();
    const { key, onSend, patch } = createEditorPage({
      props: { canAbort: true, onQueueSteer, queue: [queued("one"), queued("two")] },
    });
    expect(key("Enter").defaultPrevented).toBe(true);
    expect(onQueueSteer).toHaveBeenCalledExactlyOnceWith("one");
    patch({ canAbort: false });
    key("Enter");
    expect(onQueueSteer).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });

  it.each(["unchanged", "edited"])("waits for the conversation with an %s draft", (kind) => {
    const page = createEditorPage({
      draft: "Ship it",
      props: {
        canCompose: true,
        canSend: false,
        submitPending: true,
        submitDisabledReason: "Loading conversation…",
      },
    });
    expect(page.key("Enter").defaultPrevented).toBe(true);
    expect(page.editor.submit.queued()).toBe(true);
    expect(page.onSend).not.toHaveBeenCalled();
    if (kind === "edited") {
      page.fill("Second thought");
      expect(page.editor.submit.queued()).toBe(false);
    }
    page.patch({ canSend: true, submitPending: false, submitDisabledReason: null });
    page.settle();
    expect(page.onSend).toHaveBeenCalledTimes(kind === "edited" ? 0 : 1);
    expect(page.editor.submit.queued()).toBe(false);
  });

  it("sends what was submitted before the editor existed", () => {
    const page = createEditorPage({ draft: "Early" });
    page.queuedSubmit.set("Early");
    page.settle();
    expect(page.onSend).toHaveBeenCalledOnce();
    expect(page.queuedSubmit()).toBeNull();
  });
});

describe("a sent draft", () => {
  function sent() {
    const page = createEditorPage({ draft: "Sent" });
    page.onSend.mockImplementation(() => {
      page.composer.setDraft("");
      return undefined;
    });
    page.key("Enter");
    expect(page.textarea().value).toBe("");
    return page;
  }

  it("does not come back with an old input event", () => {
    const { textarea, composer, settle } = sent();
    textarea().value = "Sent";
    textarea().dispatchEvent(new InputEvent("input", { inputType: "insertText", bubbles: true }));
    settle();
    expect(composer.draft()).toBe("");
    expect(textarea().value).toBe("");
  });

  it("can be typed or pasted again", () => {
    const { composer, fill } = sent();
    fill("Sent");
    expect(composer.draft()).toBe("Sent");
  });
});

describe("Escape", () => {
  const running = () => ({ canAbort: true, onAbort: vi.fn<() => void>() });

  it("stops the run", () => {
    const props = running();
    const { key } = createEditorPage({ props });
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(props.onAbort).toHaveBeenCalledOnce();
  });

  it("stops a planned retry before the run", () => {
    const props = { ...running(), onCancelScheduledRetry: vi.fn() };
    createEditorPage({ props }).key("Escape");
    expect(props.onCancelScheduledRetry).toHaveBeenCalledOnce();
    expect(props.onAbort).not.toHaveBeenCalled();
  });

  it("belongs to an open menu, a dictation and a reply first", () => {
    const props = running();
    const page = createEditorPage({ props });
    const menus = page.addMenus();
    menus.ownsEscape.set(true);
    expect(page.editor.keys.ownsEscape()).toBe(true);
    page.key("Escape");
    menus.ownsEscape.set(false);
    page.dictation.set({ ...page.IDLE, active: true });
    page.key("Escape");
    page.dictation.set(page.IDLE);
    page.composer.setReply({ messageId: "message", text: "Quoted", senderLabel: null });
    page.key("Escape");
    expect(props.onAbort).not.toHaveBeenCalled();
  });

  it("does nothing after the run ended", () => {
    const props = { ...running(), runStatus: null };
    const { key, patch } = createEditorPage({ props });
    patch({ canAbort: false });
    expect(key("Escape").defaultPrevented).toBe(false);
    expect(props.onAbort).not.toHaveBeenCalled();
  });
});

describe("the order", () => {
  it("gives the open menus their keys before the composer", () => {
    const page = createEditorPage({ draft: "/com" });
    const menus = page.addMenus();
    menus.commandKeydown.mockImplementation((event) => {
      event.preventDefault();
      return true;
    });
    page.key("Enter");
    menus.commandKeydown.mockReset();
    menus.inlineKeydown.mockReturnValue(true);
    page.key("Enter");
    expect(menus.commandKeydown).not.toHaveBeenCalled();
    expect(page.onSend).not.toHaveBeenCalled();
  });

  it("does not offer commands offline", () => {
    const page = createEditorPage({ draft: "Hi", props: { connected: false } });
    const menus = page.addMenus();
    page.key("ArrowRight");
    expect(menus.inlineKeydown).toHaveBeenCalledOnce();
    expect(menus.commandKeydown).not.toHaveBeenCalled();
  });

  it("accepts a proposed task with Tab and dismisses it with Escape", () => {
    const { editor, key } = createEditorPage();
    const proposal = {
      open: signal(true),
      accept: vi.fn(() => true),
      dismiss: vi.fn(),
      clearAccepted: vi.fn(),
    };
    const release = editor.registerProposal(proposal);
    expect(key("Tab").defaultPrevented).toBe(true);
    expect(key("Tab", { shiftKey: true }).defaultPrevented).toBe(false);
    expect(proposal.accept).toHaveBeenCalledOnce();
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(proposal.dismiss).toHaveBeenCalledOnce();
    release();
    expect(key("Tab").defaultPrevented).toBe(false);
  });
});

describe("a goal", () => {
  function goal() {
    const page = createEditorPage();
    page.type("/goal start ");
    expect(page.goal.mode()).not.toBeNull();
    expect(page.textarea().value).toBe("");
    return page;
  }

  it("starts with the command and goes back to it with Backspace", () => {
    const { key, textarea, goal: state } = goal();
    expect(key("Backspace").defaultPrevented).toBe(true);
    expect(state.mode()).toBeNull();
    expect(textarea().value).toBe("/goal ");
    expect(textarea().selectionStart).toBe(6);
  });

  it("ends with Escape", () => {
    const { key, goal: state } = goal();
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(state.mode()).toBeNull();
  });

  it("is saved with the send shortcut", () => {
    const page = goal();
    const submit = vi.spyOn(page.goal, "submit").mockResolvedValue();
    page.type("Ship");
    expect(page.key("Enter").defaultPrevented).toBe(true);
    expect(submit).toHaveBeenCalledOnce();
    expect(page.onSend).not.toHaveBeenCalled();
  });
});

describe("the field of a queued message", () => {
  const press = (key: string, init: KeyboardEventInit = {}) =>
    new KeyboardEvent("keydown", { key, cancelable: true, ...init });

  it("cancels with Escape and saves with the send shortcut", () => {
    const edit = { onCancel: vi.fn(), onEditSubmit: vi.fn() };
    handleQueueEditKeydown(press("Escape"), edit);
    handleQueueEditKeydown(press("Enter"), edit);
    handleQueueEditKeydown(press("Enter", { shiftKey: true }), edit);
    handleQueueEditKeydown(press("Enter"), edit, "modifier-enter");
    handleQueueEditKeydown(press("Enter", { isComposing: true }), edit);
    expect(edit.onCancel).toHaveBeenCalledOnce();
    expect(edit.onEditSubmit).toHaveBeenCalledOnce();
  });

  it("leaves Enter alone on a phone", () => {
    phone();
    const edit = { onCancel: vi.fn(), onEditSubmit: vi.fn() };
    handleQueueEditKeydown(press("Enter"), edit);
    expect(edit.onEditSubmit).not.toHaveBeenCalled();
  });
});

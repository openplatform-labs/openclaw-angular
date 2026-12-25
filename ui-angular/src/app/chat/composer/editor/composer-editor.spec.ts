import type { SessionGoal } from "@ui/api/types.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEditorPage, type TestEditorPage } from "./testing/editor-page";

const text = "Ask @Alex after";
const alex: HumanMention = { profileId: "alex", start: 4, end: 9 };

beforeEach(() => () => vi.restoreAllMocks());

const draftOf = ({ composer, textarea }: TestEditorPage) => {
  expect(textarea().value).toBe(composer.draft());
  return { draft: composer.draft(), mentions: composer.mentions() };
};

/** jsdom has neither DataTransfer nor events that carry one. */
function pasteEvent(
  data: Record<string, string>,
  items: readonly { kind: string; type: string; getAsFile(): File }[] = [],
) {
  const clipboardData = {
    files: [],
    items,
    types: Object.keys(data),
    getData: (format: string) => data[format] ?? "",
  };
  return Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData });
}

describe("the field", () => {
  it("has a name, a description and the state of the composer", () => {
    const { root, textarea, fixture, patch, settle, composer } = createEditorPage();
    const field = textarea();
    expect(root.querySelector("label")?.htmlFor).toBe(field.id);
    expect(field.getAttribute("aria-label")).toBe("Chat composer");
    expect(field.getAttribute("aria-describedby")).toBe("chat-pane-slash-active-announcement");
    expect(field.placeholder).toBe("Message Molty");
    fixture.componentRef.setInput("reasonId", "reason");
    settle();
    expect(field.getAttribute("aria-describedby")).toBe(
      "chat-pane-slash-active-announcement reason",
    );
    patch({ canSend: false });
    expect(field.disabled).toBe(true);
    patch({ canCompose: true });
    expect(field.disabled).toBe(false);
    composer.setDraft("שלום");
    settle();
    expect(field.dir).toBe("rtl");
  });

  it("names the keys that send", () => {
    const { textarea, patch } = createEditorPage();
    expect(textarea().getAttribute("aria-keyshortcuts")).toBe("Enter");
    patch({ sendShortcut: "modifier-enter" });
    expect(textarea().getAttribute("aria-keyshortcuts")).toBe("Control+Enter Meta+Enter");
  });

  it("follows the draft without another textarea", () => {
    const { composer, textarea, settle } = createEditorPage({ draft: "First" });
    const field = textarea();
    expect(field.value).toBe("First");
    composer.setDraft("Restored");
    settle();
    expect(textarea()).toBe(field);
    expect(field.value).toBe("Restored");
  });

  it("saves typing and shares it with the caret", () => {
    const page = createEditorPage();
    page.type("Hi");
    expect(draftOf(page).draft).toBe("Hi");
    expect(page.onTypingChange).toHaveBeenLastCalledWith(true, "Hi", 2);
    page.caret(1);
    page.textarea().dispatchEvent(new Event("select"));
    expect(page.onTypingChange).toHaveBeenLastCalledWith(true, "Hi", 1);
    page.textarea().setSelectionRange(0, 2, "backward");
    page.textarea().dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
    expect(page.onTypingChange).toHaveBeenLastCalledWith(true, "Hi", 0);
  });

  it("drops a draft of spaces when it loses focus", () => {
    const { composer, textarea, type, onTypingChange } = createEditorPage();
    type("  ");
    expect(composer.draft()).toBe("  ");
    textarea().dispatchEvent(new FocusEvent("blur"));
    expect(composer.draft()).toBe("");
    expect(textarea().value).toBe("");
    expect(onTypingChange).toHaveBeenLastCalledWith(false);
  });

  it("does not count leaving the field as an edit", () => {
    const { composer, textarea, settle } = createEditorPage({ draft: "Kept" });
    const revision = composer.editRevision();
    textarea().dispatchEvent(new FocusEvent("blur"));
    settle();
    expect(composer.editRevision()).toBe(revision);
  });

  it("is replaced for another conversation, and keeps the focus", () => {
    const { composer, textarea, scope, settle, state } = createEditorPage({ draft: "Old" });
    const old = textarea();
    state.sessionKey = "agent:main:other";
    composer.setDraft("New");
    scope.set("agent:main:other");
    settle();
    expect(textarea()).not.toBe(old);
    expect(textarea().value).toBe("New");
    expect(document.activeElement).toBe(textarea());
    expect(composer.element.textarea).toBe(textarea());
  });

  it("does not write its text into the next conversation when Chrome removes it", () => {
    const page = createEditorPage();
    page.type("For the first conversation");
    const field = page.textarea();
    // jsdom sends no blur then.
    vi.spyOn(field, "remove").mockImplementation(() => {
      field.dispatchEvent(new FocusEvent("blur"));
      field.parentNode?.removeChild(field);
    });
    page.scope.set("agent:main:other");
    page.composer.setDraft("Draft of the second");
    page.onTypingChange.mockClear();
    page.settle();
    expect(page.textarea()).not.toBe(field);
    expect(draftOf(page).draft).toBe("Draft of the second");
    expect(page.onTypingChange).not.toHaveBeenCalledWith(false);
  });

  it("does not take the focus of something else", () => {
    const { textarea, scope, settle } = createEditorPage();
    textarea().blur();
    scope.set("agent:main:other");
    settle();
    expect(document.activeElement).toBe(document.body);
  });

  it("releases the state when it goes", () => {
    const { composer, fixture } = createEditorPage();
    fixture.destroy();
    expect(composer.element.textarea).toBeNull();
  });

  it("shows a dictation and holds the text meanwhile", () => {
    const { composer, dictation, IDLE, textarea, placeholder, settle, onTypingChange } =
      createEditorPage({ draft: "Typed" });
    composer.presentText(() => "Typed and said");
    dictation.set({ ...IDLE, active: true, locksComposer: true, transcript: "and said" });
    settle();
    const field = textarea();
    expect(field.value).toBe("Typed and said");
    expect(field.readOnly).toBe(true);
    expect(field.placeholder).toBe("");
    expect(placeholder()).toBe("");
    field.dispatchEvent(new FocusEvent("blur"));
    expect(composer.draft()).toBe("Typed");
    expect(onTypingChange).toHaveBeenLastCalledWith(false);
  });

  it("points to the open menu", () => {
    const page = createEditorPage();
    const menus = page.addMenus();
    menus.listbox.set({ id: "list", activeOptionId: "option-2", activeOptionLabel: "/compact" });
    page.settle();
    const field = page.textarea();
    expect(field.getAttribute("aria-controls")).toBe("list");
    expect(field.getAttribute("aria-haspopup")).toBe("listbox");
    expect(field.getAttribute("aria-activedescendant")).toBe("option-2");
    expect(page.root.querySelector("#chat-pane-slash-active-announcement")?.textContent).toBe(
      "/compact",
    );
    menus.release();
    page.settle();
    expect(field.hasAttribute("aria-controls")).toBe(false);
  });

  it("continues a command with the hint for its argument", () => {
    const page = createEditorPage();
    page.type("/compact ");
    const placeholder = page.root.querySelector(".agent-chat__composer-placeholder")!;
    const prefix = placeholder.querySelector(".agent-chat__composer-placeholder-prefix");
    expect(prefix?.textContent).toBe("/compact ");
    expect(placeholder.classList).toContain("agent-chat__composer-placeholder--continues");
    page.type("x");
    expect(placeholder.classList).not.toContain("agent-chat__composer-placeholder--continues");
  });

  it("asks for the objective of a goal", () => {
    const { goal, settle, placeholder, textarea } = createEditorPage();
    expect(goal.begin()).toBe(true);
    settle();
    expect(placeholder()).not.toBe("Message Molty");
    expect(textarea().placeholder).toBe(placeholder());
  });
});

describe("an input method", () => {
  it("keeps its text out of the draft until it is done", () => {
    const { composer, compose, edit, textarea, settle } = createEditorPage();
    compose("compositionstart");
    const field = textarea();
    expect(field.hasAttribute("data-composing")).toBe(true);
    edit("insertCompositionText", "shi", { isComposing: true, range: [0, 0] });
    edit("insertCompositionText", "市", { isComposing: true, range: [0, 3] });
    expect(composer.draft()).toBe("");
    composer.setDraft("From elsewhere");
    settle();
    expect(field.value).toBe("市");
    compose("compositionend", "市");
    expect(field.hasAttribute("data-composing")).toBe(false);
    expect(composer.draft()).toBe("市");
  });

  it("keeps the element and the text through a change of the language", async () => {
    const { compose, edit, textarea, settle, root } = createEditorPage();
    const field = textarea();
    compose("compositionstart");
    edit("insertCompositionText", "ni", { isComposing: true });
    const label = root.querySelector("label")!.textContent;
    try {
      await i18n.setLocale("de");
      settle();
      expect(root.querySelector("label")!.textContent).not.toBe(label);
      expect(textarea()).toBe(field);
      expect(field.value).toBe("ni");
    } finally {
      await i18n.setLocale("en");
    }
  });

  it("gets the keys while it composes, and its Enter does not send", () => {
    const { compose, key, onSend, edit, textarea } = createEditorPage();
    compose("compositionstart");
    edit("insertCompositionText", "にほん", { isComposing: true });
    for (const name of ["Enter", "ArrowUp"]) {
      expect(key(name, { isComposing: true }).defaultPrevented).toBe(false);
    }
    compose("compositionend", "日本");
    // Safari reports the confirming Enter after the end of the composition.
    expect(key("Enter").defaultPrevented).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    textarea().dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    expect(key("Enter").defaultPrevented).toBe(true);
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("is done when the menus hear about its text", () => {
    const page = createEditorPage();
    const { composer, compose, edit } = page;
    const menus = page.addMenus();
    const composing: boolean[] = [];
    menus.update.mockImplementation(() => void composing.push(composer.element.composing()));
    compose("compositionstart");
    edit("insertCompositionText", ":smi", { isComposing: true });
    expect(composing).toEqual([]);
    compose("compositionend", ":smi");
    expect(composing).toEqual([false]);
  });

  it("does not write into the next conversation", () => {
    const { composer, compose, edit, scope, settle, textarea } = createEditorPage();
    compose("compositionstart");
    edit("insertCompositionText", "ni", { isComposing: true });
    const old = textarea();
    scope.set("agent:main:other");
    settle();
    old.dispatchEvent(new CompositionEvent("compositionend", { data: "你" }));
    settle();
    expect(composer.draft()).toBe("");
    expect(textarea().value).toBe("");
    expect(composer.element.composing()).toBe(false);
  });
});

describe("people in the text", () => {
  it("cannot be sent with a command", () => {
    const page = createEditorPage({ draft: text, mentions: [alex] });
    expect(page.editor.mentionError()).toBeNull();
    page.composer.setDraft("/compact @Alex", [{ ...alex, start: 9, end: 14 }]);
    page.settle();
    expect(page.editor.mentionError()).not.toBeNull();
    expect(page.editor.submit.canSubmit(page.composer.draft())).toBe(false);
  });
});

describe("pasted files and long texts", () => {
  const image = () => {
    const file = new File(["png"], "screen.png", { type: "image/png" });
    return [{ kind: "file", type: file.type, getAsFile: () => file }];
  };
  const paste = (
    page: TestEditorPage,
    ...content: [Record<string, string>, ReturnType<typeof image>?]
  ) => {
    const event = pasteEvent(...content);
    page.textarea().dispatchEvent(event);
    page.settle();
    return event;
  };

  it("add an image to the draft and leave the text alone", async () => {
    const page = createEditorPage({ draft: "Look" });
    expect(paste(page, {}, image()).defaultPrevented).toBe(true);
    await vi.waitFor(() =>
      expect(page.composer.attachments()).toMatchObject([
        { fileName: "screen.png", mimeType: "image/png" },
      ]),
    );
    expect(draftOf(page).draft).toBe("Look");
  });

  it("add nothing while the composer cannot be used", () => {
    const page = createEditorPage({ props: { canSend: false } });
    expect(paste(page, {}, image()).defaultPrevented).toBe(false);
    expect(page.composer.attachments()).toEqual([]);
    expect(page.composer.pendingAttachmentReads()).toBe(0);
  });

  it("turn a very long text into a file", () => {
    const page = createEditorPage({ draft: "Read this " });
    page.caret(10);
    const long = "word ".repeat(20_000);
    expect(paste(page, { "text/plain": long }).defaultPrevented).toBe(true);
    expect(page.composer.attachments()).toMatchObject([{ mimeType: "text/plain" }]);
    expect(draftOf(page).draft).toBe("Read this ");
  });

  it("add images, but no text file, while a goal is edited", async () => {
    const page = createEditorPage();
    const goal: SessionGoal = {
      schemaVersion: 1,
      id: "goal-a",
      objective: "Verify the release",
      status: "active",
      createdAt: 1,
      updatedAt: 2,
      tokenStart: 0,
      tokensUsed: 0,
      continuationTurns: 0,
    };
    expect(page.goal.begin(goal)).toBe(true);
    page.settle();
    page.caret(goal.objective.length);
    expect(paste(page, { "text/plain": "word ".repeat(20_000) }).defaultPrevented).toBe(false);
    expect(page.composer.attachments()).toEqual([]);
    expect(paste(page, {}, image()).defaultPrevented).toBe(true);
    await vi.waitFor(() =>
      expect(page.composer.attachments()).toMatchObject([{ mimeType: "image/png" }]),
    );
  });

  it("leave a short text to the browser", () => {
    const page = createEditorPage({ draft: "Read this " });
    page.caret(10);
    expect(paste(page, { "text/plain": "short" }).defaultPrevented).toBe(false);
    expect(page.composer.attachments()).toEqual([]);
  });
});

describe("the menus", () => {
  it("hear about typing, the caret and the end of a transfer", () => {
    const page = createEditorPage();
    const menus = page.addMenus();
    const field = page.textarea();
    page.type("@");
    expect(menus.beforeInput).toHaveBeenCalledOnce();
    expect(menus.update).toHaveBeenLastCalledWith(field, "typed-at", false);
    page.type("a");
    expect(menus.update).toHaveBeenLastCalledWith(field, "typed", false);
    field.dispatchEvent(new KeyboardEvent("keyup", { key: "Home" }));
    expect(menus.update).toHaveBeenLastCalledWith(field, "caret-key", false);
    page.edit("insertFromPaste", "text");
    expect(menus.close).toHaveBeenLastCalledWith({ mention: true });
    page.compose("compositionstart");
    expect(menus.close).toHaveBeenLastCalledWith({ mention: true, emoji: true });
  });

  it("put their choice into the text as one edit", () => {
    const page = createEditorPage({ draft: "Ask @al now" });
    expect(page.editor.replaceText({ start: 4, end: 7 }, "@Alex")).toBe(true);
    page.settle();
    expect(draftOf(page).draft).toBe("Ask @Alex now");
    expect(page.textarea().selectionStart).toBe(9);
  });

  it("cannot write while the text is locked", () => {
    const page = createEditorPage({ draft: "Locked" });
    page.dictation.set({ ...page.IDLE, active: true, locksComposer: true });
    page.settle();
    expect(page.editor.replaceText({ start: 0, end: 0 }, "x")).toBe(false);
    expect(page.composer.draft()).toBe("Locked");
  });
});

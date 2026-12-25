import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { buildFallbackSlashCommands, replaceSlashCommands } from "@ui/lib/chat/commands.ts";
import { HUMAN_MENTION_CLIPBOARD_TYPE } from "@ui/lib/chat/human-mentions.ts";
import { composerInputHasFocus, readComposerEditor } from "@ui/lib/composer-input.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComposerField } from "../shell/frame/composer-field";
import { createEditorPage, type TestEditorPage } from "./testing/editor-page";

// What needs a layout, an input method, a clipboard or a mouse is tested in Chromium by
// testing/composer-chips.browser.mjs.

const text = "Ask @Alex after";
const alex: HumanMention = { profileId: "alex", start: 4, end: 9 };
const picture = "/api/users/alex/avatar?v=1";

beforeEach(() => () => vi.restoreAllMocks());

async function withAlex(options: Parameters<typeof createEditorPage>[0] = {}) {
  const page = createEditorPage({ draft: text, mentions: [alex], ...options });
  const view = await page.chipEditor();
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const code = { Backspace: 8, ArrowLeft: 37, ArrowRight: 39, z: 90, Z: 90 }[key];
    const event = new KeyboardEvent("keydown", {
      key,
      keyCode: code,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    view.contentDOM.dispatchEvent(event);
    page.settle();
    return event;
  };
  return {
    ...page,
    view,
    press,
    undo: () => press("z", { ctrlKey: true }),
    redo: () => press("Z", { ctrlKey: true, shiftKey: true }),
    write: (typed: string) => {
      view.dispatch(view.state.replaceSelection(typed), { userEvent: "input.type" });
      page.settle();
    },
    select: (anchor: number, head = anchor) => {
      view.dispatch({ selection: { anchor, head } });
      page.settle();
    },
  };
}

const draftOf = ({ composer, textarea }: Pick<TestEditorPage, "composer" | "textarea">) => {
  expect(textarea().value).toBe(composer.draft());
  return { draft: composer.draft(), mentions: composer.mentions() };
};

describe("a person", () => {
  it("is a chip with a picture, a name and an explanation", async () => {
    const page = await withAlex();
    const chip = page.root.querySelector<HTMLElement>(".chat-composer-mention")!;
    expect(chip.textContent).toBe("@Alex");
    expect(chip.dataset["profileId"]).toBe("alex");
    expect(chip.querySelector(".markdown-person-reference__avatar")).toMatchObject({
      dataset: { initials: "A", avatarState: "none" },
    });
    const english = chip.title;
    expect(english).toBeTruthy();
    try {
      await i18n.setLocale("de");
      await TestBed.inject(ApplicationRef).whenStable();
      expect(chip.title).not.toBe(english);
    } finally {
      await i18n.setLocale("en");
    }
  });

  it("gets the picture that the menus know, also when it comes later", async () => {
    const avatarUrls = new Map<string, string>();
    const page = createEditorPage({ draft: text, mentions: [alex] });
    page.editor.registerMenus({ ...page.addMenus(), avatarUrls });
    await page.chipEditor();
    const image = () => page.root.querySelector<HTMLImageElement>(".chat-composer-mention img");
    expect(image()).toBeNull();
    avatarUrls.set("alex", picture);
    readComposerEditor(page.textarea())!.sync();
    await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe(picture));
  });

  it("hides the textarea, which goes on to own the text", async () => {
    const page = await withAlex();
    const field = page.textarea();
    expect(field.hidden).toBe(true);
    expect(field.getAttribute("aria-hidden")).toBe("true");
    const content = page.view.contentDOM;
    expect(content.getAttribute("role")).toBe("textbox");
    expect(content.getAttribute("aria-label")).toBe(field.getAttribute("aria-label"));
    expect(composerInputHasFocus(field)).toBe(true);
    expect(page.editor.isToken(alex)).toBe(true);
    expect(page.editor.isToken({ start: 0, end: 3 })).toBe(false);
  });

  it("stays apart from a word that is typed beside it", async () => {
    const page = await withAlex();
    page.select(9);
    page.write("s");
    expect(draftOf(page)).toEqual({ draft: "Ask @Alex s after", mentions: [alex] });
    expect(page.textarea().selectionStart).toBe(11);
  });

  it("is deleted whole, comes back with undo and goes with redo", async () => {
    const page = await withAlex();
    page.select(9);
    expect(page.press("Backspace").defaultPrevented).toBe(true);
    expect(draftOf(page)).toEqual({ draft: "Ask  after", mentions: [] });
    page.undo();
    expect(draftOf(page)).toEqual({ draft: text, mentions: [alex] });
    expect(page.chips()).toEqual(["@Alex"]);
    page.redo();
    expect(draftOf(page)).toEqual({ draft: "Ask  after", mentions: [] });
  });

  it("moves with the text before it", async () => {
    const page = await withAlex();
    page.select(0);
    page.write("Yes. ");
    expect(draftOf(page)).toEqual({
      draft: `Yes. ${text}`,
      mentions: [{ ...alex, start: 9, end: 14 }],
    });
  });

  it("is stepped over by the arrow keys, and selected whole", async () => {
    const page = await withAlex();
    const field = page.textarea();
    page.select(4);
    page.press("ArrowRight");
    expect(field.selectionStart).toBe(9);
    page.press("ArrowLeft");
    expect(field.selectionStart).toBe(4);
    page.select(6, 12);
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 12]);
  });

  it("goes with the text that a menu wrote, also when the caret follows before the render", async () => {
    const page = await withAlex({
      draft: "@Alex @ notes",
      mentions: [{ ...alex, start: 0, end: 5 }],
    });
    const people = [
      { profileId: "alex", start: 0, end: 5 },
      { profileId: "bea", start: 6, end: 10 },
    ];
    page.editor.commitMenuDraft("@Alex @Bea  notes", people);
    page.composer.element.focus();
    page.composer.element.select(11, 11);
    page.settle();
    expect(draftOf(page)).toEqual({ draft: "@Alex @Bea  notes", mentions: people });
    expect(page.chips()).toEqual(["@Alex", "@Bea"]);
    page.undo();
    expect(draftOf(page)).toEqual({ draft: "@Alex @ notes", mentions: people.slice(0, 1) });
    page.redo();
    expect(draftOf(page)).toEqual({ draft: "@Alex @Bea  notes", mentions: people });
  });

  it("follows a draft from elsewhere, and leaves with it", async () => {
    const page = await withAlex();
    page.composer.setDraft("To @Bo and @Alex", [
      { profileId: "bo", start: 3, end: 6 },
      { profileId: "alex", start: 11, end: 16 },
    ]);
    page.settle();
    await vi.waitFor(() => expect(page.chips()).toEqual(["@Bo", "@Alex"]));
    page.composer.setDraft("Plain", []);
    page.settle();
    await vi.waitFor(() => expect(page.chips()).toEqual([]));
    expect(page.view.state.doc.toString()).toBe("Plain");
  });

  it("changes when another person has the same name", async () => {
    const page = await withAlex();
    page.composer.setDraft(text, [{ ...alex, profileId: "alex-2" }]);
    page.settle();
    const chip = () => page.root.querySelector<HTMLElement>(".chat-composer-mention");
    await vi.waitFor(() => expect(chip()?.dataset["profileId"]).toBe("alex-2"));
  });

  it("is sent with the text", async () => {
    const page = await withAlex();
    page.onSend.mockImplementation(() => {
      expect(page.composer.mentions()).toEqual([alex]);
      page.composer.setDraft("", []);
      return undefined;
    });
    page.press("Enter");
    expect(page.onSend).toHaveBeenCalledOnce();
    page.settle();
    await vi.waitFor(() => expect(page.view.state.doc.length).toBe(0));
    page.undo();
    expect(page.composer.draft()).toBe("");
  });

  it("cannot be changed while the text is locked", async () => {
    const page = await withAlex();
    page.dictation.set({ ...page.IDLE, active: true, locksComposer: true });
    page.settle();
    await vi.waitFor(() =>
      expect(page.view.contentDOM.getAttribute("contenteditable")).toBe("false"),
    );
    expect(page.view.contentDOM.getAttribute("aria-readonly")).toBe("true");
    page.select(9);
    page.press("Backspace");
    expect(page.composer.draft()).toBe(text);
    page.dictation.set(page.IDLE);
    page.patch({ canSend: false });
    await vi.waitFor(() =>
      expect(page.view.dom.classList).toContain("chat-composer-editor--disabled"),
    );
    expect(page.view.contentDOM.tabIndex).toBe(-1);
  });

  it("comes with a paste into the plain textarea", async () => {
    // jsdom has neither ClipboardEvent nor DataTransfer.
    const data: Record<string, string> = {
      "text/plain": "@Bob",
      [HUMAN_MENTION_CLIPBOARD_TYPE]: JSON.stringify([{ profileId: "bob", start: 0, end: 4 }]),
    };
    const page = createEditorPage({ draft: "Ask after" });
    page.caret(4);
    const event = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
      clipboardData: { files: [], items: [], getData: (type: string) => data[type] ?? "" },
    });
    page.textarea().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await page.chipEditor();
    expect(draftOf(page)).toEqual({
      draft: "Ask @Bob after",
      mentions: [{ profileId: "bob", start: 4, end: 8 }],
    });
  });

  it("goes with its text field, and another conversation starts with a textarea", async () => {
    const page = await withAlex();
    const { state, composer, scope } = page;
    const field = page.textarea();
    page.onTypingChange.mockClear();
    state.sessionKey = "agent:main:other";
    composer.setDraft("New", []);
    scope.set("agent:main:other");
    page.settle();
    expect(page.root.querySelector(".cm-editor")).toBeNull();
    expect(page.textarea()).not.toBe(field);
    expect(page.textarea().hidden).toBe(false);
    expect(document.activeElement).toBe(page.textarea());
    expect(readComposerEditor(field)).toBeUndefined();
    expect(page.onTypingChange).not.toHaveBeenCalledWith(false);
  });

  it("leaves no view behind", async () => {
    const page = await withAlex();
    const application = TestBed.inject(ApplicationRef);
    const withChip = application.viewCount;
    page.composer.setDraft("Plain", []);
    page.settle();
    await vi.waitFor(() => expect(application.viewCount).toBe(withChip - 1));
    page.composer.setDraft(text, [alex]);
    page.settle();
    await vi.waitFor(() => expect(application.viewCount).toBe(withChip));
    page.close();
    expect(application.viewCount).toBe(0);
    expect(page.root.querySelector(".cm-editor")).toBeNull();
  });
});

describe("a link to a session", () => {
  const link = "[Release plan](/chat?session=main)";

  it("is a chip with its title, and is deleted whole", async () => {
    const page = await withAlex({ draft: `See ${link}`, mentions: [] });
    expect(page.chips()).toEqual(["Release plan"]);
    page.select(page.view.state.doc.length);
    page.press("Backspace");
    expect(page.composer.draft()).toBe("See ");
  });

  it.each([
    ["code", `\`${link}\``],
    ["an image", `!${link}`],
    ["an escaped link", `\\${link}`],
    ["another address", "[Plan](https://example.org/chat?session=main)"],
  ])("is not made from %s", async (_name, draft) => {
    const page = createEditorPage({ draft });
    await new Promise((done) => setTimeout(done, 50));
    expect(page.chips()).toEqual([]);
    expect(page.textarea().hidden).toBe(false);
  });
});

describe("a skill", () => {
  const install = (name = "clawhub") =>
    replaceSlashCommands([
      {
        key: name,
        name,
        description: "Find skills",
        source: "skill",
        skillReferenceable: true,
        skillDisplayName: "ClawHub",
      },
    ]);
  beforeEach(() => {
    install();
    return () => replaceSlashCommands(buildFallbackSlashCommands());
  });

  it("is a chip once its name is complete", async () => {
    const page = createEditorPage();
    page.type("Use $clawhub");
    await new Promise((done) => setTimeout(done, 50));
    expect(page.textarea().hidden).toBe(false);
    page.type(" ");
    await page.chipEditor();
    expect(page.chips()).toEqual(["ClawHub"]);
    expect(draftOf(page).draft).toBe("Use $clawhub ");
  });

  it("follows the list of skills", async () => {
    const page = await withAlex({ draft: "Use $clawhub now", mentions: [] });
    expect(page.chips()).toEqual(["ClawHub"]);
    install("other");
    expect(page.chips()).toEqual([]);
    expect(page.textarea().value).toBe("Use $clawhub now");
  });

  it("stays plain text in code", async () => {
    const page = createEditorPage({ draft: "`$clawhub` and \\$clawhub" });
    await new Promise((done) => setTimeout(done, 50));
    expect(page.chips()).toEqual([]);
  });

  it("is put into the text by a menu as one edit", async () => {
    const page = await withAlex();
    expect(page.editor.replaceText({ start: 0, end: 3 }, "$clawhub")).toBe(true);
    page.settle();
    expect(draftOf(page)).toEqual({
      draft: "$clawhub @Alex after",
      mentions: [{ ...alex, start: 9, end: 14 }],
    });
    page.undo();
    expect(draftOf(page).draft).toBe(text);
  });
});

it("has the styles of its chips in the field of a page, too", () => {
  const field = TestBed.createComponent(ComposerField);
  field.componentRef.setInput("placeholder", "What now?");
  field.detectChanges();
  const styles = [...document.querySelectorAll("style")].map((style) => style.textContent).join();
  expect(styles).toContain(".agent-chat__composer-placeholder");
  expect(styles).toContain(".chat-composer-skill");
  expect(styles).toContain(".chat-composer-editor span.markdown-session-link");
});

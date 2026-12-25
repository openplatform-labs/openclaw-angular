import { TestBed } from "@angular/core/testing";
import { buildFallbackSlashCommands, replaceSlashCommands } from "@ui/lib/chat/commands.ts";
import type { LobsterPetProps } from "@ui/components/lobster-pet-contract.ts";
import { NewSessionModelControl } from "@ui/pages/new-session/model-control.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatModelControls } from "../../../../chat/model-controls";
import { prepareJsdomForComposer } from "../../../../chat/composer/shell/testing/composer-page";
import { composerContext } from "../testing/composer-harness";
import { renderComposerView } from "./testing/composer-view-page";

prepareJsdomForComposer();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  replaceSlashCommands(buildFallbackSlashCommands());
});

const skill = (name: string) => ({
  key: name,
  name,
  description: name,
  source: "skill" as const,
  skillReferenceable: true,
});

describe("the Enter key", () => {
  it("starts a session with text that was typed in the same moment", async () => {
    const onSubmit = vi.fn();
    const view = await renderComposerView({ canSubmit: false, onSubmit });
    view.startWhenWritten();
    // No render between the two events.
    const field = view.field();
    field.value = "Plan the release";
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    const event = await view.key("Enter");
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("menus of the composer", () => {
  it("lists the commands of a new session and writes the chosen one", async () => {
    replaceSlashCommands([
      { key: "test-command", name: "test-command", description: "Test command." },
      {
        key: "local-command",
        name: "local-command",
        description: "Existing-session action.",
        executeLocal: true,
      },
    ]);
    const onSubmit = vi.fn();
    const view = await renderComposerView({ onSubmit });
    await view.type("/");
    const list = view.get("#chat-new-session-slash-menu-listbox");
    expect(list.textContent).toContain("/test-command");
    expect(list.textContent).not.toContain("/local-command");
    expect(view.field().getAttribute("aria-controls")).toBe(list.id);
    await view.key("Enter");
    expect(view.field().value).toBe("/test-command ");
    expect(view.query("#chat-new-session-slash-menu-listbox")).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends a command with the argument that was clicked", async () => {
    replaceSlashCommands([
      {
        key: "mode",
        name: "mode",
        description: "Choose a mode.",
        args: "<mode>",
        argOptions: ["fast", "careful"],
      },
    ]);
    const onInput = vi.fn();
    const onSubmit = vi.fn();
    const view = await renderComposerView({ onInput, onSubmit });
    await view.type("/mode");
    await view.click(view.get(".slash-menu-item"));
    expect(onInput).toHaveBeenLastCalledWith("/mode ");
    const fast = view
      .all(".slash-menu-item")
      .find((row) => view.text(row.querySelector(".slash-menu-name")) === "fast");
    await view.click(fast!);
    expect(onInput).toHaveBeenLastCalledWith("/mode fast");
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("closes the list of skills when another draft takes its place", async () => {
    replaceSlashCommands([skill("release_notes")]);
    const onSubmit = vi.fn();
    const view = await renderComposerView({ onSubmit });
    await view.type("$");
    expect(view.get(".skill-menu").textContent).toContain("release_notes");
    await view.change({ draftOwnerKey: "draft:two", message: "replacement task" });
    expect(view.query(".skill-menu")).toBeNull();
    expect(view.field().value).toBe("replacement task");
    await view.key("Enter");
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});

describe("start button", () => {
  it.each([
    ["MacIntel", false, ["⏎", "⌘⏎"]],
    ["MacIntel", true, ["⌘⏎", "⌘⇧⏎"]],
    ["Win32", false, ["Enter", "CtrlEnter"]],
    ["Win32", true, ["CtrlEnter", "Ctrl⇧Enter"]],
  ] as const)("shows the keys on %s with modifier mode=%s", async (platform, modifier, keys) => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    const view = await renderComposerView({
      requiresModifier: modifier,
      onBackgroundSubmit: vi.fn(),
    });
    view.start().dispatchEvent(new PointerEvent("pointerenter"));
    view.start().parentElement!.dispatchEvent(new PointerEvent("pointerenter"));
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.query(".new-session-page__start-shortcuts")).not.toBeNull();
    });
    const hints = view.get(".new-session-page__start-shortcuts");
    expect(hints.textContent).toContain("Send");
    expect(hints.textContent).toContain("Background");
    expect([...hints.querySelectorAll("kbd")].map((key) => key.textContent.trim())).toEqual(keys);
  });

  it("is busy while the session starts and gets another picture afterwards", async () => {
    const view = await renderComposerView({ submitting: true });
    const start = view.start();
    expect(start.getAttribute("aria-busy")).toBe("true");
    expect(start.getAttribute("aria-label")).toBe("Starting");
    expect(start.classList).toContain("new-session-page__start-submit--busy");
    await view.change({ submitting: false });
    expect(view.start()).toBe(start);
    expect(start.classList).not.toContain("new-session-page__start-submit--busy");
    expect(start.querySelectorAll("svg")).toHaveLength(1);
  });

  it("stays disabled and reports the attempt with the reason to the owner", async () => {
    const onSubmit = vi.fn();
    const onBlockedSubmit = vi.fn();
    const view = await renderComposerView({
      canSubmit: false,
      submitDisabledReason: "This action requires operator.write access.",
      onSubmit,
      onBlockedSubmit,
    });
    const start = view.start();
    expect(start.disabled).toBe(true);
    expect(start.getAttribute("aria-description")).toBe(
      "This action requires operator.write access.",
    );
    start.click();
    start.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onBlockedSubmit).toHaveBeenCalledOnce();
  });

  it.each(["button", "Enter"])("starts a terminal with the %s", async (action) => {
    const onSubmit = vi.fn();
    const view = await renderComposerView({ nativeTerminal: true, onSubmit });
    expect(view.start().getAttribute("aria-label")).toBe("Start in terminal");
    expect(view.all(".chat-send-btn")).toHaveLength(1);
    expect(view.query('input[type="file"]')).toBeNull();
    if (action === "button") {
      await view.click(view.start());
    } else {
      await view.key("Enter");
    }
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("gives its place to the dictation, which locks the text", async () => {
    const onSubmit = vi.fn();
    const view = await renderComposerView({
      message: "Existing draft",
      dictationActive: true,
      dictationPreview: "Existing draft spoken words",
      onSubmit,
    });
    expect(view.field().value).toBe("Existing draft spoken words");
    expect(view.field().readOnly).toBe(true);
    expect(view.query(".new-session-page__start-submit")).toBeNull();
    await view.key("Enter");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("files of the composer", () => {
  // jsdom has no object URLs for a preview.
  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
  });

  it("offers no files when the Gateway takes none", async () => {
    const context = composerContext({ client: null });
    context.config.current.uploadsEnabled = false;
    const view = await renderComposerView({ context, message: "Keep typing" });
    expect(view.query("input[type=file]")).toBeNull();
    const drop = await view.drop(view.box(), "drop", [new File(["notes"], "notes.txt")]);
    expect(drop.defaultPrevented).toBe(true);
    expect(view.attachmentDraft.attachments).toEqual([]);
  });

  it("shows where a file can be dropped, and the file afterwards", async () => {
    const view = await renderComposerView();
    await view.drop(view.box(), "dragenter");
    const frame = view.get("[data-attachment-drop-active]");
    await view.drop(view.box(), "dragleave");
    expect(frame.hasAttribute("data-attachment-drop-active")).toBe(false);
    const file = new File(["image"], "pic.png", { type: "image/png" });
    await view.drop(view.box(), "drop", [file]);
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.query('[aria-label*="Remove"]')).not.toBeNull();
    });
    expect(view.attachmentDraft.attachments).toMatchObject([
      { fileName: "pic.png", mimeType: "image/png", sizeBytes: file.size },
    ]);
  });

  it("lets a file of an earlier draft be removed from a terminal draft", async () => {
    const onUnsupportedAttachment = vi.fn();
    const view = await renderComposerView({ nativeTerminal: true, onUnsupportedAttachment });
    await view.drop(view.box(), "drop", [new File(["image"], "pic.png", { type: "image/png" })]);
    expect(onUnsupportedAttachment).toHaveBeenCalledOnce();
    view.attachmentDraft.restore([{ id: "old", fileName: "old.txt", mimeType: "text/plain" }]);
    await view.change({});
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.query('[aria-label*="Remove"]')).not.toBeNull();
    });
    await view.click(view.get('[aria-label*="Remove"]'));
    expect(view.attachmentDraft.attachments).toEqual([]);
  });

  it("puts the menu of files into the footer", async () => {
    const view = await renderComposerView();
    const menu = view.get(".agent-chat__attach-menu");
    expect(menu.closest(".agent-chat__composer-footer")).not.toBeNull();
    expect(menu.closest(".agent-chat__composer-input-row")).toBeNull();
    expect(view.all('[role="switch"]')).toHaveLength(0);
  });
});

it("gives another draft another text area", async () => {
  const view = await renderComposerView({ message: "first" });
  const field = view.field();
  field.focus();
  await view.change({ message: "first and more" });
  expect(view.field()).toBe(field);
  expect(field.value).toBe("first and more");
  await view.change({ draftOwnerKey: "draft:two", message: "" });
  expect(view.field()).not.toBe(field);
  expect(view.field().value).toBe("");
});

it("loads the edge that changes the width when the composer is used", async () => {
  const view = await renderComposerView({
    chatMessageMaxWidth: "600px",
    onComposerWidthChange: () => undefined,
  });
  expect(view.query('[role="separator"]')).toBeNull();
  view.box().dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  await vi.waitFor(async () => {
    await view.settle();
    expect(view.query('[role="separator"]')).not.toBeNull();
  });
});

describe("visitors of the composer", () => {
  const visitor = async (view: Awaited<ReturnType<typeof renderComposerView>>) => {
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.query("openclaw-lobster-pet")).not.toBeNull();
    });
    return view.get("openclaw-lobster-pet");
  };

  it("arrive when the page is idle and stand inside the box", async () => {
    const view = await renderComposerView({ context: composerContext({ client: null }) });
    const pet = await visitor(view);
    expect(pet.parentElement?.classList).toContain("agent-chat__input");
  });

  it("know the parts they walk around", async () => {
    const root = document.createElement("div");
    const view = await renderComposerView(
      { context: composerContext({ client: null }) },
      { surroundings: () => ({ root, obstacles: [root] }) },
    );
    await visitor(view);
    // SAFETY: a protected member of the template, which the pet gets as its input.
    const { petElements } = view.view as unknown as {
      petElements: NonNullable<LobsterPetProps["composerElements"]>;
    };
    const elements = petElements();
    expect(elements).toMatchObject({ root, obstacles: [root], composer: view.box() });
    expect(elements?.editor).toBe(view.field());
    expect(elements?.footer).toBe(view.get(".agent-chat__composer-footer"));
    expect(elements?.controls).toEqual([
      view.get(".agent-chat__composer-lead"),
      view.get(".agent-chat__composer-actions"),
    ]);
  });
});

it("does not read the model catalog again while the text is typed", async () => {
  TestBed.overrideComponent(ChatModelControls, { set: { template: "", imports: [] } });
  const read = vi.spyOn(NewSessionModelControl.prototype, "renderProps");
  const view = await renderComposerView({ isCatalogTarget: false });
  read.mockClear();
  await view.type("Fix the build");
  expect(view.field().value).toBe("Fix the build");
  expect(read).not.toHaveBeenCalled();
  await view.change({ submitting: true });
  expect(read).toHaveBeenCalled();
});

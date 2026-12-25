import { signal } from "@angular/core";
import type { CommandsListResult } from "@openclaw/gateway-protocol";
import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { beginChatMetadataPublication } from "@ui/lib/chat/chat-metadata-store.ts";
import {
  buildFallbackSlashCommands,
  getSkillCommandCompletions,
  replaceSlashCommands,
} from "@ui/lib/chat/commands.ts";
import { registerComposerActivation } from "@ui/lib/composer-input.ts";
import { placeComposerDictation } from "@ui/pages/chat/composer-dictation-session.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  composerContext,
  dragEvent,
  renderComposer,
  type ComposerHarness,
} from "./testing/composer-harness";

const skill = (name: string) => ({
  key: name,
  name,
  description: name,
  source: "skill" as const,
  skillReferenceable: true,
});

const skillEntry = (name: string): CommandsListResult["commands"][number] => ({
  acceptsArgs: true,
  description: name,
  name,
  scope: "both",
  source: "skill",
  skillReferenceable: true,
  textAliases: [`/${name}`],
});

function commandClient() {
  const client = new GatewayBrowserClient({ url: "ws://gateway.test" });
  vi.spyOn(client, "hello", "get").mockReturnValue(gatewayHelloForMethods(["commands.list"]));
  return { client, request: vi.spyOn(client, "request") };
}

const listed = (name: string): CommandsListResult => ({ commands: [skillEntry(name)] });

/** Waits for work that ends in promises, then renders. */
const eventually = (view: ComposerHarness, check: () => void) =>
  vi.waitFor(() => {
    view.settle();
    check();
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  replaceSlashCommands(buildFallbackSlashCommands());
});

describe("new-session composer keyboard submission", () => {
  it("loads each draft catalog instead of reusing agent metadata or the previous draft", async () => {
    const { client, request } = commandClient();
    request.mockResolvedValue(listed("guide_first"));
    beginChatMetadataPublication(client, { agentId: "main" }).publish({ commands: [] });
    const view = renderComposer({ context: composerContext({ client }) });
    view.type("/guide");
    await eventually(view, () => expect(view.slashNames()).toContain("guide_first"));
    view.type("/guide_f");
    expect(request).toHaveBeenCalledOnce();

    const next = Promise.withResolvers<CommandsListResult>();
    request.mockResolvedValue(listed("guide_next"));
    request.mockReturnValueOnce(next.promise);
    view.change({ draftOwnerKey: "draft:two", message: "/guide" });
    view.type("/guide");
    expect(view.slashNames()).not.toContain("guide_first");
    next.resolve(listed("guide_next"));
    await eventually(view, () => expect(view.slashNames()).toContain("guide_next"));
    expect(view.slashNames()).not.toContain("guide_first");
    expect(request).toHaveBeenCalledTimes(2);
    view.change({ draftOwnerKey: "draft:one", message: "/guide" });
    view.type("/guide");
    await eventually(view, () => expect(view.slashNames()).toContain("guide_next"));
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("opens slash commands and inserts the selected command with Enter", () => {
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
    const onInput = vi.fn();
    const view = renderComposer({ onInput, onSubmit });

    view.type("/");
    expect(view.slashNames()).toEqual(["test-command"]);
    expect(view.textarea().getAttribute("aria-controls")).toBe(
      "chat-new-session-slash-menu-listbox",
    );
    expect(view.composer.input().activeOption).toContain("test-command");
    view.key("Enter");
    expect(onInput).toHaveBeenLastCalledWith("/test-command ");
    expect(view.textarea().value).toBe("/test-command ");
    expect(view.textarea().getAttribute("aria-controls")).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each(["keyboard", "pointer"])(
    "submits a selected non-skill command argument with %s",
    (selection) => {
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
      const view = renderComposer({ onInput, onSubmit });
      const slashMenu = view.composer.menus().slash;
      const host = () => view.composer.frame().slashMenuHost;

      view.type("/mode");
      if (selection === "keyboard") {
        view.key("Enter");
      } else {
        slashMenu.selectCommand(slashMenu.state.slashMenuItems[0]!, host());
        view.settle();
      }
      expect(onInput).toHaveBeenLastCalledWith("/mode ");
      expect(slashMenu.state.slashMenuArgItems).toEqual(["fast", "careful"]);
      if (selection === "keyboard") {
        view.key("Enter");
      } else {
        slashMenu.selectArg("fast", host());
      }
      expect(onInput).toHaveBeenLastCalledWith("/mode fast");
      expect(onSubmit).toHaveBeenCalledOnce();
    },
  );

  it.each(["agent", "client", "project"] as const)(
    "drops pending skill completion after %s replacement",
    async (owner) => {
      const response = Promise.withResolvers<CommandsListResult>();
      const { client, request } = commandClient();
      request.mockReturnValue(response.promise);
      const commandProjectId = owner === "project" ? "project-alpha" : undefined;
      const view = renderComposer({
        agentId: "writer",
        ...(commandProjectId ? { commandProjectId } : {}),
        context: composerContext({ client }),
        message: "$",
      });
      view.textarea().setSelectionRange(1, 1);
      view.textarea().dispatchEvent(new Event("select", { bubbles: true }));
      expect(request).toHaveBeenCalledWith("commands.list", {
        agentId: "writer",
        ...(commandProjectId ? { projectId: commandProjectId } : {}),
        includeArgs: true,
        scope: "text",
      });
      if (owner === "agent") {
        view.change({ agentId: "reviewer" });
      } else if (owner === "project") {
        view.change({ commandProjectId: "project-beta" });
      } else {
        view.change({ context: composerContext({ client: commandClient().client }) });
      }
      response.resolve(listed("previous_owner_only"));
      await eventually(view, () =>
        expect(view.composerTextarea.skillMenu.state.skillCommandRefreshPending).toBe(false),
      );
      expect(view.skillNames()).not.toContain("previous_owner_only");
      expect(getSkillCommandCompletions("previous_owner_only")).toEqual([]);
    },
  );

  it("requests the new project's slash catalog while the previous project's is pending", async () => {
    const first = Promise.withResolvers<CommandsListResult>();
    const second = Promise.withResolvers<CommandsListResult>();
    const { client, request } = commandClient();
    request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = renderComposer({
      agentId: "writer",
      commandProjectId: "project-alpha",
      context: composerContext({ client }),
    });
    view.type("/");
    expect(request).toHaveBeenLastCalledWith(
      "commands.list",
      expect.objectContaining({ projectId: "project-alpha" }),
    );
    view.change({ commandProjectId: "project-beta" });
    view.type("/");
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(
      "commands.list",
      expect.objectContaining({ projectId: "project-beta" }),
    );
    first.resolve(listed("alpha_only"));
    second.resolve(listed("beta_only"));
    await eventually(view, () => expect(view.slashNames()).toContain("beta_only"));
    expect(view.slashNames()).not.toContain("alpha_only");
  });

  it.each([
    ["Start", false, true, {}, false],
    ["Enter", false, false, {}, false],
    ["modified Enter", true, false, { ctrlKey: true }, false],
    ["background Enter", false, false, { ctrlKey: true }, true],
    ["modified background Enter", true, false, { ctrlKey: true, shiftKey: true }, true],
  ] as const)(
    "retains a pending Library skill pick through %s and submits after completion",
    async (_label, requiresModifier, pointer, keys, background) => {
      const name = "s_harbor_gu_0123456789abcdef0123";
      replaceSlashCommands([{ ...skill(name), skillDisplayName: "Harbor Guide" }]);
      const onInput = vi.fn();
      const onSubmit = vi.fn();
      const onBackgroundSubmit = vi.fn();
      const view = renderComposer({ onInput, onSubmit, onBackgroundSubmit, requiresModifier });
      const completion = Promise.withResolvers<() => boolean>();
      const mounted = vi.fn(() => true);
      const prepare = vi.fn(() => completion.promise);
      const release = registerComposerActivation(view.textarea(), { request: vi.fn(), prepare });
      onTestFinished(() => void release());
      const slashMenu = view.composer.menus().slash;

      view.type("/harb");
      slashMenu.selectCommand(
        slashMenu.state.slashMenuItems[0]!,
        view.composer.frame().slashMenuHost,
      );
      view.settle();
      expect(prepare).toHaveBeenCalledOnce();
      const pick = slashMenu.state.pendingSkillPick;
      expect(pick).not.toBeNull();
      const submit = () => (pointer ? view.composer.submit() : view.key("Enter", keys));
      submit();
      view.settle();
      expect(onSubmit).not.toHaveBeenCalled();
      expect(onBackgroundSubmit).not.toHaveBeenCalled();
      expect(view.start.disabled).toBe(true);
      expect(pick?.signal.aborted).toBe(false);
      expect(view.textarea().value).toBe("/harb");

      completion.resolve(mounted);
      await eventually(view, () => {
        expect(mounted).toHaveBeenCalledOnce();
        expect(onInput).toHaveBeenLastCalledWith(`/${name} `);
        expect(view.start.disabled).toBe(false);
      });
      submit();
      expect(background ? onBackgroundSubmit : onSubmit).toHaveBeenCalledOnce();
      expect(background ? onSubmit : onBackgroundSubmit).not.toHaveBeenCalled();
    },
  );

  it("keeps a pending skill pick on an outside click and drops it with Escape", () => {
    replaceSlashCommands([skill("s_harbor_gu_0123456789abcdef0123")]);
    const view = renderComposer();
    const release = registerComposerActivation(view.textarea(), {
      request: vi.fn(),
      prepare: () => new Promise(() => {}),
    });
    onTestFinished(() => void release());
    const slashMenu = view.composer.menus().slash;
    view.type("/s_harb");
    slashMenu.selectCommand(
      slashMenu.state.slashMenuItems[0]!,
      view.composer.frame().slashMenuHost,
    );
    const pick = slashMenu.state.pendingSkillPick;
    expect(pick).not.toBeNull();
    view.composer.dismissMenus("outside");
    expect(slashMenu.state.pendingSkillPick).toBe(pick);
    view.composer.dismissMenus("escape");
    expect(slashMenu.state.pendingSkillPick).toBeNull();
    view.settle();
    expect(view.start.disabled).toBe(false);
  });

  it("opens skill mentions and inserts the selected skill with Enter", () => {
    replaceSlashCommands([skill("release_notes")]);
    const onInput = vi.fn();
    const view = renderComposer({ onInput });
    view.type("$");
    expect(view.skillNames()).toEqual(["release_notes"]);
    view.key("Enter");
    expect(onInput).toHaveBeenLastCalledWith("$release_notes ");
  });

  it("closes a skill menu when a route change replaces the owned draft", () => {
    replaceSlashCommands([skill("release_notes")]);
    const onSubmit = vi.fn();
    const view = renderComposer({ onSubmit });
    view.type("$");
    expect(view.skillNames()).not.toEqual([]);
    view.change({ draftOwnerKey: "draft:two", message: "replacement task" });
    expect(view.skillNames()).toEqual([]);
    view.key("Enter");
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("retargets inline slash completion when the caret moves without input", () => {
    replaceSlashCommands([skill("release_notes"), skill("office_hours")]);
    const onInput = vi.fn();
    const view = renderComposer({ onInput });
    view.type("Use /release_ and /office_");
    expect(view.slashNames()).toContain("office_hours");

    const firstTokenCaret = "Use /release_".length;
    view.textarea().setSelectionRange(firstTokenCaret, firstTokenCaret);
    view.textarea().dispatchEvent(new Event("select", { bubbles: true }));
    expect(view.slashNames()).toContain("release_notes");
    view.key("Enter");
    expect(onInput).toHaveBeenLastCalledWith("Use $release_notes and /office_");
  });

  it("keeps Enter native when submission is silently gated", () => {
    const onSubmit = vi.fn();
    const view = renderComposer({ canSubmit: false, onSubmit });
    expect(view.key("Enter").defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("forwards Enter to onSubmit while a reasoned gate blocks submission", () => {
    const onSubmit = vi.fn();
    const view = renderComposer({
      canSubmit: false,
      submitDisabledReason: "Restoring your last session setup…",
      onSubmit,
    });
    expect(view.key("Enter").defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("consumes a held Enter without starting again", () => {
    const onSubmit = vi.fn();
    const view = renderComposer({ onSubmit });
    expect(view.key("Enter", { repeat: true }).defaultPrevented).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps Start disabled and reports an attempted press to the owner", () => {
    const onSubmit = vi.fn();
    const onBlockedSubmit = vi.fn();
    const view = renderComposer({
      canSubmit: false,
      submitDisabledReason: "Restoring your last session setup…",
      onSubmit,
      onBlockedSubmit,
    });
    expect(view.start.disabled).toBe(true);
    view.start.click();
    expect(onSubmit).not.toHaveBeenCalled();
    view.composer.startPressed(new PointerEvent("pointerdown", { button: 2 }));
    expect(onBlockedSubmit).not.toHaveBeenCalled();
    view.composer.startPressed(new PointerEvent("pointerdown", { button: 0 }));
    expect(onBlockedSubmit).toHaveBeenCalledOnce();
    view.change({ canSubmit: true });
    view.composer.startPressed(new PointerEvent("pointerdown", { button: 0 }));
    expect(onBlockedSubmit).toHaveBeenCalledOnce();
  });

  describe.each([false, true])("submission keys on mobile=%s", (mobile) => {
    beforeEach(() => {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(mobile ? "Android" : "Windows");
    });
    it.each([
      ["Enter", false, {}, false],
      ["Ctrl+Enter in Enter mode", false, { ctrlKey: true }, true],
      ["Meta+Enter in Enter mode", false, { metaKey: true }, true],
      ["Ctrl+Enter in modifier mode", true, { ctrlKey: true }, false],
      ["Meta+Enter in modifier mode", true, { metaKey: true }, false],
      ["Meta+Shift+Enter in Enter mode", false, { metaKey: true, shiftKey: true }, true],
      ["Ctrl+Shift+Enter in modifier mode", true, { ctrlKey: true, shiftKey: true }, true],
    ] as const)("handles %s", (_label, requiresModifier, keys, background) => {
      const onSubmit = vi.fn();
      const onBackgroundSubmit = vi.fn();
      const view = renderComposer({ onSubmit, onBackgroundSubmit, requiresModifier });
      expect(view.key("Enter", keys).defaultPrevented).toBe(!mobile);
      expect(background ? onBackgroundSubmit : onSubmit).toHaveBeenCalledTimes(mobile ? 0 : 1);
      expect(background ? onSubmit : onBackgroundSubmit).not.toHaveBeenCalled();
      expect(view.composer.input().ariaKeyShortcuts === null).toBe(mobile);
      if (mobile) {
        view.start.click();
        expect(onSubmit).toHaveBeenCalledOnce();
        expect(onBackgroundSubmit).not.toHaveBeenCalled();
      }
    });
  });

  it("names the shortcuts that work for this draft", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows");
    const view = renderComposer();
    expect(view.composer.input().ariaKeyShortcuts).toBe("Enter Control+Enter Meta+Enter");
    view.change({ requiresModifier: true, onBackgroundSubmit: vi.fn() });
    expect(view.composer.input().ariaKeyShortcuts).toBe(
      "Control+Enter Meta+Enter Control+Shift+Enter Meta+Shift+Enter",
    );
  });

  it("starts normally on modified Enter when background start is unavailable", () => {
    const onSubmit = vi.fn();
    const view = renderComposer({ onSubmit });
    view.key("Enter", { metaKey: true });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("keeps an IME confirmation Enter from starting a session", () => {
    const onSubmit = vi.fn();
    const view = renderComposer({ message: "日本語の入力", onSubmit });
    const textarea = view.textarea();
    textarea.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(view.key("Enter").defaultPrevented).toBe(false);
    const compositionEnd = new CompositionEvent("compositionend", { bubbles: true });
    textarea.dispatchEvent(compositionEnd);
    const confirmingEnter = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Enter",
      keyCode: 13,
    });
    Object.defineProperty(confirmingEnter, "timeStamp", { value: compositionEnd.timeStamp - 1 });
    textarea.dispatchEvent(confirmingEnter);
    expect(confirmingEnter.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    textarea.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter" }));
    expect(view.key("Enter").defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("previews dictation in a locked draft", () => {
    const onSubmit = vi.fn();
    const onInput = vi.fn();
    const view = renderComposer({
      message: "Existing draft",
      dictationActive: true,
      dictationPreview: "Existing draft spoken words",
      onSubmit,
      onInput,
    });
    expect(view.textarea().value).toBe("Existing draft spoken words");
    expect(view.textarea().readOnly).toBe(true);
    expect(view.textarea().placeholder).toBe("");
    view.key("Enter");
    view.type("Existing draft spoken words!");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onInput).not.toHaveBeenCalled();
  });

  it("starts a native terminal with Enter and offers no files or commands", () => {
    replaceSlashCommands([skill("release_notes")]);
    const onSubmit = vi.fn();
    const view = renderComposer({ nativeTerminal: true, onSubmit });
    expect(view.composer.start().label).toBe("Start in terminal");
    expect(view.composer.plusMenu()).toBeUndefined();
    view.type("$");
    expect(view.skillNames()).toEqual([]);
    view.key("Enter");
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});

describe("new-session composer text", () => {
  it("writes a draft that changed elsewhere and leaves equal text alone", () => {
    const view = renderComposer({ message: "First" });
    const textarea = view.textarea();
    expect(textarea.value).toBe("First");
    textarea.setSelectionRange(2, 2);
    view.change({ requiresModifier: true });
    expect(textarea.selectionStart).toBe(2);
    view.change({ message: "Restored" });
    expect(view.textarea()).toBe(textarea);
    expect(textarea.value).toBe("Restored");
  });

  it("gives another draft its own text area and keeps the focus in the composer", () => {
    const view = renderComposer({ message: "First" });
    const first = view.textarea();
    first.focus();
    view.change({ draftOwnerKey: "draft:two", message: "Second" });
    const second = view.textarea();
    expect(second).not.toBe(first);
    expect(second.value).toBe("Second");
    expect(document.activeElement).toBe(second);
    expect(view.composerTextarea.getTextarea()).toBe(second);

    second.blur();
    view.change({ draftOwnerKey: "draft:three", message: "" });
    expect(document.activeElement).toBe(document.body);
  });

  it("forgets the text area when the composer leaves", () => {
    const view = renderComposer();
    expect(view.composerTextarea.getTextarea()).toBe(view.textarea());
    view.destroy();
    expect(view.composerTextarea.getTextarea()).toBeNull();
  });

  it("shows text from a draft source before the page publishes it", () => {
    let draft = "From the source";
    const listeners = new Set<() => void>();
    const view = renderComposer({
      message: "Older page state",
      draftSource: {
        read: () => ({ draft, mentions: [], attachments: [], pendingAttachmentReads: 0 }),
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    });
    expect(view.textarea().value).toBe("From the source");
    draft = "Typed since";
    listeners.forEach((listener) => listener());
    view.settle();
    expect(view.textarea().value).toBe("Typed since");
    expect(view.composer.options().message).toBe("Typed since");
    view.destroy();
    expect(listeners.size).toBe(0);
  });

  it("writes the text of a menu into the text area before the next render", () => {
    const mention: HumanMention = { profileId: "profile-alex", start: 4, end: 9 };
    const view = renderComposer({ message: "Ask @", mentions: [] });
    view.composer.frame().mentionMenuHost.commitDraft("Ask @Alex ", [mention]);
    expect(view.textarea().value).toBe("Ask @Alex ");
  });

  it("moves the mentions of a draft along with the text around them", () => {
    const mention: HumanMention = { profileId: "profile-alex", start: 4, end: 9 };
    const onInput = vi.fn();
    const view = renderComposer({ message: "Ask @Alex", mentions: [mention], onInput });
    const textarea = view.textarea();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(
      new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText" }),
    );
    textarea.value = "I Ask @Alex";
    textarea.setSelectionRange(2, 2);
    textarea.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: "I " }),
    );
    expect(onInput).toHaveBeenLastCalledWith("I Ask @Alex", [{ ...mention, start: 6, end: 11 }]);
    view.settle();
    expect(JSON.parse(view.composer.input().mentions)).toEqual([{ ...mention, start: 6, end: 11 }]);
  });
});

describe("new-session composer attachments", () => {
  it("rejects native file drops and pastes visibly", () => {
    const onUnsupportedAttachment = vi.fn();
    const view = renderComposer({ nativeTerminal: true, onUnsupportedAttachment });
    const file = new File(["image"], "pic.png", { type: "image/png" });
    const drop = dragEvent("drop", [file]);
    view.shell.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(onUnsupportedAttachment).toHaveBeenCalledOnce();
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { files: [file] } });
    view.textarea().dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    expect(onUnsupportedAttachment).toHaveBeenCalledTimes(2);
    expect(view.attachmentDraft.attachments).toEqual([]);
  });

  it("adds a dropped file and looks busy while it is read", async () => {
    const view = renderComposer();
    const file = new File(["image"], "pic.png", { type: "image/png" });
    view.shell.dispatchEvent(dragEvent("drop", [file]));
    view.settle();
    expect(view.composer.start().busy).toBe(true);
    await eventually(view, () => expect(view.attachmentDraft.attachments).toHaveLength(1));
    expect(view.attachmentDraft.attachments[0]).toMatchObject({
      fileName: "pic.png",
      mimeType: "image/png",
      sizeBytes: file.size,
    });
    await eventually(view, () => expect(view.composer.start().busy).toBe(false));
  });

  it("drops a file that is still read when the draft is sent", async () => {
    const view = renderComposer();
    const reader = Promise.withResolvers<FileReader>();
    vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
      reader.resolve(this);
    });
    view.shell.dispatchEvent(dragEvent("drop", [new File(["late"], "late.txt")]));
    const reading = await reader.promise;
    view.change({ submitting: true });
    Object.defineProperty(reading, "result", { value: "data:text/plain;base64,bGF0ZQ==" });
    reading.dispatchEvent(new ProgressEvent("load"));
    await eventually(view, () => expect(view.attachmentDraft.reads.pendingReads).toBe(0));
    expect(view.attachmentDraft.attachments).toEqual([]);
  });

  it("keeps the drop affordance balanced across nested drag targets", () => {
    const { shell } = renderComposer();
    const active = () => shell.hasAttribute("data-attachment-drop-active");
    shell.dispatchEvent(dragEvent("dragenter"));
    expect(active()).toBe(true);
    shell.dispatchEvent(dragEvent("dragenter"));
    shell.dispatchEvent(dragEvent("dragleave"));
    expect(active()).toBe(true);
    shell.dispatchEvent(dragEvent("dragleave"));
    expect(active()).toBe(false);
  });

  it("keeps non-file drops native inside the textarea and cancels them elsewhere", () => {
    const { shell, textarea } = renderComposer();
    shell.dispatchEvent(dragEvent("dragenter", [], ["text/plain"]));
    expect(shell.hasAttribute("data-attachment-drop-active")).toBe(false);
    const textareaDrop = dragEvent("drop", [], ["text/plain"]);
    textarea().dispatchEvent(textareaDrop);
    expect(textareaDrop.defaultPrevented).toBe(false);
    const shellDrop = dragEvent("drop", [], ["text/uri-list"]);
    shell.dispatchEvent(shellDrop);
    expect(shellDrop.defaultPrevented).toBe(true);
  });

  it.each([{ submitting: true }, { messageLocked: true }])(
    "ignores drops while the composer is disabled: %j",
    (disabled) => {
      const view = renderComposer(disabled);
      const readAsDataUrl = vi.spyOn(FileReader.prototype, "readAsDataURL");
      view.shell.dispatchEvent(dragEvent("dragenter"));
      view.shell.dispatchEvent(dragEvent("drop", [new File(["image"], "pic.png")]));
      expect(view.shell.hasAttribute("data-attachment-drop-active")).toBe(false);
      expect(readAsDataUrl).not.toHaveBeenCalled();
      expect(view.attachmentDraft.attachments).toEqual([]);
      expect(view.textarea().disabled).toBe(true);
      const drop = dragEvent("drop", [], ["text/uri-list"]);
      view.textarea().dispatchEvent(drop);
      expect(drop.defaultPrevented).toBe(true);
    },
  );

  it("blocks dropped files under the Gateway upload policy", () => {
    const context = composerContext({ client: null });
    context.config.current.uploadsEnabled = false;
    const view = renderComposer({ context, message: "Keep typing" });
    const drop = dragEvent("drop", [new File(["notes"], "notes.txt")]);
    view.shell.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(view.attachmentDraft.attachments).toEqual([]);
    expect(view.attachmentDraft.reads.pendingReads).toBe(0);
  });

  it("opens the menu of files and tools and starts it at the top again", () => {
    const view = renderComposer();
    view.composer.plusMenu()?.onOpenChange(true);
    view.composer.plusMenu()?.onViewChange("skills");
    expect(view.composer.plusMenu()).toMatchObject({ open: true, view: "skills", disabled: false });
    expect(view.composer.pet().floorEnabled).toBe(false);
    view.composer.plusMenu()?.onOpenChange(false);
    expect(view.composer.plusMenu()).toMatchObject({ open: false, view: "root" });
    view.change({ messageLocked: true });
    expect(view.composer.plusMenu()?.disabled).toBe(true);
  });
});

describe("new-session composer dictation insertion", () => {
  function draft(message = "ship it", value = message, start = value.length, end = start) {
    const { composerTextarea, textarea } = renderComposer({ message });
    textarea().value = value;
    textarea().setSelectionRange(start, end);
    return { textarea: textarea(), composerTextarea };
  }

  it("inserts at the captured caret rather than its later position", () => {
    const { textarea, composerTextarea } = draft("ship it", "ship it", 4);
    composerTextarea.captureSelection();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    expect(composerTextarea.insertTranscript(placeComposerDictation, "please")).toBe(
      "ship please it",
    );
    expect(textarea.value).toBe("ship please it");
  });

  it("preserves edits made after Stop before inserting a late transcript", () => {
    const { textarea, composerTextarea } = draft("ship it", "ship it", 4);
    composerTextarea.captureSelection();
    textarea.value = "ship it today";
    textarea.setSelectionRange(4, 4);
    expect(composerTextarea.insertTranscript(placeComposerDictation, "please", true)).toBe(
      "ship please it today",
    );
    expect(textarea.value).toBe("ship please it today");
  });

  it.each([
    ["highlighted range", "ship the thing", "ship the thing", 5, 14, true, "it now", "ship it now"],
    ["uncaptured caret", "ship", "ship", 0, 0, false, "it", "ship it"],
    ["uncommitted keystrokes", "ship", "ship the", 8, 8, true, "thing", "ship the thing"],
  ] as const)(
    "inserts using the %s",
    (_label, message, value, start, end, capture, transcript, expected) => {
      const { composerTextarea } = draft(message, value, start, end);
      if (capture) {
        composerTextarea.captureSelection();
      }
      expect(composerTextarea.insertTranscript(placeComposerDictation, transcript)).toBe(expected);
    },
  );

  it("leaves the draft alone for a blank transcript", () => {
    const { textarea, composerTextarea } = draft();
    composerTextarea.captureSelection();
    expect(composerTextarea.insertTranscript(placeComposerDictation, "   ")).toBeNull();
    expect(textarea.value).toBe("ship it");
  });

  it("spends a captured caret once, then appends", () => {
    const { composerTextarea } = draft("ship it", "ship it", 0);
    composerTextarea.captureSelection();
    expect(composerTextarea.insertTranscript(placeComposerDictation, "please")).toBe(
      "please ship it",
    );
    expect(composerTextarea.insertTranscript(placeComposerDictation, "now")).toBe(
      "please ship it now",
    );
  });

  it("previews without consuming or mutating the captured draft", () => {
    const { textarea, composerTextarea } = draft("ship it", "ship it", 4);
    composerTextarea.captureSelection();
    expect(composerTextarea.previewTranscript(placeComposerDictation, "please")).toBe(
      "ship please it",
    );
    expect(textarea.value).toBe("ship it");
    expect(composerTextarea.insertTranscript(placeComposerDictation, "please")).toBe(
      "ship please it",
    );
  });

  it("has nothing to insert into once the draft is gone", () => {
    const { composerTextarea } = draft();
    composerTextarea.captureSelection();
    composerTextarea.disconnect();
    expect(composerTextarea.insertTranscript(placeComposerDictation, "it")).toBeNull();
  });
});

describe("new-session composer critter visits", () => {
  it("keeps visitor preferences and dismissal refresh connected to Appearance", () => {
    const context = composerContext({ client: null });
    const { settings, branding } = context.theme;
    settings.lobsterPetVisits = false;
    settings.lobsterPetSounds = true;
    const view = renderComposer({ context });
    expect(view.composer.pet()).toMatchObject({ visitsEnabled: false, soundsEnabled: true });
    settings.lobsterPetVisits = true;
    Object.assign(branding, { mascot: "none", critters: ["penguin", "fedora"] });
    view.change({});
    expect(view.composer.pet()).toMatchObject({
      residentEnabled: false,
      visitsEnabled: true,
      critters: ["penguin", "fedora"],
    });
    view.composer.pet().onVisitsDisabled();
    expect(context.theme.refresh).toHaveBeenCalledOnce();
  });

  it("lets the reading of the branding tell the subscribers of the theme", () => {
    const context = composerContext({ client: null });
    const { branding } = context.theme;
    const published = signal(0);
    Object.defineProperty(context.theme, "branding", {
      get() {
        published.update((count) => count + 1);
        return branding;
      },
    });
    const view = renderComposer({ context });
    expect(view.composer.pet()).toMatchObject({ residentEnabled: true });
    expect(published()).toBeGreaterThan(0);
  });

  it("keeps the visitor cast stable while editing and rerolls only for a new draft or opening", () => {
    const view = renderComposer();
    const { seed, floorEnabled } = view.composer.pet();
    expect(floorEnabled).toBe(true);
    view.change({ agentId: "resolved-agent" });
    expect(view.composer.pet().seed).toBe(seed);
    view.type("A prompt takes priority over the visitors");
    expect(view.composer.pet()).toMatchObject({ seed, floorEnabled: false });
    view.change({ draftOwnerKey: "draft:two", message: "" });
    expect(view.composer.pet().seed).not.toBe(seed);
    expect(view.composer.pet().floorEnabled).toBe(true);
    expect(renderComposer().composer.pet().seed).not.toBe(seed);
  });

  it.each([{ dictationActive: true }, { submitting: true }, { messageLocked: true }])(
    "keeps the critters off the floor while the composer is occupied: %j",
    (state) => {
      expect(renderComposer(state).composer.pet().floorEnabled).toBe(false);
    },
  );
});

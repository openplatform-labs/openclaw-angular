import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { stubStorage } from "../../../pages/chat/composer-state/testing/composer-page";
import {
  createChatPaneApplication,
  settle,
} from "../../../pages/chat/pane/testing/pane-core-fixture";
import { ComposerEditorView } from "./composer-editor";
import { createPaneComposerEditor } from "./pane-composer-editor";

afterEach(() => vi.restoreAllMocks());

async function setup(agentModel = "openai/gpt-5") {
  stubStorage();
  const application = createChatPaneApplication({
    agentModel,
    context: { webPush: { snapshot: { supported: false } } },
  });
  const opened = application.openChatPane();
  await settle();
  const editor = opened.injector.runInContext(() => createPaneComposerEditor(opened.pane));
  const fixture = TestBed.createComponent(ComposerEditorView);
  fixture.componentRef.setInput("editor", editor);
  document.body.append(fixture.nativeElement);
  await settle();
  const root: HTMLElement = fixture.nativeElement;
  const textarea = root.querySelector("textarea")!;
  const enter = async () => {
    textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await settle();
  };
  return { ...application, ...opened, editor, fixture, textarea, enter };
}

it("writes into the draft of the pane, under the id that the pane uses", async () => {
  const { pane, textarea, core, editor } = await setup();
  expect(textarea.id).toBe("chat-single-input");
  textarea.value = "Hello";
  textarea.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  await settle();
  expect(core.host.chatMessage).toBe("Hello");
  expect(pane.state.composer.draft()).toBe("Hello");
  expect(editor.canCompose()).toBe(true);
});

it("sends through the pane, and empties the field", async () => {
  const { pane, textarea, calls, enter } = await setup();
  pane.state.composer.setDraft("Send me");
  await settle();
  expect(textarea.value).toBe("Send me");
  await enter();
  expect(calls("chat.send")).toHaveLength(1);
  expect(textarea.value).toBe("");
});

it("keeps the text while no model is set up", async () => {
  const { pane, textarea, calls, enter } = await setup("");
  pane.state.composer.setDraft("Send me");
  await settle();
  await enter();
  expect(calls("chat.send")).toHaveLength(0);
  expect(textarea.value).toBe("Send me");
});

it("tells the pane who owns Escape and where a dictation starts, until it is destroyed", async () => {
  const opened = createChatPaneApplication().openChatPane();
  await settle();
  const { bindings, handoff } = opened.pane;
  const releaseView = vi.fn();
  const releaseDictation = vi.fn();
  const view = vi.spyOn(bindings, "registerComposerView").mockReturnValue(releaseView);
  const dictation = vi.spyOn(handoff, "registerDictation").mockReturnValue(releaseDictation);
  const editor = opened.injector.runInContext(() => createPaneComposerEditor(opened.pane));
  expect(view.mock.lastCall?.[0].ownsEscape()).toBe(false);
  const start = vi.spyOn(editor.dictation, "start").mockReturnValue(true);
  expect(dictation.mock.lastCall?.[0]()).toBe(true);
  expect(start).toHaveBeenCalledOnce();
  opened.close();
  expect(releaseView).toHaveBeenCalledOnce();
  expect(releaseDictation).toHaveBeenCalledOnce();
});

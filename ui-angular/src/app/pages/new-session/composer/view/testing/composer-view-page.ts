import { NewSessionAttachmentDraft } from "@ui/pages/new-session/attachment-draft.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import { createNewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import { NewSessionModelControl } from "@ui/pages/new-session/model-control.ts";
import { installResizeObserverStub } from "@ui/test-helpers/resize-observer.ts";
import { provideComposerApplication } from "../../../../../chat/composer/shell/testing/composer-page";
import { renderView } from "../../../../../chat/questions-approvals/testing/view-page";
import { NewSessionComposerView } from "../composer-view";

type Overrides = Partial<
  Omit<NewSessionComposerOptions, "attachmentDraft" | "modelControl" | "onChange">
>;

/** Test support only. The composer on a page, with a draft that keeps what it is told. */
export async function renderComposerView(
  overrides: Overrides = {},
  inputs: Readonly<Record<string, unknown>> = {},
) {
  provideComposerApplication();
  installResizeObserverStub();
  let show = (): void => undefined;
  const attachmentDraft = new NewSessionAttachmentDraft(
    () => show(),
    () => undefined,
  );
  const textarea = createNewSessionComposerTextarea();
  const { onInput: observeInput, ...rest } = overrides;
  let options: NewSessionComposerOptions = {
    agentId: "main",
    canSubmit: true,
    context: undefined,
    draftOwnerKey: "draft:one",
    isCatalogTarget: true,
    message: "",
    requiresModifier: false,
    submitting: false,
    onSubmit: () => undefined,
    ...rest,
    attachmentDraft,
    modelControl: new NewSessionModelControl(() => undefined),
    onChange: () => show(),
    onInput: (message, mentions) => {
      options = { ...options, message, ...(mentions ? { mentions } : {}) };
      if (mentions) {
        observeInput?.(message, mentions);
      } else {
        observeInput?.(message);
      }
      show();
    },
  };
  const page = await renderView(NewSessionComposerView, { options, textarea, ...inputs });
  show = () => {
    options = { ...options };
    page.fixture.componentRef.setInput("options", options);
  };
  const field = () => page.get<HTMLTextAreaElement>("textarea");
  return {
    ...page,
    attachmentDraft,
    textarea,
    field,
    box: () => page.get(".agent-chat__input"),
    start: () => page.get<HTMLButtonElement>(".new-session-page__start-submit"),
    async change(next: Overrides) {
      options = { ...options, ...next };
      show();
      await page.settle();
    },
    async type(value: string) {
      const element = field();
      element.value = value;
      element.setSelectionRange(value.length, value.length);
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      await page.settle();
    },
    async key(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, ...init });
      field().dispatchEvent(event);
      await page.settle();
      return event;
    },
    async drop(target: Element, type: string, files: File[] = [], types = ["Files"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", {
        value: { files, types, getData: () => "" },
      });
      target.dispatchEvent(event);
      await page.settle();
      return event;
    },
  };
}

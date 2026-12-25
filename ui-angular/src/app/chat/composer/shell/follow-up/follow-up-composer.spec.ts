import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { expect, it, vi } from "vitest";
import { renderView } from "../../../questions-approvals/testing/view-page";
import { prepareJsdomForComposer, provideComposerApplication } from "../testing/composer-page";
import { FollowUpComposer } from "./follow-up-composer";

prepareJsdomForComposer();
registerEnglishCatalog(registerChatComposerEnglish);

/** What `createCreationComposerView` gives while the session starts. */
async function mount(overrides: Partial<ChatComposerProps> = {}) {
  provideComposerApplication();
  const draft: { text: string; mentions: readonly HumanMention[] } = { text: "", mentions: [] };
  const onSend = vi.fn();
  let props: ChatComposerProps = {
    paneId: "new-session",
    sessionKey: "draft",
    currentSessionId: null,
    currentAgentId: "main",
    connected: true,
    canSend: true,
    disabledReason: null,
    sending: false,
    stream: null,
    messages: [],
    queue: [],
    draft: "",
    getDraft: () => draft.text,
    assistantName: "Molty",
    modelCatalog: [],
    modelSwitching: false,
    sessions: null,
    onAttachmentsChange: vi.fn(),
    onQueueRemove: vi.fn(),
    onSend: () => onSend(draft.text),
    onDraftChange(text: string, mentions?: readonly HumanMention[]) {
      draft.text = text;
      draft.mentions = mentions ?? draft.mentions;
      props = { ...props, draft: text };
      page?.fixture.componentRef.setInput("props", props);
    },
    ...overrides,
  };
  let page: Awaited<ReturnType<typeof renderView<FollowUpComposer>>> | undefined;
  page = await renderView(FollowUpComposer, { props });
  const shown = page;
  return {
    ...shown,
    draft,
    onSend,
    textarea: () => shown.get<HTMLTextAreaElement>("textarea"),
    patch: (next: Partial<ChatComposerProps>) =>
      shown.set({ props: (props = { ...props, ...next }) }),
  };
}

it("writes into the draft of its owner and sends it from there", async () => {
  const page = await mount();
  const field = page.textarea();
  field.focus();
  field.value = "And then the tests";
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  await page.settle();
  expect(page.draft.text).toBe("And then the tests");
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
  );
  expect(page.onSend).toHaveBeenCalledExactlyOnceWith("And then the tests");
  page.draft.text = "";
  await page.patch({ draft: "" });
  expect(page.textarea()).toBe(field);
  expect(field.value).toBe("");
});

it("leaves an unfinished word of an input method alone", async () => {
  const page = await mount();
  const field = page.textarea();
  field.focus();
  field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  field.value = "構";
  await page.patch({ draft: "", assistantName: "Other" });
  expect(field.value).toBe("構");
});

it("shows the messages that wait until the session is there", async () => {
  const onQueueRemove = vi.fn();
  const page = await mount({
    submitPending: true,
    submitDisabledReason: "Starting…",
    queue: [{ id: "next", text: "Run the tests", createdAt: 1, sendState: "waiting-idle" }],
    onQueueRemove,
  });
  const row = page.get(".chat-queue__item");
  expect(row.textContent).toContain("Run the tests");
  page.get(".chat-queue__remove").click();
  expect(onQueueRemove).toHaveBeenCalledExactlyOnceWith("next");
});

it("asks for the session before it dictates", async () => {
  const request = vi.fn(async (method: string) => {
    if (method === "talk.catalog") {
      return {
        realtime: { ready: true, providers: [] },
        transcription: { ready: true, providers: [] },
      };
    }
    throw new Error(`${method} is not ready`);
  });
  const prepareDictationSession = vi.fn(async () => undefined);
  // SAFETY: the dictation uses these members only.
  const gatewayClient = {
    request,
    connected: true,
    connectionGeneration: 1,
    addEventListener: () => () => undefined,
  } as unknown as GatewayBrowserClient;
  const page = await mount({
    gatewayClient,
    prepareDictationSession,
    onToggleRealtimeTalk: vi.fn(),
  });
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith("talk.catalog", { sessionKey: "draft" }),
  );
  await page.settle();
  await page.click(page.button(t("chat.composer.dictationCapability")));
  await vi.waitFor(() => expect(prepareDictationSession).toHaveBeenCalled());
});

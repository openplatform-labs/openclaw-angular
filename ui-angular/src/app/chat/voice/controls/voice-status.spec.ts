import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { i18n, t } from "@ui/i18n/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { RealtimeTalkConversationEntry } from "@ui/pages/chat/talk/conversation-state.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { renderPage } from "../../../shared/floating/testing/fixture";
import { ComposerDictationStatus } from "./dictation-status";
import { RealtimeTalkConversation } from "./realtime-talk-conversation";
import { ChatVoiceStatus } from "./talk-status";
import { dictationFixture } from "./testing/voice-fixture";

registerEnglishCatalog(registerChatComposerEnglish);
prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));

const copy = (key: string) => t(`chat.composer.${key}`);

describe("a Talk above the composer", () => {
  @Component({
    imports: [ChatVoiceStatus],
    template: `
      <app-chat-voice-status
        [status]="status()"
        [detail]="detail()"
        [dismissible]="true"
        [useSystemDefaultMicrophone]="retry()"
        (dismissError)="dismiss()"
      />
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly status = signal<RealtimeTalkStatus>("idle");
    readonly detail = signal<string | null>(null);
    readonly retry = signal<(() => Promise<void>) | undefined>(undefined);
    readonly dismiss = vi.fn();
  }

  it("says that it connects, and nothing while it listens", async () => {
    const view = await renderPage(Host);
    expect(view.root.querySelector("app-inline-alert")).toBeNull();
    view.host.status.set("connecting");
    await view.settle();
    const status = view.get("app-inline-alert");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toContain(t("chat.voice.connecting"));
    view.host.detail.set("Waiting for microphone access.");
    await view.settle();
    expect(status.textContent).toContain("Waiting for microphone access.");
    view.host.status.set("listening");
    await view.settle();
    expect(view.root.querySelector("app-inline-alert")).toBeNull();
  });

  it("shows the reason of a failure, and offers the system microphone after the chosen one failed", async () => {
    const view = await renderPage(Host);
    view.host.status.set("error");
    view.host.detail.set("The provider closed the connection.");
    await view.settle();
    const alert = () => view.get("app-inline-alert");
    expect(alert().getAttribute("role")).toBe("alert");
    expect(alert().textContent).toContain("The provider closed the connection.");
    expect(view.root.querySelector("cds-button")).toBeNull();

    const retry = vi.fn(async () => undefined);
    view.host.detail.set(copy("microphonePermissionBlocked"));
    view.host.retry.set(retry);
    await view.settle();
    // A microphone that cannot be used is a warning: the user can change that.
    expect(alert().getAttribute("role")).toBe("status");
    view.get("cds-button").click();
    expect(retry).toHaveBeenCalledOnce();
    view.get(`button[aria-label="${copy("dismissVoiceInputError")}"]`).click();
    expect(view.host.dismiss).toHaveBeenCalledOnce();
  });
});

describe("a dictation in the footer", () => {
  const fixture = dictationFixture();

  @Component({
    imports: [ComposerDictationStatus],
    template: `<app-composer-dictation-status [dictation]="dictation" />`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly dictation = fixture.dictation;
  }

  it("says at once that it starts, and what to do only when the microphone takes long", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    fixture.set({ active: true, connecting: true });
    const rendering = renderPage(Host);
    await vi.advanceTimersByTimeAsync(20);
    const view = await rendering;
    const status = view.get(".agent-chat__dictation-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent?.trim()).toBe(copy("dictationStarting"));
    expect(status.querySelector('[data-status="connecting"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(status.textContent?.trim()).toBe(copy("microphoneAccessPending"));
  });

  it("follows a dictation and a recording to their ends", async () => {
    fixture.set({ active: true, inputLevel: fixture.level });
    const view = await renderPage(Host);
    const status = () => view.root.querySelector<HTMLElement>(".agent-chat__dictation-status");
    expect(status()?.textContent?.trim()).toBe(copy("dictationListening"));
    fixture.level.set(0.4);
    expect(view.get("openclaw-microphone-activity").dataset["level"]).toBe("0.4");
    fixture.level.set(0);

    fixture.set({ active: true, finalizing: true });
    await view.settle();
    expect(status()?.textContent?.trim()).toBe(copy("dictationFinalizing"));
    expect(status()?.dataset["transcribing"]).toBe("");
    fixture.set({ transcribing: true });
    await view.settle();
    expect(status()?.textContent?.trim()).toBe(copy("dictationFinalizing"));

    fixture.set({ active: true, recordingAudio: true });
    await view.settle();
    expect(status()?.textContent?.trim()).toBe(copy("recordingAudio"));
    fixture.set({ active: true, recordingAudio: true, finalizing: true });
    await view.settle();
    expect(status()?.textContent?.trim()).toBe(copy("preparingAttachments"));
    fixture.set({});
    await view.settle();
    expect(status()).toBeNull();
  });
});

it("keeps the rows of what was said while they grow and change their order", async () => {
  const user: RealtimeTalkConversationEntry = {
    id: "user-a",
    role: "user",
    text: "Please check",
    isStreaming: true,
  };
  const assistant: RealtimeTalkConversationEntry = {
    id: "assistant-a",
    role: "assistant",
    text: "Checking",
    isStreaming: true,
  };
  @Component({
    imports: [RealtimeTalkConversation],
    template: `<app-realtime-talk-conversation
      [entries]="entries()"
      [userName]="userName()"
      assistantName="Scout"
    />`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly entries = signal([user, assistant]);
    readonly userName = signal<string | null>("  Mira  ");
  }
  const view = await renderPage(Host);
  const rows = () => [...view.root.querySelectorAll<HTMLElement>(".agent-chat__voice-turn")];
  const speakers = () =>
    rows().map((row) => row.querySelector(".agent-chat__voice-turn-speaker")?.textContent);
  const [first, second] = rows();
  expect(speakers()).toEqual(["Mira", "Scout"]);
  expect(view.get("[role=log]").getAttribute("aria-label")).toBe(copy("voiceTranscript"));

  view.host.entries.set([
    assistant,
    { ...user, text: "Please check <strong>the report</strong>", isStreaming: false },
  ]);
  await view.settle();
  expect(rows()).toEqual([second, first]);
  expect(first?.querySelector(".agent-chat__voice-turn-text")?.textContent).toBe(
    "Please check <strong>the report</strong>",
  );
  expect(first?.querySelector("[role=img]")).toBeNull();
  expect(second?.querySelector("[role=img]")?.getAttribute("aria-label")).toBe(
    copy("stillListening"),
  );
  expect(view.root.querySelector("strong")).toBeNull();
  view.host.userName.set(" ");
  await view.settle();
  expect(speakers()).toEqual(["Scout", t("chat.reactions.you")]);

  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  view.host.entries.set([]);
  await view.settle();
  expect(rows()).toHaveLength(2);
  visibility.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  await view.settle();
  expect(rows()).toHaveLength(0);
});

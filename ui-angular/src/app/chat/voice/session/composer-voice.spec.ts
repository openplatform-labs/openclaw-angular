import { ChangeDetectionStrategy, Component, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n, t } from "@ui/i18n/index.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { DirectDictationControl } from "@ui/pages/chat/composer-direct-dictation.ts";
import { MockDictationAudioContext } from "@ui/pages/chat/talk/input.test-support.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createComposerPage,
  stubStorage,
} from "../../../pages/chat/composer-state/testing/composer-page";
import { createComposerDictationState } from "../../../pages/chat/composer-state";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { renderPage } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  ComposerVideoPreview,
  ComposerVoiceAlerts,
  ComposerVoiceControls,
} from "../controls/composer-voice-controls";
import { DirectDictationControls } from "../controls/direct-dictation-controls";
import { microphoneFixture, streamFixture } from "../controls/testing/voice-fixture";
import { createComposerVoice, type ComposerVoice, type ComposerVoiceProps } from "./composer-voice";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const copy = (key: string) => t(`chat.composer.${key}`);

beforeEach(async () => {
  await i18n.setLocale("en");
  stubStorage();
  vi.stubGlobal("AudioContext", MockDictationAudioContext);
  // jsdom plays nothing. Dictation takes the sound from what is playing.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  const mediaDevices = Object.assign(new EventTarget(), {
    getUserMedia: vi.fn(async () => microphoneFixture()),
    enumerateDevices: async () => [
      { kind: "audioinput", deviceId: "usb", label: "USB microphone", groupId: "" },
    ],
  });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: mediaDevices });
  return () => {
    Reflect.deleteProperty(navigator, "mediaDevices");
    vi.restoreAllMocks();
  };
});

/** The composer of a pane whose gateway says what is set up. */
function setup(ready = { realtime: true, transcription: true }) {
  const page = createComposerPage({
    fields: {
      // SAFETY: dictation reads only the snapshot and its changes.
      realtimeTalk: {
        snapshot: { realtimeTalkActive: false },
        subscribe: () => () => undefined,
      } as unknown as ChatPageHost["realtimeTalk"],
    },
    respond: (method) =>
      method === "talk.catalog"
        ? { realtime: { ready: ready.realtime }, transcription: { ready: ready.transcription } }
        : method === "talk.config"
          ? { config: {} }
          : method === "talk.session.create"
            ? {
                sessionId: "dictation-1",
                transcriptionSessionId: "dictation-1",
                audio: { inputEncoding: "g711_ulaw", inputSampleRateHz: 8_000 },
              }
            : { ok: true },
  });
  vi.spyOn(page.client, "connected", "get").mockReturnValue(true);
  Object.defineProperty(page.client, "auth", {
    value: { role: "operator", scopes: ["operator.admin"] },
  });
  const onToggleRealtimeTalk = vi.fn();
  const props = signal<ComposerVoiceProps>({
    connected: true,
    sending: false,
    gatewayClient: page.client,
    onToggleRealtimeTalk,
  });
  const canAbort = signal(false);
  const dictation = runInInjectionContext(page.injector, () =>
    createComposerDictationState({
      state: page.state,
      composer: page.composer,
      nativeConversation: () => true,
      presented: () => true,
      dismissTalkError: () => undefined,
    }),
  );
  const voice = createComposerVoice({ props, dictation, canAbort });
  TestBed.tick();
  const set = (next: Partial<ComposerVoiceProps>) =>
    props.update((current) => ({ ...current, ...next }));
  const known = async () => {
    dictation.openMicrophones();
    await vi.waitFor(() => expect(dictation.microphone().realtimeStatus).not.toBe("checking"));
    await vi.waitFor(() => expect(dictation.microphone().loading).toBe(false));
    dictation.closeMicrophones();
  };
  return { ...page, canAbort, dictation, known, onToggleRealtimeTalk, set, voice };
}

describe("what can be started", () => {
  it("starts a Talk only when it is set up, connected and nothing else is going on", async () => {
    const { dictation, known, onToggleRealtimeTalk, set, voice } = setup();
    await known();
    expect(voice.canStartTalk()).toBe(true);
    for (const [blocked, free] of [
      [{ connected: false }, { connected: true }],
      [{ sending: true }, { sending: false }],
      [{ submitDisabledReason: "Read only" }, { submitDisabledReason: undefined }],
    ] satisfies [Partial<ComposerVoiceProps>, Partial<ComposerVoiceProps>][]) {
      set(blocked);
      expect(voice.canStartTalk()).toBe(false);
      set(free);
      expect(voice.canStartTalk()).toBe(true);
    }
    voice.toggleTalk();
    expect(onToggleRealtimeTalk).toHaveBeenCalledOnce();

    expect(dictation.start()).toBe(true);
    TestBed.tick();
    expect(voice.canStartTalk()).toBe(false);
    voice.toggleTalk();
    expect(onToggleRealtimeTalk).toHaveBeenCalledOnce();
    // A Talk that is on can always be ended.
    set({ realtimeTalkActive: true, submitDisabledReason: "Read only" });
    voice.toggleTalk();
    expect(onToggleRealtimeTalk).toHaveBeenCalledTimes(2);
    dictation.cancel();
  });

  it("does not start a Talk that is not set up, and links to its settings", async () => {
    const { canAbort, known, onToggleRealtimeTalk, set, voice } = setup({
      realtime: false,
      transcription: true,
    });
    const onOpenTalkSettings = vi.fn();
    set({ onOpenTalkSettings });
    await known();
    canAbort.set(true);
    expect(voice.canStartTalk()).toBe(false);
    voice.toggleTalk();
    expect(onToggleRealtimeTalk).not.toHaveBeenCalled();
    expect(voice.picker()).toMatchObject({
      realtimeStatus: "unavailable",
      dictationStatus: "ready",
      onStartTalk: undefined,
      onOpenTalkSettings,
    });
  });

  it("puts Talk into the menu while a run has the place of its button", async () => {
    const { canAbort, known, set, voice } = setup();
    await known();
    expect(voice.picker()?.onStartTalk).toBeUndefined();
    canAbort.set(true);
    expect(voice.picker()?.onStartTalk).toBeDefined();
    set({ realtimeTalkActive: true });
    expect(voice.picker()).toMatchObject({ voiceActive: true, onStartTalk: undefined });
  });

  it("offers nothing where nobody can talk or dictate", () => {
    const { set, voice } = setup();
    set({ onToggleRealtimeTalk: undefined, gatewayClient: null });
    expect(voice.dictation()).toBeUndefined();
    expect(voice.picker()).toBeUndefined();
    expect(voice.canStartTalk()).toBe(false);
  });
});

describe("the controls of a composer", () => {
  let voice: ComposerVoice;

  @Component({
    imports: [ComposerVideoPreview, ComposerVoiceAlerts, ComposerVoiceControls],
    template: `
      <app-composer-voice-alerts [voice]="voice" />
      <app-composer-video-preview [voice]="voice" />
      <app-composer-voice-controls [voice]="voice" [mobile]="mobile()" />
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly voice = voice;
    readonly mobile = signal(false);
  }

  async function render() {
    const owner = setup();
    await owner.known();
    ({ voice } = owner);
    const view = await renderPage(Host);
    const named = (name: string) =>
      view.root.querySelector<HTMLButtonElement>(`button[aria-label="${copy(name)}"]`);
    return { ...owner, ...view, named };
  }

  it("shows a Talk from connecting to its end", async () => {
    const view = await render();
    expect(view.named("dictationCapability")?.disabled).toBe(false);
    expect(view.named("microphoneInput")).not.toBeNull();
    expect(view.named("stopVoiceInput")).toBeNull();

    view.set({ realtimeTalkActive: true, realtimeTalkStatus: "connecting" });
    await view.settle();
    expect(view.named("dictationCapability")?.disabled).toBe(true);
    expect(view.root.querySelector(".agent-chat__voice-status")).toBeNull();
    expect(view.root.querySelector("app-inline-alert")?.textContent).toContain(
      t("chat.voice.connecting"),
    );
    view.set({
      realtimeTalkStatus: "listening",
      realtimeTalkVideoCapable: true,
      onToggleRealtimeCamera: vi.fn(),
    });
    await view.settle();
    expect(view.root.querySelector("app-inline-alert")).toBeNull();
    const status = view.get(".agent-chat__voice-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe(t("chat.voice.listening"));
    view.set({ realtimeTalkStatus: "thinking" });
    await view.settle();
    expect(status.textContent).toBe(t("chat.voice.asking"));
    expect(view.named("turnCameraOn")?.disabled).toBe(false);
    view.set({ realtimeTalkVideoStream: streamFixture() });
    await view.settle();
    expect(view.named("turnCameraOff")).not.toBeNull();
    expect(view.root.querySelector("video")).not.toBeNull();
    view.named("stopVoiceInput")?.click();
    expect(view.onToggleRealtimeTalk).toHaveBeenCalledOnce();
  });

  it("keeps the error of the camera apart from the one of the Talk", async () => {
    const view = await render();
    const onDismissRealtimeTalkError = vi.fn();
    const onDismissRealtimeTalkInputNotice = vi.fn();
    view.set({
      realtimeTalkActive: true,
      realtimeTalkStatus: "listening",
      realtimeTalkDetail: "The camera is in use.",
      realtimeTalkCameraError: true,
      realtimeTalkInputNotice: "Using the system microphone.",
      onDismissRealtimeTalkError,
      onDismissRealtimeTalkInputNotice,
    });
    await view.settle();
    const [camera, notice] = view.root.querySelectorAll("app-inline-alert");
    expect(camera?.getAttribute("role")).toBe("alert");
    expect(camera?.querySelector("button")).toBeNull();
    expect(notice?.getAttribute("role")).toBe("status");
    notice?.querySelector("button")?.click();
    expect(onDismissRealtimeTalkInputNotice).toHaveBeenCalledOnce();

    view.set({
      realtimeTalkStatus: "error",
      realtimeTalkDetail: "The provider is gone.",
      realtimeTalkCameraError: false,
      realtimeTalkInputNotice: null,
    });
    await view.settle();
    view.get("app-inline-alert").querySelector("button")?.click();
    expect(onDismissRealtimeTalkError).toHaveBeenCalledOnce();
    expect(view.root.querySelector(".agent-chat__voice-status")).toBeNull();
  });

  it("leaves the microphones to the plus menu on a phone", async () => {
    const view = await render();
    view.host.mobile.set(true);
    await view.settle();
    expect(view.named("microphoneInput")).toBeNull();
    expect(view.named("dictationCapability")).not.toBeNull();
  });
});

describe("dictation without a session", () => {
  it("prepares the control again for another draft, and sends the draft of the click", async () => {
    const { client } = setup();
    const onSubmit = vi.fn();
    const control = new DirectDictationControl({
      textarea: {
        captureSelection: vi.fn(),
        insertTranscript: () => null,
        previewTranscript: () => undefined,
      },
      getClient: () => client,
      isConnected: () => true,
      canCommit: () => true,
      onMessage: vi.fn(),
      onError: vi.fn(),
      onSubmit,
    });
    onTestFinished(() => control.dispose());
    const prepare = vi.spyOn(control, "prepare");

    @Component({
      imports: [DirectDictationControls],
      template: `<app-direct-dictation-controls
        [control]="control"
        [ownerKey]="draft()"
        [idleLabel]="'Dictate a task'"
        [revision]="revision()"
      />`,
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class Host {
      readonly control = control;
      readonly draft = signal("draft-1");
      readonly revision = signal(0);
    }
    const view = await renderPage(Host);
    const button = () => view.get(".chat-talk-control > button") as HTMLButtonElement;
    expect(button().getAttribute("aria-label")).toBe("Dictate a task");
    expect(button().disabled).toBe(false);
    expect(prepare).toHaveBeenLastCalledWith("draft-1", undefined);
    button().click();
    await vi.waitFor(async () => {
      await view.settle();
      expect(button().getAttribute("aria-label")).toBe(copy("dictationStopAndKeep"));
    });
    expect(view.root.querySelector(".chat-send-btn--dictation-commit")).not.toBeNull();

    view.host.draft.set("draft-2");
    await view.settle();
    expect(prepare).toHaveBeenLastCalledWith("draft-2", undefined);
    expect(control.active).toBe(false);
    expect(button().getAttribute("aria-label")).toBe("Dictate a task");
    const calls = prepare.mock.calls.length;
    view.host.revision.set(1);
    await view.settle();
    expect(prepare.mock.calls.length).toBeGreaterThan(calls);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

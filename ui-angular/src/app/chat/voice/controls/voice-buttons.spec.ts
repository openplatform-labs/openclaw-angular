import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { i18n, t } from "@ui/i18n/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { RecordingSupport } from "../session/voice-recording";
import { ComposerVoiceButton, DictationSendButton } from "./dictation-buttons";
import { TalkCameraButton, TalkStartButton, TalkStopButton } from "./talk-buttons";
import { TalkVideoPreview } from "./talk-video-preview";
import { dictationFixture, streamFixture } from "./testing/voice-fixture";

registerEnglishCatalog(registerChatComposerEnglish);
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));

const copy = (key: string) => t(`chat.composer.${key}`);

describe("the microphone button", () => {
  const fixture = dictationFixture();

  @Component({
    imports: [ComposerVoiceButton, DictationSendButton],
    template: `
      <app-composer-voice-button
        [connected]="connected()"
        [disabled]="disabled()"
        [dictation]="dictation"
        [idleLabel]="idleLabel()"
        [recordingControls]="controls()"
        [recording]="recording()"
        (dictationStart)="started()"
      />
      <app-dictation-send-button [dictation]="dictation" [send]="send()" />
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly connected = signal(true);
    readonly disabled = signal(false);
    readonly idleLabel = signal<string | undefined>(undefined);
    readonly controls = signal<ChatAttachmentControlsProps | undefined>(undefined);
    readonly recording = signal<RecordingSupport | undefined>(undefined);
    readonly send = signal<(event: Event) => void>(vi.fn());
    readonly dictation = fixture.dictation;
    readonly started = vi.fn();
  }

  beforeEach(() => {
    fixture.set({});
    vi.clearAllMocks();
  });

  async function render() {
    const page = await renderPage(Host);
    const mic = () => page.get(".chat-talk-control > button") as HTMLButtonElement;
    const send = () =>
      page.root.querySelector<HTMLButtonElement>(".chat-send-btn--dictation-commit");
    return { ...page, mic, sendButton: send, name: () => mic().getAttribute("aria-label") };
  }

  it("starts a dictation, stays the same button, and keeps what was said with the next tap", async () => {
    const view = await render();
    const button = view.mic();
    expect(view.name()).toBe(copy("dictationCapability"));
    button.click();
    expect(view.host.started).toHaveBeenCalledOnce();
    expect(view.host.started.mock.invocationCallOrder[0]).toBeLessThan(
      fixture.dictation.start.mock.invocationCallOrder[0] ?? 0,
    );
    expect(fixture.dictation.start).toHaveBeenCalledExactlyOnceWith(undefined);

    fixture.set({ active: true, connecting: true, locksComposer: true });
    await view.settle();
    expect(view.mic()).toBe(button);
    expect(view.name()).toBe(copy("dictationStopAndKeep"));
    expect(view.get(".chat-talk-control").classList).toContain("chat-talk-control--holding");
    view.host.connected.set(false);
    await view.settle();
    expect(button.disabled).toBe(false);
    button.click();
    expect(fixture.dictation.finish).toHaveBeenCalledOnce();

    fixture.set({ active: true, finalizing: true });
    await view.settle();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    button.click();
    expect(fixture.dictation.finish).toHaveBeenCalledOnce();
    expect(fixture.dictation.start).toHaveBeenCalledOnce();
  });

  it("cannot start offline, while it is disabled or while a camera is on", async () => {
    const view = await render();
    view.host.connected.set(false);
    await view.settle();
    expect(view.mic().disabled).toBe(true);
    view.host.connected.set(true);
    view.host.disabled.set(true);
    await view.settle();
    expect(view.mic().disabled).toBe(true);
    view.host.disabled.set(false);
    await view.settle();
    expect(view.mic().disabled).toBe(false);
  });

  it("records sound where the model hears it, and follows the configuration", async () => {
    let notify = () => {};
    const current = { audioRecordingsEnabled: true, uploadsEnabled: true };
    const stop = vi.fn();
    const uploadConfig = {
      current,
      subscribe(listener: () => void) {
        notify = listener;
        return stop;
      },
    };
    // SAFETY: the button reads the configuration and three flags of the controls.
    const controls = { uploadConfig } as unknown as ChatAttachmentControlsProps;
    const view = await render();
    view.host.idleLabel.set("Dictate a task");
    await view.settle();
    expect(view.name()).toBe("Dictate a task");
    view.host.controls.set(controls);
    view.host.recording.set({ supported: true, revision: "r1" });
    await view.settle();
    expect(view.name()).toBe(copy("recordAudio"));
    view.mic().click();
    expect(fixture.dictation.start).toHaveBeenCalledExactlyOnceWith({ controls, revision: "r1" });

    fixture.set({ active: true, recordingAudio: true });
    await view.settle();
    expect(view.name()).toBe(copy("stopRecording"));
    fixture.set({});
    current.uploadsEnabled = false;
    notify();
    await view.settle();
    expect(view.name()).toBe("Dictate a task");

    current.uploadsEnabled = true;
    notify();
    view.host.controls.set({ ...controls, cameraActive: false });
    await view.settle();
    expect(view.mic().disabled).toBe(true);
    view.host.controls.set({ ...controls, imagesOnly: true });
    await view.settle();
    expect(view.name()).toBe("Dictate a task");
    expect(view.mic().disabled).toBe(false);
    view.fixture.destroy();
    expect(stop).toHaveBeenCalled();
  });

  it("sends the draft of the click only after the dictation is complete", async () => {
    const view = await render();
    expect(view.sendButton()).toBeNull();
    fixture.set({ active: true });
    await view.settle();
    const first = vi.fn();
    view.host.send.set(first);
    await view.settle();
    const finished = Promise.withResolvers<boolean>();
    fixture.dictation.finishForSend.mockReturnValueOnce(finished.promise);
    view.sendButton()?.click();
    const second = vi.fn();
    view.host.send.set(second);
    await view.settle();
    expect(first).not.toHaveBeenCalled();
    finished.resolve(true);
    await vi.waitFor(() => expect(first).toHaveBeenCalledOnce());
    expect(second).not.toHaveBeenCalled();

    fixture.dictation.finishForSend.mockResolvedValueOnce(false);
    view.sendButton()?.click();
    await view.settle();
    expect(second).not.toHaveBeenCalled();
  });

  it("does not send a recording that is not one yet", async () => {
    const view = await render();
    fixture.set({ active: true, recordingAudio: true, connecting: true });
    await view.settle();
    expect(view.sendButton()?.disabled).toBe(true);
    fixture.set({ active: true, finalizing: true });
    await view.settle();
    expect(view.sendButton()?.disabled).toBe(false);
    view.sendButton()?.click();
    expect(fixture.dictation.finishForSend).not.toHaveBeenCalled();
  });
});

it("starts and stops a Talk, and shows no meter after it failed", async () => {
  @Component({
    imports: [TalkCameraButton, TalkStartButton, TalkStopButton],
    template: `
      <app-talk-start-button (start)="start()" />
      <app-talk-stop-button [status]="status()" (stop)="stop()" />
      <app-talk-camera-button [enabled]="camera()" [disabled]="busy()" (toggle)="toggle()" />
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly status = signal<RealtimeTalkStatus>("listening");
    readonly camera = signal(false);
    readonly busy = signal(false);
    readonly start = vi.fn();
    readonly stop = vi.fn();
    readonly toggle = vi.fn();
  }
  const view = await renderPage(Host);
  const named = (name: string) =>
    view.get(`button[aria-label="${copy(name)}"]`) as HTMLButtonElement;
  named("realtimeTalkCapability").click();
  expect(view.host.start).toHaveBeenCalledOnce();
  expect(named("realtimeTalkCapability").getAttribute("aria-pressed")).toBe("false");

  const stop = named("stopVoiceInput");
  expect(stop.getAttribute("aria-pressed")).toBe("true");
  expect(stop.querySelector("openclaw-microphone-activity")).not.toBeNull();
  view.host.status.set("error");
  await view.settle();
  expect(stop.querySelector("openclaw-microphone-activity")).toBeNull();
  expect(stop.classList).toContain("chat-send-btn--voice-error");
  stop.click();
  expect(view.host.stop).toHaveBeenCalledOnce();

  named("turnCameraOn").click();
  expect(view.host.toggle).toHaveBeenCalledOnce();
  view.host.camera.set(true);
  view.host.busy.set(true);
  await view.settle();
  expect(named("turnCameraOff").getAttribute("aria-pressed")).toBe("true");
  expect(named("turnCameraOff").disabled).toBe(true);
});

it("mirrors the camera unless it looks away, and switches between two cameras", async () => {
  @Component({
    imports: [TalkVideoPreview],
    template: `
      <app-talk-video-preview
        [stream]="stream()"
        [canSwitch]="several()"
        [pending]="pending()"
        (switchCamera)="next()"
      />
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Host {
    readonly stream = signal(streamFixture("user"));
    readonly several = signal(false);
    readonly pending = signal(false);
    readonly next = vi.fn();
  }
  const view = await renderPage(Host);
  const video = view.get("video") as HTMLVideoElement;
  expect(video.muted).toBe(true);
  expect(video.srcObject).toBe(view.host.stream());
  expect(video.getAttribute("aria-label")).toBe(copy("cameraPreview"));
  expect(video.classList).toContain("agent-chat__video-preview-mirrored");
  expect(view.root.querySelector("button")).toBeNull();

  view.host.stream.set(streamFixture("environment"));
  view.host.several.set(true);
  await view.settle();
  expect(view.get("video")).toBe(video);
  expect(video.classList).not.toContain("agent-chat__video-preview-mirrored");
  const button = view.get(`button[aria-label="${copy("switchCamera")}"]`) as HTMLButtonElement;
  button.click();
  expect(view.host.next).toHaveBeenCalledOnce();
  view.host.pending.set(true);
  await view.settle();
  expect(button.disabled).toBe(true);
});

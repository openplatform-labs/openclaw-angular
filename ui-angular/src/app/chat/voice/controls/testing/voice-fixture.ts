import { signal, type WritableSignal } from "@angular/core";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { RealtimeTalkLevelSignal } from "@ui/pages/chat/talk/level.ts";
import { vi } from "vitest";
import type { VoiceDictation, VoiceDictationSnapshot } from "../../session/voice-dictation";

const IDLE: VoiceDictationSnapshot = {
  active: false,
  connecting: false,
  finalizing: false,
  transcribing: false,
  recordingAudio: false,
  locksComposer: false,
  inputLevel: undefined,
};

/** A dictation whose state the test sets. */
export function dictationFixture(initial: Partial<VoiceDictationSnapshot> = {}) {
  const snapshot: WritableSignal<VoiceDictationSnapshot> = signal({ ...IDLE, ...initial });
  const start = vi.fn<VoiceDictation["start"]>(() => true);
  const finish = vi.fn<VoiceDictation["finish"]>(async () => true);
  const finishForSend = vi.fn<VoiceDictation["finishForSend"]>(async () => true);
  return {
    dictation: { snapshot, start, finish, finishForSend } satisfies VoiceDictation,
    level: new RealtimeTalkLevelSignal(),
    set: (state: Partial<VoiceDictationSnapshot>) => snapshot.set({ ...IDLE, ...state }),
  };
}

export function pickerFixture(overrides: Partial<MicrophonePickerProps> = {}) {
  return {
    devices: [],
    loading: false,
    open: false,
    selectedDeviceId: "",
    voiceActive: false,
    issue: null,
    realtimeStatus: "ready",
    dictationStatus: "ready",
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onSelect: vi.fn(),
    ...overrides,
  } satisfies MicrophonePickerProps;
}

/** jsdom has no media streams. `facingMode` is what the camera says about itself. */
export function streamFixture(facingMode?: string): MediaStream {
  const track = { getSettings: () => ({ facingMode }) };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
    // SAFETY: the preview reads only the settings of the first video track.
  } as unknown as MediaStream;
}

/** The microphone of the test, which stays open until it is stopped. */
export function microphoneFixture(): MediaStream {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  return {
    getAudioTracks: () => [track],
    getTracks: () => [track],
    // SAFETY: capture reads only the tracks.
  } as unknown as MediaStream;
}

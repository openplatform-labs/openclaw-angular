import { computed, type Signal } from "@angular/core";
import type { ComposerDictationOwner } from "@ui/pages/chat/composer-dictation.ts";
import type { ComposerDictationSnapshot } from "../../../pages/chat/composer-state";

export type VoiceRecording = NonNullable<Parameters<ComposerDictationOwner["startDirect"]>[0]>;

export type VoiceDictationSnapshot = Pick<
  ComposerDictationSnapshot,
  | "active"
  | "connecting"
  | "finalizing"
  | "transcribing"
  | "recordingAudio"
  | "locksComposer"
  | "inputLevel"
>;

/** What the voice controls show and call. `ComposerDictationState` of a chat pane is one. */
export interface VoiceDictation {
  readonly snapshot: Signal<VoiceDictationSnapshot>;
  /** Writes down what is said, or with `recording` keeps the sound as an attachment. */
  start(recording?: VoiceRecording): boolean;
  /** Keeps what was said. False when nothing was added to the draft. */
  finish(): Promise<boolean>;
  /** Like `finish`. True when the draft is complete and still the same one to send. */
  finishForSend(): Promise<boolean>;
}

/** Reads an owner that changes in place. `changed` is a signal of its publications. */
export function dictationOf(
  owner: () => ComposerDictationOwner | undefined,
  changed: Signal<unknown>,
): VoiceDictation {
  return {
    snapshot: computed(() => {
      changed();
      const current = owner();
      return {
        active: current?.active === true,
        connecting: current?.connecting === true,
        finalizing: current?.finalizing === true,
        transcribing: current?.transcribing === true,
        recordingAudio: current?.recordingAudio === true,
        locksComposer: current?.locksComposer === true,
        inputLevel: current?.inputLevel,
      };
    }),
    start: (recording) => owner()?.startDirect(recording) ?? false,
    finish: async () => (await owner()?.finishActive()) ?? false,
    finishForSend: async () => (await owner()?.finishForSend()) ?? false,
  };
}

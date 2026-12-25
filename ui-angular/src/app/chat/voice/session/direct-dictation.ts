import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { DirectDictationControl } from "@ui/pages/chat/composer-direct-dictation.ts";
import { dictationOf, type VoiceDictation } from "./voice-dictation";

export type DirectDictationOwner = Pick<
  DirectDictationControl,
  "dictation" | "prepare" | "subscribe"
>;
export type DirectDictationVoice = ReturnType<DirectDictationControl["prepare"]>;

/**
 * Dictation into a text field without a session, as on the page for a new one. The owner of the
 * page keeps the control. This prepares it again whenever it, the draft or the page changes. Port of
 * the state in ui/src/pages/chat/components/direct-dictation-view.tsx.
 */
export function createDirectDictation(options: {
  control: Signal<DirectDictationOwner>;
  /** Names the draft. Another one ends the dictation. */
  ownerKey: Signal<string>;
  inputDeviceId: Signal<string | undefined>;
  /** Changes when the page does, for what the control reads by itself. */
  revision: Signal<unknown>;
}): {
  readonly voice: Signal<DirectDictationVoice | undefined>;
  readonly dictation: VoiceDictation;
} {
  const voice = signal<DirectDictationVoice | undefined>(undefined);
  const changes = signal(0);
  effect((onCleanup) => {
    onCleanup(options.control().subscribe(() => changes.update((count) => count + 1)));
  });
  effect(() => {
    const control = options.control();
    const ownerKey = options.ownerKey();
    const deviceId = options.inputDeviceId();
    options.revision();
    changes();
    untracked(() => voice.set(control.prepare(ownerKey, deviceId)));
  });
  return {
    voice: voice.asReadonly(),
    dictation: dictationOf(
      () => untracked(options.control).dictation,
      computed(() => ({ voice: voice(), changes: changes() })),
    ),
  };
}

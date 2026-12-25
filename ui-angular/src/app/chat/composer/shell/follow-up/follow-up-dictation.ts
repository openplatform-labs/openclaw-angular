import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { patchSettings } from "@ui/app/settings.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { ComposerDictationOwner } from "@ui/pages/chat/composer-dictation.ts";
import { ComposerMicrophoneOwner } from "@ui/pages/chat/composer-microphone-picker.ts";
import { navigateToSpeechSettings } from "@ui/pages/chat/voice-api-key-navigation.ts";
import { navigateToModelProvider } from "@ui/pages/model-providers/navigation.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { storeSignal } from "../../../../core/state/store-signal";
import type {
  ComposerDictationState,
  ComposerTextSelection,
} from "../../../../pages/chat/composer-state";
import type { PropsComposerDraft } from "./props-composer-draft";

registerEnglishCatalog(registerChatComposerEnglish);

type DictationOptions = Parameters<ComposerDictationOwner["update"]>[0];

/**
 * Dictation of a follow-up while its session starts. The first dictation waits until the session is
 * there, for which `prepareDictationSession` asks. `createComposerDictationState` does the same for
 * a pane, with the recovery that only a stored session has.
 *
 * Port of createComposerDictationOptions in
 * ui/src/pages/chat/components/chat-composer-dictation-options.ts, which belongs to Solid.
 */
export function createFollowUpDictation(
  props: Signal<ChatComposerProps>,
  composer: PropsComposerDraft,
): ComposerDictationState {
  const context = inject(APPLICATION_CONTEXT);
  const { element } = composer;
  const error = signal<string | null>(null);
  const microphones = new ComposerMicrophoneOwner();
  let selection: ComposerTextSelection | null = null;

  const readOptions = (): DictationOptions => {
    const chat = props();
    return {
      client: chat.gatewayClient ?? null,
      sessionKey: chat.sessionKey,
      ...(chat.prepareDictationSession ? { prepareSession: chat.prepareDictationSession } : {}),
      draftKey: chat.sessionKey,
      connected: chat.connected,
      enabled: true,
      readDictationReady: microphones.readDictationReady,
      realtimeTalkActive: false,
      canRestore: () => !untracked(element.composing),
      async onCommit(transcript, late, preservePreview) {
        const draft = untracked(composer.draft);
        const live = element.selection(draft);
        const placed = dictation.placeTranscript(
          transcript,
          selection,
          preservePreview ? { ...live, value: selection?.value ?? draft } : live,
          late,
          preservePreview,
        );
        if (!placed) {
          return false;
        }
        const { value, caret, captured } = placed;
        element.write(value);
        composer.setDraft(value);
        selection = captured;
        queueMicrotask(() => {
          element.focus();
          element.select(caret, caret);
        });
        return true;
      },
      onError(message, failure) {
        if (failure.kind !== "start" && failure.kind !== "interrupted") {
          error.set(message);
          return;
        }
        const recovery =
          failure.kind === "interrupted" && failure.preservesText
            ? t("chat.composer.dictationInterruptedRecovery")
            : t("chat.composer.dictationStartRecovery");
        error.set(`${message} ${recovery}`);
      },
      onOpenDictationSettings: microphones.canConfigure
        ? () => context.navigate("talk")
        : undefined,
    };
  };

  const dictation = new ComposerDictationOwner(untracked(readOptions));
  const dictationChanged = storeSignal(dictation, () => undefined);
  const microphonesChanged = storeSignal(microphones, () => undefined);

  effect(() => {
    microphonesChanged();
    const options = readOptions();
    untracked(() => {
      microphones.syncCatalog(options.client, options.connected, options.sessionKey);
      dictation.update(options);
    });
  });
  composer.presentText(() => {
    dictationChanged();
    const draft = composer.draft();
    return dictation.active
      ? (dictation.placeTranscript(dictation.transcript, selection, {
          start: draft.length,
          end: draft.length,
          value: draft,
        })?.value ?? null)
      : null;
  });
  inject(DestroyRef).onDestroy(() => {
    dictation.dispose();
    microphones.dispose();
  });

  return {
    snapshot: computed(() => {
      dictationChanged();
      return {
        active: dictation.active,
        connecting: dictation.connecting,
        finalizing: dictation.finalizing,
        transcribing: dictation.transcribing,
        recordingAudio: dictation.recordingAudio,
        locksComposer: dictation.locksComposer,
        transcript: dictation.transcript,
        inputLevel: dictation.inputLevel,
        error: error(),
        recoveredInsertOffered: dictation.recoveredInsertOffered,
        canInsertRecovered: dictation.canInsertRecovered,
      };
    }),
    microphone: computed(() => {
      microphonesChanged();
      return {
        devices: microphones.devices,
        loading: microphones.loading,
        open: microphones.open,
        issue: microphones.issue,
        realtimeStatus: microphones.realtimeStatus,
        dictationStatus: microphones.dictationStatus,
        splitTalkMissing: microphones.splitTalkMissing,
        apiKeyProviders: microphones.apiKeyProviders,
        canConfigure: microphones.canConfigure,
        selectedDeviceId: props().realtimeTalkInputDeviceId?.trim() ?? "",
      };
    }),
    start(recording) {
      error.set(null);
      selection = element.selection(untracked(composer.draft));
      return dictation.startDirect(recording);
    },
    finish: () => dictation.finishActive(),
    finishForSend: () => dictation.finishForSend(),
    cancel: () => dictation.cancel(),
    dismissError: () => error.set(null),
    insertRecovered: () => dictation.insertRecovered(),
    dismissRecovered: () => dictation.dismissRecovered(),
    openMicrophones: (requestPermission) => microphones.handleOpen(requestPermission),
    closeMicrophones: () => microphones.handleClose(),
    selectMicrophone(deviceId) {
      patchSettings({ realtimeTalkInputDeviceId: deviceId.trim() || undefined });
      microphones.handleClose();
    },
    configureApiKey(modelProvider) {
      if (!microphones.canConfigure) {
        return;
      }
      if (modelProvider) {
        navigateToModelProvider(context, untracked(props).currentAgentId || null, modelProvider);
      } else {
        navigateToSpeechSettings(context);
      }
    },
  };
}

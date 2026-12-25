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
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveStoredUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-agent-id.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { ComposerDictationRecoveryTarget } from "@ui/pages/chat/composer-dictation-recovery.ts";
import {
  ComposerDictationOwner,
  type ComposerDictationFailure,
} from "@ui/pages/chat/composer-dictation.ts";
import {
  ComposerMicrophoneOwner,
  type MicrophonePickerProps,
} from "@ui/pages/chat/composer-microphone-picker.ts";
import { isIncognitoComposerScope } from "@ui/pages/chat/composer-persistence-state.ts";
import { navigateToSpeechSettings } from "@ui/pages/chat/voice-api-key-navigation.ts";
import { navigateToModelProvider } from "@ui/pages/model-providers/navigation.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import type { ChatComposerState } from "./chat-composer-state";
import type { ComposerTextSelection } from "./composer-element";

registerEnglishCatalog(registerChatComposerEnglish);

type DictationOptions = Parameters<ComposerDictationOwner["update"]>[0];
type CommitTranscript = DictationOptions["onCommit"];
type Placement = NonNullable<ReturnType<ComposerDictationOwner["placeTranscript"]>>;
export type ComposerRecording = NonNullable<Parameters<ComposerDictationOwner["startDirect"]>[0]>;

export type ComposerDictationSnapshot = {
  /** Waiting for the microphone, listening or finishing. */
  active: boolean;
  connecting: boolean;
  finalizing: boolean;
  /** Text of an earlier dictation is still on its way. */
  transcribing: boolean;
  /** Recording an audio attachment instead of text. */
  recordingAudio: boolean;
  /** The textarea must be read-only and nothing can be sent. */
  locksComposer: boolean;
  transcript: string;
  /** Changes by itself; subscribe to it for a meter. */
  inputLevel: ComposerDictationOwner["inputLevel"];
  error: string | null;
  /** Text of an interrupted dictation can be put into the draft. */
  recoveredInsertOffered: boolean;
  canInsertRecovered: boolean;
};

export type ComposerMicrophoneSnapshot = Pick<
  MicrophonePickerProps,
  | "devices"
  | "loading"
  | "open"
  | "issue"
  | "realtimeStatus"
  | "dictationStatus"
  | "splitTalkMissing"
  | "apiKeyProviders"
> & {
  /** May read and change the voice settings. */
  canConfigure: boolean;
  /** Empty for the system default. */
  selectedDeviceId: string;
};

export interface ComposerDictationState {
  readonly snapshot: Signal<ComposerDictationSnapshot>;
  readonly microphone: Signal<ComposerMicrophoneSnapshot>;
  /** Inserts at the caret. With `recording`, records an audio attachment. False if it cannot. */
  start(recording?: ComposerRecording): boolean;
  /** Keeps what was said. False when nothing was added to the draft. */
  finish(): Promise<boolean>;
  /** Like finish. True means that the draft is complete and still the same one to send. */
  finishForSend(): Promise<boolean>;
  /** Discards what was said. The Escape key does the same while dictating. */
  cancel(): void;
  dismissError(): void;
  insertRecovered(): void;
  dismissRecovered(): void;

  /** Lists the microphones, which can ask the user for permission. */
  openMicrophones(requestPermission?: boolean): void;
  closeMicrophones(): void;
  selectMicrophone(deviceId: string): void;
  /** Goes to the settings of that provider, or of speech without one. */
  configureApiKey(modelProvider: string | undefined): void;
}

export interface ComposerDictationStateInput {
  state: ChatPageHost;
  composer: ChatComposerState;
  /** False for catalog sessions and for viewers who can only suggest. */
  nativeConversation: () => boolean;
  /** The pane is active and on screen. Recovered text goes only there. */
  presented: () => boolean;
  /**
   * Clears the error of the last voice conversation when dictation takes the microphone. Pass
   * dismissRealtimeTalkError of chat-realtime.ts, which loads the voice transports.
   */
  dismissTalkError: () => void;
}

/**
 * Dictation and microphones of one page state's composer. Create it in an injection context,
 * after createChatComposerState and with its lifetime.
 */
export function createComposerDictationState(
  input: ComposerDictationStateInput,
): ComposerDictationState {
  const { state, composer } = input;
  const { element } = composer;
  const context = inject(APPLICATION_CONTEXT);
  const gateway = inject(GatewayService);
  const destroyRef = inject(DestroyRef);
  const error = signal<string | null>(null);
  const microphones = new ComposerMicrophoneOwner();
  let selection: ComposerTextSelection | null = null;

  const readDraftKey = () => `${resolveChatAgentId(state)}\0${state.sessionKey}`;
  let draftKey = untracked(readDraftKey);

  const commitTranscript: CommitTranscript = async (
    transcript,
    late,
    preservePreview,
    recording,
  ) => {
    const place = (): Placement | undefined => {
      const text = (preservePreview && selection?.value) || state.chatMessage;
      const live = element.selection(text);
      return dictation.placeTranscript(
        transcript,
        selection,
        preservePreview ? { ...live, value: text } : live,
        late,
        preservePreview,
      );
    };
    let placed: Placement | undefined;
    if (recording) {
      const target = untracked(readRecovery);
      const result = await target?.commit(
        recording.id,
        () => (placed = place())?.value,
        recording.canSave,
      );
      if (result !== "saved") {
        return false;
      }
    } else {
      placed = place();
    }
    if (!placed) {
      return false;
    }
    const { value, caret, captured } = placed;
    element.write(value);
    if (recording) {
      composer.noteEdit();
    } else {
      composer.setDraft(value);
    }
    selection = captured;
    queueMicrotask(() => {
      element.focus();
      element.select(caret, caret);
    });
    return true;
  };

  const reportFailure = (message: string, failure: ComposerDictationFailure) => {
    if (failure.kind !== "start" && failure.kind !== "interrupted") {
      error.set(message);
      return;
    }
    const recovery =
      failure.kind === "interrupted" && failure.preservesText
        ? t("chat.composer.dictationInterruptedRecovery")
        : t("chat.composer.dictationStartRecovery");
    error.set(`${message} ${recovery}`);
  };

  /** Where text of an interrupted dictation is kept, for saved drafts of this session only. */
  const readRecovery = (): ComposerDictationRecoveryTarget | undefined => {
    const { client, sessionKey } = state;
    const session = selectedChatSessionRow(state);
    const sessionId = state.currentSessionId || session?.sessionId;
    const scope = resolveStoredUiConversationIdentity(state, sessionKey);
    const eligible = () =>
      input.presented() &&
      state.sessionKey === sessionKey &&
      (state.currentSessionId || selectedChatSessionRow(state)?.sessionId) === sessionId &&
      !isIncognitoComposerScope(state, scope);
    return input.nativeConversation() &&
      sessionId &&
      !session?.incognito &&
      !state.selectedChatSessionArchived &&
      client?.auth?.recoveryScope &&
      client.recoveryScopeReady &&
      isGatewayMethodAdvertised(gateway.snapshot(), "talk.dictation.recovery") === true &&
      eligible()
      ? composer.controller.persistence.dictationRecovery(sessionId, eligible)
      : undefined;
  };

  const readOptions = (): DictationOptions => ({
    client: state.client,
    sessionKey: state.sessionKey,
    draftKey: readDraftKey(),
    connected: state.connected,
    enabled: true,
    readDictationReady: microphones.readDictationReady,
    realtimeTalkActive: talkChanged().realtimeTalkActive,
    recovery: readRecovery(),
    canRestore: () => !untracked(element.composing),
    onRecovered: () => {
      const interrupted = t("chat.composer.dictationDisconnected");
      error.update((current) => (current === interrupted ? null : current));
    },
    onCommit: commitTranscript,
    onError: reportFailure,
    onOpenDictationSettings: microphones.canConfigure ? () => context.navigate("talk") : undefined,
  });

  const talkChanged = storeSignal(state.realtimeTalk, () => state.realtimeTalk.snapshot);
  const dictation = new ComposerDictationOwner(untracked(readOptions));
  const dictationChanged = storeSignal(dictation, () => undefined);
  const microphonesChanged = storeSignal(microphones, () => undefined);
  /** syncCatalog() changes these without telling its subscribers when there is no catalog to read. */
  const readCatalogState = () => ({
    canConfigure: microphones.canConfigure,
    realtimeStatus: microphones.realtimeStatus,
    dictationStatus: microphones.dictationStatus,
  });
  const catalogState = signal(readCatalogState(), {
    equal: (previous, next) =>
      previous.canConfigure === next.canConfigure &&
      previous.realtimeStatus === next.realtimeStatus &&
      previous.dictationStatus === next.dictationStatus,
  });

  effect(() => {
    // The recovery target exists only once the stored draft was looked up.
    composer.restored();
    gateway.snapshot();
    microphonesChanged();
    // Recovered text waits for the end of a dictation or a composition.
    dictationChanged();
    element.composing();
    const options = readOptions();
    untracked(() => {
      if (options.draftKey !== draftKey) {
        draftKey = options.draftKey ?? "";
        selection = null;
      }
      microphones.syncCatalog(options.client, options.connected, options.sessionKey);
      catalogState.set(readCatalogState());
      dictation.update(options);
    });
  });

  const releaseLock = dictation.subscribe(() => {
    if (dictation.locksComposer) {
      composer.noteEdit();
      input.dismissTalkError();
    }
  });
  const releasePreview = composer.presentText(() => {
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
  destroyRef.onDestroy(() => {
    releasePreview();
    releaseLock();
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
      catalogState();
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
        selectedDeviceId: state.settings.realtimeTalkInputDeviceId?.trim() ?? "",
      };
    }),

    start(recording) {
      error.set(null);
      selection = element.selection(state.chatMessage);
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
        navigateToModelProvider(context, resolveChatAgentId(state) || null, modelProvider);
      } else {
        navigateToSpeechSettings(context);
      }
    },
  };
}

import { computed, untracked, type Signal } from "@angular/core";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { ComposerDictationState } from "../../../pages/chat/composer-state";

/** What voice reads of the view model of a pane. `PaneChatProps` has all of it. */
export type ComposerVoiceProps = Pick<
  ChatComposerProps,
  | "connected"
  | "sending"
  | "submitDisabledReason"
  | "gatewayClient"
  | "realtimeTalkActive"
  | "realtimeTalkStatus"
  | "realtimeTalkDetail"
  | "realtimeTalkInputNotice"
  | "realtimeTalkInputLevel"
  | "realtimeTalkVideoStream"
  | "realtimeTalkCameraDevices"
  | "realtimeTalkVideoCapable"
  | "realtimeTalkVideoPending"
  | "realtimeTalkCameraError"
  | "realtimeTalkInputDeviceId"
  | "onToggleRealtimeTalk"
  | "onToggleRealtimeCamera"
  | "onSwitchRealtimeCamera"
  | "onDismissRealtimeTalkError"
  | "onDismissRealtimeTalkInputNotice"
  | "onUseSystemDefaultMicrophone"
  | "onOpenTalkSettings"
  | "onOpenDictationSettings"
>;

/** Voice in the composer of a pane: what is on, what can start, and the microphone menu. */
export interface ComposerVoice {
  readonly props: Signal<ComposerVoiceProps>;
  /** Undefined where nobody can dictate, for example in a session of another application. */
  readonly dictation: Signal<ComposerDictationState | undefined>;
  /** Undefined where nobody can talk. */
  readonly picker: Signal<MicrophonePickerProps | undefined>;
  /** Voice is set up, and nothing is being sent or dictated. */
  readonly canStartTalk: Signal<boolean>;
  /** Ends a running Talk at once, and starts one only when `canStartTalk` allows it. */
  toggleTalk(): void;
}

/**
 * Create it once per composer. Port of the voice part of createChatComposerContext in
 * ui/src/pages/chat/components/chat-composer-frame.ts.
 */
export function createComposerVoice(options: {
  props: Signal<ComposerVoiceProps>;
  dictation: ComposerDictationState;
  /** A run is on, so that its stop button takes the place of the one that starts Talk. */
  canAbort: () => boolean;
}): ComposerVoice {
  const { props, dictation } = options;
  const talkOffered = computed(() => props().onToggleRealtimeTalk !== undefined);
  const microphoneReady = computed(
    () =>
      dictation.microphone().realtimeStatus === "ready" &&
      !props().submitDisabledReason &&
      !dictation.snapshot().locksComposer,
  );
  const canStartTalk = computed(
    () => talkOffered() && microphoneReady() && props().connected && !props().sending,
  );
  const toggleTalk = () => {
    const { realtimeTalkActive, onToggleRealtimeTalk } = untracked(props);
    if (realtimeTalkActive || untracked(microphoneReady)) {
      onToggleRealtimeTalk?.();
    }
  };
  return {
    props,
    dictation: computed(() => (props().gatewayClient || talkOffered() ? dictation : undefined)),
    picker: computed((): MicrophonePickerProps | undefined => {
      if (!talkOffered()) {
        return undefined;
      }
      const { canConfigure, ...microphone } = dictation.microphone();
      const { realtimeTalkActive, onOpenTalkSettings, onOpenDictationSettings } = props();
      return {
        ...microphone,
        voiceActive: Boolean(realtimeTalkActive),
        onOpen: (requestPermission) => dictation.openMicrophones(requestPermission),
        onClose: () => dictation.closeMicrophones(),
        onSelect: (deviceId) => dictation.selectMicrophone(deviceId),
        onOpenTalkSettings: canConfigure ? onOpenTalkSettings : undefined,
        onOpenDictationSettings: canConfigure ? onOpenDictationSettings : undefined,
        onConfigureApiKey: canConfigure
          ? (provider) => dictation.configureApiKey(provider)
          : undefined,
        onStartTalk:
          options.canAbort() && !realtimeTalkActive && canStartTalk() ? toggleTalk : undefined,
      };
    }),
    canStartTalk,
    toggleTalk,
  };
}

/** The error of a dictation, unless the text that was saved from it is offered instead. */
export function visibleDictationError(
  snapshot: ReturnType<ComposerDictationState["snapshot"]>,
  disconnected: string,
): string | null {
  return snapshot.recoveredInsertOffered && snapshot.error === disconnected ? null : snapshot.error;
}

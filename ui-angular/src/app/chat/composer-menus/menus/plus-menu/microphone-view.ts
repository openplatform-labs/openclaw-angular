import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatVoiceApiKeyEnglish } from "@ui/i18n/locales/en-chat-voice-api-key.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { realtimeTalkDeviceIssueMessage } from "@ui/pages/chat/talk/input.ts";
import {
  backItem,
  divider,
  item,
  message,
  scrollGroup,
  section,
  type PlusMenuEntry,
} from "./plus-menu-entries";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatVoiceApiKeyEnglish);

type Capability = {
  readonly key: "realtime" | "dictation";
  readonly status: MicrophonePickerProps["realtimeStatus"];
  readonly label: string;
  readonly unavailableReason: string | undefined;
  readonly canConfigure: boolean;
  /** Set when only the key of this provider is missing. */
  readonly provider: string | undefined;
};

/** Port of `voiceApiKeyMessage` in ui/src/pages/chat/voice-api-key-notice.tsx. */
function voiceApiKeyMessage(kind: "talk" | "dictation" | "voice", provider: string): string {
  const apiKey =
    provider === "openai"
      ? t("chat.voiceApiKey.openaiKey")
      : t("chat.voiceApiKey.providerKey", { provider: providerDisplayLabel(provider) });
  return t(`chat.voiceApiKey.${kind}`, { apiKey });
}

function talkUnavailableReason(missing: MicrophonePickerProps["splitTalkMissing"]): string {
  switch (missing) {
    case "both":
      return t("chat.composer.splitTalkProvidersUnavailable");
    case "speech":
      return t("chat.composer.splitTalkSpeechUnavailable");
    case "transcription":
      return t("chat.composer.dictationProviderUnavailableShort");
    default:
      return t("chat.composer.realtimeTalkProviderUnavailable");
  }
}

/** What talk and dictation lack. Empty while both work or nobody asked for them yet. */
function missingCapabilities(picker: MicrophonePickerProps): readonly Capability[] {
  const keys = picker.apiKeyProviders ?? {};
  const capability = (
    key: Capability["key"],
    status: Capability["status"],
    provider: string | undefined,
    otherwise: Pick<Capability, "label" | "unavailableReason" | "canConfigure">,
  ): Capability =>
    provider && picker.onConfigureApiKey && status === "unavailable"
      ? {
          key,
          status,
          label: voiceApiKeyMessage(key === "realtime" ? "talk" : "dictation", provider),
          unavailableReason: undefined,
          canConfigure: true,
          provider,
        }
      : { key, status, ...otherwise, provider: undefined };
  const all = [
    capability(
      "realtime",
      picker.realtimeStatus,
      picker.splitTalkMissing === "both" ? undefined : (keys.talk ?? keys.speech),
      {
        label: t("chat.composer.realtimeTalkCapability"),
        unavailableReason: talkUnavailableReason(picker.splitTalkMissing),
        canConfigure: picker.onOpenTalkSettings !== undefined,
      },
    ),
    capability("dictation", picker.dictationStatus, keys.dictation, {
      label: t("chat.composer.dictationCapability"),
      unavailableReason: t("chat.composer.dictationProviderUnavailableShort"),
      canConfigure: picker.onOpenDictationSettings !== undefined,
    }),
  ].filter(
    ({ key, status }) =>
      status !== "ready" &&
      status !== "deferred" &&
      (key !== "realtime" || picker.showRealtimeCapability !== false),
  );
  const [talk, dictation] = all;
  // One key helps both.
  return talk?.provider && dictation?.provider === talk.provider && !keys.speech
    ? [{ ...dictation, label: voiceApiKeyMessage("voice", dictation.provider) }]
    : all;
}

function issueEntry(
  id: string,
  issue: NonNullable<MicrophonePickerProps["issue"]>,
): Extract<PlusMenuEntry, { kind: "message" }> {
  return {
    ...message(id, realtimeTalkDeviceIssueMessage(issue, "audioinput"), "status"),
    warning: issue !== "none-found" && issue !== "list-unsupported",
  };
}

function capabilityEntry(capability: Capability, keys: MicrophonePickerProps["apiKeyProviders"]) {
  const { key, status, label, canConfigure, provider } = capability;
  const detail =
    status === "checking"
      ? t("chat.composer.talkCapabilityChecking")
      : status === "unknown"
        ? t("chat.composer.talkCapabilityUnknown")
        : capability.unavailableReason;
  const configure = canConfigure ? t("chat.composer.configureCapability") : undefined;
  return item(
    provider
      ? key === "realtime" && keys?.speech
        ? "speech-api-key"
        : `api-key:${provider}`
      : `capability:${key}`,
    [label, detail, configure].filter(Boolean).join(" "),
    {
      text: label,
      note: detail,
      icon: status === "unavailable" ? "alertTriangle" : undefined,
      detail: configure,
      disabled: !canConfigure,
    },
  );
}

/** Port of the rows in ui/src/pages/chat/components/chat-composer-microphone-menu.tsx. */
export function microphoneEntries(picker: MicrophonePickerProps): readonly PlusMenuEntry[] {
  const { devices, loading, issue, selectedDeviceId } = picker;
  const entries: PlusMenuEntry[] = [
    section("microphone-heading", t("chat.composer.microphoneInput")),
  ];
  if (issue && !loading && devices.length === 0) {
    entries.push(issueEntry("unavailable", issue));
  } else {
    entries.push(
      ...[
        { deviceId: "", label: t("chat.composer.systemDefaultMicrophone") },
        ...(loading ? [] : devices),
      ].map(({ deviceId, label }) =>
        item(`device:${deviceId}`, label, {
          icon: "mic",
          choice: true,
          selected: deviceId === selectedDeviceId,
        }),
      ),
    );
    if (loading) {
      entries.push(message("loading", t("common.loading"), "status"));
    }
    if (issue) {
      entries.push({ ...issueEntry("issue", issue), warning: true });
    }
    if (picker.voiceActive) {
      entries.push(message("active-hint", t("chat.composer.microphoneAppliesNextSession")));
    }
  }
  const capabilities = missingCapabilities(picker);
  if (capabilities.length > 0 || picker.onStartTalk) {
    entries.push(divider("capabilities-separator"));
  }
  if (picker.onStartTalk) {
    entries.push(
      item("start-talk", t("chat.composer.realtimeTalkCapability"), { icon: "audioLines" }),
    );
  }
  entries.push(
    ...capabilities.map((capability) => capabilityEntry(capability, picker.apiKeyProviders)),
  );
  return [
    backItem(t("chat.composer.microphoneOptions")),
    divider("microphone-header-divider"),
    scrollGroup("microphone-options", entries),
  ];
}

/** Runs one of the rows. True when the menu closes with it. */
export function selectMicrophoneItem(picker: MicrophonePickerProps, id: string): boolean {
  if (id === "start-talk") {
    picker.onStartTalk?.();
    return true;
  }
  if (id.startsWith("device:")) {
    picker.onSelect(id.slice("device:".length));
    return true;
  }
  if (id === "capability:realtime") {
    picker.onOpenTalkSettings?.();
  } else if (id === "capability:dictation") {
    picker.onOpenDictationSettings?.();
  } else if (id === "speech-api-key") {
    picker.onConfigureApiKey?.(undefined);
  } else if (id.startsWith("api-key:")) {
    picker.onConfigureApiKey?.(id.slice("api-key:".length));
  }
  return false;
}

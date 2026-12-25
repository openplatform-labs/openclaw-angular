import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeNullableString } from "@openclaw/normalization-core/string-coerce";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canonicalModelAuthProviderId } from "@ui/lib/model-auth.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { talkProviderStatus } from "@ui/pages/config/talk-status.ts";
import type { PickerOption } from "../../../shared/select/select-picker";
import type { SettingsStatusKind } from "../../../shared/settings-kit/settings-status";
import type { TalkCatalogState, TalkLiveProvider, TalkTranscriptionCatalog } from "./talk-catalog";
import type { ProviderCapabilities } from "./talk-setup";

export const MEDIA_UNDERSTANDING = "media-understanding";

type AudioModel = { readonly provider: string; readonly model: string };

export type TranscriptionOption = PickerOption & {
  readonly value: string;
  readonly label: string;
  readonly description: string;
  /** Where the provider is set up. */
  readonly setup?: "plugins" | "models" | "retry";
  readonly setupProvider?: string;
  readonly selectionId?: string;
  readonly ready?: boolean;
};

export type TranscriptionCatalogState =
  TalkTranscriptionCatalog | "loading" | "unavailable" | { readonly failed: unknown };

export function transcriptionCatalog(catalog: TalkCatalogState): TranscriptionCatalogState {
  switch (catalog.kind) {
    case "ready":
      return catalog.transcription ?? "unavailable";
    case "failed":
      return { failed: catalog.error };
    default:
      return catalog.kind;
  }
}

export function loadedTranscription(
  catalog: TranscriptionCatalogState,
): TalkTranscriptionCatalog | undefined {
  return typeof catalog === "object" && !("failed" in catalog) ? catalog : undefined;
}

/** The models for voice notes, and which one comes first. */
export function voiceNoteModels(config: Record<string, unknown>) {
  const mediaConfig = asOptionalRecord(asOptionalRecord(config["tools"])?.["media"]);
  const models = mediaConfig?.["models"];
  const configured: unknown[] = Array.isArray(models) ? models : [];
  const entries: AudioModel[] = [];
  for (const value of configured) {
    const entry = asOptionalRecord(value);
    const provider = normalizeNullableString(entry?.["provider"]);
    const model = normalizeNullableString(entry?.["model"]);
    const capabilities = entry?.["capabilities"];
    if (provider && model && Array.isArray(capabilities) && capabilities.includes("audio")) {
      entries.push({ provider, model });
    }
  }
  return {
    /** Also those that do not hear anything. */
    count: configured.length,
    entries,
    preferred: normalizeNullableString(
      asOptionalRecord(mediaConfig?.["audio"])?.["preferredModel"],
    ),
  };
}

export function splitModelRef(ref: string): AudioModel | null {
  const [, provider, model] = /^([^\s/]+)\/(\S+)$/u.exec(ref) ?? [];
  return provider && model ? { provider, model } : null;
}

export function providerCapability(capabilities: ProviderCapabilities, id: string) {
  const canonical = canonicalModelAuthProviderId(id);
  return capabilities?.find((entry) => canonicalModelAuthProviderId(entry.provider) === canonical);
}

/** The provider that the preferred model for voice notes needs. */
export function preferredProvider(
  catalog: TranscriptionCatalogState,
  preferred: string | null,
): TalkLiveProvider | undefined {
  const loaded = loadedTranscription(catalog);
  const id = splitModelRef(preferred ?? "")?.provider;
  if (!loaded || !id) return undefined;
  const providers =
    loaded.source === MEDIA_UNDERSTANDING ? loaded.providers : (loaded.mediaProviders ?? []);
  return providers.find((entry) => entry.id === id || entry.aliases?.includes(id));
}

/** The provider that a stored name stands for. `committed` is the name that the gateway resolved. */
export function canonicalChoice(
  catalog: TalkTranscriptionCatalog | undefined,
  id: string,
  committed?: string,
): string {
  const providers =
    catalog?.source === MEDIA_UNDERSTANDING ? catalog.streamingProviders : catalog?.providers;
  const wanted = id.toLowerCase();
  if (!wanted || wanted === MEDIA_UNDERSTANDING) return id;
  const isAliasOf = (provider: TalkLiveProvider) =>
    provider.aliases?.some((alias) => alias.trim().toLowerCase() === wanted) === true;
  if (id === committed && catalog?.source === "talk" && catalog.activeProvider) {
    const active = providers?.find((provider) => provider.id === catalog.activeProvider);
    if (active && isAliasOf(active)) return active.id;
  }
  return (
    providers?.find((provider) => provider.id.trim().toLowerCase() === wanted)?.id ??
    providers?.find(isAliasOf)?.id ??
    id
  );
}

type SetupState = {
  readonly capabilities: ProviderCapabilities;
  readonly failed: boolean;
  /** Whether an agent is known that a new key belongs to. */
  readonly hasKeyOwner: boolean;
};

/** Why a provider is not ready, and where that can be changed. */
function setupOf(
  provider: TalkLiveProvider,
  { capabilities, failed, hasKeyOwner }: SetupState,
): Pick<TranscriptionOption, "description" | "setup"> {
  const needsKey = provider.authRoute === "api-key" || provider.apiKeyRequired === true;
  if (!capabilities && (!provider.local || needsKey)) {
    return failed
      ? { description: t("talkPage.transcription.setupFailed"), setup: "retry" }
      : { description: t("talkPage.transcription.checkingSetup") };
  }
  const capability = providerCapability(capabilities, provider.id);
  const quickKey = capability?.quickApiKeySetup === true;
  if (needsKey && !quickKey) return { description: t("talkPage.transcription.checkEnvironment") };
  if (needsKey || (!provider.local && (quickKey || capability?.loginOptions?.length))) {
    return hasKeyOwner
      ? {
          description: t(
            needsKey ? "talkPage.transcription.checkKey" : "talkPage.transcription.checkAuth",
          ),
          setup: "models",
        }
      : { description: t("talkPage.transcription.noKeyOwner") };
  }
  return {
    description: t(
      provider.local ? "talkPage.transcription.localSetup" : "talkPage.transcription.checkSetup",
    ),
    setup: "plugins",
  };
}

function voiceNotesHint(catalog: TalkTranscriptionCatalog | undefined): string {
  if (catalog?.source !== MEDIA_UNDERSTANDING || catalog.ready === undefined) {
    return t("talkPage.transcription.voiceNotesHint");
  }
  if (!catalog.ready) return t("talkPage.transcription.voiceNotesNotReady");
  return catalog.activeProvider
    ? t("talkPage.transcription.talkUses", {
        provider: providerDisplayLabel(catalog.activeProvider),
      })
    : t("talkPage.transcription.readyWithoutProvider");
}

/** What the default comes down to, as long as nobody chose a provider. */
function inheritedDefault(
  catalog: TalkTranscriptionCatalog | undefined,
  options: readonly TranscriptionOption[],
): Pick<TranscriptionOption, "description" | "setup" | "setupProvider"> | undefined {
  if (catalog?.source === MEDIA_UNDERSTANDING) return { description: voiceNotesHint(catalog) };
  if (!catalog?.source || catalog.source === "talk") return undefined;
  const { activeProvider } = catalog;
  if (catalog.ready !== false) {
    return activeProvider
      ? { description: transcriptionRoute(catalog, undefined).description }
      : undefined;
  }
  if (!activeProvider) return { description: t("talkPage.transcription.noneReady") };
  const active = options.find((option) => option.value === activeProvider);
  return {
    description: t("talkPage.transcription.inheritedNotReady", {
      provider: active?.label ?? providerDisplayLabel(activeProvider),
      guidance: active?.description ?? t("talkPage.transcription.unavailableProvider"),
    }),
    setup: active?.setup,
    setupProvider: active?.value,
  };
}

/** The providers for the speech of a call. The selected one comes first, then those that work. */
export function transcriptionOptions(
  catalog: TalkTranscriptionCatalog | undefined,
  saved: string,
  committed: string,
  setup: Omit<SetupState, "hasKeyOwner">,
): TranscriptionOption[] {
  const media = catalog?.source === MEDIA_UNDERSTANDING;
  const providers = (media ? catalog.streamingProviders : catalog?.providers) ?? [];
  const selected = canonicalChoice(catalog, saved, committed);
  const hasKeyOwner = Boolean(catalog?.keyOwnerAgentId);
  const listed = providers.map((provider): TranscriptionOption => {
    const status = talkProviderStatus(media ? undefined : catalog, provider);
    const usable = status === "ready" || status === "configured";
    return {
      value: provider.id,
      selectionId: provider.selectionId,
      label: provider.label,
      badgeText:
        provider.local === undefined
          ? undefined
          : t(provider.local ? "talkPage.revamp.groupLocal" : "talkPage.revamp.groupCloud"),
      ready: status === "configured" ? undefined : status === "ready",
      ...(usable
        ? {
            description: t(
              status === "ready" ? "talkPage.status.ready" : "talkPage.transcription.untested",
            ),
          }
        : setupOf(provider, { ...setup, hasKeyOwner })),
    };
  });
  const options: TranscriptionOption[] = [
    {
      value: "",
      label: t("talkPage.revamp.defaultValue"),
      description: t("talkPage.transcription.automaticHint"),
      ...(selected || committed ? undefined : inheritedDefault(catalog, listed)),
    },
    {
      value: MEDIA_UNDERSTANDING,
      label: t("talkPage.transcription.useVoiceNotes"),
      ready: media ? catalog.ready : undefined,
      description: voiceNotesHint(catalog),
    },
    ...listed,
  ];
  if (!options.some((option) => option.value === selected)) {
    options.push({
      value: selected,
      label: selected,
      description: t("talkPage.transcription.unavailableProvider"),
      setup: "plugins",
    });
  }
  const rank = ({ value, ready }: TranscriptionOption) =>
    value === selected ? 0 : ready ? 1 : ready === false ? 3 : 2;
  return options.toSorted((a, b) => rank(a) - rank(b));
}

export type TranscriptionRoute = {
  readonly kind: SettingsStatusKind;
  readonly label: string;
  readonly description: string;
  /** The page that has the setting. */
  readonly link?: "voice-call" | "voice-model";
};

/** What turns the speech of a call into text, for a gateway where that cannot be chosen here. */
export function transcriptionRoute(
  catalog: TranscriptionCatalogState,
  preferredProviderId: string | undefined,
): TranscriptionRoute {
  if (catalog === "loading") {
    return { kind: "muted", label: t("common.loading"), description: "\u00a0" };
  }
  if (catalog === "unavailable" || "failed" in catalog) {
    return {
      kind: "muted",
      label: t("talkPage.status.unavailable"),
      description:
        catalog === "unavailable"
          ? t("talkPage.transcription.unavailableHint")
          : formatUiError(catalog.failed, t("talkPage.transcription.failedHint")),
    };
  }
  const { activeProvider, ready, source } = catalog;
  const status = {
    kind: ready ? "ok" : "warn",
    label: t(ready ? "talkPage.status.ready" : "talkPage.status.notReady"),
  } as const;
  const provider = activeProvider ? providerDisplayLabel(activeProvider) : null;
  if (source === MEDIA_UNDERSTANDING) {
    return {
      ...status,
      description:
        provider && preferredProviderId && activeProvider !== preferredProviderId
          ? t("talkPage.transcription.talkUsesFallback", { provider })
          : t("talkPage.transcription.talkUsesVoiceNotes"),
    };
  }
  if (!provider) {
    return ready
      ? { ...status, description: t("talkPage.transcription.readyWithoutProvider") }
      : {
          ...status,
          description: t("talkPage.transcription.talkNotSetUp"),
          link: "voice-call",
        };
  }
  switch (source) {
    case undefined:
    case "talk":
      return { ...status, description: t("talkPage.transcription.talkUses", { provider }) };
    case "voice-model":
      return {
        ...status,
        description: t("talkPage.transcription.talkVoiceModel", { provider }),
        link: "voice-model",
      };
    case "streaming":
      return {
        ...status,
        description: t("talkPage.transcription.talkVoiceCall", { provider }),
        link: "voice-call",
      };
    default:
      return {
        ...status,
        description: t("talkPage.transcription.talkAutomatic", { provider }),
        link: "voice-call",
      };
  }
}

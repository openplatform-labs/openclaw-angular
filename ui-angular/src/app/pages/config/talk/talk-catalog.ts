import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import { uniqueStrings } from "@openclaw/normalization-core/string-normalization";
import type { TalkRealtimeSelection } from "@ui/pages/config/talk-schema.ts";

export type TalkLiveProvider = TalkCatalogResult["realtime"]["providers"][number];
export type TalkTranscriptionCatalog = TalkCatalogResult["transcription"];

/** What the gateway says about the providers of a call. */
export type TalkCatalogState =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly error: unknown }
  | {
      readonly kind: "ready";
      readonly ready: boolean;
      readonly activeProvider: string | null;
      readonly providers: readonly TalkLiveProvider[];
      readonly transcription?: TalkTranscriptionCatalog;
      readonly speech?: TalkCatalogResult["speech"];
    };

export function readyTalkCatalog(result: TalkCatalogResult): TalkCatalogState {
  return {
    kind: "ready",
    ready: result.realtime.ready === true,
    activeProvider: result.realtime.activeProvider ?? null,
    providers: result.realtime.providers,
    transcription: result.transcription,
    speech: result.speech,
  };
}

export function findLiveProvider(
  providers: readonly TalkLiveProvider[],
  id: string | null,
): TalkLiveProvider | undefined {
  return id
    ? providers.find((provider) => provider.id === id || provider.aliases?.includes(id))
    : undefined;
}

export function selectedLiveProvider(
  catalog: TalkCatalogState,
  selection: TalkRealtimeSelection,
): TalkLiveProvider | undefined {
  return catalog.kind === "ready"
    ? findLiveProvider(catalog.providers, selection.provider || catalog.activeProvider)
    : undefined;
}

/** The entries of `talk.realtime.providers` that belong to the selected provider. */
export function providerConfigKeys(
  selection: TalkRealtimeSelection,
  provider: TalkLiveProvider | undefined,
): string[] {
  return uniqueStrings(
    [selection.provider, provider?.id, ...(provider?.aliases ?? [])].flatMap((key) =>
      key && key in selection.providerEntries ? [key] : [],
    ),
  );
}

/** The model and the voice that count, with those of the provider's own entries. */
export function effectiveLiveValues(
  selection: TalkRealtimeSelection,
  provider: TalkLiveProvider | undefined,
): { model: string | null; speakerVoice: string | null } {
  let { model, speakerVoice } = selection;
  for (const key of providerConfigKeys(selection, provider)) {
    const entry = selection.providerEntries[key];
    model ??= entry?.model ?? null;
    speakerVoice ??= entry?.speakerVoice ?? null;
  }
  return { model, speakerVoice };
}

import { computed, DestroyRef, inject, InjectionToken, signal, untracked } from "@angular/core";
import type { TalkCatalogResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { loadModelAuthStatus } from "@ui/lib/model-auth.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  resolveTalkModelFamilySettings,
  resolveTalkRealtimeSelection,
  talkProviderRejectsTransport,
  talkSchemaHasKey,
} from "@ui/pages/config/talk-schema.ts";
import { storeSignal } from "../../../core/state/store-signal";
import {
  effectiveLiveValues,
  providerConfigKeys,
  readyTalkCatalog,
  selectedLiveProvider,
  type TalkCatalogState,
} from "./talk-catalog";
import { createTalkSetup } from "./talk-setup";

registerEnglishCatalog(registerSettingsEnglish);

export type TalkContext = Pick<
  ApplicationContext,
  "agents" | "basePath" | "gateway" | "navigate" | "runtimeConfig" | "settingsAgentSelection"
>;

/** What the section takes from the settings page around it. */
export interface TalkPageState {
  configObject(): Record<string, unknown>;
  mutationDisabled(): boolean;
  configProps(): {
    readonly schema: unknown;
    readonly loading: boolean;
    readonly saving: boolean;
    readonly applying: boolean;
    readonly configReadAccess?: "available" | "pending" | "denied";
  };
}

export type TalkFieldValue = string | number | boolean | undefined;

type CatalogConnection = {
  readonly gatewayUrl: string;
  readonly client: GatewayBrowserClient | null;
  readonly connected: boolean;
};

/** Someone asked for the default model, and no catalog has been read since that was stored. */
type ModelDefaultReset = {
  readonly gatewayUrl: string;
  readonly configRevision: string | null;
};

const CLIENT_OWNED_TRANSPORTS = new Set<string>(["webrtc", "provider-websocket"]);

/** Follows the talk catalog of the gateway and changes the settings. Needs an injection context. */
export function createTalkSettings(context: TalkContext, page: TalkPageState) {
  const { gateway, runtimeConfig } = context;
  const catalog = signal<TalkCatalogState>({ kind: "unavailable" });
  const connection = signal<CatalogConnection | null>(null);
  const modelDefaultReset = signal<ModelDefaultReset | null>(null);
  const streaming = createTalkSetup();
  const media = createTalkSetup();
  let latestRead: Promise<TalkCatalogState> | undefined;
  let catalogConfigRevision: string | null | undefined;

  const busy = computed(() => {
    const { loading, saving, applying } = page.configProps();
    return page.mutationDisabled() || loading || saving || applying;
  });
  const selection = computed(() => resolveTalkRealtimeSelection(page.configObject()));

  function configRevision(): string | null {
    const snapshot = runtimeConfig.state.configSnapshot;
    return snapshot?.configRevisionHash ?? snapshot?.hash ?? null;
  }

  function followConnection(): void {
    const { client, phase, hello } = gateway.snapshot;
    const { gatewayUrl } = gateway.connection;
    const connected = phase === "connected" && hasOperatorReadAccess(hello?.auth ?? null);
    if (modelDefaultReset()?.gatewayUrl !== gatewayUrl) modelDefaultReset.set(null);
    const previous = connection();
    if (
      previous?.gatewayUrl === gatewayUrl &&
      previous.client === client &&
      previous.connected === connected
    ) {
      return;
    }
    const next = { gatewayUrl, client, connected };
    connection.set(next);
    streaming.clear();
    media.clear();
    catalog.set({ kind: client && connected ? "loading" : "unavailable" });
    loadCatalog(next);
  }

  function loadCatalog(scope: CatalogConnection | null): void {
    if (!scope?.client || !scope.connected) return;
    const { client } = scope;
    const read = (async () =>
      readyTalkCatalog(await client.request<TalkCatalogResult>("talk.catalog", {})))();
    latestRead = read;
    const current = () => connection() === scope && latestRead === read;
    void read.then(
      (loaded) => {
        if (!current()) return;
        catalog.set(loaded);
        loadSetup(client, scope, loaded);
        if (
          catalogConfigRevision != null &&
          modelDefaultReset()?.gatewayUrl === scope.gatewayUrl &&
          modelDefaultReset()?.configRevision !== catalogConfigRevision
        ) {
          modelDefaultReset.set(null);
        }
      },
      (error: unknown) => {
        if (current()) catalog.set({ kind: "failed", error });
      },
    );
  }

  function loadSetup(
    client: GatewayBrowserClient,
    scope: CatalogConnection,
    loaded: TalkCatalogState,
    retry?: "streaming" | "media",
  ): void {
    const group = loaded.kind === "ready" ? loaded.transcription : undefined;
    const streamingId = group?.keyOwnerAgentId || gateway.snapshot.assistantAgentId || undefined;
    const mediaId = group?.mediaOwnerAgentId || streamingId;
    const agentIds = retry ? [retry === "media" ? mediaId : streamingId] : [streamingId, mediaId];
    for (const agentId of new Set(agentIds)) {
      const setups = [
        ...(agentId === streamingId ? [streaming] : []),
        ...(agentId === mediaId ? [media] : []),
      ];
      for (const setup of setups) {
        if (retry || !agentId || setup.owner() !== agentId) setup.begin(agentId, Boolean(retry));
      }
      if (!agentId) continue;
      const publish = (capabilities: Parameters<typeof streaming.publish>[0]) => {
        if (connection() !== scope || catalog() !== loaded) return;
        for (const setup of setups) setup.publish(capabilities);
      };
      void loadModelAuthStatus(client, { agentId, refresh: Boolean(retry) }).then(
        (result) => publish(result.providerCapabilities),
        () => publish(undefined),
      );
    }
  }

  /** A stored change can change what the gateway offers. */
  function followConfig(): void {
    const revision = configRevision();
    if (catalogConfigRevision === undefined) {
      catalogConfigRevision = revision;
    } else if (revision !== null && revision !== catalogConfigRevision) {
      catalogConfigRevision = revision;
      loadCatalog(connection());
    }
  }

  /** The form itself, because a change before this one may not have reached the page yet. */
  function currentSelection() {
    return resolveTalkRealtimeSelection(
      runtimeConfig.state.configForm ?? untracked(page.configObject),
    );
  }

  const remove = (field: string) => runtimeConfig.removeFormValue(["talk", "realtime", field]);

  function removeProviderValues(fields: readonly string[]): void {
    const current = currentSelection();
    for (const key of providerConfigKeys(current, selectedLiveProvider(catalog(), current))) {
      for (const field of fields) {
        runtimeConfig.removeFormValue(["talk", "realtime", "providers", key, field]);
      }
    }
  }

  const refresh = () => loadCatalog(connection());
  const stops = [gateway.subscribe(followConnection), runtimeConfig.subscribe(followConfig)];
  window.addEventListener("focus", refresh);
  inject(DestroyRef).onDestroy(() => {
    connection.set(null);
    window.removeEventListener("focus", refresh);
    for (const stop of stops) stop();
  });
  untracked(() => {
    followConnection();
    followConfig();
  });

  return {
    context,
    catalog: catalog.asReadonly(),
    /** Changes with every connection: what someone began on another one is over. */
    scope: connection.asReadonly(),
    config: page.configObject,
    storedConfig: storeSignal(runtimeConfig, () => runtimeConfig.state.configSnapshot?.config),
    selection,
    busy,
    /** Whether the configuration may be read. */
    disclosed: computed(() => page.configProps().configReadAccess !== "denied"),
    transcriptionWritable: computed(() =>
      talkSchemaHasKey(page.configProps().schema, ["talk", "transcription", "provider"]),
    ),
    modelDefaultPending: computed(() => modelDefaultReset() !== null),
    streaming,
    media,

    retrySetup(target: "streaming" | "media"): void {
      const scope = connection();
      if (scope?.client && scope.connected && catalog().kind === "ready") {
        loadSetup(scope.client, scope, catalog(), target);
      }
    },

    /** An empty text goes back to the default. */
    write(path: string[], value: TalkFieldValue): void {
      if (busy()) return;
      if (value === undefined || value === "") runtimeConfig.removeFormValue(path);
      else runtimeConfig.patchForm(path, value);
    },

    changeModel(model: string | null): void {
      if (page.mutationDisabled()) return;
      if (model === null) {
        modelDefaultReset.set({
          gatewayUrl: gateway.connection.gatewayUrl,
          configRevision: configRevision(),
        });
        remove("model");
        removeProviderValues(["model"]);
        return;
      }
      modelDefaultReset.set(null);
      runtimeConfig.patchForm(["talk", "realtime", "model"], model);
      const current = currentSelection();
      const { transport } = current;
      const provider = selectedLiveProvider(catalog(), current);
      const family = resolveTalkModelFamilySettings(provider, model);
      if (!family) return;
      if (
        transport !== null &&
        (family.unsupportedTransports.some((candidate) => candidate === transport) ||
          talkProviderRejectsTransport(provider?.transports, transport))
      ) {
        remove("transport");
      } else if (
        family.gatewayRelayHandlesAgentConsult &&
        transport === "gateway-relay" &&
        current.consultRouting === "force-agent-consult"
      ) {
        remove("consultRouting");
      }
    },

    changeVoice(voice: string | null): void {
      if (page.mutationDisabled()) return;
      if (voice !== null) {
        runtimeConfig.patchForm(["talk", "realtime", "speakerVoice"], voice);
        return;
      }
      remove("speakerVoice");
      remove("speakerVoiceId");
      removeProviderValues(["speakerVoice", "voice"]);
    },

    changeProvider(id: string | null): void {
      if (page.mutationDisabled()) return;
      modelDefaultReset.set(null);
      const current = currentSelection();
      for (const field of ["model", "speakerVoice", "speakerVoiceId"]) remove(field);
      if (id === null) {
        remove("provider");
        return;
      }
      const state = catalog();
      const provider =
        state.kind === "ready" ? state.providers.find((option) => option.id === id) : undefined;
      const model =
        effectiveLiveValues({ ...current, provider: id, model: null, speakerVoice: null }, provider)
          .model ?? provider?.defaultModel;
      const family = resolveTalkModelFamilySettings(provider, model ?? null);
      let { transport } = current;
      if (
        transport !== null &&
        (family?.unsupportedTransports.some((candidate) => candidate === transport) ||
          talkProviderRejectsTransport(provider?.transports, transport))
      ) {
        remove("transport");
        transport = null;
      }
      runtimeConfig.patchForm(["talk", "realtime", "provider"], id);
      const relayOnly =
        Boolean(provider?.transports?.length) &&
        !provider?.transports?.some((candidate) => CLIENT_OWNED_TRANSPORTS.has(candidate));
      if (relayOnly && current.transport !== "gateway-relay") {
        runtimeConfig.patchForm(["talk", "realtime", "transport"], "gateway-relay");
        transport = "gateway-relay";
      }
      if (
        family?.gatewayRelayHandlesAgentConsult &&
        transport === "gateway-relay" &&
        current.consultRouting === "force-agent-consult"
      ) {
        remove("consultRouting");
      }
    },
  };
}

export type TalkSettings = ReturnType<typeof createTalkSettings>;

/** Provided by the section, for its parts. */
export const TALK_SETTINGS = new InjectionToken<TalkSettings>("TalkSettings");

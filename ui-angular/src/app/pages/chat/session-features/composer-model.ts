import { computed, type Signal } from "@angular/core";
import type { SessionPermissionMode } from "@openclaw/gateway-protocol";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveChatModelSetup } from "@ui/pages/chat/chat-model-setup.ts";
import { resolvePlacementComposer } from "@ui/pages/chat/chat-pane-placement.ts";
import {
  readChatPaneRouteMutationAccess,
  renderChatPaneComposerControls,
} from "@ui/pages/chat/chat-pane-session-controls.ts";
import {
  readChatModelCatalogState,
  readChatRequiredWorkerInferenceProfileId,
} from "@ui/pages/chat/chat-state-refresh.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { navigateToModelProvider } from "@ui/pages/model-providers/navigation.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";
import type { PaneSources } from "./pane-parts";
import { ChatPaneModelControl } from "./substitutes/chat-pane-model-control";

registerEnglishCatalog(registerModelControlsEnglish);

/** What the agent may do without asking. Source: ChatPermissionPickerProps. */
export type PermissionControl = {
  readonly mode: SessionPermissionMode | undefined;
  /** Of the agent; applies while `mode` is undefined. */
  readonly defaultMode: SessionPermissionMode | undefined;
  readonly label: string;
  readonly canSelectFull: boolean;
  /** The user was invited to the session, so the mode is the one of the invitation. */
  readonly participant: boolean;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
  readonly pending: boolean;
  readonly appliesNextTurn: boolean;
  /** Null returns to the default of the agent. */
  select(mode: SessionPermissionMode | null): Promise<void>;
};

export function permissionModeLabel(
  mode: SessionPermissionMode | null | undefined,
  defaultMode?: SessionPermissionMode,
): string {
  return mode
    ? t(`chat.permissionControls.modes.${mode}.label`)
    : defaultMode
      ? t("chat.permissionControls.defaultWithMode", {
          mode: t(`chat.permissionControls.modes.${defaultMode}.label`),
        })
      : t("chat.permissionControls.default");
}

type ComposerControls = {
  readonly model: ReturnType<typeof ChatPaneModelControl>;
  readonly permission: PermissionControl;
  /** Offers another model after a failed reply. Undefined when the model cannot change now. */
  readonly openFailureModelPicker: (() => void) | undefined;
};

export interface SessionComposerModel {
  readonly access: Signal<ReturnType<typeof readChatPaneRouteMutationAccess>>;
  /** Null for a session of an agent's catalog. */
  readonly controls: Signal<ComposerControls | null>;
  /** Whether a model must be connected first, and what to say when the model is unavailable. */
  readonly modelSetup: Signal<ReturnType<typeof resolveChatModelSetup>>;
  /** Whether the machine of the session can take a message. */
  readonly placement: Signal<ReturnType<typeof resolvePlacementComposer>>;
  /** Opens the settings where a provider is connected. */
  openModelSetup(provider?: string): void;
  openProviderSettings(provider: string): void;
}

/** What the composer needs to know about the settings of the session. */
export function createSessionComposerModel(
  core: PaneCore,
  sources: PaneSources,
): SessionComposerModel {
  const { context, host } = core;
  const agentsList = storeSignal(context.agents, () => context.agents.state.agentsList);
  const placementStartup = storeSignal(context.placementStartup, () => undefined);
  const catalog = computed(() => parseCatalogSessionKey(host.sessionKey) !== null);
  const agentId = computed(() => resolveChatAgentId(host));
  const selectedAgent = computed(() =>
    agentsList()?.agents.find((agent) => agent.id === agentId()),
  );
  const access = computed(() =>
    readChatPaneRouteMutationAccess(sources.gateway(), host, sources.row()),
  );
  const openProviderSettings = (provider: string) =>
    navigateToModelProvider(context, resolveChatAgentId(host), provider);
  const openModelSetup = (provider?: string) =>
    navigateToModelProvider(context, resolveChatAgentId(host), provider, { connect: true });

  return {
    access,
    controls: computed((): ComposerControls | null => {
      if (catalog()) {
        return null;
      }
      const { model, effort, contextWindow, permission } = access();
      const { composerControls, openFailureModelPicker, permissionPicker } =
        renderChatPaneComposerControls({
          state: host,
          selectedSession: sources.row(),
          cachedSessionStatePending: core.cachedSessionStatePending(),
          agentDefaultModel: selectedAgent()?.model?.primary,
          modelAccess: model,
          effortAccess: effort,
          contextWindowAccess: contextWindow,
          permissionAccess: permission,
          canSelectFull: hasOperatorAdminAccess(sources.gateway().hello?.auth ?? null),
          onModelSetup: openModelSetup,
          onProviderSettings: openProviderSettings,
          navigate: context.navigate,
        });
      const picker: {
        readonly mode?: SessionPermissionMode;
        readonly defaultMode?: SessionPermissionMode;
        readonly canSelectFull: boolean;
        readonly participant?: boolean;
        readonly disabled?: boolean;
        readonly disabledReason?: string;
        readonly pending?: boolean;
        readonly appliesNextTurn?: boolean;
        readonly onSelect: (mode: SessionPermissionMode | null) => unknown;
      } = permissionPicker;
      return {
        model: ChatPaneModelControl(composerControls),
        openFailureModelPicker,
        permission: {
          mode: picker.mode,
          defaultMode: picker.defaultMode,
          label: permissionModeLabel(picker.mode, picker.defaultMode),
          canSelectFull: picker.canSelectFull,
          participant: picker.participant === true,
          disabled: picker.disabled === true,
          disabledReason: picker.disabledReason,
          pending: picker.pending === true,
          appliesNextTurn: picker.appliesNextTurn === true,
          select: async (mode) => {
            await picker.onSelect(mode);
          },
        },
      };
    }),
    modelSetup: computed(() =>
      resolveChatModelSetup({
        activeSession: sources.row(),
        chatModelCatalog: host.chatModelCatalog,
        modelOverrides: host.sessions.state.modelOverrides,
        sessionKey: host.sessionKey,
        sessionsResult: host.sessionsResult,
        catalog: catalog(),
        connected: host.connected,
        selectedAgent: selectedAgent(),
        modelCatalogState: readChatModelCatalogState(host),
        modelAuthStatusResult: host.modelAuthStatusResult,
        onSetup: openModelSetup,
        onOpenModels: (provider) =>
          provider ? openProviderSettings(provider) : context.navigate("model-providers"),
      }),
    ),
    placement: computed(() => {
      placementStartup();
      const row = sources.row();
      const change = (mode: "move" | "recover" | "reclaim") => () => {
        if (row) {
          void core.placement.change(row, mode);
        }
      };
      return resolvePlacementComposer({
        gatewaySnapshot: sources.gateway(),
        requiredProfile: agentsList()?.sessionPlacement?.requiredProfile?.id,
        movingKey: core.placement.movingKey(),
        reclaimingKey: core.placement.reclaimingKey(),
        restartingKey: core.placement.restartingKey(),
        row,
        startupPending: context.placementStartup.get(host.sessionKey) !== null,
        requiredWorkerInferenceProfileId: readChatRequiredWorkerInferenceProfileId(host),
        workspaceResultReconciling:
          (row?.placement?.state === "active" || row?.placement?.state === "draining") &&
          row.placement.workspaceResultReconciling === true,
        onRecover: change("recover"),
        onReclaim: change("reclaim"),
        onRetryMove: change("move"),
      });
    }),
    openModelSetup,
    openProviderSettings,
  };
}

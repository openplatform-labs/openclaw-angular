import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { serializeSidebarEntry } from "@ui/app-navigation.ts";
import { isNativeLocalGateway } from "@ui/app/native-editor-locality.runtime.ts";
import type { UiSettings } from "@ui/app/settings.ts";
import { isSidebarSessionChild } from "@ui/components/app-sidebar-session-parent.ts";
import { resolveCloudWorkerStopAction } from "@ui/components/cloud-worker-stop.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { sessionMenuReasons } from "@ui/components/session-menu-access.ts";
import type { SessionMenuData } from "@ui/components/session-menu-actions.ts";
import { sessionMenuDataFromRow } from "@ui/components/session-menu-data.ts";
import { sessionMenuPlacementAction } from "@ui/components/session-placement-action.ts";
import { registerChatMoveToProjectEnglish } from "@ui/i18n/locales/en-chat-move-to-project.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerSessionOrganizationSharedEnglish } from "@ui/i18n/locales/en-session-organization-shared.ts";
import { canCallGatewayMethod, isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { projectsForGateway } from "@ui/lib/projects.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { collectKnownSessionGroups } from "@ui/lib/sessions/grouping.ts";
import {
  canDeleteSessionRows,
  isNativeCatalogAdoptionSessionKey,
  isPinnableUiSessionRow,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import {
  canCopySessionMarkdown,
  canSplitSessionView,
} from "@ui/lib/sessions/session-menu-navigation.ts";
import { isChatBubbleMode, setChatBubbleMode } from "@ui/pages/chat/chat-bubble-mode.ts";
import type {
  HeaderMenuAction,
  HeaderMenuActionKind,
} from "@ui/pages/chat/chat-pane-session-menu-contract.ts";
import { buildContinueInTerminalCommand } from "@ui/pages/chat/continue-in-terminal-command.ts";
import { pluginSessionMenuActions } from "@ui/plugins/control-ui-actions.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";
import type { PaneSources } from "./pane-parts";
import type { SessionActions } from "./session-actions";
import type { SessionOwners } from "./session-owners";

registerSessionOrganizationSharedEnglish();
registerEnglishCatalog(registerChatMoveToProjectEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** Id, setting, label, value during onboarding, value of a missing setting. */
const VIEW_SETTINGS = [
  ["reasoning", "chatShowThinking", "chat.view.reasoning", false, true],
  ["tool-calls", "chatShowToolCalls", "chat.view.toolCalls", true, true],
  ["commentary", "chatPersistCommentary", "chat.view.commentary", undefined, true],
  ["inline-commands", "chatInlineCommands", "chat.view.inlineCommands", false, false],
] as const;

export type SessionViewOption = {
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly disabledReason: string | undefined;
  toggle(): void;
};

/** An entry that only some sessions have: move to a project, plugin actions, stop the machine. */
export type SessionExtraAction = {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly danger: boolean;
  readonly disabled: boolean;
  readonly description: string | undefined;
  readonly action: HeaderMenuAction;
};

export type SessionMenuModel = {
  readonly session: SessionMenuData;
  /** Why an action cannot be used now. An action without an entry can. */
  readonly blockReasons: Readonly<Partial<Record<HeaderMenuActionKind, string>>>;
  /** Folder that an editor on this computer can open. */
  readonly worktreePath: string | null;
  readonly copyMarkdownAllowed: boolean;
  readonly splitAllowed: boolean;
  readonly archiveAllowed: boolean;
  /** Whether the keyboard shortcut belongs to this pane now. */
  readonly archiveShortcut: boolean;
  readonly deleteAllowed: boolean;
  readonly forkDisabled: boolean;
  /** A run is active, so the copy ends with the reply before it. */
  readonly forkFromLastCompleted: boolean;
  readonly mainKey: string;
  readonly groups: readonly string[];
  readonly currentOwner: NonNullable<GatewaySessionRow["owner"]>["actor"] | null;
  readonly extraActions: readonly SessionExtraAction[];
};

export interface SessionMenu {
  /** Null without a session row. */
  readonly model: Signal<SessionMenuModel | null>;
  readonly viewOptions: Signal<readonly SessionViewOption[]>;
  /** The view settings are kept in this browser, since the gateway does not store them. */
  readonly preferencesBrowserOnly: Signal<boolean>;
  readonly owners: SessionOwners["choices"];
  /** Loads what the menu shows. */
  opened(): void;
  run(action: HeaderMenuAction): ReturnType<SessionActions["run"]> | undefined;
}

export function createSessionMenu(
  core: PaneCore,
  sources: PaneSources,
  options: {
    readonly actions: SessionActions;
    readonly owners: SessionOwners;
    readonly workspaceRoot: Signal<string | null>;
    readonly stopDisabledReason: Signal<string | undefined>;
    loadWorkspace(row: GatewaySessionRow): void;
  },
): SessionMenu {
  const { context, host } = core;
  const { actions, owners } = options;
  const sessions = storeSignal(context.sessions, () => context.sessions.state);
  const agentsList = storeSignal(context.agents, () => context.agents.state.agentsList);
  const navigation = storeSignal(context.navigation, () => context.navigation.snapshot);
  const plugins = storeSignal(context.plugins, () => undefined);
  const runtimeConfig = storeSignal(context.runtimeConfig, () => ({
    connected: context.runtimeConfig.state.connected,
    canPatch: context.runtimeConfig.canPatch,
  }));
  const mainKey = computed(() =>
    resolveUiConfiguredMainKey({ agentsList: agentsList(), hello: sources.gateway().hello }),
  );

  const isMovable = computed(() => {
    const row = sources.row();
    return (
      row !== undefined &&
      (!row.projectId || row.projectId === `workspace:${row.key.split(":")[1]}`) &&
      !row.worktree &&
      !row.deviceFolder &&
      !row.execNode &&
      !row.repositoryWorkspaceId &&
      canCallGatewayMethod(sources.gateway(), "projects.moveSession", "operator.sessions.write")
    );
  });
  const hasProjects = signal(false);
  // A subscription asks the gateway for the projects, so only a session that can move has one.
  effect((onCleanup) => {
    if (!isMovable()) {
      return;
    }
    const projects = projectsForGateway(context.gateway);
    const read = () =>
      hasProjects.set(
        projects.snapshot.result?.projects.some((project) => project.source !== "workspace") ??
          false,
      );
    untracked(() => {
      onCleanup(projects.subscribe(read));
      read();
    });
  });

  const extraActions = (row: GatewaySessionRow): SessionExtraAction[] => {
    plugins();
    const enabled = context.nativeConversation?.supportsSessionActions;
    const stop = resolveCloudWorkerStopAction(row.placement);
    const stopDisabledReason = options.stopDisabledReason();
    return [
      ...(isMovable() && hasProjects()
        ? [
            {
              id: "move-to-project",
              label: t("chat.sessionHeader.moveToProject.action"),
              icon: "folder" as const,
              danger: false,
              disabled: false,
              description: undefined,
              action: { kind: "move-to-project" as const },
            },
          ]
        : []),
      ...(enabled ? pluginSessionMenuActions(context.plugins, row) : []).map((plugin) => ({
        id: `plugin/${plugin.id}`,
        label: plugin.label,
        icon: "plug" as const,
        danger: false,
        disabled: plugin.disabled === true,
        description: undefined,
        action: { kind: "plugin" as const, id: plugin.id },
      })),
      ...(enabled && stop && isGatewayMethodAdvertised(sources.gateway(), "sessions.reclaim")
        ? [
            {
              id: "stop-cloud-worker",
              label: t(stop.copyKey),
              icon: "stop" as const,
              danger: true,
              disabled: Boolean(stopDisabledReason),
              description: stopDisabledReason,
              action: { kind: "stop-cloud-worker" as const },
            },
          ]
        : []),
    ];
  };

  const continueInTerminalReason = (row: GatewaySessionRow): string | undefined => {
    const { client, phase } = sources.gateway();
    if (!client || phase !== "connected") {
      return t("chat.sessionHeader.continueInTerminal.disconnected");
    }
    const command = buildContinueInTerminalCommand({
      gatewayUrl: client.gatewayUrl,
      sessionKey: row.key,
      rowAgentId: row.agentId,
      selectedAgentId: context.agentSelection.state.selectedId ?? undefined,
    });
    return command.ok
      ? undefined
      : t(
          command.reason === "query-routed"
            ? "chat.sessionHeader.continueInTerminal.queryRouted"
            : "chat.sessionHeader.continueInTerminal.unavailable",
        );
  };

  const blockReasons = (row: GatewaySessionRow, pinnable: boolean) => {
    const snapshot = sources.gateway();
    const assignment = readSessionMethodAccess(snapshot, {
      method: "sessions.assignOwner",
      missingScopeReasonKey: "sessionsView.assignPermissionDenied",
      params: { key: row.key, owner: { type: "human", id: snapshot.selfUser?.id ?? "profile" } },
      requiredScope: "operator.write",
    });
    const terminal = continueInTerminalReason(row);
    return {
      ...sessionMenuReasons({
        snapshot,
        placementRow: row,
        requiredProfile: agentsList()?.sessionPlacement?.requiredProfile?.id,
        session: { ...row, pinnable },
      }),
      ...(assignment.allowed ? {} : { "assign-owner": assignment.reason }),
      ...(terminal ? { "continue-in-terminal": terminal } : {}),
    };
  };

  const model = computed((): SessionMenuModel | null => {
    const row = sources.row();
    const { groups, result } = sessions();
    if (!row) {
      return null;
    }
    const pinnable = isPinnableUiSessionRow(row);
    return {
      session: sessionMenuDataFromRow(row, {
        label: core.title(),
        placementAction: sessionMenuPlacementAction(row, agentsList()),
        isChild: isSidebarSessionChild(row, context),
        archiving: context.sessions.archiveVisibility(row.key) === "pending",
        pinned: navigation().sidebarEntries.includes(
          serializeSidebarEntry({ type: "session", key: row.key }),
        ),
        pinnable,
      }),
      blockReasons: blockReasons(row, pinnable),
      worktreePath: row.execNode || !isNativeLocalGateway() ? null : options.workspaceRoot(),
      copyMarkdownAllowed: canCopySessionMarkdown(sources.gateway()),
      splitAllowed: canSplitSessionView(),
      archiveAllowed: actions.canArchive(row),
      archiveShortcut: core.active() && core.presented() && !core.inputs.onboarding(),
      deleteAllowed:
        !isNativeCatalogAdoptionSessionKey(row.key) && canDeleteSessionRows([row], mainKey()),
      forkDisabled: host.sessionsLoading || row.modelSelectionLocked === true,
      forkFromLastCompleted: row.hasActiveRun === true,
      mainKey: mainKey(),
      groups: collectKnownSessionGroups(groups ?? [], result?.sessions ?? []),
      currentOwner: row.owner?.actor ?? null,
      extraActions: extraActions(row),
    };
  });

  const apply = (patch: Partial<UiSettings>) => {
    if (!core.inputs.onboarding()) {
      host.applySettings(patch);
    }
  };
  const viewOptions = computed((): SessionViewOption[] => {
    const settings = host.settings;
    const onboarding = core.inputs.onboarding();
    const disabledReason = onboarding ? t("chat.onboardingDisabled") : undefined;
    const bubbles = sources.config().chatBubblesEnabled === true;
    const bubbleKey = host.sessionKey;
    const bubblesOn = isChatBubbleMode(settings, bubbleKey, bubbles, mainKey());
    return [
      ...VIEW_SETTINGS.map(([id, key, label, duringOnboarding, missing]) => {
        const value = settings[key] ?? missing;
        return {
          id,
          label: t(label),
          checked: onboarding && duringOnboarding !== undefined ? duringOnboarding : value,
          disabledReason,
          toggle: () => apply({ [key]: !value }),
        };
      }),
      ...(bubbles
        ? [
            {
              id: "speech-bubbles",
              label: t("chat.view.speechBubbles"),
              checked: bubblesOn,
              disabledReason,
              toggle: () => apply(setChatBubbleMode(settings, bubbleKey, !bubblesOn)),
            },
          ]
        : []),
    ];
  });

  return {
    model,
    viewOptions,
    preferencesBrowserOnly: computed(() => {
      const { canPatch, connected } = runtimeConfig();
      return connected && canPatch === false;
    }),
    owners: owners.choices,
    opened: () => {
      owners.load();
      const row = sources.row();
      if (row) {
        options.loadWorkspace(row);
      }
    },
    run: (action) => {
      const row = sources.row();
      return row && actions.run(action, row);
    },
  };
}

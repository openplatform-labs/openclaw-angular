import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { isIncognitoSessionKey } from "@openclaw-src/shared/incognito-session-key.js";
import type { GatewaySessionRow, SessionBranch } from "@ui/api/types.ts";
import { pathForAgentPanel } from "@ui/app-route-paths.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import type { BoardWidgetPageMenu } from "@ui/components/board/board-widget-cell-options.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import {
  personActivityRouting,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import {
  resolveWorkspaceIconSource,
  type WorkspaceIconSource,
} from "@ui/components/workspace-icon-source.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { resolveGatewayStatus } from "@ui/lib/gateway-status.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveChatAgentIdentity } from "@ui/pages/chat/chat-agent-id.ts";
import { canLoadChatBranches, chatBranchesScopeKey } from "@ui/pages/chat/chat-history-branches.ts";
import type { ChatHeaderSharingSnapshot } from "@ui/pages/chat/chat-header-viewers-snapshot.ts";
import type { ChatBranchesQueryState } from "@ui/pages/chat/chat-history-state.ts";
import {
  createChatMobilePeopleMentions,
  type ChatMobilePeopleMentions,
} from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { readChatPaneHeaderAccess } from "@ui/pages/chat/chat-pane-header-access.ts";
import { resolveChatPaneWorkspace } from "@ui/pages/chat/chat-pane-header-identity.ts";
import { ChatPaneHeaderPeople } from "@ui/pages/chat/chat-pane-header-people.ts";
import { resolveChatPanePlacement } from "@ui/pages/chat/chat-pane-placement.ts";
import { isChatRunWorking } from "@ui/pages/chat/chat-run-working.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { countRunningSubagents } from "@ui/pages/chat/chat-subagent-wait.ts";
import { hasDirectSessionRun, type ChatRunUiStatus } from "@ui/pages/chat/run-lifecycle.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PaneDashboardDefaultAction, PanePanels } from "../../../chat/contracts/pane-panels";
import type {
  PaneHeaderModel,
  PanePlacementControl,
} from "../../../chat/contracts/pane-session-features";
import { storeSignal } from "../../../core/state/store-signal";
import {
  headerPanelActions,
  headerPanelDestinations,
  type HeaderPanelAction,
  type HeaderPanelDestinations,
} from "./header-panels";
import type { PaneSources } from "./pane-parts";
import type { SessionActions } from "./session-actions";
import type { SessionSharing } from "./session-sharing";
import {
  canManageChatSessionSharing,
  type PreparedChatSessionSharing,
} from "./substitutes/session-sharing-shared";

registerChatSessionEnglish();

/** The saved versions of the conversation. Source: ChatSessionVersionsMobileProps. */
export type HeaderVersions = {
  readonly scopeKey: string;
  readonly branches: readonly SessionBranch[];
  readonly query: ChatBranchesQueryState;
  readonly disabledReason: string | null;
  /** False while nothing can be loaded, so a failed read cannot be repeated. */
  readonly canRetry: boolean;
};

/** Everything the header of a pane shows. */
export interface SessionHeaderModel extends PaneHeaderModel {
  readonly sessionColor: string | undefined;
  /** Shown when the sidebar lists agents, since it then does not name the agent. */
  readonly agent: ReturnType<typeof resolveChatAgentIdentity> | undefined;
  readonly workspaceIcon: WorkspaceIconSource | null;
  /** Null when the shell shows the status itself. */
  readonly gatewayStatus: GatewayStatusProps | null;
  readonly narrow: boolean;
  readonly mergedChrome: boolean;
  readonly navDrawerOpen: boolean;
  readonly actionsDisabled: boolean;
  /** Undefined while nothing is known about versions. */
  readonly hasVersions: boolean | undefined;
  readonly versions: HeaderVersions;

  readonly showOwnerChip: boolean;
  readonly ownerViewing: boolean;
  readonly personActivity: PersonActivityRouting;
  /** Other people who look at the session now. */
  readonly viewers: {
    readonly users: readonly PresenceViewer[];
    readonly totalCount?: number;
  } | null;
  readonly people: ChatMobilePeople | undefined;
  readonly peopleMentions: ChatMobilePeopleMentions;

  /** Undefined when the gateway cannot share the session. */
  readonly sharing: PreparedChatSessionSharing | undefined;
  /** Whether the header itself has a sharing control; otherwise it is in the menu. */
  readonly sharingControl: PreparedChatSessionSharing | undefined;
  readonly sharingPlaceholder: ChatHeaderSharingSnapshot | undefined;

  readonly placement: PanePlacementControl;
  readonly runningSubagentCount: number;
  readonly panelActions: readonly HeaderPanelAction[];
  readonly panelDestinations: HeaderPanelDestinations;
  /** Makes the view that is shown the default of the session. */
  readonly dashboardDefault: PaneDashboardDefaultAction | undefined;
  readonly boardWidgetMenu: BoardWidgetPageMenu | undefined;
  /** On the phone layout: the session has a dashboard to open. */
  readonly canOpenDashboard: boolean;
  /** The command in the dialog that continues the session in a terminal. */
  readonly continueInTerminalCommand: string | null;
}

export interface SessionHeader {
  readonly model: Signal<SessionHeaderModel | null>;
  readonly workspaceRoot: Signal<string | null>;
  readonly placementReasons: Signal<ReturnType<typeof resolveChatPanePlacement>>;
  readonly peopleMentions: ChatMobilePeopleMentions;
  loadWorkspace(row: GatewaySessionRow): void;
  /** Refuses with an error in the pane when the version cannot change now. */
  selectVersion(leafEntryId: string): void;
  retryVersions(): void;
  openDetails(source: HTMLElement): void;
  openDashboard(): void;
  openAgentSettings(agentId: string): void;
  openParentSession(sessionKey: string): void;
  /** Name of the computer that the session runs on, if the gateway has it. */
  readMachineName(): Promise<string | undefined>;
}

export function createSessionHeader(
  core: PaneCore,
  panels: PanePanels,
  sources: PaneSources,
  parts: { readonly actions: SessionActions; readonly sharing: SessionSharing },
): SessionHeader {
  const { context, host, inputs } = core;
  const { actions, sharing } = parts;
  const agentsList = storeSignal(context.agents, () => context.agents.state.agentsList);
  const agentIdentity = storeSignal(context.agentIdentity, () => undefined);
  const placementStartup = storeSignal(context.placementStartup, () => undefined);
  const catalog = computed(() => parseCatalogSessionKey(host.sessionKey) !== null);
  const agent = computed(() =>
    agentsList()?.agents.find((candidate) => candidate.id === resolveChatAgentId(host)),
  );
  const personActivity = personActivityRouting(context);
  const people = new ChatPaneHeaderPeople();
  const peopleMentions = createChatMobilePeopleMentions(core.getHumanMentionAccess);
  const cachedChrome = computed(() => core.cachedSessionState()?.chrome);

  const liveWorkspace = computed(() =>
    resolveChatPaneWorkspace({
      session: sources.row(),
      agentWorkspace: agent()?.workspace,
      worktreePaths: actions.worktreePaths(),
      branches: actions.branches(),
      methodAdvertised:
        isGatewayMethodAdvertised(sources.gateway(), "sessions.files.reveal") === true,
      hasAdminAccess: hasOperatorAdminAccess(sources.gateway().hello?.auth ?? null),
    }),
  );
  const workspace = computed(() => {
    const cached = core.cachedSessionStatePending() ? cachedChrome()?.workspace : undefined;
    return { ...liveWorkspace(), ...cached };
  });
  const placementReasons = computed(() =>
    resolveChatPanePlacement({
      gatewaySnapshot: sources.gateway(),
      requiredProfile: agentsList()?.sessionPlacement?.requiredProfile?.id,
      movingKey: core.placement.movingKey(),
      reclaimingKey: core.placement.reclaimingKey(),
      restartingKey: core.placement.restartingKey(),
      row: sources.row(),
    }),
  );
  const access = computed(() => {
    const runStatus: ChatRunUiStatus | null = host.chatRunStatus;
    return readChatPaneHeaderAccess({
      snapshot: sources.gateway(),
      row: sources.row(),
      hasLocalRun: Boolean(host.chatRunId),
      working:
        host.chatSending ||
        isChatRunWorking({
          runActive: hasDirectSessionRun(host),
          queue: host.chatQueue,
          runStatus,
          sessionKey: host.sessionKey,
        }),
      archived: core.archived(),
    });
  });
  const hasVersions = computed(() =>
    core.run.branchQuery().status === "ready"
      ? core.run.branches().length > 1
      : cachedChrome()?.hasVersions || undefined,
  );

  const showsDetails = computed(() => !catalog() && !inputs.compact());

  // ChatPaneHeaderPeople also saves whom it showed, so it cannot run in a computed.
  type People = ReturnType<ChatPaneHeaderPeople["read"]>;
  const peopleState = signal<People | undefined>(undefined);
  effect(() => {
    const snapshot = sources.gateway();
    const row = sources.row();
    const input: Parameters<ChatPaneHeaderPeople["read"]>[0] = {
      host,
      session: row,
      sharing: row && sharing.stateOf(row.key)?.result,
      ownerCount: host.sessionsResult?.owners?.length ?? 0,
      presence: core.presence(),
      selfUser: snapshot.selfUser,
      instanceId: snapshot.client?.instanceId,
      sessionKey: host.sessionKey,
      catalog: catalog(),
      detailsControl: showsDetails() ? core : undefined,
      mentionableUsers: peopleMentions.read()?.result.users,
    };
    const next = untracked(() => people.read(input));
    peopleState.set(next);
  });
  const prepared = computed(() =>
    sharing.prepare(sources.row(), {
      personActivity,
      ownerViewing: peopleState()?.ownerViewing,
      showOwner: peopleState()?.showOwnerChip && !core.mergedChrome() && !showsDetails(),
    }),
  );
  const sharingControl = computed(() => {
    const current = prepared();
    return current &&
      (canManageChatSessionSharing(current.session)
        ? !inputs.viewport()?.narrow && !current.openDisabledReason
        : current.session.visibility === "draft")
      ? current
      : undefined;
  });

  const presentsHeader = computed(() => !inputs.compact() && !inputs.subagentReader());
  effect(() => {
    if (!presentsHeader()) {
      return;
    }
    const row = sources.row();
    const control = sharingControl();
    untracked(() => sharing.rememberPlaceholder(row, control));
  });
  // The next visit shows these before the gateway answers.
  effect(() => {
    const row = sources.row();
    const { label, root } = workspace();
    const versions = hasVersions() ?? false;
    if (
      presentsHeader() &&
      row &&
      !catalog() &&
      !core.cachedSessionStatePending() &&
      sources.gateway().client?.recoveryScopeReady
    ) {
      untracked(() =>
        core.cacheSessionState({
          chrome: { workspace: { root, label }, color: row.color, hasVersions: versions },
        }),
      );
    }
  });

  const canOpenDashboard = () =>
    core.mergedChrome() && panels.resolveBoardView().hasBoard && panels.isBoardPanelAvailable();

  const model = computed((): SessionHeaderModel | null => {
    if (!presentsHeader()) {
      return null;
    }
    const row = sources.row();
    const snapshot = sources.gateway();
    const viewport = inputs.viewport();
    const title = (catalog() ? core.catalogSession()?.name?.trim() : undefined) || core.title();
    const { canReveal, label, root } = workspace();
    const cachedPending = core.cachedSessionStatePending();
    const renaming = actions.renaming();
    const reasons = placementReasons();
    const viewers = peopleState()?.viewers;
    const query = core.run.branchQuery();
    const change = (mode: "move" | "reclaim" | "recover") => () => {
      if (row) {
        void core.placement.change(row, mode);
      }
    };
    placementStartup();
    agentIdentity();
    return {
      title,
      titlePending: !catalog() && !title ? true : undefined,
      session: row,
      sessionColor: catalog()
        ? core.catalogSession()?.color
        : cachedPending && cachedChrome()
          ? cachedChrome()?.color
          : row?.color,
      catalog: catalog(),
      incognito: Boolean(row?.incognito) || isIncognitoSessionKey(host.sessionKey),
      archived: core.archived(),
      agent:
        !catalog() && host.settings.sidebarAgentsMode === "roster"
          ? resolveChatAgentIdentity(host, context)
          : undefined,
      editing: renaming !== null && renaming.key === row?.key,
      renameValue: actions.renameValue(),
      renameDisabledReason: access().renameDisabledReason,
      parentSession: core.live.parentSession(),
      workspaceRoot: root,
      workspaceLabel: label,
      workspaceIcon: resolveWorkspaceIconSource({
        route: "workspaceIcon",
        value: root && host.connected && !inputs.routeResolutionPending() ? row?.key : undefined,
        resourceBasePath: context.resourceBasePath,
        hello: snapshot.hello,
        token: context.gateway.connection.token,
        password: context.gateway.connection.password,
      }),
      branch: liveWorkspace().branch,
      branchSwitchDisabledReason: access().branchSwitchDisabledReason,
      platform: actions.platform(),
      canReveal,
      copiedAction: actions.copiedAction(),
      runStop: core.runStop(),
      gatewayStatus:
        viewport?.gatewayStatus ??
        (core.mergedChrome()
          ? null
          : {
              kind: resolveGatewayStatus(snapshot),
              lastError: snapshot.lastError,
              onRetry: context.gateway.connect,
            }),
      narrow: viewport?.narrow === true,
      mergedChrome: core.mergedChrome(),
      navDrawerOpen: viewport?.navDrawerOpen === true,
      actionsDisabled: !host.connected,
      hasVersions: hasVersions(),
      versions: {
        scopeKey: chatBranchesScopeKey(host) ?? "",
        branches: core.run.branches(),
        query: query.status === "idle" ? { status: "loading" } : query,
        disabledReason: access().branchSwitchDisabledReason,
        canRetry: canLoadChatBranches(host),
      },
      showOwnerChip: peopleState()?.showOwnerChip === true,
      ownerViewing: peopleState()?.ownerViewing === true,
      personActivity,
      viewers: viewers?.length ? { users: viewers, totalCount: peopleState()?.totalCount } : null,
      people: peopleState()?.mobilePeople,
      peopleMentions,
      sharing: prepared(),
      sharingControl: sharingControl(),
      sharingPlaceholder: sharing.placeholder(row, sharingControl()),
      placement: {
        session: row,
        placementStartupStatus: context.placementStartup.get(host.sessionKey),
        placementMoving: reasons.moving,
        placementRestarting: reasons.restarting,
        placementMoveDisabledReason: reasons.moveDisabledReason,
        placementReclaimDisabledReason: reasons.reclaimDisabledReason,
        placementRecoveryDisabledReason: reasons.recoveryDisabledReason,
        onPlacementMove: change("move"),
        onPlacementReclaim: change("reclaim"),
        onPlacementRecover: change("recover"),
      },
      runningSubagentCount: countRunningSubagents({
        ...panels.childRoster(),
        selectedSession: row,
      }),
      panelActions: headerPanelActions(core, panels, sources),
      panelDestinations: headerPanelDestinations(core, panels),
      dashboardDefault: catalog() ? undefined : panels.dashboardDefaultMenuAction(),
      boardWidgetMenu: panels.pageBoardWidgetMenu(),
      canOpenDashboard: canOpenDashboard(),
      continueInTerminalCommand: actions.continueCommand(),
    };
  });

  return {
    model,
    workspaceRoot: computed(() => workspace().root),
    placementReasons,
    peopleMentions,
    loadWorkspace: (row) => {
      const { workspace: root, workspaceGit } = untracked(agent) ?? {};
      void actions.loadWorkspace(row, root, workspaceGit === true);
    },
    selectVersion: (leafEntryId) => {
      const switching = untracked(core.run.access).branchSwitch;
      if (switching.allowed) {
        void core.run.switchBranch(leafEntryId);
      } else {
        core.publishHeaderError(switching.reason, undefined, true);
      }
    },
    retryVersions: () => void core.run.loadBranches({ retry: true }),
    openDetails: (source) => untracked(panels.detailsView)?.open(source),
    openDashboard: () => {
      if (untracked(canOpenDashboard)) {
        panels.showDashboard(false);
        panels.navigateMobileHost({ area: "panels", slot: "dashboard" });
      }
    },
    openAgentSettings: (agentId) =>
      context.navigate("agents", {
        pathname: pathForAgentPanel(agentId, null, context.basePath),
      }),
    openParentSession: (sessionKey) =>
      void untracked(inputs.onPaneSessionChange)?.(untracked(inputs.paneId), sessionKey),
    readMachineName: async () => {
      const row = untracked(sources.row);
      const runner = row?.placement?.state === "active" ? row.placement.runner : undefined;
      const scope = runner?.deviceId ? core.captureConnectionScope() : null;
      if (
        !runner?.deviceId ||
        !scope ||
        !readSessionMethodAccess(context.gateway.snapshot, {
          method: "environments.list",
          requiredScope: "operator.read",
        }).allowed
      ) {
        return undefined;
      }
      try {
        const { requestPlaceCatalog } = await retryControlUiImport(
          () => import("@ui/pages/new-session/cloud-target.ts"),
        );
        const { environments } = await requestPlaceCatalog(scope.client, row?.agentRuntime?.id);
        return core.ownsHeaderOutcomeScope(scope)
          ? environments.find(({ id }) => id === `node:${runner.deviceId}`)?.label
          : undefined;
      } catch (error) {
        core.publishHeaderError(error, scope.headerOutcomeOwner);
        return undefined;
      }
    },
  };
}

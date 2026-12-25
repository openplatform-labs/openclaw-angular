import { computed, untracked, type Signal } from "@angular/core";
import type { ControlUiSessionPullRequestSnapshot } from "@openclaw-src/gateway/control-ui-contract.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { captureChatDetailsSnapshot } from "@ui/pages/chat/chat-details-snapshot.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import type { ChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type { MobileDetailsRoute } from "@ui/pages/chat/chat-mobile-host.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { chatDetailsDockingLayout } from "@ui/pages/chat/chat-snapshot-prewarm.ts";
import { listSubagents } from "@ui/pages/chat/chat-subagent-wait.ts";
import {
  chatPullRequestId,
  publicationPullRequest,
  retainedPublication,
} from "@ui/pages/chat/components/chat-pull-requests.ts";
import {
  getSessionWorkspace,
  isCurrentSessionWorkspace,
  sessionWorkspaceForHost,
  trackSessionCheckoutSidebar,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { resolveSessionDiffSidebarContent } from "@ui/pages/chat/components/chat-session-workspace.ts";
import { sidebarMainPanel } from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PaneMobileDestination, PanePanels } from "../../../chat/contracts/pane-panels";
import type {
  PaneDetailsModel,
  PaneMobileActivities,
} from "../../../chat/contracts/pane-session-features";
import { storeSignal } from "../../../core/state/store-signal";
import type { PaneSources } from "./pane-parts";
import type { HeaderVersions, SessionHeaderModel } from "./session-header";
import type { SessionSharing } from "./session-sharing";
import type { PreparedChatSessionSharing } from "./substitutes/session-sharing-shared";

/** What the detail pages of the phone layout add. The goal page comes from the composer. */
export type SessionDetailsPages = {
  readonly sharing: PreparedChatSessionSharing | undefined;
  readonly people: ChatMobilePeople | undefined;
  readonly peopleMentions: ChatMobilePeopleMentions;
  readonly versions: HeaderVersions | undefined;
  readonly pullRequests:
    | {
        readonly snapshot: ControlUiSessionPullRequestSnapshot | undefined;
        requestRefresh(): boolean;
      }
    | undefined;
};

export interface SessionDetailsModel extends PaneDetailsModel {
  readonly pages: SessionDetailsPages;
  readonly presentation: "desktop" | "mobile" | undefined;
  /** The conversation, and not a panel, is in the main area. */
  readonly conversationMain: boolean;
  /** Nothing is docked beside the conversation. */
  readonly emptySidebar: boolean;
  /** Changes when the space for docked details may have changed. */
  readonly dockingLayout: string;
}

export interface SessionDetails {
  readonly model: Signal<SessionDetailsModel | null>;
  readonly mobileActivities: Signal<PaneMobileActivities>;
}

/** What the session is about: people, machine, changes, pull requests, subagents and files. */
export function createSessionDetails(
  core: PaneCore,
  panels: PanePanels,
  sources: PaneSources,
  parts: {
    readonly sharing: SessionSharing;
    readonly publication: Signal<GitHubPublicationView | undefined>;
    readonly publicationTasks: Signal<GitHubPublicationView[]>;
    readonly header: Signal<SessionHeaderModel | null>;
    readonly peopleMentions: ChatMobilePeopleMentions;
  },
): SessionDetails {
  const { context, host, inputs } = core;
  const { header, sharing } = parts;
  const workspaceRevision = storeSignal(sessionWorkspaceForHost(host), () => undefined);
  const navigation = storeSignal(context.navigation, () => context.navigation.snapshot);

  /** Opens a panel and lets the phone sheet return to where the user was. */
  const goTo = (slot: "detail" | "workspace" | "dashboard") =>
    panels.navigateMobileHost({
      area: "panels",
      slot,
      backTo: untracked(panels.mobileHost)?.destination,
    });

  const environment = computed(() => {
    workspaceRevision();
    const workspace = getSessionWorkspace(host);
    const content = resolveSessionDiffSidebarContent(host);
    if (content?.kind !== "session-diff") {
      return undefined;
    }
    return {
      uncommitted: content.uncommitted,
      onRequestUncommitted: host.connected ? content.requestUncommitted : undefined,
      onOpenUncommitted: (source: HTMLButtonElement) => {
        if (!isCurrentSessionWorkspace(host, workspace) || workspace.diffContent !== content) {
          return;
        }
        const review = {
          ...content,
          presentation: {
            ...content.presentation,
            scopeRequest: { owner: content.owner, scope: { scope: "uncommitted" as const } },
          },
        };
        trackSessionCheckoutSidebar(review);
        workspace.diffContent = review;
        panels.openReview(review, source);
        goTo("detail");
      },
    };
  });

  const outputs = computed(() => {
    const { outputs: source } = core.detailsOutputs();
    return (
      source && {
        ...source,
        onOpenArtifact: (id: string) => {
          source.onOpenArtifact(id);
          goTo("workspace");
        },
        onViewAll: () => {
          if (untracked(panels.sessionPresentation) === "desktop") {
            untracked(panels.detailsView)?.close();
          }
          source.onViewAll();
          goTo("workspace");
        },
        dashboard: source.dashboard && {
          ...source.dashboard,
          onOpen: () => {
            source.dashboard?.onOpen();
            goTo("dashboard");
          },
        },
      }
    );
  });

  const openSubagents = (key: string | null) => {
    panels.showSubagents(key);
    panels.navigateMobileHost({ area: "panels", slot: "subagents", backTo: { area: "details" } });
  };

  const model = computed((): SessionDetailsModel | null => {
    if (parseCatalogSessionKey(host.sessionKey) || inputs.compact()) {
      return null;
    }
    const row = sources.row();
    const layout = panels.layout();
    const base = core.details();
    const progress = core.detailsProgressCardPresentation();
    const progressLoading = core.detailsProgressCardInitialLoading();
    const cached =
      !row?.sessionId || row.sessionId === host.currentSessionId
        ? captureChatDetailsSnapshot(host)
        : undefined;
    const metadata = core.transcriptSession().transcriptMetadata;
    const grants = row ? sharing.toolGrantActions(row) : {};
    const { onClear, onRevoke } = grants;
    const { target, snapshot } = core.repository();
    const presented = header();
    const { navWidth, navCollapsed } = navigation();
    return {
      props: {
        ...base,
        ...core.detailsOutputs(),
        ...panels.childRoster(),
        githubPublication: parts.publication(),
        githubPublicationTasks: parts.publicationTasks(),
        sharing: row && sharing.stateOf(row.key),
        ...(onRevoke
          ? {
              revokeToolGrantDisabledReason: grants.disabledReason,
              onRevokeToolGrant: (identityId: string, tool: string) =>
                void onRevoke(identityId, tool),
            }
          : {}),
        ...(onClear ? { onClearToolGrants: onClear } : {}),
        cachedDetails: cached?.details,
        displayPullRequests: [...core.visibleDetailsPullRequests()],
        sessionFactsReady:
          core.resourceSessionObservation()?.hasObserved === true &&
          host.sessionWorkspaceReadDisabledReason !== undefined,
        onDetailsSnapshot: cached?.write,
        selectedSession:
          row && metadata
            ? { ...row, ...metadata, sessionId: host.currentSessionId ?? undefined }
            : row,
        environment: environment(),
        outputs: outputs(),
        progressCard:
          core.cachedSessionStatePending() && core.cachedSessionState()?.archived
            ? null
            : (progress?.card ?? (progressLoading ? cached?.snapshot.progressCard : null)),
        progressCardIdentity: progress?.identity,
        progressCardLifetime: progress?.lifetime,
        progressCardInitialLoading: progressLoading,
        progressCardError: core.detailsProgressCardError(),
        showTaskProgress: core.showTaskProgress(),
        desktopPresentation: {
          peopleLabel: t("chat.sessionHeader.participants"),
          outputsLabel: t("chat.mobileDetails.outputs"),
          subagentsWorkingLabel: t("chat.subagentsPanel.desktopWorking"),
        },
        onSessionSelect: (key: string) =>
          void untracked(inputs.onPaneSessionChange)?.(untracked(inputs.paneId), key),
        onOpenSubagent: (key: string) => openSubagents(key),
        onOpenSubagents: () => openSubagents(null),
        onOpenProcesses: panels.openProcesses(),
      },
      contentPending:
        core.transcriptHydrationPending() ||
        chatHistoryRequests(host).initialSnapshotHydration?.titlePending === true,
      deferDiscovery: core.sessionDetailsDeferred(),
      pages: {
        sharing: presented?.sharing ?? sharing.prepare(row),
        people: presented?.people,
        peopleMentions: parts.peopleMentions,
        versions: presented?.versions,
        pullRequests: target
          ? {
              snapshot,
              requestRefresh: () => target.store.refresh(target.key),
            }
          : undefined,
      },
      presentation: panels.sessionPresentation(),
      conversationMain: (sidebarMainPanel(layout)?.slot ?? "conversation") === "conversation",
      emptySidebar: !layout.open && layout.columns.length === 0,
      dockingLayout: chatDetailsDockingLayout([
        window.innerWidth,
        navWidth,
        navCollapsed,
        context.theme.settings.chatSplitLayout,
        inputs.paneId(),
        layout,
      ]),
    };
  });

  const openPage = (details: MobileDetailsRoute, title: string, source?: HTMLElement) => {
    const destination: PaneMobileDestination = {
      area: "details",
      ...(details.kind === "task-progress" || details.kind === "people"
        ? { backTo: { area: "details" as const } }
        : {}),
      page: {
        key: "id" in details ? details.id : details.kind,
        title: details.kind === "publication" ? t("chat.pullRequests.publishPr") : title,
        details,
      },
    };
    panels.navigateMobileHost(destination, source);
  };
  const mobileActivities = computed((): PaneMobileActivities => {
    const publication = parts.publication();
    const { pullRequests, pullRequestsBranch, pullRequestsBranchDismissed } = core.details();
    return {
      onOpenGoal: (source) => openPage({ kind: "goal" }, t("sessionsView.goal"), source),
      onOpenSubagents: () => {
        const working = listSubagents({
          ...untracked(panels.childRoster),
          selectedSession: untracked(sources.row),
        }).filter(({ status }) => status === "running" || status === "waiting");
        panels.showSubagents(working.length === 1 ? (working[0]?.key ?? null) : null);
      },
      onOpenProgress: (source) =>
        openPage({ kind: "task-progress" }, t("sessionProgressCard.composerTitle"), source),
      onOpenPullRequest: (request) =>
        openPage({ kind: "pull-request", id: chatPullRequestId(request) }, request.title),
      publication: publication && {
        eligible: Boolean(
          ((!pullRequestsBranchDismissed && pullRequestsBranch) ||
            retainedPublication(publication)) &&
          !publicationPullRequest(publication, pullRequests ?? []),
        ),
        onOpen: (source) =>
          openPage({ kind: "publication" }, t("chat.activityPills.publication.review"), source),
      },
    };
  });

  return { model, mobileActivities };
}

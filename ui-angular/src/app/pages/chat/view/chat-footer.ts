import { computed, linkedSignal, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ExecApprovalDecision, ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { orderSessionPullRequests } from "@ui/lib/session-pull-request-presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import { hasTerminalRunStatus, isChatRunWorking } from "@ui/pages/chat/chat-run-working.ts";
import { listSubagents } from "@ui/pages/chat/chat-subagent-wait.ts";
import type { ChatActivityPillsProps } from "@ui/pages/chat/components/chat-activity-pills-types.ts";
import { publicationOutsidePills } from "@ui/pages/chat/components/chat-activity-pills-visibility.ts";
import { hasChatPullRequests } from "@ui/pages/chat/components/chat-pull-requests.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import type { PaneChatProps } from "../pane";
import { visibleBanner } from "./chat-notices";
import type { ChatViewFrame } from "./chat-view-frame";

registerEnglishCatalog(registerChatSessionSharingEnglish);

const COLLAPSED_PUBLICATIONS = 3;

/** For the card that asks to allow a command: `ExecApprovalCardProps` of ui/src. */
export type InlineApproval = {
  readonly approval: ExecApprovalRequest;
  readonly sourceSession: GatewaySessionRow | undefined;
  readonly nodeDisplayName: string | undefined;
  /** How many others wait. */
  readonly pendingCount: number;
  readonly onOpenPending: ((opener: HTMLButtonElement) => void) | undefined;
  readonly busy: boolean;
  readonly connected: boolean;
  readonly canGrant: boolean;
  readonly error: string | null;
  readonly variant: "inline";
  readonly presentation: "mobile" | undefined;
  readonly onDecision: (approvalId: string, decision: ExecApprovalDecision) => unknown;
};

export type PublicationRow = {
  readonly key: unknown;
  readonly branch: string | undefined;
  readonly publication: GitHubPublicationView;
};

export type ChatFooterOptions = AdapterOptions & {
  frame: ChatViewFrame;
  /** The conversation is on screen. */
  presented: () => boolean;
};

const waitsForAnswer = (view: GitHubPublicationView) =>
  view.result?.status === "needs_confirmation";

/**
 * What stands above and around the composer: approvals, pull requests, publications, suggestions,
 * activity and the sign-in of the shared browser. Port of the footer in
 * ui/src/pages/chat/chat-view.tsx and of chat-footer-session-notices.tsx.
 */
export function createChatFooter(options: ChatFooterOptions) {
  const injector = adapterInjector(createChatFooter, options);
  const { frame } = options;
  const { props } = frame;
  const presented = computed(options.presented);
  const gateway = subscribableSignal(
    () => props().contextGateway,
    (owner) => owner.snapshot,
    { injector },
  );

  /** The cards of the session belong here only while the details beside the chat are not there. */
  const showSessionCards = computed(() => {
    const { detailsEnabled, hideComposerSessionCards } = props();
    return !detailsEnabled && !hideComposerSessionCards;
  });
  const artifactKey = computed(() =>
    scopedSessionArtifactKey(props().sessionKey, props().currentAgentId ?? undefined),
  );
  const activities = computed((): ChatActivityPillsProps | undefined => {
    const chat = props();
    const { mobileActivities: open, selectedSession, progressCard, githubPublication } = chat;
    if (!open) {
      return undefined;
    }
    const goal = selectedSession?.goal;
    return {
      presented: presented(),
      navigate: !chat.mobileComposer,
      approvalPending: Boolean(chat.inlineApproval),
      subagents: { activities: listSubagents(chat), onOpen: open.onOpenSubagents },
      goal: goal && {
        onOpen: open.onOpenGoal,
        value: goal,
        goalRunState: selectedSession.goalRunState,
        pending: chat.goalPending,
      },
      progress: progressCard
        ? {
            card: progressCard,
            pane: chat,
            hasActiveRun: isChatRunWorking(chat),
            refresh: chat.progressCardRefresh?.state,
            onOpen: open.onOpenProgress,
          }
        : undefined,
      pullRequests: {
        items: orderSessionPullRequests(chat.pullRequests ?? []),
        status: chat.pullRequestsStatus ?? "ready",
        onOpen: open.onOpenPullRequest,
      },
      publication:
        githubPublication && open.publication?.eligible
          ? { view: githubPublication, onOpen: open.publication.onOpen }
          : undefined,
    };
  });

  const approvalCard = (
    { inlineApproval: approval, onApprovalDecision, ...chat }: PaneChatProps,
    presentation: InlineApproval["presentation"],
  ): InlineApproval | undefined =>
    approval && onApprovalDecision
      ? {
          approval,
          sourceSession: frame.approvalSourceSession(),
          nodeDisplayName: chat.approvalNodeNames?.get(approval.request.nodeId ?? ""),
          pendingCount: chat.approvalPendingCount,
          onOpenPending: chat.onOpenPendingApprovals,
          busy: chat.approvalBusy ?? false,
          connected: chat.connected,
          canGrant: chat.approvalCanGrant,
          error: chat.approvalErrors?.get(approval.id) ?? null,
          variant: "inline",
          presentation,
          onDecision: onApprovalDecision,
        }
      : undefined;

  /** Those that wait for the user first, so that older failures do not hide them. */
  const publications = computed((): GitHubPublicationView[] => {
    const { githubPublication, githubPublicationTasks } = props();
    const all = [
      ...(githubPublication && waitsForAnswer(githubPublication) ? [githubPublication] : []),
      ...githubPublicationTasks,
    ];
    return [...all.filter(waitsForAnswer), ...all.filter((view) => !waitsForAnswer(view))];
  });
  const publicationsOpen = linkedSignal({
    source: () => publications().length > 0,
    computation: () => false,
  });

  /** Without what the activity buttons show already. */
  const pullRequestRows = (shown: ChatActivityPillsProps | undefined) => {
    if (!showSessionCards()) {
      return undefined;
    }
    const chat = props();
    const rows = {
      pullRequests: shown?.pullRequests ? [] : (chat.pullRequests ?? []),
      branch: shown?.publication ? undefined : chat.pullRequestsBranch,
      branchDismissed: chat.pullRequestsBranchDismissed,
      publication: publicationOutsidePills(shown, chat.githubPublication),
    };
    return hasChatPullRequests({ ...rows, publishedOnly: false })
      ? {
          ...rows,
          gateway: chat.pullRequestsGateway,
          sessionId: chat.pullRequestsSessionId,
          sessionKey: artifactKey(),
          presented: chat.presented,
          status: chat.pullRequestsStatus ?? "ready",
          onDismiss: chat.onDismissPullRequest,
          onDismissBranch: chat.onDismissPullRequestsBranch,
          onOpenSessionDiff: chat.onOpenSessionDiff,
        }
      : undefined;
  };

  return {
    artifactKey,
    activities,
    /** Undefined: hide the sign-in of the browser that the agent uses. */
    browserSignIn: computed(() => {
      const snapshot = gateway();
      return presented() && snapshot && isBrowserPanelAvailable(snapshot)
        ? { sessionKey: artifactKey() }
        : undefined;
    }),
    /** Above the composer. On a phone it stands in the composer instead: `mobileApproval`. */
    approval: computed(() =>
      props().mobileComposer ? undefined : approvalCard(props(), undefined),
    ),
    mobileApproval: computed(() =>
      props().mobileComposer ? approvalCard(props(), "mobile") : undefined,
    ),
    /** For the list of pull requests. */
    pullRequests: computed(() => pullRequestRows(activities())),
    publications: computed(() => {
      const all = publications();
      const expanded = publicationsOpen();
      const rows = (expanded ? all : all.slice(0, COLLAPSED_PUBLICATIONS)).map(
        (publication): PublicationRow => ({
          key: publication.result?.requestId ?? publication.readiness.retired,
          branch: publication.confirmation?.branch ?? publication.branch,
          publication,
        }),
      );
      return {
        rows,
        /** The button below the rows. Undefined when all of them fit. */
        toggle:
          all.length > COLLAPSED_PUBLICATIONS
            ? {
                expanded,
                label: expanded
                  ? t("chat.messages.showLess")
                  : t("chat.sessionSuggestions.more", {
                      count: String(all.length - COLLAPSED_PUBLICATIONS),
                    }),
                run: () => publicationsOpen.set(!expanded),
              }
            : undefined,
      };
    }),
    /** Messages that others proposed. Undefined without any. */
    suggestions: computed(() => {
      const chat = props();
      return chat.sessionSuggestions.length > 0
        ? {
            suggestions: chat.sessionSuggestions,
            role: chat.sessionSuggestionRole,
            onClose: chat.onCloseSessionSuggestion,
            liveResolutions: chat.sessionSuggestionLiveResolutions,
            messages: chat.messages,
            busyIds: chat.sessionSuggestionBusyIds,
            archived: chat.sessionSuggestionsArchived,
            canResolve: chat.canResolveSessionSuggestions,
            onResolve: chat.onResolveSessionSuggestion,
          }
        : undefined;
    }),
    /** The progress card stands in the composer, unless a button opens it elsewhere. */
    progress: computed(() => {
      const { progressCard, progressCardInitialLoading } = props();
      const shown = showSessionCards() && !activities()?.progress;
      return {
        progressCard: shown ? progressCard : null,
        progressCardInitialLoading: shown && progressCardInitialLoading,
      };
    }),
    /**
     * What stays when a plugin draws the composer, in place of `approval`, `mobileApproval`,
     * `pullRequests` and `progress`. The activity buttons are a part of our composer, so what
     * they show stands here.
     */
    companion: computed(() => {
      const chat = props();
      return {
        approval: approvalCard(chat, undefined),
        pullRequests: pullRequestRows(undefined),
        /** Why the user cannot write here. */
        guidance: visibleBanner(chat.disabledBanner, "above-composer"),
        canStop: Boolean(chat.canAbort && chat.onAbort) && !hasTerminalRunStatus(chat.runStatus),
        /** The comments on selected text that go with the next message. */
        annotations: !chat.suggestionComposer,
        annotationsDisabled: !chat.canSend,
        recovery: chat.composerRecovery,
      };
    }),
  };
}

export type ChatFooter = ReturnType<typeof createChatFooter>;

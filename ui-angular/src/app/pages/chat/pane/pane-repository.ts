import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import {
  SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
  type ControlUiSessionBranch,
  type ControlUiSessionPullRequest,
  type ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationContext } from "@ui/app/context.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { displaySessionPullRequests } from "@ui/lib/session-pull-request-presentation.ts";
import {
  sessionGitHubRepository,
  sessionPullRequestsForGateway,
  summarizeSessionPullRequests,
} from "@ui/lib/session-pull-requests.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import { retirePullRequestRefreshes } from "@ui/pages/chat/chat-pull-request-refresh.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import {
  chatBranchId,
  chatPullRequestId,
  dismissChatPullRequest,
  listDismissedChatPullRequests,
} from "@ui/pages/chat/components/chat-pull-requests.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";
import type { PaneConnection } from "./pane-connection";
import type { PaneState } from "./pane-state";

type Repository = PaneCore["repository"] extends Signal<infer T> ? Omit<T, "snapshot"> : never;

/** Branch and pull requests of the session. */
export interface PaneRepository {
  readonly repository: PaneCore["repository"];
  readonly snapshot: Signal<ControlUiSessionPullRequestSnapshot | undefined>;
  /** Without those that the reader dismissed. */
  readonly visible: Signal<ControlUiSessionPullRequest[]>;
  readonly visibleDetails: PaneCore["visibleDetailsPullRequests"];
  readonly branchDismissed: Signal<boolean>;
  /** Watches the session, and with `refresh` reads again. True when that read was admitted. */
  refresh(options?: { refresh?: boolean; automatic?: boolean }): boolean;
  dismiss(pullRequest: Parameters<typeof chatPullRequestId>[0]): void;
  dismissBranch(branch: ControlUiSessionBranch): void;
  /** The pane is hidden. */
  unwatch(): void;
  /** For another connection. */
  reset(): void;
}

/** Port of the pull request part of ui/src/pages/chat/chat-pane-session.ts. */
export function createPaneRepository(options: {
  context: ApplicationContext;
  state: PaneState;
  connection: PaneConnection;
}): PaneRepository {
  const { context, connection } = options;
  const { host, presented, alive } = options.state;
  const store = sessionPullRequestsForGateway(context.gateway);
  const owner = {};
  const repository = signal<Repository>({ target: null, dismissedIds: new Set() });
  let previous: ReturnType<typeof sessionGitHubRepository> = null;

  const unwatch = () => store.unwatch(owner);
  const clear = () => {
    previous = null;
    repository.set({ target: null, dismissedIds: new Set() });
  };

  const refresh = (request: { refresh?: boolean; automatic?: boolean } = {}): boolean => {
    if (!alive() || !presented()) {
      unwatch();
      return false;
    }
    const scope = connection.captureConnectionScope();
    const { sessionKey } = host;
    if (
      !scope ||
      !sessionKey.trim() ||
      parseCatalogSessionKey(sessionKey) ||
      !canCallGatewayMethod(
        context.gateway.snapshot,
        SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
        "operator.read",
      )
    ) {
      if (scope) {
        unwatch();
      }
      previous = null;
      repository.update((current) => ({ ...current, target: null }));
      return false;
    }
    const { sessions } = scope;
    const epoch = sessions.capturePullRequestEpoch(sessionKey);
    const key = scopedSessionArtifactKey(
      sessionKey,
      scopedAgentParamsForSession(host, sessionKey).agentId ?? resolveChatAgentId(host),
    );
    store.watch(owner, [key], { foreground: true, automatic: true });
    const admitted = request.refresh === true && store.refresh(key, request);
    const result = store.get(key);
    if (!connection.isConnectionScopeCurrent(scope) || sessionKey !== host.sessionKey) {
      return admitted;
    }
    if (!result) {
      if (previous) {
        sessions.setPullRequestSummary(sessionKey, undefined, epoch);
      }
      clear();
      return admitted;
    }
    const next = sessionGitHubRepository(result);
    const changed =
      previous != null &&
      next !== null &&
      (previous.owner !== next.owner || previous.repo !== next.repo);
    previous = next;
    const current = repository();
    const dismissed = listDismissedChatPullRequests(sessionKey);
    const sameDismissed =
      current.dismissedIds.size === dismissed.size &&
      [...dismissed].every((id) => current.dismissedIds.has(id));
    if (current.target?.key !== key || !sameDismissed) {
      repository.set({
        target: current.target?.key === key ? current.target : { store, key },
        dismissedIds: sameDismissed ? current.dismissedIds : dismissed,
      });
    }
    // An empty answer under a rate limit says nothing about the pull requests that were known.
    if (
      result.discardPrevious ||
      !result.rateLimited ||
      result.pullRequests.length > 0 ||
      changed
    ) {
      sessions.setPullRequestSummary(
        sessionKey,
        summarizeSessionPullRequests(result.pullRequests, sessions.pullRequestSummary(sessionKey)),
        epoch,
      );
    }
    return admitted;
  };

  const published = storeSignal(store, () => undefined);
  const stop = store.subscribe(() => untracked(() => refresh()));
  inject(DestroyRef).onDestroy(() => {
    stop();
    unwatch();
  });

  const snapshot = computed(() => {
    published();
    const { target } = repository();
    return target?.store.get(target.key);
  });
  const dismissId = (id: string) =>
    untracked(() => {
      if (host.sessionKey) {
        const dismissedIds = dismissChatPullRequest(host.sessionKey, id);
        repository.update((current) => ({ ...current, dismissedIds }));
      }
    });

  return {
    repository: computed(() => ({ ...repository(), snapshot: snapshot() })),
    snapshot,
    visible: computed(() => {
      const { dismissedIds } = repository();
      return (snapshot()?.pullRequests ?? []).filter(
        (pullRequest) => !dismissedIds.has(chatPullRequestId(pullRequest)),
      );
    }),
    visibleDetails: computed(() => {
      const { dismissedIds } = repository();
      return displaySessionPullRequests(snapshot()).filter(
        (pullRequest) => !dismissedIds.has(chatPullRequestId(pullRequest)),
      );
    }),
    branchDismissed: computed(() => {
      const branch = snapshot()?.branch;
      return branch !== undefined && repository().dismissedIds.has(chatBranchId(branch));
    }),
    refresh: (request) => untracked(() => refresh(request)),
    dismiss: (pullRequest) => dismissId(chatPullRequestId(pullRequest)),
    dismissBranch: (branch) => dismissId(chatBranchId(branch)),
    unwatch,
    reset: () =>
      untracked(() => {
        retirePullRequestRefreshes(host);
        unwatch();
        clear();
      }),
  };
}

import { computed, effect, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import type { SessionCatalogPullRequestSummary } from "@openclaw/gateway-protocol/schema/sessions-catalog";
import { SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD } from "@openclaw-src/gateway/control-ui-contract.ts";
import { operatorScopeSatisfied } from "@openclaw-src/shared/operator-scope-compat.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import {
  sessionPullRequestsForGateway,
  summarizeSessionPullRequests,
} from "@ui/lib/session-pull-requests.ts";
import type { SessionCapability } from "@ui/lib/sessions/index.ts";
import { parseAgentSessionKey, scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { parkedSignal } from "../../../core/adapters/owner-signal";

type Store = ReturnType<typeof sessionPullRequestsForGateway>;
type Snapshot = NonNullable<ReturnType<Store["get"]>>;

type Scope = {
  gateway: ApplicationGateway;
  client: ApplicationGateway["snapshot"]["client"];
  agentId: string;
  sessions: SessionCapability | undefined;
  /** The operator may read everything, so a summary from the catalog may be shown too. */
  broad: boolean;
};

type Watch = {
  scope: Scope;
  store: Store;
  scopedKey(sessionKey: string): string;
  show(rows: readonly SidebarRecentSession[]): void;
};

type Indicator = {
  summary: SessionCatalogPullRequestSummary | undefined;
  worktreeId: string;
  count: number | undefined;
  branchKnown: boolean;
};

export type SessionPullRequestIndicatorOptions = AdapterOptions & {
  connected: () => boolean;
  presented: () => boolean;
  rows: () => readonly SidebarRecentSession[];
  selectedAgentId: () => string;
  gateway: () => ApplicationGateway | undefined;
  sessions: () => SessionCapability | undefined;
};

/**
 * Pull request state of the rows on screen. Replaces
 * ui/src/components/app-sidebar-session-pr-indicators.ts. The options are read reactively.
 */
export function createSessionPullRequestIndicators(options: SessionPullRequestIndicatorOptions) {
  const injector = adapterInjector(createSessionPullRequestIndicators, options);
  const access = computed(
    () => {
      const gateway = options.gateway();
      return {
        gateway,
        client: gateway?.snapshot.client,
        readable: Boolean(
          gateway &&
          canCallGatewayMethod(
            gateway.snapshot,
            SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
            "operator.read",
          ),
        ),
        broad: Boolean(
          gateway &&
          operatorScopeSatisfied("operator.read", gateway.snapshot.hello?.auth?.scopes ?? []),
        ),
      };
    },
    { equal: sameScope },
  );
  const rows = computed(() => options.rows().filter((row) => !row.isChild));
  const scope: Signal<Scope | null> = computed(
    () => {
      const { gateway, client, readable, broad } = access();
      return gateway && readable && options.connected()
        ? {
            gateway,
            client: client ?? null,
            agentId: options.selectedAgentId(),
            sessions: options.sessions(),
            broad,
          }
        : null;
    },
    { equal: sameScope },
  );
  const watch = signal<Watch | null>(null);
  const revision = signal(0);

  effect(
    (onCleanup) => {
      const current = scope();
      if (!current) {
        return;
      }
      const opened = untracked(() =>
        openWatch(current, () => revision.update((value) => value + 1)),
      );
      watch.set(opened.watch);
      onCleanup(() => {
        opened.close();
        watch.update((active) => (active === opened.watch ? null : active));
      });
    },
    { injector },
  );
  effect(
    () => {
      revision();
      const active = watch();
      const visible = rows();
      untracked(() => active?.show(visible));
    },
    { injector },
  );

  const indicators = linkedSignal<
    { active: Watch | null; visible: readonly SidebarRecentSession[]; revision: number },
    { active: Watch | null; entries: ReadonlyMap<string, Indicator> }
  >({
    source: () => {
      const active = watch();
      // Until the effect has followed a new scope, the old one no longer answers.
      return {
        active: active?.scope === scope() ? active : null,
        visible: rows(),
        revision: revision(),
      };
    },
    computation: ({ active, visible }, previous) => {
      const known =
        previous && previous.value.active === active ? previous.value.entries : new Map();
      return { active, entries: readIndicators(active, visible, known) };
    },
  });
  const presentation = parkedSignal(
    () => ({ ...access(), entries: indicators().entries }),
    options.presented,
  );

  return {
    /** Undefined while the number is not known. */
    count(sessionKey: string): number | undefined {
      const { readable, entries } = presentation();
      return readable ? entries.get(sessionKey)?.count : undefined;
    },
    /** `initial` is the summary that came with the session list. */
    summary(
      sessionKey: string,
      worktreeId: string,
      initial?: SessionCatalogPullRequestSummary,
    ): SessionCatalogPullRequestSummary | undefined {
      const { readable, broad, entries } = presentation();
      if (!readable) {
        return worktreeId ? undefined : initial;
      }
      const listed = broad || !worktreeId ? initial : undefined;
      const entry = entries.get(sessionKey);
      return entry?.worktreeId === worktreeId
        ? (entry.summary ?? (entry.branchKnown ? undefined : listed))
        : listed;
    },
  };
}

export type SessionPullRequestIndicators = ReturnType<typeof createSessionPullRequestIndicators>;

function openWatch(scope: Scope, changed: () => void): { watch: Watch; close(): void } {
  const store = sessionPullRequestsForGateway(scope.gateway);
  const owner = {};
  const scopedKey = (key: string) =>
    scopedSessionArtifactKey(key, parseAgentSessionKey(key)?.agentId ?? scope.agentId);
  let visible: readonly SidebarRecentSession[] = [];
  const seen = new Set<string>();
  /** A result that disappears retires the summary that the session list still carries. */
  const reconcileRemoved = () => {
    for (const { key } of visible) {
      const snapshot = store.get(scopedKey(key));
      if (!snapshot && seen.delete(key)) {
        scope.sessions?.setPullRequestSummary(
          key,
          undefined,
          scope.sessions.capturePullRequestEpoch(key),
        );
      } else if (snapshot && (snapshot.status === "ready" || hasRequests(snapshot))) {
        seen.add(key);
      }
    }
  };
  const stop = store.subscribe(() => {
    reconcileRemoved();
    changed();
  });
  return {
    watch: {
      scope,
      store,
      scopedKey,
      show(rows) {
        visible = rows;
        const keys = new Set(rows.map((row) => row.key));
        for (const key of seen) {
          if (!keys.has(key)) {
            seen.delete(key);
          }
        }
        store.watch(
          owner,
          rows.map((row) => scopedKey(row.key)),
          { passive: true },
        );
        reconcileRemoved();
      },
    },
    close() {
      stop();
      store.unwatch(owner);
    },
  };
}

function hasRequests({ pullRequests, taskPullRequests }: Snapshot): boolean {
  return pullRequests.length > 0 || Boolean(taskPullRequests?.length);
}

function readIndicators(
  active: Watch | null,
  rows: readonly SidebarRecentSession[],
  known: ReadonlyMap<string, Indicator>,
): ReadonlyMap<string, Indicator> {
  const entries = new Map<string, Indicator>();
  for (const row of active ? rows : []) {
    const snapshot = active?.store.get(active.scopedKey(row.key));
    if (!snapshot) {
      continue;
    }
    const prior = known.get(row.key);
    if (!snapshot.discardPrevious && snapshot.status !== "ready" && !hasRequests(snapshot)) {
      // Still loading, or failed: what was shown stays.
      if (prior) {
        entries.set(row.key, prior);
      }
      continue;
    }
    entries.set(row.key, readIndicator(row, snapshot, prior));
  }
  return entries;
}

function readIndicator(
  row: SidebarRecentSession,
  snapshot: Snapshot,
  prior: Indicator | undefined,
): Indicator {
  const { pullRequests, taskPullRequests = [], pullRequestCount, taskPullRequestCount } = snapshot;
  const worktreeId = row.worktreeId ?? "";
  const branchKnown =
    snapshot.discardPrevious === true ||
    snapshot.branchRead !== false ||
    pullRequestCount !== undefined ||
    pullRequests.length > 0 ||
    (prior?.worktreeId === worktreeId && prior.branchKnown);
  const urls = new Set([...pullRequests, ...taskPullRequests].map((request) => request.url));
  return {
    summary: summarizeSessionPullRequests(
      [
        ...pullRequests,
        ...taskPullRequests.flatMap((task) => (task.pullRequest ? [task.pullRequest] : [])),
      ],
      prior?.summary,
    ),
    worktreeId,
    branchKnown,
    count:
      !branchKnown && pullRequests.length === 0 && !taskPullRequestCount
        ? undefined
        : (pullRequestCount ?? Math.max(urls.size, taskPullRequestCount ?? 0)),
  };
}

import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  projectGitHubPublication,
  projectGitHubPublicationTasks,
} from "@ui/lib/reactive/github-publication.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import {
  synchronizeChatPanePublication,
  syncPublicationTasks,
} from "@ui/pages/chat/chat-pane-publication.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { hasAbortableSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import { workspaceResultConflictFromPlacement } from "@ui/pages/chat/workspace-conflict.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PaneSources } from "./pane-parts";

export interface SessionPublication {
  /** Undefined when the gateway cannot publish the work of this session. */
  readonly view: Signal<GitHubPublicationView | undefined>;
  /** Publications by background sessions of this conversation that have something to say. */
  readonly tasks: Signal<GitHubPublicationView[]>;
}

/** Publishes the branch of a session as a pull request. */
export function createSessionPublication(
  core: PaneCore,
  panels: PanePanels,
  sources: PaneSources,
): SessionPublication {
  const { context, host } = core;
  const publication = projectGitHubPublication();
  const tasks = projectGitHubPublicationTasks();
  const bound = signal(publication.binding);
  const synchronized = signal(0);
  let wasActive = false;

  /** The worktree was looked at and has no pull request yet. */
  const worktreeWithoutPr = computed(() => {
    const { target, snapshot } = core.repository();
    const row = sources.row();
    return Boolean(
      row?.worktree &&
      target?.key === scopedSessionArtifactKey(row.key, row.agentId) &&
      snapshot?.status === "ready" &&
      snapshot.repository &&
      snapshot.branchRead !== false &&
      !snapshot.branch &&
      snapshot.pullRequests.length === 0,
    );
  });
  /** Changes when a publication reports something itself. */
  const reported = computed(() => [publication.read(worktreeWithoutPr()), tasks.read()]);

  const readRow = () => {
    const row = untracked(sources.row);
    return (
      row && {
        ...row,
        agentId: row.agentId ?? resolveChatAgentId(host) ?? undefined,
        archived: untracked(core.archived),
      }
    );
  };

  effect(() => {
    const gatewaySnapshot = sources.gateway();
    const row = sources.row();
    const rows = panels.childRoster().subagentSessions;
    const participationBlocked = core.run.participationBlocked();
    // The binding reads these through callbacks.
    core.connectionGeneration();
    core.archived();
    core.presented();
    core.sessionDetailsDeferred();
    // What it reported can let it read its options again, or settle a task.
    reported();
    const runActive = hasAbortableSessionRun(host);
    const runEnded = wasActive && !runActive;
    wasActive = runActive;
    untracked(() => {
      const scope = core.captureConnectionScope();
      const presentation = {
        publications: context.sessions.githubPublication,
        gatewaySnapshot,
        isScopeCurrent: scope ? () => core.isConnectionScopeCurrent(scope) : undefined,
        isPresented: () => untracked(() => core.presented() && !core.sessionDetailsDeferred()),
        participationBlocked,
      };
      synchronizeChatPanePublication({
        ...presentation,
        holder: publication,
        readRow,
        runActive,
        workspaceConflict: Boolean(workspaceResultConflictFromPlacement(row?.placement)),
      });
      bound.set(publication.binding);
      syncPublicationTasks(tasks, () => [...rows], presentation, runEnded);
      synchronized.update((value) => value + 1);
    });
  });
  // A published pull request that is closed, or left for another branch, makes room for the next.
  effect(() => {
    const { snapshot } = core.repository();
    const binding = bound();
    if (!snapshot?.branch || !core.presented() || core.sessionDetailsDeferred()) {
      return;
    }
    const published = binding?.result?.status === "published" ? binding.result : undefined;
    const pullRequest =
      published && snapshot.pullRequests.find((candidate) => candidate.url === published.url);
    if (
      published &&
      (snapshot.branch.branch !== published.branch ||
        (pullRequest && pullRequest.state !== "open" && pullRequest.state !== "draft"))
    ) {
      untracked(() => binding?.reset());
    }
  });
  inject(DestroyRef).onDestroy(() => {
    publication.binding?.detach();
    publication.dispose();
    tasks.dispose();
  });

  // A view contains the rights and the row that it was synchronized with last.
  const current = <T>(read: () => T) =>
    computed(
      () => {
        synchronized();
        return read();
      },
      { equal: () => false },
    );
  return {
    view: current(() => publication.read(worktreeWithoutPr())),
    tasks: current(() => tasks.read()),
  };
}

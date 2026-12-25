import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { parseAgentSessionKey, scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import type { SwarmRosterHydrator } from "@ui/lib/sessions/swarm-roster.ts";
import type { PaneChildRoster } from "../../../chat/contracts";
import type { PanelScope } from "./panel-scope";

const loadSwarmRoster = () => import("@ui/lib/sessions/swarm-roster.ts");

/** Follows the subagents of the conversation. Background work: it waits for the transcript. */
export function createChildRoster(scope: PanelScope) {
  const { core, context, host } = scope;
  /** What the connection bootstrap knows this queue by. */
  const queueOwner = {};
  const revision = signal(0);
  let hydrator: SwarmRosterHydrator | null = null;
  let stop: (() => void) | undefined;

  const publish = () => revision.update((value) => value + 1);
  const dispose = () => {
    stop?.();
    stop = undefined;
    if (hydrator) {
      hydrator.dispose();
      hydrator = null;
      publish();
    }
  };

  const hydrate = ({
    SwarmRosterHydrator: Hydrator,
  }: Awaited<ReturnType<typeof loadSwarmRoster>>) => {
    if (!core.alive() || !core.presented()) {
      return;
    }
    const target = core.resolveChatReadTarget();
    if (!target) {
      dispose();
      return;
    }
    const { client, connectionEpoch: sourceEpoch } = host;
    if (!client) {
      return;
    }
    const { sessionKey: parentKey, agentId } = target;
    if (!host.connected) {
      dispose();
      return;
    }
    const isCurrent = () => {
      const current = core.resolveChatReadTarget();
      return (
        core.alive() &&
        core.presented() &&
        host.client === client &&
        host.connectionEpoch === sourceEpoch &&
        current?.sessionKey === parentKey &&
        current.agentId === agentId
      );
    };
    if (!hydrator) {
      hydrator = new Hydrator();
      stop = hydrator.subscribe(publish);
    }
    hydrator.update({
      sessions: context.sessions,
      parentKey,
      agentId,
      sourceEpoch,
      readParent: (refresh) =>
        context.sessions
          .describe(
            { key: parentKey, ...(parseAgentSessionKey(parentKey) ? {} : { agentId }) },
            { client, refresh },
          )
          .then((result) => result.session ?? null),
      currentRows: () => (isCurrent() ? (host.sessionsResult?.sessions ?? []) : []),
    });
    publish();
  };

  const refresh = () => {
    void loadSwarmRoster()
      .then((swarm) =>
        core.alive()
          ? context.connectionBootstrap.run(
              queueOwner,
              async () => untracked(() => hydrate(swarm)),
              { background: true },
            )
          : undefined,
      )
      // The roster is an addition to the conversation; the next event asks for it again.
      .catch(() => undefined);
  };

  const stopConfig = context.runtimeConfig.subscribe(refresh);
  inject(DestroyRef).onDestroy(() => {
    stopConfig();
    context.connectionBootstrap.cancelQueued(queueOwner);
    dispose();
  });

  const roster: Signal<PaneChildRoster> = computed(() => {
    revision();
    const target = core.resolveChatReadTarget();
    const current = target ? hydrator : null;
    return {
      subagentSessions: current?.rows ?? [],
      subagentSessionsHydrated: current?.hydrated ?? false,
      subagentSessionsUnavailable: current?.childrenUnavailable ?? false,
      subagentSessionsPending: current?.pendingChildRead ?? false,
      subagentParentKey: target
        ? scopedSessionArtifactKey(target.sessionKey, target.agentId)
        : undefined,
    };
  });

  return { roster, refresh, dispose };
}

export type ChildRoster = ReturnType<typeof createChildRoster>;

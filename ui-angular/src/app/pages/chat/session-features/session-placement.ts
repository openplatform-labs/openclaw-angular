import { signal, untracked } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { dismissChatError } from "@ui/pages/chat/chat-pane-state.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore, PanePlacement } from "../../../chat/contracts/pane-core";

type PlacementHost = Pick<
  PaneCore,
  "host" | "captureConnectionScope" | "ownsHeaderOutcomeScope" | "publishHeaderError"
>;

/**
 * Moves the session of a pane to another machine, restarts or stops its machine. It asks first,
 * in the dialogs of `provideSessionPlacementDialog` and `provideSessionWorkerStopDialog`.
 * For PaneCore.placement.
 */
export function createPanePlacement(core: PlacementHost): PanePlacement {
  const { host } = core;
  const movingKey = signal<string | null>(null);
  const reclaimingKey = signal<string | null>(null);
  const restartingKey = signal<string | null>(null);
  const keys = { move: movingKey, recover: restartingKey, reclaim: reclaimingKey };

  return {
    movingKey: movingKey.asReadonly(),
    reclaimingKey: reclaimingKey.asReadonly(),
    restartingKey: restartingKey.asReadonly(),
    change: async (row, mode, presentation, machineName) => {
      const scope = core.captureConnectionScope();
      if (!scope) {
        return;
      }
      const { context } = scope;
      const key = keys[mode];
      const pendingKey = untracked(key);
      const onPendingChange = (next: string | null) => {
        if (mode === "recover" && next !== null) {
          dismissChatError(host);
          host.chatRunError = null;
        }
        // Another session may have started the same change since.
        if (next !== null || untracked(key) === row.key) {
          key.set(next);
        }
      };
      const params = {
        client: scope.client,
        gatewaySnapshot: context.gateway.snapshot,
        currentGatewaySnapshot: () => context.gateway.snapshot,
        row,
        currentRow: () => {
          const current = selectedChatSessionRow(host);
          return current?.key === row.key ? current : undefined;
        },
        fallbackAgentId: resolveChatAgentId(host),
        isCurrent: () => core.ownsHeaderOutcomeScope(scope),
        publishError: (error: unknown) => core.publishHeaderError(error, scope.headerOutcomeOwner),
        reconcileMutation: (agentId?: string | null) => scope.sessions.reconcileMutation(agentId),
      };
      try {
        if (mode === "reclaim") {
          const { reclaimChatPanePlacement } = await retryControlUiImport(
            () => import("@ui/pages/chat/chat-pane-placement.runtime.ts"),
          );
          await reclaimChatPanePlacement({
            ...params,
            machineName,
            reclaimingKey: pendingKey,
            placementStartup: context.placementStartup,
            onReclaimingChange: onPendingChange,
          });
          return;
        }
        const { changeSessionPlacement } = await retryControlUiImport(
          () => import("@ui/components/session-placement.runtime.ts"),
        );
        await changeSessionPlacement({
          ...params,
          mode,
          presentation,
          pendingKey,
          requiredProfile: () =>
            context.agents.state.agentsList?.sessionPlacement?.requiredProfile?.id,
          onPendingChange,
        });
      } catch (error) {
        params.publishError(error);
      }
    },
  };
}

import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import {
  createDetailsOutputsBinding,
  projectDetailsOutputs,
  type DetailsOutputsBinding,
} from "@ui/pages/chat/chat-details-outputs-binding.ts";
import {
  getSessionWorkspace,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PaneHydration } from "./pane-hydration";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

export interface PaneDetailsOutputs {
  readonly outputs: PaneCore["detailsOutputs"];
  /** Drops the files and the dashboard of a connection that is gone. */
  retire(): void;
}

/** Port of captureDetailsOutputs in ui/src/pages/chat/chat-pane-retained-presentation.ts. */
export function createPaneDetailsOutputs(options: {
  context: ApplicationContext;
  state: PaneState;
  facts: PaneSessionFacts;
  hydration: PaneHydration;
  panels: Pick<
    PanePanels,
    "boardReady" | "resolveBoardView" | "sessionPresentation" | "showDashboard"
  >;
}): PaneDetailsOutputs {
  const { context, facts, hydration, panels } = options;
  const { host, alive, presented } = options.state;
  const binding = signal<DetailsOutputsBinding | undefined>(undefined);
  const revision = signal(0);
  const changed = () => revision.update((value) => value + 1);
  const scope = computed(() => {
    facts.gateway();
    return gatewayPresentationScope(context.gateway);
  });

  const retire = () => {
    untracked(binding)?.stop();
    binding.set(undefined);
  };
  const stopWorkspace = sessionWorkspaceForHost(host).subscribe(changed);
  inject(DestroyRef).onDestroy(() => {
    stopWorkspace();
    retire();
  });

  // In an effect, since looking up the workspace of a new session creates and publishes it.
  effect((onCleanup) => {
    revision();
    const visible = presented();
    const { provider } = panels.resolveBoardView();
    const boardReady = panels.boardReady();
    const gatewayScope = scope();
    const { client, connected, currentSessionId } = host;
    void [host.sessionKey, facts.agentId(), host.connectionEpoch];
    untracked(() => {
      if (!visible || !alive()) {
        retire();
        return;
      }
      const workspace = getSessionWorkspace(host);
      const current = binding();
      if (
        current?.workspace !== workspace ||
        current.provider !== provider ||
        current.boardReady !== boardReady ||
        current.client !== client ||
        current.connected !== connected ||
        current.sessionId !== currentSessionId ||
        current.scope !== gatewayScope
      ) {
        current?.stop();
        binding.set(
          createDetailsOutputsBinding(
            {
              state: () => host,
              gateway: () => context.gateway,
              isConnected: alive,
              presented: () => untracked(presented),
              presentation: () => untracked(panels.sessionPresentation),
              readBoard: () => untracked(panels.resolveBoardView),
              showDashboard: () => panels.showDashboard(false),
            },
            host,
            workspace,
            provider,
            boardReady,
          ),
        );
      }
      onCleanup(provider.loadError$.subscribe(changed));
    });
  });

  return {
    retire,
    outputs: computed(() => {
      revision();
      const current = binding();
      if (!current || !presented()) {
        return {};
      }
      return {
        ...projectDetailsOutputs(current, current.workspace, panels.resolveBoardView()),
        retainOutputs:
          !hydration.detailsDeferred() &&
          hydration.readsReady(panels.sessionPresentation() === "mobile")
            ? current.retain
            : undefined,
      };
    }),
  };
}

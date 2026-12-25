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
import {
  resolveChatPaneDesktopTarget,
  type DesktopTarget,
} from "@ui/components/desktop/desktop-source.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import { ChatPaneActiveResources } from "@ui/pages/chat/chat-pane-active-resources.ts";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PanePresentation } from "./pane-presentation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

/** The desktop that the session works on, and the panel that shows it. */
export interface PaneResources {
  readonly desktopTarget: Signal<DesktopTarget>;
  /** The session may use another machine now. */
  invalidate(): void;
  /** Asks the gateway for the machine of the session again. */
  reconcile(): void;
  /** The pane is hidden. */
  retire(): void;
}

/** Port of `activeSessionResources` in ui/src/pages/chat/chat-pane-lifecycle.ts. */
export function createPaneResources(options: {
  context: ApplicationContext;
  state: PaneState;
  facts: PaneSessionFacts;
  presentation: Pick<PanePresentation, "visuallyPresented">;
  panels: Pick<PanePanels, "commitSidebarLayout">;
}): PaneResources {
  const { context, facts, presentation, panels } = options;
  const { host, presented, alive } = options.state;
  const resources = new ChatPaneActiveResources();
  const revision = signal(0);
  const requested = signal(0);
  const stop = resources.subscribe(() => revision.update((value) => value + 1));

  effect(() => {
    requested();
    const gateway = facts.gateway();
    facts.resourceSessionObservation();
    facts.row();
    presented();
    presentation.visuallyPresented();
    void [host.client, host.connected, host.connectionEpoch, host.sessionKey, host.sidebarLayout];
    untracked(() =>
      resources.syncPane({
        state: () => host,
        observation: () => untracked(facts.resourceSessionObservation),
        gateway,
        isConnected: alive,
        isPresented: () => untracked(() => presented() && presentation.visuallyPresented()),
        commit: (layout, change) =>
          untracked(() => panels.commitSidebarLayout(layout, { ...change, persist: false })),
      }),
    );
  });
  inject(DestroyRef).onDestroy(() => {
    resources.sync(null);
    stop();
  });

  return {
    desktopTarget: computed((): DesktopTarget => {
      revision();
      const { agentId } = scopedAgentParamsForSession(host, host.sessionKey);
      const source = resources.desktopSource(
        host.client,
        host.sessionKey,
        agentId,
        host.connectionEpoch,
        facts.resourceSessionObservation()?.row ?? undefined,
      );
      return source !== undefined ? source : resolveChatPaneDesktopTarget(facts.row(), agentId);
    }),
    invalidate() {
      resources.invalidate();
      requested.update((value) => value + 1);
    },
    reconcile: () => untracked(() => resources.reconcileObservation()),
    retire: () => resources.sync(null),
  };
}

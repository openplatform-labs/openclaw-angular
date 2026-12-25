import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { ChatPaneConnectionScope } from "@ui/pages/chat/chat-pane-shared.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";

/** Who may still report an outcome, and on which connection. */
export interface PaneConnection extends Pick<
  PaneCore,
  | "connectedClient"
  | "connectionGeneration"
  | "captureConnectionScope"
  | "isConnectionScopeCurrent"
  | "headerOutcomeOwner"
  | "ownsHeaderOutcome"
  | "ownsHeaderOutcomeScope"
  | "publishHeaderError"
  | "mutationSignal"
  | "draftSignal"
> {
  /** The connection was lost or replaced: nothing that was started on it may finish. */
  advance(): void;
  bind(client: GatewayBrowserClient | null): void;
  /** `presented` changed, so whoever started an action no longer sees its outcome. */
  presentationChanged(): void;
  /** Ends running header actions. */
  retireMutations(): void;
  /** Ends open drafts, such as a new group. */
  retireDrafts(): void;
}

/**
 * Port of captureConnectionScope and its companions in chat-pane-sharing-actions.ts:578, and of the
 * outcome owner and abort controllers in chat-pane-state-owner.ts.
 */
export function createPaneConnection(options: {
  context: ApplicationContext;
  /** Undefined only while the page state is being created. */
  host: () => ChatPageHost | undefined;
  alive: () => boolean;
  presented: Signal<boolean>;
}): PaneConnection {
  const { context, host, alive, presented } = options;
  const connectedClient = signal<GatewayBrowserClient | null>(null);
  const generation = signal(0);
  const presentation = signal(0);
  const owner = computed(() => `${generation()}:${presentation()}`);
  let mutations = new AbortController();
  let drafts = new AbortController();

  const retireMutations = () => {
    mutations.abort();
    mutations = new AbortController();
  };
  const retireDrafts = () => {
    drafts.abort();
    drafts = new AbortController();
  };
  inject(DestroyRef).onDestroy(() => {
    generation.update((value) => value + 1);
    connectedClient.set(null);
    mutations.abort();
    drafts.abort();
  });

  const isCurrent: PaneConnection["isConnectionScopeCurrent"] = (scope) => {
    const { client, phase } = context.gateway.snapshot;
    return (
      alive() &&
      scope.context === context &&
      scope.state === host() &&
      scope.state.connected &&
      scope.state.client === scope.client &&
      connectedClient() === scope.client &&
      phase === "connected" &&
      client === scope.client &&
      generation() === scope.generation
    );
  };
  const owns = (key: string) => alive() && presented() && key === owner();

  return {
    connectedClient: connectedClient.asReadonly(),
    connectionGeneration: generation.asReadonly(),
    headerOutcomeOwner: owner,
    captureConnectionScope: () => {
      const state = host();
      if (!state?.client) {
        return null;
      }
      const scope: ChatPaneConnectionScope = {
        context,
        state,
        client: state.client,
        generation: generation(),
        headerOutcomeOwner: owner(),
        sessions: context.sessions,
      };
      return isCurrent(scope) ? scope : null;
    },
    isConnectionScopeCurrent: isCurrent,
    ownsHeaderOutcome: owns,
    ownsHeaderOutcomeScope: (scope) => isCurrent(scope) && owns(scope.headerOutcomeOwner),
    publishHeaderError: (error, key, expected = false, dashboardDefault) =>
      untracked(() => {
        if (owns(key ?? owner())) {
          host()?.setRecoverableChatError(
            formatUiError(error),
            expected ? undefined : error,
            dashboardDefault,
          );
        }
      }),
    mutationSignal: () => mutations.signal,
    draftSignal: () => drafts.signal,

    advance: () => generation.update((value) => value + 1),
    bind: (client) => connectedClient.set(client),
    presentationChanged: () => presentation.update((value) => value + 1),
    retireMutations,
    retireDrafts,
  };
}

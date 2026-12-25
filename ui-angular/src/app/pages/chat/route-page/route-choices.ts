import { afterNextRender, computed, DestroyRef, inject, type Signal } from "@angular/core";
import { parseControlUiFocusLocation } from "@openclaw/session-url-contract";
import { sessionRefFromPath } from "@ui/app-session-route-paths.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { projectAgents } from "@ui/lib/reactive/domain-capabilities.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { SessionRouteCandidate } from "@ui/pages/chat/session-route-data.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

export type SessionRouteChoice = {
  readonly displayName: string;
  readonly href: string;
  /** Tells apart sessions with the same name, together with `source`. */
  readonly idPrefix: string;
  /** Name of the agent, or of the catalog of an external session. */
  readonly source: string;
  /** Tooltip of `source`: the id of the agent. */
  readonly sourceTitle: string;
  /** Names the choice in the history entry of a focus document. */
  readonly focusKey: string | undefined;
};

export type SessionRouteChoices = {
  readonly choices: Signal<readonly SessionRouteChoice[]>;
  /** Focus documents only: registers the link of a choice until the returned function is called. */
  registerLink(choice: SessionRouteChoice, link: HTMLElement): () => void;
  /** Focus documents only: call it for a click on the link. */
  opened(choice: SessionRouteChoice, event: MouseEvent): void;
};

/**
 * The sessions that a shortened address can mean. In a focus document, which loads anew for each
 * address, going back puts the focus on the choice that was opened.
 */
export function createSessionRouteChoices(
  candidates: Signal<readonly SessionRouteCandidate[]>,
  options: { focusDocument?: boolean } = {},
): SessionRouteChoices {
  const { agents, basePath } = inject(APPLICATION_CONTEXT);
  const { focusDocument = false } = options;
  const roster = projectAgents(agents);
  const links = new Map<string, HTMLElement>();

  const agentName = (agentId: string) => {
    const rows = roster.read().agentsList?.agents;
    const agent = rows?.find((row) => row.id === agentId);
    if (!agent) {
      return agentId;
    }
    const name = normalizeAgentLabel(agent);
    const shared =
      name !== agent.id &&
      rows?.some((row) => row.id !== agent.id && normalizeAgentLabel(row) === name);
    return shared ? `${name} (${agent.id})` : name;
  };
  const choices = computed(() =>
    candidates().map((candidate): SessionRouteChoice => {
      const { displayName, href, idPrefix } = candidate;
      if ("catalogLabel" in candidate) {
        const { catalogLabel: source } = candidate;
        return { displayName, href, idPrefix, source, sourceTitle: source, focusKey: undefined };
      }
      const { agentId } = candidate;
      return {
        displayName,
        href,
        idPrefix,
        source: agentName(agentId),
        sourceTitle: agentId,
        focusKey: `${agentId}/${idPrefix}`,
      };
    }),
  );

  if (focusDocument && window.navigation) {
    const { navigation } = window;
    const restoreFocus = () => {
      const { activation, currentEntry } = navigation;
      // The first navigation of the router replaces the entry: the one that the document started
      // with has no index any more and alone still knows the choice.
      if (
        activation?.navigationType !== "traverse" ||
        !currentEntry ||
        activation.entry.key !== currentEntry.key ||
        activation.from?.index !== currentEntry.index + 1 ||
        !activation.from.url ||
        document.activeElement !== document.body
      ) {
        return;
      }
      const source = parseControlUiFocusLocation(new URL(activation.from.url), basePath);
      if (source?.status !== "valid" || source.target.kind !== "dashboard") {
        return;
      }
      const session = sessionRefFromPath(source.target.route.pathname, basePath);
      const choice: unknown = activation.entry.getState();
      if (session?.kind === "short" && choice === `${session.agentId}/${session.shortId}`) {
        links.get(choice)?.focus();
        navigation.updateCurrentEntry({ state: choice });
      }
    };
    // In a later phase than the one in which the links register themselves.
    afterNextRender({ read: restoreFocus });
    const stop = listen(window, "pageshow", (event) => {
      if (event.persisted) {
        restoreFocus();
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }

  return {
    choices,
    registerLink({ focusKey }, link) {
      if (!focusDocument || focusKey === undefined) {
        return () => undefined;
      }
      links.set(focusKey, link);
      return () => {
        if (links.get(focusKey) === link) {
          links.delete(focusKey);
        }
      };
    },
    opened({ focusKey }, event) {
      if (
        focusDocument &&
        focusKey !== undefined &&
        event.button === 0 &&
        !event.defaultPrevented &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        window.navigation?.updateCurrentEntry({ state: focusKey });
      }
    },
  };
}

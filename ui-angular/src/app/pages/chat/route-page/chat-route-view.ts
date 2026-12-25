import { computed, effect, inject, untracked, type Signal } from "@angular/core";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import { bootComposerElement, retireBootComposer } from "@ui/app/boot-composer.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionRouteCandidate } from "@ui/pages/chat/session-route-data.ts";
import { newSessionSearch } from "@ui/pages/new-session/location.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { SessionRoute } from "./chat-route";
import type { ChatRouteResolver } from "./chat-route-resolver";

registerEnglishCatalog(registerSessionNavigationEnglish);

export type ChatRouteAction = { readonly label: string; run(): void };

/** What the page shows. Every kind but "loading" and "session" ends the way of this address. */
export type ChatRouteView =
  | { readonly kind: "loading" }
  | { readonly kind: "session"; readonly data: SessionRoute }
  | {
      readonly kind: "ambiguous";
      readonly title: string;
      readonly explanation: string;
      /** Set when the list is not complete. */
      readonly note: string | undefined;
      /** For createSessionRouteChoices. */
      readonly candidates: readonly SessionRouteCandidate[];
    }
  | { readonly kind: "route-error"; readonly message: string }
  | {
      readonly kind: "missing-session" | "unavailable-home";
      readonly title: string;
      readonly explanation: string;
      /** The first one is the main action. */
      readonly actions: readonly ChatRouteAction[];
    }
  /** The address names no session. The outlet has no state for it, so the page shows it. */
  | { readonly kind: "not-found" };

export type ChatRouteViewModel = {
  readonly view: Signal<ChatRouteView>;
  /**
   * Text that was typed before the application was loaded, when there is no session to put it in.
   * The view shows this element with `bootDraftHint`, so that the text can be copied.
   */
  readonly bootDraft: Signal<HTMLTextAreaElement | null>;
  readonly bootDraftHint: Signal<string>;
};

/** Contents of the chat page. `view` keeps the shown session while the next address loads. */
export function createChatRouteView(
  route: Pick<ChatRouteResolver, "state" | "data">,
): ChatRouteViewModel {
  const context = inject(APPLICATION_CONTEXT);

  /** Addresses of route data have the base path. */
  const openHref = (href: string) => {
    const { pathname, search, hash } = new URL(href, window.location.origin);
    const routeId = routeIdFromPath(pathname, context.basePath);
    if (!routeId) {
      throw new Error(`No page has the address "${href}".`);
    }
    retireBootComposer();
    context.navigate(routeId, { pathname, search, hash });
  };
  const startConversation = (agentId: string) => {
    const known = context.agents.state.agentsList?.agents.some((agent) => agent.id === agentId);
    context.navigate("new-session", { search: newSessionSearch(known ? agentId : "") });
  };

  const view = computed<ChatRouteView>(() => {
    if (route.state().kind === "not-found") {
      return { kind: "not-found" };
    }
    const data = route.data();
    switch (data?.kind) {
      case undefined:
        return { kind: "loading" };
      case "session":
        return { kind: "session", data };
      case "route-error":
        return { kind: "route-error", message: data.message };
      case "ambiguous": {
        const several = data.candidates.length > 1;
        const incomplete = t("chat.sessionRoute.additionalMatches");
        return {
          kind: "ambiguous",
          title: t("chat.sessionRoute.chooseTitle"),
          explanation: several
            ? t("chat.sessionRoute.multipleMatches", { shortId: data.shortId })
            : incomplete,
          note: several && data.truncated ? incomplete : undefined,
          candidates: data.candidates,
        };
      }
      case "missing-session":
        return {
          kind: "missing-session",
          title: t("chat.sessionRoute.notFoundTitle"),
          explanation: t("chat.sessionRoute.notFoundExplanation"),
          actions: [
            {
              label: t("chat.sessionRoute.goToMain"),
              run: () => openHref(data.currentSessionHref),
            },
            { label: t("chat.sessionRoute.viewSessions"), run: () => openHref(data.sessionsHref) },
          ],
        };
      case "unavailable-home":
        return {
          kind: "unavailable-home",
          title: t("chat.sessionRoute.homeUnavailableTitle"),
          explanation: t("chat.sessionRoute.homeUnavailableBody"),
          actions: [
            {
              label: t("chat.sessionRoute.startConversation"),
              run: () => startConversation(data.agentId),
            },
          ],
        };
    }
  });

  const terminal = computed(() => {
    const { kind } = view();
    return kind !== "loading" && kind !== "session";
  });
  const bootDraft = computed(() => {
    // Another view of the same kind: the text can be gone since.
    view();
    const element = terminal() ? bootComposerElement() : null;
    return element?.value ? element : null;
  });
  effect(() => {
    if (terminal() && !bootDraft()) {
      untracked(retireBootComposer);
    }
  });

  return {
    view,
    bootDraft,
    bootDraftHint: computed(() => t("chat.sessionRoute.bootDraftRecovery")),
  };
}

import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { isSessionRouteId } from "@ui/app-route-paths.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import { verifyChatSessionRoute } from "@ui/pages/chat/route-loader.ts";
import type { ChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { ROUTE_PAGE, type RoutePageStatus } from "../../../shell/outlet/route-page";
import { chatRouteKey, resolveChatRoute, type SessionRoute } from "./chat-route";

/** How long the answer for an address that was left is shown again at once. */
const LEFT_ROUTE_LIFETIME_MS = 30 * 60_000;

export type ChatRouteState =
  | { readonly kind: "pending" }
  | { readonly kind: "ready"; readonly data: ChatRouteData }
  | { readonly kind: "not-found" }
  | { readonly kind: "error"; readonly error: unknown };

export type ChatRouteResolver = {
  /** For the current address, never for the previous one. */
  readonly state: Signal<ChatRouteState>;
  /**
   * What the page shows: the last answer, also while the next address loads. The session page is
   * thereby kept when its address is only replaced by the canonical one. Another account of the
   * Gateway starts empty.
   */
  readonly data: Signal<ChatRouteData | undefined>;
  /** True as well while an answer that is shown is checked again. */
  readonly loading: Signal<boolean>;
  /** Asks the Gateway again. Keeps what is shown until it answers. */
  reload(): Promise<void>;
};

type Answer = {
  readonly key: string;
  readonly state: Exclude<ChatRouteState, { kind: "pending" }>;
};
/** One stay at an address, from opening it until another one is opened. */
type Visit = {
  readonly key: string;
  readonly scope: object;
  readonly controller: AbortController;
  /** The last session that this address had, also after a failed reload. */
  session: SessionRoute | undefined;
  checkedCache: boolean;
};
type Interruption = { readonly visit: Visit; readonly verifySession: boolean };

/**
 * Resolves the address of the chat and dashboard page. Call it in the constructor of the page: it
 * connects the page to the outlet and tells the foreground chat which session is open.
 *
 * It is no ResolveFn of the Angular Router, because it runs again when the Gateway account changes
 * and after a reconnect, and because the page stays mounted while the next session loads. It keeps
 * the rules of the ui/src router: one load at a time, a known address shows at once and is checked
 * in the background, and a hash loads nothing.
 */
export function createChatRouteResolver(): ChatRouteResolver {
  const page = inject(ROUTE_PAGE);
  const context = inject(APPLICATION_CONTEXT);
  const { foregroundChat } = inject(APPLICATION_CONTEXT_OWNER);
  const destroyRef = inject(DestroyRef);
  const { gateway, router } = context;

  const scope = storeSignal(gateway, () => gatewayPresentationScope(gateway), {
    equal: Object.is,
  });
  const face = computed<BoardFace>(() => (page.routeId() === "dashboard" ? "dashboard" : "chat"));
  const key = computed(() => {
    scope();
    return chatRouteKey(context, page.location(), face());
  });

  const answer = signal<Answer | undefined>(undefined);
  const loading = signal(false);
  const returns = signal(0);
  const left = new Map<string, { data: ChatRouteData; leftAt: number }>();
  let visit: Visit | undefined;
  let load: AbortController | undefined;

  const state = computed<ChatRouteState>(() => {
    const current = answer();
    return current?.key === key() ? current.state : { kind: "pending" };
  });
  /** Not derived from `state`: a derived value misses the answers that nobody read. */
  const shown = signal<{ readonly scope: object; readonly data: ChatRouteData } | undefined>(
    undefined,
  );
  const data = computed(() => {
    const current = shown();
    return current?.scope === scope() ? current.data : undefined;
  });
  const settle = (target: Visit, next: Answer["state"]) => {
    if (next.kind === "ready") {
      target.session = next.data.kind === "session" ? next.data : undefined;
      shown.set({ scope: target.scope, data: next.data });
    }
    answer.set({ key: target.key, state: next });
  };

  const start = async (target: Visit, reloads: boolean): Promise<void> => {
    load?.abort();
    const own = new AbortController();
    load = own;
    loading.set(true);
    let settled: Answer["state"];
    try {
      const route = await resolveChatRoute(context, untracked(page.location), untracked(face), {
        signal: own.signal,
        revalidation: reloads ? target.session : undefined,
      });
      settled = route ? { kind: "ready", data: route } : { kind: "not-found" };
    } catch (error) {
      settled = { kind: "error", error };
    }
    // Another load took over, or the page is gone.
    if (load !== own) {
      return;
    }
    load = undefined;
    loading.set(false);
    settle(target, settled);
  };

  const leave = () => {
    visit?.controller.abort();
    const current = untracked(answer);
    if (current?.state.kind === "ready") {
      left.set(current.key, { data: current.state.data, leftAt: Date.now() });
    }
    for (const [address, { leftAt }] of left) {
      if (Date.now() - leftAt >= LEFT_ROUTE_LIFETIME_MS) {
        left.delete(address);
      }
    }
  };

  const open = (target: string) => {
    leave();
    visit = {
      key: target,
      scope: untracked(scope),
      controller: new AbortController(),
      session: undefined,
      checkedCache: false,
    };
    const known = left.get(target)?.data;
    if (known) {
      settle(visit, { kind: "ready", data: known });
    } else {
      answer.set(undefined);
    }
    void start(visit, false);
  };

  const reload = async (): Promise<void> => {
    // Otherwise the effect below is about to load the address.
    if (visit?.key === untracked(key)) {
      await start(visit, true);
    }
  };

  effect(() => {
    const target = key();
    returns();
    untracked(() => open(target));
  });

  // Reconnect

  let interruption: Interruption | undefined;
  let retryQueued = false;
  let lastHello = gateway.snapshot.hello;

  /** Undefined while another page is open or opening, or while the address is about to load. */
  const openVisit = (): Visit | undefined => {
    const { matches, pendingMatches } = router.getState();
    const match = pendingMatches[0] ?? matches[0];
    return match && isSessionRouteId(match.routeId) && visit?.key === untracked(key)
      ? visit
      : undefined;
  };

  /** The session can be gone by now, or have come from the roster of the last visit. */
  const verify = async (target: Visit, route: ChatRouteData, verifySession: boolean) => {
    const { client, hello } = gateway.snapshot;
    const current = () =>
      visit === target &&
      openVisit() === target &&
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.snapshot.hello === hello &&
      router.getState().pendingMatches.length === 0;
    try {
      await verifyChatSessionRoute(
        context,
        {
          data: route,
          location: untracked(page.location),
          abortController: target.controller,
        },
        verifySession,
        current,
        reload,
      );
    } catch {
      // The session stays open. Its transcript reports what does not work.
    }
  };

  const recover = () => {
    const target = openVisit();
    if (!target || interruption?.visit !== target) {
      interruption = undefined;
    }
    if (!target) {
      return;
    }
    const current = untracked(state);
    const isLoading = untracked(loading);
    if (gateway.snapshot.phase !== "connected") {
      if (isLoading || current.kind === "ready") {
        interruption = {
          visit: target,
          verifySession:
            interruption?.verifySession === true || lastHello !== null || current.kind === "ready",
        };
      }
      return;
    }
    if (current.kind === "ready" && !isLoading) {
      const route = current.data;
      const interrupted = interruption;
      interruption = undefined;
      if (route.kind === "session" && route.sessionResolutionFromCache && !target.checkedCache) {
        target.checkedCache = true;
        void verify(target, route, false);
      } else if (interrupted) {
        void verify(target, route, interrupted.verifySession);
      }
    }
    if (current.kind === "error" && !isLoading && interruption && !retryQueued) {
      retryQueued = true;
      queueMicrotask(() => {
        retryQueued = false;
        if (
          interruption?.visit === target &&
          openVisit() === target &&
          gateway.snapshot.phase === "connected" &&
          untracked(state).kind === "error" &&
          !untracked(loading)
        ) {
          interruption = undefined;
          void reload();
        }
      });
    }
  };

  let away: { readonly visit: Visit | undefined } | undefined;
  const stops = [
    gateway.subscribe((snapshot) => {
      recover();
      lastHello = snapshot.hello;
    }),
    router.subscribe(({ status, matches }) => {
      if (status !== "idle" && status !== "loading") {
        if (matches[0] === undefined || !isSessionRouteId(matches[0].routeId)) {
          away ??= { visit };
        } else if (away) {
          // Unless the outlet has already given the page another address.
          if (away.visit === visit) {
            returns.update((count) => count + 1);
          }
          away = undefined;
        }
      }
      recover();
    }),
  ];
  effect(() => {
    state();
    loading();
    untracked(recover);
  });

  // What others know about the page

  page.connect({
    status: computed<RoutePageStatus>(() => {
      const current = state();
      switch (current.kind) {
        case "pending":
        case "error":
        case "not-found":
          return current;
        case "ready":
          return { kind: "ready", retain: current.data.kind === "session" };
      }
    }),
    reload,
  });
  const report = untracked(() => foregroundChat.openPage());
  effect(() => {
    const current = state();
    const location = page.location();
    untracked(() => {
      if (current.kind === "ready") {
        report.resolved(location, current.data);
      } else if (current.kind !== "pending") {
        report.failed(location);
      }
    });
  });

  destroyRef.onDestroy(() => {
    for (const stop of stops) {
      stop();
    }
    visit?.controller.abort();
    visit = undefined;
    load?.abort();
    load = undefined;
    report.close();
  });

  return {
    state,
    data,
    loading: loading.asReadonly(),
    reload,
  };
}

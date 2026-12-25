import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { RouteLoadCause } from "@openclaw/uirouter";
import { takeInstantThreadRestore } from "@ui/pages/new-session/instant-thread-restore.ts";
import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
import { load } from "@ui/pages/new-session/route-loader.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageStatus } from "../../../shell/outlet/route-page";

export type NewSessionRoute = {
  /** For the current address. Undefined while that loads for the first time. */
  readonly data: Signal<NewSessionRouteData | undefined>;
  /** Also while the data that is shown is checked again. */
  readonly loading: Signal<boolean>;
  /** Asks again for the group, the agent and the program of the address. */
  reload(): Promise<void>;
};

type Answer = { readonly search: string } & (
  | { readonly kind: "ready"; readonly data: NewSessionRouteData }
  | { readonly kind: "error"; readonly error: unknown }
);

/**
 * Resolves the address of the New Session page and connects the page to the outlet. Call it in the
 * constructor of the page. The draft works before the answer is there, so that the user can write
 * at once.
 */
export function createNewSessionRoute(): NewSessionRoute {
  const page = inject(ROUTE_PAGE);
  const context = inject(APPLICATION_CONTEXT);
  const search = computed(() => page.location().search ?? "");
  const answer = signal<Answer | undefined>(undefined);
  const loading = signal(false);
  let run: object | undefined;

  const current = computed(() => {
    const last = answer();
    return last?.search === search() ? last : undefined;
  });
  /** A reload that fails leaves the page as it is, and the outlet shows the error above it. */
  const shown = signal<{ search: string; data: NewSessionRouteData } | undefined>(undefined);

  const start = async (target: string, cause: RouteLoadCause) => {
    const own = {};
    run = own;
    loading.set(true);
    let settled: Answer;
    try {
      settled = { search: target, kind: "ready", data: await load(context, target, cause) };
    } catch (error) {
      settled = { search: target, kind: "error", error };
    }
    // Another address, a newer load, or the page is gone.
    if (run !== own) {
      return;
    }
    run = undefined;
    loading.set(false);
    if (settled.kind === "ready") {
      shown.set({ search: target, data: settled.data });
    }
    answer.set(settled);
  };

  const reload = async () => {
    const target = untracked(search);
    // Otherwise the effect is about to load the address.
    if (opened === target) {
      await start(target, "revalidate");
    }
  };

  let opened: string | undefined;
  // The draft of a creation that failed is there from the start, as in ui/src, which draws the page
  // with its data. A new draft in between would reset the commands that its composer has loaded.
  const first = untracked(search);
  const returning = takeInstantThreadRestore(context, first);
  if (returning) {
    opened = first;
    shown.set({ search: first, data: returning });
    answer.set({ search: first, kind: "ready", data: returning });
  }
  effect(() => {
    const target = search();
    untracked(() => {
      if (opened !== target) {
        opened = target;
        void start(target, "navigation");
      }
    });
  });

  page.connect({
    status: computed<RoutePageStatus>(() => {
      const state = current();
      return state?.kind === "error"
        ? { kind: "error", error: state.error }
        : { kind: state ? "ready" : "pending" };
    }),
    reload,
  });
  inject(DestroyRef).onDestroy(() => {
    run = undefined;
    opened = undefined;
  });

  return {
    data: computed(() => {
      const last = shown();
      return last?.search === search() ? last.data : undefined;
    }),
    loading: loading.asReadonly(),
    reload,
  };
}

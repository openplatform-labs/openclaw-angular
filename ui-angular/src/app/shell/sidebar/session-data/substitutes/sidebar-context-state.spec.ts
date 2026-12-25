import { computed, signal } from "@angular/core";
import type { ApplicationRouterState } from "../../../../core/routing/application-router";
import {
  equalSidebarContext,
  registerSidebarContext,
  selectSidebarContext,
} from "./sidebar-context-state";

type Match = ApplicationRouterState["matches"][number];
class Machines {}

function match(routeId: Match["routeId"], extra: Partial<Match> = {}): Match {
  return {
    id: routeId,
    routeId,
    location: { pathname: `/${routeId}`, search: "", hash: "" },
    deps: "",
    status: "success",
    isFetching: false,
    updatedAt: 1,
    fetchCount: 1,
    abortController: new AbortController(),
    cause: "navigation",
    preload: false,
    invalid: false,
    ...extra,
  };
}

function register(data: () => unknown, pending = () => false) {
  const stop = registerSidebarContext("systems", {
    data,
    loaderPending: pending,
    view: Machines,
  });
  onTestFinished(stop);
  return stop;
}

it("shows the sidebar of the page that is on screen", () => {
  const data = { source: "host" };
  const stop = register(() => data);
  const systems = match("systems");
  expect(selectSidebarContext({ matches: [systems], pendingMatches: [] })).toEqual({
    key: "systems",
    data,
    loaderPending: false,
    view: Machines,
  });
  const pending = match("cron", { status: "pending" });
  expect(selectSidebarContext({ matches: [systems], pendingMatches: [pending] })?.key).toBe(
    "systems",
  );
  const failed = match("cron", { status: "error", error: new Error("Route failed") });
  expect(selectSidebarContext({ matches: [systems], pendingMatches: [failed] })).toBeUndefined();
  expect(selectSidebarContext({ matches: [match("cron")], pendingMatches: [] })).toBeUndefined();
  stop();
  expect(selectSidebarContext({ matches: [systems], pendingMatches: [] })).toBeUndefined();
});

it("follows the data and the registration of the page", () => {
  const state = { matches: [match("systems")], pendingMatches: [] };
  const context = computed(() => selectSidebarContext(state), { equal: equalSidebarContext });
  expect(context()).toBeUndefined();
  const loaded = signal<unknown>(undefined);
  const stop = register(loaded, () => loaded() === undefined);
  const waiting = context();
  expect(waiting?.loaderPending).toBe(true);
  loaded.set({ machine: "worker-one" });
  expect(context()).toMatchObject({ data: { machine: "worker-one" }, loaderPending: false });
  expect(equalSidebarContext(waiting, context())).toBe(false);
  stop();
  expect(context()).toBeUndefined();
});

it("ignores a page that closes after another one took its route", () => {
  const first = register(() => "first");
  register(() => "second");
  first();
  const state = { matches: [match("systems")], pendingMatches: [] };
  expect(selectSidebarContext(state)?.data).toBe("second");
});

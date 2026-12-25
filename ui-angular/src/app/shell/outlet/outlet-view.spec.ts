import { selectRenderedRouteMatch as original } from "@ui/app/router-outlet-presentation.ts";
import type { RouteMatch } from "@openclaw/uirouter";
import { selectOutletPresentation, type OutletInputs, type OutletPage } from "./outlet-view";
import { routePageContents, routePagePolicy, type RoutePageStatus } from "./route-page";
import { selectRenderedRouteMatch } from "./router-outlet-presentation";

const page = (
  routeId: string,
  status: RoutePageStatus = { kind: "ready" },
  patch: Partial<OutletPage> = {},
): OutletPage => ({
  routeId,
  policy: routePagePolicy(routeId),
  status,
  renderError: null,
  continues: false,
  ...patch,
});

const select = (patch: Partial<OutletInputs>) =>
  selectOutletPresentation({
    failure: null,
    page: null,
    openingRouteId: null,
    previousKept: false,
    leaving: null,
    startupRetry: false,
    connected: true,
    pathname: "/ui/chat",
    basePath: "/ui",
    ...patch,
  });

const pending: RoutePageStatus = { kind: "pending" };
const failed: RoutePageStatus = { kind: "error", error: new Error("load failed") };

describe("selectOutletPresentation", () => {
  it.each([
    ["nothing opens", {}, null, "empty"],
    ["the first page opens", { openingRouteId: "cron" }, null, "loading"],
    ["an ordinary page loads its data", { page: page("cron", pending) }, "page", "page"],
    ["an ordinary page failed to load", { page: page("cron", failed) }, "page", "page"],
    ["a session loads", { page: page("chat", pending) }, null, "loading"],
    [
      "the next session loads",
      { page: page("chat", pending, { continues: true }) },
      "page",
      "page",
    ],
    [
      "a started session loads",
      { page: page("chat", pending), previousKept: true },
      "previous",
      "page",
    ],
    ["a session failed to load", { page: page("chat", failed) }, null, "error"],
    [
      "apps of the last page shut down",
      { page: page("cron"), leaving: "visible" },
      "leaving",
      "page",
    ],
    ["apps of this page shut down", { page: page("chat"), leaving: "hidden" }, null, "loading"],
    [
      "the databases are prepared",
      { page: page("chat", pending), startupRetry: true },
      null,
      "startup",
    ],
    ["the address is unknown", { page: page("not-found") }, "page", "not-found"],
    [
      "the address has no session",
      { page: page("chat", { kind: "not-found" }) },
      "page",
      "not-found",
    ],
    [
      "a plugin page may still appear",
      { page: page("not-found"), connected: false, pathname: "/ui/some-plugin" },
      null,
      "loading",
    ],
    [
      "no plugin has such an address",
      { page: page("not-found"), connected: false, pathname: "/ui/a/b/c" },
      "page",
      "not-found",
    ],
    [
      "the next page could not be opened",
      { page: page("cron"), failure: { error: new Error("broken") } },
      null,
      "error",
    ],
  ] satisfies [string, Partial<OutletInputs>, string | null, string][])(
    "when %s",
    (_name, inputs, shown, kind) => {
      const presentation = select(inputs);
      expect([presentation.shown, presentation.view.kind]).toEqual([shown, kind]);
    },
  );

  it("shows one failure when a page breaks because its data did not load", () => {
    const renderError = { error: new TypeError("Render exception") };
    expect(select({ page: page("cron", pending, { renderError }) }).view).toEqual({
      kind: "error",
      error: { error: renderError.error, stale: false, hideDetail: true },
    });
    expect(select({ page: page("cron", failed, { renderError }) }).view).toMatchObject({
      kind: "error",
      error: { error: new Error("load failed"), hideDetail: false },
    });
  });
});

it("gives Chat and Dashboard one page and Workboard one per board", () => {
  expect(routePagePolicy("chat").key).toBe(routePagePolicy("dashboard").key);
  expect(routePagePolicy("dashboard").keepsVisible).toBeUndefined();
  const board = (name: string) => ({ pathname: `/ui/workboard/${name}`, search: "", hash: "" });
  expect(routePageContents("workboard", board("a"))).not.toBe(
    routePageContents("workboard", board("b")),
  );
  expect(routePageContents("cron", board("a"))).toBe(routePageContents("cron", board("b")));
});

describe("selectRenderedRouteMatch", () => {
  // SAFETY: the function reads status, module and error only.
  const match = (fields: Partial<RouteMatch<string>>) => fields as RouteMatch<string>;
  const active = match({ status: "success" });

  it("serves ui/src modules in place of the Solid file", () => {
    expect(original).toBe(selectRenderedRouteMatch);
  });

  it("stays on the active page while the next one has no code", () => {
    const cold = match({ status: "pending" });
    expect(selectRenderedRouteMatch(active, cold)).toBe(active);
    expect(selectRenderedRouteMatch(undefined, cold)).toBe(cold);
    expect(selectRenderedRouteMatch(active, undefined)).toBe(active);
    const loaded = match({ status: "pending", module: {} });
    expect(selectRenderedRouteMatch(active, loaded)).toBe(loaded);
    const failure = match({ status: "error", error: new Error("failed") });
    expect(selectRenderedRouteMatch(active, failure)).toBe(failure);
  });
});

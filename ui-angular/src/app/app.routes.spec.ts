import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  provideRouter,
  Router,
  type Route,
  RouteReuseStrategy,
  UrlSerializer,
  withComponentInputBinding,
} from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import {
  APP_ROUTE_IDS,
  APP_ROUTE_PATHS,
  pathForAgentPanel,
  pathForRoute,
  routeIdFromPath,
  routePageSpec,
  setPluginTabSlugs,
  type RouteId,
} from "@ui/app-route-paths.ts";
import { PAGE_GROUP_BY_ROUTE, routes } from "./app.routes";
import { canonicalLocation } from "./core/routing/canonical-location";
import { PageReuseStrategy } from "./core/routing/page-reuse.strategy";
import { RawUrlSerializer } from "./core/routing/raw-url-serializer";
import { formatLocation, parseLocation } from "./core/routing/route-location";

const activated = async (url: string) => {
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  let route = router.routerState.snapshot.root;
  while (route.firstChild) {
    route = route.firstChild;
  }
  return { routeId: route.data["routeId"] as unknown, url: router.url, route };
};

@Component({ template: "" })
class PageStub {}

// Page chunks are covered once below; here only the routing decision matters.
const stubPages = (route: Route): Route => ({
  ...route,
  ...(route.loadComponent ? { loadComponent: () => PageStub } : {}),
  ...(route.children ? { children: route.children.map(stubPages) } : {}),
});

const pathsOf = (id: RouteId): string[] => {
  const { path, aliases = [] } = routePageSpec(id);
  return [path, ...aliases];
};

/** Where a route id settles when it is opened by its own path. */
const REDIRECTED_IDS = new Map<string, string>([
  ["settings", "chat"],
  ["config", "appearance"],
  ["model-setup", "model-providers"],
]);

describe("route table", () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes.map(stubPages), withComponentInputBinding()),
        provideLocationMocks(),
        { provide: UrlSerializer, useClass: RawUrlSerializer },
        { provide: RouteReuseStrategy, useClass: PageReuseStrategy },
      ],
    });
    await RouterTestingHarness.create();
  });
  afterEach(() => setPluginTabSlugs([]));

  it("covers every original route id", () => {
    expect(Object.keys(PAGE_GROUP_BY_ROUTE).toSorted()).toEqual([...APP_ROUTE_IDS].toSorted());
    expect(new Set(APP_ROUTE_IDS.flatMap((id) => pathsOf(id)))).toEqual(new Set(APP_ROUTE_PATHS));
  });

  it.each(APP_ROUTE_IDS.map((id) => [id]))("opens %s by its path and aliases", async (id) => {
    for (const address of pathsOf(id)) {
      expect((await activated(address)).routeId, address).toBe(REDIRECTED_IDS.get(id) ?? id);
    }
  });

  it.each([
    ["/", "chat"],
    ["/index.html?draft=hello#first", "chat"],
    ["/activity/person-1", "activity"],
    ["/settings/agents/main/files", "agents"],
    ["/settings/memory/dreams", "memory"],
    ["/plugins/openclaw/linear", "plugins"],
    ["/terminal/abc", "terminal"],
    ["/approve/abc", "approval"],
    ["/ask/abc", "question"],
    ["/agents", "not-found"],
    ["/no-such-page/here", "not-found"],
  ])("opens %s as %s", async (url, routeId) => {
    expect((await activated(url)).routeId).toBe(routeId);
  });

  it("opens a plugin tab once a hello announces its slug", async () => {
    expect((await activated("/hello-tab")).routeId).toBe("not-found");
    setPluginTabSlugs([{ pluginId: "demo", id: "main", slug: "hello-tab" }]);
    expect(routeIdFromPath("/hello-tab")).toBe("plugin");
    await TestBed.inject(Router).navigateByUrl("/chat");
    expect((await activated("/hello-tab")).routeId).toBe("plugin");
  });

  it("replaces the address when it redirects", async () => {
    const { url } = await activated("/settings/memory/dreams?agent=main#anchor");
    expect(url).toBe("/settings/memory?agent=main#anchor");
    expect(TestBed.inject(Location).path(true)).toBe(url);
  });

  it("keeps one settings page mounted across settings routes", async () => {
    const { route: first } = await activated("/settings/security");
    const { route: second, routeId } = await activated("/settings/advanced");
    expect(routeId).toBe("advanced");
    const strategy = new PageReuseStrategy();
    expect(strategy.shouldReuseRoute(second, first)).toBe(true);
    const { route: other } = await activated("/settings/channels");
    expect(strategy.shouldReuseRoute(other, second)).toBe(false);
  });
});

describe("page chunks", () => {
  it("loads a component for every route group", async () => {
    const lazy = routes
      .flatMap((route) => [route, ...(route.children ?? [])])
      .filter((route) => route.loadComponent);
    expect(lazy.length).toBe(APP_ROUTE_IDS.length + 4);
    for (const route of lazy) {
      expect(await route.loadComponent?.(), String(route.data?.["routeId"])).toBeTypeOf("function");
    }
  }, 30_000);
});

// Cases from ui/src/app-routes.test.ts.
describe("canonicalLocation", () => {
  it.each([
    ["/ui/settings/memory/dreams?agent=main#anchor", "/ui/settings/memory?agent=main#anchor"],
    ["/ui/settings?keep=1#anchor", "/ui/chat?keep=1#anchor"],
    ["/ui/index.html?draft=hello#first", "/ui/chat?draft=hello#first"],
    ["/ui/communications?section=%20channels%20&drop=1#anchor", "/ui/settings/channels#anchor"],
    ["/ui/automation?section=plugins&drop=1#anchor", "/ui/settings/plugins?tab=advanced#anchor"],
    [
      "/ui/settings/plugins/discover?query=calendar#featured",
      "/ui/plugins?query=calendar#featured",
    ],
    [
      "/ui/plugins/ch_QG9wZW5jbGF3L2xpbmVhcg?probe=1#catalog",
      "/ui/plugins/openclaw/linear?probe=1#catalog",
    ],
    ["/ui/settings/model-setup?firstRun=1#x", "/ui/settings/model-providers?firstRun=1"],
    ["/ui/settings/model-setup", "/ui/settings/model-providers?connect=1"],
    [
      "/ui/settings/general#settings-general-model",
      "/ui/settings/model-providers#settings-model-behavior",
    ],
    ["/ui/settings/agents/main/bogus", pathForAgentPanel("main", null, "/ui")],
    ["/ui/usage?range=7d", "/ui/usage?range=7d"],
  ])("%s settles on %s", (from, to) => {
    expect(formatLocation(canonicalLocation(parseLocation(from), "/ui"))).toBe(to);
  });

  it("is stable for the path of every route", () => {
    for (const id of APP_ROUTE_IDS) {
      const once = canonicalLocation(parseLocation(pathForRoute(id)));
      expect(canonicalLocation(once), id).toEqual(once);
    }
  });
});

describe("RawUrlSerializer", () => {
  it.each(["/", "/chat", "/a/b%2Fc/%2E?q=a+b&q=2#x-y", "/settings/skills/a(b);c"])(
    "round-trips %s",
    (url) => {
      const serializer = new RawUrlSerializer();
      expect(serializer.serialize(serializer.parse(url))).toBe(url);
    },
  );
});

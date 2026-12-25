import { APP_BASE_HREF, Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Component, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlSerializer, type Route } from "@angular/router";
import { routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { APPLICATION_ROUTER, type ApplicationRouterState } from "./application-router";
import { CONTROL_UI_BASE_PATH } from "./base-path";
import { canonicalRedirectGuard } from "./canonical-redirect.guard";
import { RawUrlSerializer } from "./raw-url-serializer";

@Component({ template: "" })
class PageStub {}

// The adapter ignores the context argument that the uirouter signature requires.
const NO_CONTEXT = {} as ApplicationContext;
const location = (pathname: string, search = "", hash = "") => ({ pathname, search, hash });

function setup(basePath = "/ui") {
  const loaders = new Map<string, () => Promise<Type<unknown>>>();
  const route = (routeId: RouteId | "not-found"): Route => ({
    matcher: (segments) => {
      const path = `/${segments.map((segment) => segment.path).join("/")}`;
      return routeId === "not-found" || routeIdFromPath(path) === routeId
        ? { consumed: segments }
        : null;
    },
    loadComponent: () => (loaders.get(routeId) ?? (() => Promise.resolve(PageStub)))(),
    data: { routeId },
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: "",
          canActivateChild: [canonicalRedirectGuard],
          children: [
            ...(["chat", "cron", "workboard", "sessions", "skills", "memory"] as const).map(route),
            route("not-found"),
          ],
        },
      ]),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      { provide: APP_BASE_HREF, useValue: `${basePath}/` },
      { provide: CONTROL_UI_BASE_PATH, useValue: basePath },
    ],
  });
  const router = TestBed.inject(APPLICATION_ROUTER);
  const states: ApplicationRouterState[] = [];
  router.subscribe((state) => states.push(state));
  return {
    angular: TestBed.inject(Router),
    browser: TestBed.inject(Location),
    loaders,
    router,
    states,
  };
}

const deferredPage = () => {
  const { promise, resolve, reject } = Promise.withResolvers<Type<unknown>>();
  return { load: () => promise, finish: () => resolve(PageStub), fail: reject };
};

describe("application router state", () => {
  it("reports the target while a page loads and settles on it, base path included", async () => {
    const { loaders, router, states } = setup();
    expect(router.getState()).toMatchObject({
      status: "idle",
      resolvedLocation: null,
      matches: [],
    });
    await router.open("chat");
    const chat = router.getState();
    expect(chat).toMatchObject({
      status: "success",
      location: location("/ui/chat"),
      matches: [{ routeId: "chat", status: "success", isFetching: false }],
      pendingMatches: [],
    });

    const page = deferredPage();
    loaders.set("cron", page.load);
    states.length = 0;
    const opened = router.open("cron", { search: "?job=a" });
    await vi.waitFor(() => expect(states).toHaveLength(1));
    const loading = router.getState();
    expect(loading).toMatchObject({
      status: "loading",
      location: location("/ui/automations", "?job=a"),
      resolvedLocation: location("/ui/chat"),
      matches: [{ routeId: "chat" }],
      pendingMatches: [{ routeId: "cron", status: "pending" }],
    });
    page.finish();
    await opened;
    const settled = router.getState();
    expect(settled.matches[0]?.abortController).toBe(loading.pendingMatches[0]?.abortController);
    expect(settled.location).toBe(loading.location);
    expect(settled.resolvedLocation).toBe(settled.location);
    expect(settled).toMatchObject({ status: "success", pendingMatches: [] });
  });

  it("keeps the match of a route whose search changes, and the location when nothing does", async () => {
    const { router } = setup();
    await router.open("cron");
    const [first] = router.getState().matches;
    await router.open("cron", { search: "?job=a" });
    const changed = router.getState();
    expect(changed.matches[0]?.abortController).toBe(first?.abortController);
    expect(changed.matches[0]?.location).toBe(changed.location);
    await router.open("cron", { search: "?job=a" });
    expect(router.getState().location).toBe(changed.location);
  });

  it("drops an overtaken navigation and aborts its match", async () => {
    const { loaders, router, states } = setup();
    await router.open("chat");
    const slow = deferredPage();
    loaders.set("cron", slow.load);
    const overtaken = router.open("cron");
    await vi.waitFor(() => expect(router.getState().pendingMatches).toHaveLength(1));
    const pending = router.getState().pendingMatches[0];
    states.length = 0;
    await router.open("sessions");
    slow.finish();
    await overtaken;
    expect(pending?.abortController.signal.aborted).toBe(true);
    expect(states.map((state) => state.location.pathname)).not.toContain("/ui/chat");
    expect(router.getState().matches[0]?.routeId).toBe("sessions");
  });

  it("settles on the open page when it is opened again while another one loads", async () => {
    const { loaders, router } = setup();
    await router.open("chat");
    const slow = deferredPage();
    loaders.set("cron", slow.load);
    const overtaken = router.open("cron");
    await vi.waitFor(() => expect(router.getState().pendingMatches).toHaveLength(1));
    const pending = router.getState().pendingMatches[0];
    await router.open("chat");
    slow.finish();
    await overtaken;
    expect(pending?.abortController.signal.aborted).toBe(true);
    expect(router.getState()).toMatchObject({
      status: "success",
      location: location("/ui/chat"),
      matches: [{ routeId: "chat" }],
      pendingMatches: [],
    });
  });

  it("returns to the open page when a page fails to load, and rejects", async () => {
    const { loaders, router } = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await router.open("chat");
    const before = router.getState();
    loaders.set("cron", () => Promise.reject(new Error("chunk")));
    await expect(router.open("cron")).rejects.toThrow("chunk");
    expect(router.getState()).toBe(before);
    expect(log).toHaveBeenCalledOnce();
  });

  it("keeps the first page open as failed, with its address, and opens it later", async () => {
    const { angular, browser, loaders, router, states } = setup();
    const error = new Error("chunk");
    loaders.set("cron", () => Promise.reject(error));
    for (let attempt = 0; attempt < 2; attempt += 1) {
      states.length = 0;
      await expect(angular.navigateByUrl("/cron?job=nightly")).rejects.toBe(error);
      expect(states[0]).toMatchObject({
        status: "loading",
        pendingMatches: [{ routeId: "cron", status: "pending" }],
      });
      expect(router.getState()).toMatchObject({
        status: "error",
        location: location("/ui/cron", "?job=nightly"),
        matches: [{ routeId: "cron", status: "error", isFetching: false, error }],
        pendingMatches: [],
      });
      expect(browser.path()).toBe("/cron?job=nightly");
    }
    await router.revalidate();

    loaders.delete("cron");
    await angular.navigateByUrl("/cron?job=nightly");
    const [match] = router.getState().matches;
    expect(match).toMatchObject({ routeId: "cron", status: "success" });
    expect(match).not.toHaveProperty("error");
  });

  it("opens another page after the first one failed", async () => {
    const { angular, browser, loaders, router } = setup();
    loaders.set("cron", () => Promise.reject(new Error("chunk")));
    await expect(angular.navigateByUrl("/cron")).rejects.toThrow("chunk");
    await router.open("sessions");
    expect(router.getState()).toMatchObject({
      status: "success",
      matches: [{ routeId: "sessions", status: "success" }],
    });
    expect(browser.path()).toBe("/sessions");
  });

  it("names the canonical address from the start of a redirected navigation", async () => {
    const { angular, router, states } = setup();
    await router.open("chat");
    states.length = 0;
    await angular.navigateByUrl("/settings/memory/dreams?agent=main");
    expect(new Set(states.map((state) => state.location.pathname))).toEqual(
      new Set(["/ui/settings/memory"]),
    );
    expect(router.getState().matches[0]?.routeId).toBe("memory");
  });

  it("tells an unknown address from a document without an application route", async () => {
    const { angular, router } = setup();
    await angular.navigateByUrl("/no-such-page");
    expect(router.getState()).toMatchObject({ status: "notFound", matches: [] });
  });

  it("stops with the application", async () => {
    const { angular, states } = setup();
    TestBed.resetTestingModule();
    states.length = 0;
    await angular.navigateByUrl("/automations").catch(() => undefined);
    expect(states).toEqual([]);
  });
});

describe("application router navigation", () => {
  it("pushes, replaces, and replaces when the address stays the same", async () => {
    const { angular, browser, router } = setup();
    await router.open("chat");
    const navigate = vi.spyOn(angular, "navigateByUrl");
    await router.open("cron");
    await router.open("cron");
    await router.open("sessions", {}, "replace");
    expect(navigate.mock.calls.map(([url, extras]) => [url, extras?.replaceUrl])).toEqual([
      ["/automations", false],
      ["/automations", true],
      ["/sessions", true],
    ]);
    expect(browser.path(true)).toBe("/sessions");
  });

  it("keeps the encoding of a hash", async () => {
    const { angular, browser, router } = setup();
    for (const hash of ["#a%2Fb%23c", "#caf%C3%A9", "#50%25", "#plain"]) {
      await router.open("chat", { hash });
      expect(router.getState().location.hash).toBe(hash);
      expect(browser.path(true)).toBe(`/chat${hash}`);
      await angular.navigateByUrl(angular.url);
      expect(angular.url).toBe(`/chat${hash}`);
    }
  });

  it("keeps the open board when only the search changes", async () => {
    const { angular, router } = setup();
    await router.open("workboard", { pathname: "/ui/workboard/team" });
    await router.open("workboard", { search: "?card=1" });
    expect(angular.url).toBe("/workboard/team?card=1");
    await router.open("workboard");
    expect(angular.url).toBe("/workboard");
  });

  it("accepts the uirouter form and leaves history alone unless asked", async () => {
    const { browser, router } = setup();
    await router.open("chat");
    await router.navigate("cron", NO_CONTEXT, undefined, location("/ui/automations", "?job=a"));
    expect(router.getState().location).toEqual(location("/ui/automations", "?job=a"));
    expect(browser.path()).toBe("/chat");
    await router.navigate(
      "cron",
      NO_CONTEXT,
      { history: "push" },
      location("/ui/automations", "?job=b"),
    );
    expect(browser.path()).toBe("/automations?job=b");
  });

  it("reloads the open page through the callback it registered", async () => {
    const { router } = setup();
    await router.open("cron");
    await expect(router.revalidate()).rejects.toThrow("cron");
    await expect(router.revalidate("chat")).resolves.toBeUndefined();
    const reload = vi.fn(() => Promise.resolve());
    const stop = router.onRevalidate("cron", reload);
    await router.revalidate("cron");
    await router.revalidate();
    expect(reload).toHaveBeenCalledTimes(2);
    reload.mockRejectedValueOnce(new Error("offline"));
    await expect(router.revalidate()).rejects.toThrow("offline");
    stop();
    await expect(router.revalidate()).rejects.toThrow("not registered");
  });

  it("preloads a page chunk without opening the page", async () => {
    const { loaders, router } = setup();
    await router.open("chat");
    const load = vi.fn(() => Promise.resolve(PageStub));
    loaders.set("cron", load);
    await router.preload("cron");
    expect(load).toHaveBeenCalledOnce();
    expect(router.getState().matches[0]?.routeId).toBe("chat");
    await expect(router.preload("usage")).rejects.toThrow("Unknown route id");
  });

  it("hands navigations after the first one to a native host", async () => {
    const { browser, router, states } = setup();
    const taken: string[] = [];
    router.interceptWith((target) => {
      taken.push(target.pathname);
      return target.pathname !== "/ui/chat";
    });
    await router.open("chat");
    expect(taken).toEqual([]);
    const settled = router.getState();
    states.length = 0;
    await router.open("cron");
    expect(taken).toEqual(["/ui/automations"]);
    expect(states).toEqual([]);
    expect(router.getState()).toBe(settled);
    expect(browser.path()).toBe("/chat");
    router.interceptWith(null);
    await router.open("cron");
    expect(router.getState().matches[0]?.routeId).toBe("cron");
  });

  it("hands browser history steps to a native host too, and restores the address", async () => {
    const { angular, browser, router } = setup();
    angular.initialNavigation();
    await router.open("chat");
    await router.open("cron");
    const settled = router.getState();
    const intercept = vi.fn(() => true);
    router.interceptWith(intercept);
    browser.back();
    await vi.waitFor(() => expect(intercept).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(browser.path()).toBe("/automations"));
    expect(router.getState()).toBe(settled);
    expect(angular.url).toBe("/automations");
  });
});

import { APP_BASE_HREF } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Component, EnvironmentInjector, runInInjectionContext, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlSerializer, type Route } from "@angular/router";
import { routeIdFromPath, setPluginTabSlugs } from "@ui/app-route-paths.ts";
import { APPLICATION_GATEWAY } from "../gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "./base-path";
import { connectPluginTabRoutes } from "./plugin-tab-routes";
import { RawUrlSerializer } from "./raw-url-serializer";

@Component({ template: "" })
class PageStub {}

const REPORTS = { pluginId: "reports", id: "reports", label: "Reports", slug: "reports" };

function setup() {
  let snapshot: { phase: string; hello: object | null } = { phase: "connecting", hello: null };
  const listeners = new Set<(next: typeof snapshot) => void>();
  const pages: { load: () => Promise<Type<unknown>> } = {
    load: () => Promise.resolve(PageStub),
  };
  const route = (routeId: "plugin" | "chat" | "not-found"): Route => ({
    matcher: (segments) => {
      const path = `/${segments.map((segment) => segment.path).join("/")}`;
      return routeId === "not-found" || routeIdFromPath(path) === routeId
        ? { consumed: segments }
        : null;
    },
    loadComponent: () => pages.load(),
    data: { routeId },
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([route("plugin"), route("chat"), route("not-found")]),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      { provide: APP_BASE_HREF, useValue: "/" },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      {
        provide: APPLICATION_GATEWAY,
        useValue: {
          get snapshot() {
            return snapshot;
          },
          subscribe: (listener: (next: typeof snapshot) => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
        },
      },
    ],
  });
  runInInjectionContext(TestBed.inject(EnvironmentInjector), connectPluginTabRoutes);
  const router = TestBed.inject(Router);
  return {
    pages,
    router,
    connect: (tabs: object[]) => {
      snapshot = { phase: "connected", hello: { controlUiTabs: tabs } };
      listeners.forEach((listener) => listener(snapshot));
    },
    opened: () => router.routerState.snapshot.root.firstChild?.data["routeId"] as unknown,
  };
}

describe("connectPluginTabRoutes", () => {
  afterEach(() => setPluginTabSlugs());

  it("opens a plugin's address when the gateway answers after the first page", async () => {
    const { connect, opened, router } = setup();
    await router.navigateByUrl("/reports");
    expect(opened()).toBe("not-found");
    connect([REPORTS]);
    await vi.waitFor(() => expect(opened()).toBe("plugin"));
    expect(router.url).toBe("/reports");
  });

  it("opens a plugin's address when the gateway answers while the first page loads", async () => {
    const { connect, opened, pages, router } = setup();
    let finish!: (page: Type<unknown>) => void;
    const load = vi.fn(() => new Promise<Type<unknown>>((resolve) => (finish = resolve)));
    pages.load = load;
    const first = router.navigateByUrl("/reports");
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    pages.load = () => Promise.resolve(PageStub);
    connect([REPORTS]);
    finish(PageStub);
    await first;
    await vi.waitFor(() => expect(opened()).toBe("plugin"));
    expect(router.url).toBe("/reports");
  });

  it("does not open other pages again", async () => {
    const { connect, opened, router } = setup();
    const again = vi.spyOn(router, "navigateByUrl");
    const first = router.navigateByUrl("/chat");
    connect([REPORTS]);
    await first;
    expect(opened()).toBe("chat");
    expect(again).toHaveBeenCalledTimes(1);
  });
});

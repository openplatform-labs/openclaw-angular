import { Component, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../../shell/outlet/route-page";
import { flush } from "../../agents/state/testing/page-root";
import { ConfigPageService } from "./config-page.service";
import { loadedConfigContext } from "./testing/config-page-fixture";

@Component({ template: "", providers: [ConfigPageService] })
class Page {
  readonly service = inject(ConfigPageService);
}

function mount(routeId: string, location: RouteLocation) {
  const page = { routeId: signal(routeId), location: signal(location) };
  const context = loadedConfigContext({
    settingsAgentSelection: { state: { selectedId: "main" }, intentRevision: 0, set: vi.fn() },
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: Page }]),
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: { ...page, presented: signal(true), connect: () => undefined },
      },
    ],
  });
  const fixture = TestBed.createComponent(Page);
  flush();
  return { ...page, context, fixture, service: fixture.componentInstance.service };
}

beforeEach(() => vi.stubGlobal("localStorage", createStorageMock()));
afterEach(() => vi.unstubAllGlobals());

describe("ConfigPageService", () => {
  it("follows the route from one config page to the next", () => {
    const { routeId, location, service } = mount("infrastructure", {
      pathname: "/settings/infrastructure",
      search: "",
      hash: "",
    });
    const editor = service.editor;
    expect(service.state.configProps().activeSection).toBe("gateway");
    routeId.set("communications");
    location.set({ pathname: "/settings/communications", search: "?section=tts", hash: "" });
    flush();
    expect(service.route().pageId).toBe("communications");
    expect(service.state.configProps().activeSection).toBe("tts");
    expect(service.editor).toBe(editor);
  });

  it("scrolls the element that the view registered", () => {
    const { service } = mount("advanced", {
      pathname: "/settings/advanced",
      search: "",
      hash: "",
    });
    const scroll = vi.fn();
    service.onScrollToTop(scroll);
    service.editor.selectTab("messages");
    expect(scroll).toHaveBeenCalledOnce();
  });

  it("applies the agent of a Memory link again when it is opened a second time", async () => {
    const { service, fixture, context } = mount("memory", {
      pathname: "/settings/memory",
      search: "?agent=main",
      hash: "",
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/settings/memory?agent=main");
    const before = service.route();
    const select = vi.mocked(context.settingsAgentSelection.set);
    select.mockClear();
    await router.navigateByUrl("/settings/memory?agent=main");
    const again = service.route();
    expect(again).not.toBe(before);
    flush();
    expect(select).toHaveBeenCalledExactlyOnceWith("main");
    fixture.destroy();
    await router.navigateByUrl("/settings/memory?agent=main");
    expect(service.route()).toBe(again);
  });

  it("refuses a route that is no config page", () => {
    expect(() => mount("chat", { pathname: "/chat", search: "", hash: "" })).toThrow(
      "chat is not a config page",
    );
  });
});

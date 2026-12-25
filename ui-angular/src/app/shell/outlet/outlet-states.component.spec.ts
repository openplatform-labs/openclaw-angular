import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { cancelStaleChunkRecovery } from "@ui/app/stale-chunk-reload.ts";
import { OutletStates } from "./outlet-states.component";
import { PlainPage, ready, setupRouteOutlet } from "./testing/route-outlet-fixture";

afterEach(() => {
  cancelStaleChunkRecovery();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  const fixture = setupRouteOutlet();
  const states = TestBed.createComponent(OutletStates);
  states.componentRef.setInput("outlet", fixture.outlet);
  const element: HTMLElement = states.nativeElement;
  fixture.element.append(element);
  states.autoDetectChanges();
  return {
    ...fixture,
    element,
    shown: () => [...element.children].map((child) => child.localName),
    alert: () => element.querySelector('[role="alert"]'),
    retryButton: () => element.querySelector("button")!,
    async settle() {
      await fixture.settle();
      await states.whenStable();
    },
  };
}

it("draws nothing beside a page, and nothing for an unknown address, which the page reports", async () => {
  const { angular, open, outlet, settle, shown } = setup();
  await open("cron");
  await settle();
  expect(shown()).toEqual([]);
  await angular.navigateByUrl("/missing");
  await settle();
  expect(outlet.view().kind).toBe("not-found");
  expect(shown()).toEqual([]);
});

it("announces that a page loads, with room for the composer of Chat", async () => {
  const { pages, router, element, shown } = setup();
  const page = Promise.withResolvers<typeof PlainPage>();
  pages.set("chat", () => page.promise);
  const opened = router.open("chat");
  await vi.waitFor(() => expect(shown()).toEqual(["app-loading-state"]));
  expect(element.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading…");
  // The messages are left out when a composer is shown.
  expect(element.querySelector(".message")).toBeNull();
  page.resolve(PlainPage);
  await opened;
});

it("says that the agent still starts while the gateway prepares its databases", async () => {
  const { control, open, settle, shown } = setup();
  const error = new GatewayProtocolRequestError({
    code: "UNAVAILABLE",
    message: "Preparing",
    retryable: true,
    retryAfterMs: 250,
    details: { code: "agent-database-inspection-pending" },
  });
  control.set("/ui/usage", { kind: "error", error });
  await open("usage");
  await settle();
  expect(shown()).toEqual(["app-agent-startup-state"]);
});

it("keeps a page whose data did not load, with the error under it", async () => {
  const { alert, control, onScreen, open, retryButton, settle } = setup();
  control.set("/ui/usage", { kind: "error", error: new Error("The usage is gone.") });
  await open("usage");
  await settle();
  expect(onScreen()?.localName).toBe("test-controlled-page");
  expect(alert()?.classList).toContain("inline");
  expect(alert()?.textContent).toContain("Couldn’t load this panel.");
  expect(alert()?.querySelector("details")?.textContent).toContain("The usage is gone.");
  retryButton().click();
  expect(control.reload).toHaveBeenCalledOnce();
  control.set("/ui/usage", ready());
  await settle();
  expect(alert()).toBeNull();
});

it("fills the area when the code of a page did not load, and loads it again", async () => {
  const { alert, onScreen, pages, retryButton, router, settle } = setup();
  const load = vi.fn(() => Promise.resolve(PlainPage));
  load.mockRejectedValueOnce(new Error("broken"));
  pages.set("cron", load);
  await router.open("cron").catch(() => undefined);
  await settle();
  expect(alert()?.classList).not.toContain("inline");
  expect(alert()?.querySelector("details")).not.toBeNull();
  retryButton().click();
  await vi.waitFor(() => expect(alert()).toBeNull());
  await settle();
  expect(onScreen()).toBeDefined();
});

it("hides what a page threw while it was drawn", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  @Component({ template: "{{ text() }}" })
  class BrokenPage {
    readonly routeId = input.required<string>();
    text(): string {
      throw new TypeError("internal detail");
    }
  }
  const { alert, open, pages, settle } = setup();
  pages.set("cron", () => Promise.resolve(BrokenPage));
  await open("cron");
  await settle();
  expect(alert()?.textContent).toContain("Couldn’t load this panel.");
  expect(alert()?.textContent).not.toContain("internal detail");
});

it("offers a reload for a stale build, and shows that it waits for the gateway", async () => {
  sessionStorage.clear();
  const { alert, outlet, pages, retryButton, router, settle } = setup();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  const stale = new TypeError("Failed to fetch dynamically imported module: /a.js");
  pages.set("cron", () => Promise.reject(stale));
  await router.open("cron").catch(() => undefined);
  await settle();
  expect(alert()?.classList).toContain("stale");
  expect(alert()?.textContent).toContain("This view could not load");
  expect(retryButton().textContent?.trim()).toBe("Reload");
  expect(retryButton().getAttribute("aria-busy")).toBeNull();
  retryButton().click();
  expect(outlet.reloading()).toBe(true);
  await vi.waitFor(() => expect(retryButton().getAttribute("aria-busy")).toBe("true"));
  expect(retryButton().textContent?.trim()).toBe("Reloading…");
});

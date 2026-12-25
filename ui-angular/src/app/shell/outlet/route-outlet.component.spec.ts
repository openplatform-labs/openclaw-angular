import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { registerRouteElement } from "@ui/app/route-elements.ts";
import { notifyBrowserAuthRestored } from "@ui/app/browser-http.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { addMcpApp, PlainPage, ready, setupRouteOutlet } from "./testing/route-outlet-fixture";
import type { RoutePageStatus } from "./route-page";

const CHAT = "/ui/chat/main";
const DASHBOARD = "/ui/dashboard/main";
const failed = (error: unknown): RoutePageStatus => ({ kind: "error", error });

const databasePending = () =>
  new GatewayProtocolRequestError({
    code: "UNAVAILABLE",
    message: "Preparing",
    retryable: true,
    retryAfterMs: 250,
    details: { code: "agent-database-inspection-pending" },
  });

const deferredPage = () => {
  const page = Promise.withResolvers<typeof PlainPage>();
  void page.promise.catch(() => undefined);
  return page;
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("pages", () => {
  it("keeps the previous page until the code of the next one arrived", async () => {
    const { open, outlet, pages, onScreen, router, settle } = setupRouteOutlet();
    expect(outlet.view()).toEqual({ kind: "empty" });
    await open("cron");
    const cron = onScreen();
    expect(cron?.querySelector("p")?.textContent).toBe("cron");
    expect(outlet.element.presentationSettled).toBe(true);

    const next = deferredPage();
    pages.set("sessions", () => next.promise);
    const opened = router.open("sessions");
    await vi.waitFor(() => expect(router.getState().status).toBe("loading"));
    expect(onScreen()).toBe(cron);
    expect(outlet.element.presentationSettled).toBe(false);
    next.resolve(PlainPage);
    await opened;
    await settle();
    expect(cron?.isConnected).toBe(false);
    expect(onScreen()?.querySelector("p")?.textContent).toBe("sessions");
    expect(outlet.view()).toEqual({ kind: "page", error: null });
  });

  it("says that the first page loads, with room for a composer before Chat", async () => {
    const { outlet, pages, router, settle, control } = setupRouteOutlet();
    const chat = deferredPage();
    pages.set("chat", () => chat.promise);
    const opened = router.open("chat", { pathname: CHAT });
    await vi.waitFor(() => expect(outlet.view()).toEqual({ kind: "loading", composer: true }));
    expect(await outlet.element.settlePresentation()).toBe(false);
    chat.resolve(PlainPage);
    await opened;
    await settle();
    expect(outlet.view().kind).toBe("page");
    expect(control.mounted).toHaveLength(0);
  });

  it("shows the activated page when it is created after the navigation", async () => {
    const { fixture, open, mount } = setupRouteOutlet();
    await open("cron");
    fixture.destroy();
    const { element } = mount();
    expect(element.querySelector("p")?.textContent).toBe("cron");
    expect(await element.settlePresentation()).toBe(true);
  });

  it("binds route data and query parameters to the inputs of a page, also when they change", async () => {
    const { open, control } = setupRouteOutlet();
    control.set("/ui/usage", ready());
    await open("usage", { search: "?search=a" });
    expect(control.last.routeId()).toBe("usage");
    expect(control.last.search()).toBe("a");
    await open("usage", { search: "?search=b" });
    await vi.waitFor(() => expect(control.last.search()).toBe("b"));
    expect(control.mounted).toHaveLength(1);
    expect(control.last.page.location().search).toBe("?search=b");
  });

  it("publishes elements that pages register and forgets the ones that left", async () => {
    const { open, onScreen, outlet } = setupRouteOutlet();
    await open("cron");
    const pane = document.createElement("test-pane");
    onScreen()?.append(pane);
    registerRouteElement(pane);
    expect(outlet.element.renderedElement?.("test-pane")).toBe(pane);
    expect(outlet.element.renderedElements?.("test-pane")).toEqual([pane]);
    await open("sessions");
    expect(outlet.element.renderedElements?.("test-pane")).toEqual([]);
  });

  it("locks the pages while the gateway asks for a reload", async () => {
    const { gateway, open, outlet, fixture } = setupRouteOutlet();
    await open("cron");
    gateway.publish({ phase: "reload-required" });
    await fixture.whenStable();
    expect(outlet.element.hasAttribute("inert")).toBe(true);
    expect(outlet.element.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("Chat and Dashboard", () => {
  it("parks the session with its draft and brings it back", async () => {
    const { open, control, onScreen, pageElements, presented, outlet } = setupRouteOutlet();
    control.set(CHAT, ready(true));
    await open("chat", { pathname: CHAT });
    const chat = onScreen();
    const draft = chat!.querySelector("textarea")!;
    draft.value = "Keep this unfinished message";
    const app = addMcpApp(chat!);
    chat!.style.display = "contents";

    await open("cron");
    expect(presented()).toEqual([false, true]);
    expect(pageElements()[0]).toBe(chat);
    expect(chat!.getAttribute("aria-hidden")).toBe("true");
    expect(chat!.hasAttribute("hidden")).toBe(true);
    expect(getComputedStyle(chat!).display).toBe("none");
    expect(control.last.page.presented()).toBe(false);
    expect(control.last.page.location().pathname).toBe(CHAT);

    await open("chat", { pathname: CHAT });
    expect(onScreen()).toBe(chat);
    expect(pageElements()).toHaveLength(1);
    expect(chat!.hasAttribute("aria-hidden")).toBe(false);
    expect(chat!.hasAttribute("hidden")).toBe(false);
    expect(chat!.style.display).toBe("contents");
    expect(chat!.querySelector("textarea")).toBe(draft);
    expect(control.mounted).toHaveLength(1);
    expect(app.target.teardown).not.toHaveBeenCalled();
    expect(outlet.element.presentationSettled).toBe(true);
  });

  it("keeps the session on screen while the next one loads, also across both routes", async () => {
    const { open, control, onScreen, outlet } = setupRouteOutlet();
    control.set(CHAT, ready(true));
    await open("chat", { pathname: CHAT });
    const chat = onScreen();
    const blurred = vi.fn();
    const composer = chat!.querySelector("textarea")!;
    composer.focus();
    composer.addEventListener("blur", blurred);

    await open("dashboard", { pathname: DASHBOARD });
    expect(onScreen()).toBe(chat);
    expect(control.last.routeId()).toBe("dashboard");
    expect(outlet.element.presentationSettled).toBe(false);
    control.set(DASHBOARD, ready(true));
    expect(await outlet.element.settlePresentation()).toBe(true);
    expect(onScreen()).toBe(chat);
    expect(control.mounted).toHaveLength(1);
    expect(blurred).not.toHaveBeenCalled();
  });

  it("hides a parked session until the one that was asked for is there", async () => {
    const { open, control, onScreen, outlet, pageElements } = setupRouteOutlet();
    control.set(CHAT, ready(true));
    await open("chat", { pathname: CHAT });
    await open("cron");
    await open("dashboard", { pathname: DASHBOARD });
    expect(onScreen()).toBeUndefined();
    expect(pageElements()).toHaveLength(1);
    expect(outlet.view()).toEqual({ kind: "loading", composer: false });
    control.set(DASHBOARD, ready(true));
    expect(await outlet.element.settlePresentation()).toBe(true);
    expect(onScreen()).toBeDefined();
    expect(control.mounted).toHaveLength(1);
  });

  it("does not keep a page that shows no session", async () => {
    const { open, control, pageElements } = setupRouteOutlet();
    control.set(CHAT, ready());
    await open("chat", { pathname: CHAT });
    await open("cron");
    expect(pageElements()).toHaveLength(1);
    await open("chat", { pathname: CHAT });
    expect(control.mounted).toHaveLength(2);
  });

  it("keeps New session on screen until the started session is there", async () => {
    const { open, control, onScreen, outlet } = setupRouteOutlet();
    await open("new-session");
    const launcher = onScreen();
    launcher!.querySelector("input")!.value = "Keep the first prompt visible";
    await open("chat", { pathname: CHAT });
    expect(onScreen()).toBe(launcher);
    expect(outlet.view()).toEqual({ kind: "page", error: null });
    expect(outlet.element.presentationSettled).toBe(false);
    expect(control.last.page.presented()).toBe(false);
    control.set(CHAT, ready(true));
    expect(await outlet.element.settlePresentation()).toBe(true);
    expect(launcher!.isConnected).toBe(false);
    expect(control.last.page.presented()).toBe(true);
  });

  it("drops New session when the started session fails, and does not bring it back", async () => {
    const { open, control, onScreen, outlet, settle } = setupRouteOutlet();
    await open("new-session");
    const launcher = onScreen();
    await open("chat", { pathname: CHAT });
    const error = new Error("Chat load failed");
    control.set(CHAT, failed(error));
    await settle();
    expect(launcher!.isConnected).toBe(false);
    expect(outlet.view()).toEqual({
      kind: "error",
      error: { error, stale: false, hideDetail: false },
    });
    control.set(CHAT, null);
    await settle();
    expect(outlet.view()).toEqual({ kind: "loading", composer: true });
  });

  it("retires sessions of another account and loads the open one anew", async () => {
    const {
      gateway,
      open,
      onScreen,
      control,
      pageElements,
      presented,
      outlet,
      settle,
      router,
      fixture,
    } = setupRouteOutlet();
    // SAFETY: the scope reads the id only.
    const user = (id: string) => ({ id }) as ApplicationGatewaySnapshot["selfUser"];
    gateway.publish({ selfUser: user("first") });
    control.set(CHAT, ready(true));
    await open("chat", { pathname: CHAT });
    const first = onScreen()!;
    const app = addMcpApp(first);
    await open("cron");
    gateway.publish({ selfUser: user("second") });
    await fixture.whenStable();
    expect(app.target.teardown).toHaveBeenCalledOnce();
    expect(first.isConnected).toBe(true);

    // The new page waits, because ui/src finds the elements of a session page by their names.
    await router.open("chat", { pathname: CHAT });
    expect(control.mounted).toHaveLength(2);
    expect(presented()).toEqual([false, false]);
    expect(outlet.view()).toEqual({ kind: "loading", composer: true });
    expect(outlet.element.presentationSettled).toBe(false);
    let settled = false;
    const settlement = outlet.element.settlePresentation().then((value) => (settled = value));
    await Promise.resolve();
    expect(settled).toBe(false);
    app.finish();
    expect(await settlement).toBe(true);
    expect(first.isConnected).toBe(false);
    expect(presented()).toEqual([true]);
    expect(app.target.restartAfterTeardown).not.toHaveBeenCalled();

    gateway.publish({ selfUser: user("third") });
    await settle();
    expect(control.mounted).toHaveLength(3);
    expect(pageElements()).toHaveLength(1);
  });
});

describe("MCP apps", () => {
  it("leaves a page on screen until its apps shut down", async () => {
    const { open, router, onScreen, control, outlet } = setupRouteOutlet();
    control.set("/ui/usage", ready());
    await open("usage");
    const usage = onScreen();
    const app = addMcpApp(usage!);
    await router.open("cron");
    expect(app.target.teardown).toHaveBeenCalledOnce();
    expect(onScreen()).toBe(usage);
    expect(outlet.element.presentationSettled).toBe(false);
    const settlement = outlet.element.settlePresentation();
    app.finish();
    expect(await settlement).toBe(true);
    expect(usage!.isConnected).toBe(false);
    expect(onScreen()?.querySelector("p")?.textContent).toBe("cron");
    expect(app.target.restartAfterTeardown).not.toHaveBeenCalled();
  });

  it("stops waiting when the outlet is destroyed", async () => {
    const { open, router, onScreen, control, outlet, fixture } = setupRouteOutlet();
    control.set("/ui/usage", ready());
    await open("usage");
    const app = addMcpApp(onScreen()!);
    await router.open("cron");
    const settlement = outlet.element.settlePresentation();
    fixture.destroy();
    expect(await settlement).toBe(false);
    app.finish();
  });

  it("restarts the apps of a session that comes back before they shut down", async () => {
    const { open, router, onScreen, control, gateway, outlet, pageElements } = setupRouteOutlet();
    control.set(CHAT, ready());
    await open("chat", { pathname: CHAT });
    const chat = onScreen();
    const app = addMcpApp(chat!);
    await router.open("cron");
    control.set(CHAT, ready(true));
    await router.open("chat", { pathname: CHAT });
    expect(app.target.teardown).toHaveBeenCalledOnce();
    app.finish();
    expect(await outlet.element.settlePresentation()).toBe(true);
    expect(onScreen()).toBe(chat);
    expect(pageElements()).toHaveLength(1);
    await vi.waitFor(() => expect(app.target.restartAfterTeardown).toHaveBeenCalledOnce());
    expect(gateway.gateway.snapshot.phase).toBe("connected");
  });

  it("moves a workboard page to another board after its apps shut down", async () => {
    const { open, router, onScreen, control, outlet } = setupRouteOutlet();
    const [first, second] = ["/ui/workboard/alpha", "/ui/workboard/beta"];
    control.set(first!, ready());
    control.set(second!, ready());
    await open("workboard", { pathname: first });
    const app = addMcpApp(onScreen()!);
    await router.open("workboard", { pathname: first, search: "?filter=mine" });
    expect(app.target.teardown).not.toHaveBeenCalled();
    await router.open("workboard", { pathname: second });
    // Another change of address does not shut them down twice.
    await router.open("workboard", { pathname: second, search: "?filter=mine" });
    expect(app.target.teardown).toHaveBeenCalledOnce();
    expect(control.last.page.location().pathname).toBe(first);
    expect(onScreen()).toBeDefined();
    app.finish();
    expect(await outlet.element.settlePresentation()).toBe(true);
    expect(control.last.page.location()).toMatchObject({
      pathname: second,
      search: "?filter=mine",
    });
    expect(control.mounted).toHaveLength(1);
    await vi.waitFor(() => expect(app.target.restartAfterTeardown).toHaveBeenCalledOnce());
  });
});

describe("failures", () => {
  it("shows a load error beside the page and loads it again on retry", async () => {
    const { open, control, onScreen, outlet, settle } = setupRouteOutlet();
    const error = new Error("load failed");
    control.set("/ui/usage", failed(error));
    await open("usage");
    expect(onScreen()).toBeDefined();
    expect(outlet.view()).toEqual({
      kind: "page",
      error: { error, stale: false, hideDetail: false },
    });
    expect(outlet.element.presentationSettled).toBe(true);
    control.reload.mockImplementation(() => control.set("/ui/usage", ready()));
    await outlet.retry();
    await settle();
    expect(control.reload).toHaveBeenCalledOnce();
    expect(outlet.view()).toEqual({ kind: "page", error: null });
    expect(control.mounted).toHaveLength(1);
  });

  it("offers the reload of the open page to ui/src code, and builds one without it anew", async () => {
    const { open, control, outlet, router, settle } = setupRouteOutlet();
    control.set("/ui/usage", ready());
    await open("usage");
    await router.revalidate("usage");
    expect(control.reload).toHaveBeenCalledOnce();
    await open("cron");
    await expect(router.revalidate("cron")).rejects.toThrow("has not registered a reload");

    control.withReload = false;
    control.set("/ui/usage", failed(new Error("load failed")));
    await open("usage");
    expect(control.mounted).toHaveLength(2);
    control.set("/ui/usage", ready());
    control.set("/ui/usage", failed(new Error("load failed again")));
    await settle();
    await outlet.retry();
    await settle();
    expect(control.mounted).toHaveLength(3);
  });

  it("replaces a page whose rendering fails, without its message, and recovers", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let broken = true;
    @Component({ selector: "test-broken-page", template: `{{ value() }}` })
    class BrokenPage {
      readonly routeId = input.required<string>();
      protected value() {
        if (broken) {
          throw new TypeError("Render exception");
        }
        return "rendered";
      }
    }
    const { open, pages, outlet, settle, pageElements, onScreen } = setupRouteOutlet();
    pages.set("cron", () => Promise.resolve(BrokenPage));
    await open("cron");
    await vi.waitFor(() =>
      expect(outlet.view()).toMatchObject({ kind: "error", error: { hideDetail: true } }),
    );
    await settle();
    expect(pageElements()).toHaveLength(0);
    expect(logged).toHaveBeenCalledWith("[openclaw] route render failed", expect.any(TypeError));

    broken = false;
    await open("cron", { search: "?job=a" });
    expect(onScreen()?.textContent).toBe("rendered");
    expect(outlet.view()).toEqual({ kind: "page", error: null });
  });

  it("replaces a page whose constructor fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    @Component({ selector: "test-broken-page", template: "" })
    class BrokenPage {
      constructor() {
        throw new TypeError("Constructor exception");
      }
    }
    const { open, pages, outlet, router } = setupRouteOutlet();
    pages.set("cron", () => Promise.resolve(BrokenPage));
    await open("cron");
    expect(router.getState().matches[0]?.routeId).toBe("cron");
    expect(outlet.view()).toMatchObject({ kind: "error", error: { hideDetail: true } });
    await open("sessions");
    expect(outlet.view()).toEqual({ kind: "page", error: null });
  });

  it("covers the open page when the next one cannot be loaded, and retries the address", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { open, pages, outlet, onScreen, pageElements, presented, router, settle } =
      setupRouteOutlet();
    await open("cron");
    const cron = onScreen();
    const error = new Error("The page is broken");
    const load = vi.fn(() => Promise.reject<typeof PlainPage>(error));
    pages.set("sessions", load);
    await expect(router.open("sessions", { search: "?q=a" })).rejects.toThrow(error);
    await settle();
    expect(outlet.view()).toEqual({
      kind: "error",
      error: { error, stale: false, hideDetail: false },
    });
    expect(presented()).toEqual([false]);
    expect(pageElements()[0]).toBe(cron);
    expect(outlet.element.presentationSettled).toBe(true);

    load.mockImplementation(() => Promise.resolve(PlainPage));
    await outlet.retry();
    await vi.waitFor(() => expect(outlet.view()).toEqual({ kind: "page", error: null }));
    expect(router.getState().location).toMatchObject({ pathname: "/ui/sessions", search: "?q=a" });
    expect(cron!.isConnected).toBe(false);
  });

  it("uncovers the open page when it is opened again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { open, pages, outlet, onScreen, router } = setupRouteOutlet();
    await open("cron");
    const cron = onScreen();
    pages.set("sessions", () => Promise.reject(new Error("broken")));
    await expect(router.open("sessions")).rejects.toThrow("broken");
    expect(onScreen()).toBeUndefined();
    await open("cron");
    expect(onScreen()).toBe(cron);
    expect(outlet.view()).toEqual({ kind: "page", error: null });
  });
});

describe("stale build", () => {
  const importError = () => new TypeError("Failed to fetch dynamically imported module: /a.js");

  it("waits for the gateway before it reloads, for as long as the error is there", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const probe = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", probe);
    const { open, pages, outlet, router, control } = setupRouteOutlet();
    await open("cron");
    pages.set("sessions", () => Promise.reject(importError()));
    await expect(router.open("sessions")).rejects.toThrow("dynamically imported");
    await vi.waitFor(() => expect(probe).toHaveBeenCalled());
    expect(outlet.view()).toMatchObject({ kind: "error", error: { stale: true } });
    expect(control.mounted).toHaveLength(0);

    const retried = outlet.retry();
    expect(outlet.reloading()).toBe(true);
    // Leaving the error also ends the wait.
    await open("cron");
    await retried;
    expect(outlet.reloading()).toBe(false);
    expect(outlet.view()).toEqual({ kind: "page", error: null });
  });

  it("loads the address again once the browser is signed in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const { open, pages, outlet, router, fixture } = setupRouteOutlet();
    await open("cron");
    pages.set("sessions", () => Promise.reject(importError()));
    await expect(router.open("sessions")).rejects.toThrow("dynamically imported");
    await fixture.whenStable();
    pages.set("sessions", () => Promise.resolve(PlainPage));
    notifyBrowserAuthRestored();
    await vi.waitFor(() => expect(outlet.view()).toEqual({ kind: "page", error: null }));
    expect(router.getState().matches[0]?.routeId).toBe("sessions");
  });
});

describe("a first page that failed before the outlet was there", () => {
  it("shows the failure, and opens the page on request", async () => {
    const { fixture, mount, pages, router } = setupRouteOutlet();
    fixture.destroy();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("chunk");
    pages.set("cron", () => Promise.reject(error));
    await expect(router.open("cron", { search: "?job=nightly" })).rejects.toBe(error);

    const { fixture: shell, outlet } = mount();
    await shell.whenStable();
    expect(outlet.view()).toEqual({
      kind: "error",
      error: { error, stale: false, hideDetail: false },
    });
    expect(outlet.element.presentationSettled).toBe(true);

    await outlet.retry();
    await vi.waitFor(() => expect(router.getState().status).toBe("error"));
    expect(outlet.view()).toMatchObject({ kind: "error" });
    pages.delete("cron");
    await outlet.retry();
    await vi.waitFor(() => expect(outlet.view()).toEqual({ kind: "page", error: null }));
    expect(router.getState()).toMatchObject({
      status: "success",
      location: { pathname: "/ui/automations", search: "?job=nightly" },
    });
  });
});

describe("gateway preparing its databases", () => {
  /** Opens the page, then stops the clock. Rendering waits for tick() from there on. */
  async function openPreparing(routeId: "chat" | "usage", pathname: string) {
    const app = setupRouteOutlet();
    await app.open(routeId, { pathname });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    app.control.set(pathname, failed(databasePending()));
    TestBed.tick();
    return app;
  }

  it("asks again by itself until the page loads", async () => {
    const { control, outlet } = await openPreparing("chat", CHAT);
    expect(outlet.view()).toEqual({ kind: "startup" });
    expect(outlet.element.presentationSettled).toBe(false);
    vi.advanceTimersByTime(499);
    expect(control.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(control.reload).toHaveBeenCalledOnce();
    control.set(CHAT, null);
    TestBed.tick();
    expect(outlet.view()).toEqual({ kind: "startup" });
    control.set(CHAT, failed(databasePending()));
    TestBed.tick();
    vi.advanceTimersByTime(999);
    expect(control.reload).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    expect(control.reload).toHaveBeenCalledTimes(2);
    control.set(CHAT, ready(true));
    TestBed.tick();
    expect(outlet.view()).toEqual({ kind: "page", error: null });
    expect(outlet.element.presentationSettled).toBe(true);
  });

  it.each(["navigation", "disconnect", "offline"] as const)("stops on %s", async (boundary) => {
    const { control, fixture, gateway, router } = await openPreparing("usage", "/ui/usage");
    if (boundary === "navigation") {
      await router.open("cron");
    } else if (boundary === "disconnect") {
      fixture.destroy();
    } else {
      gateway.publish({ phase: "reconnecting" });
    }
    TestBed.tick();
    vi.advanceTimersByTime(180_000);
    expect(control.reload).not.toHaveBeenCalled();
  });
});

describe("unknown address", () => {
  it("asks the shell once and links to Chat", async () => {
    const recover = vi.fn();
    const { angular, outlet, onScreen, settle } = setupRouteOutlet({ recover });
    await angular.navigateByUrl("/missing");
    await settle();
    expect(recover).toHaveBeenCalledOnce();
    expect(outlet.view()).toEqual({ kind: "not-found", chatHref: "/ui/chat" });
    expect(onScreen()).toBeDefined();
    expect(outlet.element.presentationSettled).toBe(true);
    await angular.navigateByUrl("/missing/too");
    await settle();
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("asks the shell when Chat finds no session at its address, once per address", async () => {
    const recover = vi.fn();
    const { control, open, outlet, onScreen, settle } = setupRouteOutlet({ recover });
    control.set("/ui/chat", { kind: "not-found" });
    await open("chat");
    expect(recover).toHaveBeenCalledOnce();
    expect(outlet.view()).toEqual({ kind: "not-found", chatHref: "/ui/chat" });
    expect(onScreen()?.localName).toBe("test-controlled-page");
    expect(outlet.element.presentationSettled).toBe(true);

    control.set("/ui/chat/main", ready(true));
    await open("chat", { pathname: "/ui/chat/main" });
    expect(outlet.view()).toEqual({ kind: "page", error: null });
    await open("chat");
    await settle();
    expect(recover).toHaveBeenCalledTimes(2);
  });

  it("does not ask when a navigation already left it", async () => {
    const recover = vi.fn();
    const { angular, open } = setupRouteOutlet({ recover });
    const missing = angular.navigateByUrl("/missing");
    await open("cron");
    await missing;
    expect(recover).not.toHaveBeenCalled();
  });

  it("waits for the plugin pages of the gateway and asks again once they are known", async () => {
    const recover = vi.fn(() => false);
    const { angular, gateway, outlet, settle } = setupRouteOutlet({
      recover,
      phase: "reconnecting",
    });
    await angular.navigateByUrl("/some-plugin");
    await settle();
    expect(recover).toHaveBeenCalledTimes(1);
    expect(outlet.view()).toEqual({ kind: "loading", composer: false });
    gateway.publish({ phase: "connected" });
    await settle();
    expect(recover).toHaveBeenCalledTimes(2);
    expect(outlet.view().kind).toBe("not-found");
  });
});

describe("focus", () => {
  it("moves to the main region when the page that had it is gone", async () => {
    const { open, onScreen, element, fixture } = setupRouteOutlet();
    const main = element.closest("main");
    await open("cron");
    await fixture.whenStable();
    expect(document.activeElement).toBe(document.body);
    onScreen()!.querySelector("input")!.focus();
    await open("cron", { search: "?job=a" });
    expect(document.activeElement?.localName).toBe("input");
    await open("sessions");
    await vi.waitFor(() => expect(document.activeElement).toBe(main));
  });

  it("stays on what the person or the new page chose", async () => {
    const { open, fixture } = setupRouteOutlet();
    await open("cron");
    const link = document.createElement("button");
    document.body.append(link);
    link.focus();
    await open("sessions");
    await fixture.whenStable();
    expect(document.activeElement).toBe(link);
  });
});

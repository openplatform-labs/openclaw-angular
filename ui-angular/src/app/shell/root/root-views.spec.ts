import { Component, DestroyRef, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { FocusDashboardRouteState } from "@ui/app/app-root-focus.ts";
import { cancelStaleChunkRecovery } from "@ui/app/stale-chunk-reload.ts";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { LazyPart } from "../outlet/lazy-part";
import { DocumentMessage } from "./document-message.component";
import { FocusDocumentState } from "./focus-document-state.component";
import { DASHBOARD_LOADER, FocusDocumentService } from "./focus-document.service";
import { NoAccess } from "./no-access.component";
import { RootPart } from "./root-part.component";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

@Component({ selector: "test-shell", template: "The shell" })
class TestShell {}

const words = (element: Element | null) => element?.textContent?.replace(/\s+/gu, " ").trim();

afterEach(() => {
  cancelStaleChunkRecovery();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-openclaw-warm-frame");
  vi.unstubAllGlobals();
});

describe("RootPart", () => {
  function setup(load: () => Promise<Type<unknown>>, options: RootFixtureOptions = {}) {
    const root = setupRoot(options);
    const part = new LazyPart({ load, destroyRef: createPageInjector().get(DestroyRef) });
    const fixture = TestBed.createComponent(RootPart);
    fixture.componentRef.setInput("part", part);
    const element: HTMLElement = fixture.nativeElement;
    document.body.append(element);
    fixture.autoDetectChanges();
    return { ...root, element, fixture, part };
  }

  it("opens its part, and says that the gateway starts as long as it does", async () => {
    const page = Promise.withResolvers<Type<unknown>>();
    const { element, fixture, gateway } = setup(() => page.promise);
    const splash = () => element.querySelector("app-connecting-splash");
    expect(splash()?.getAttribute("aria-label")).toBe("Loading…");
    expect(splash()?.querySelector(".sidebar app-splash-sidebar aside")).not.toBeNull();
    gateway.publish({ phase: "starting" });
    await fixture.whenStable();
    expect(words(splash())).toBe("Gateway starting…");
    page.resolve(TestShell);
    await vi.waitFor(() => expect(words(element.querySelector("test-shell"))).toBe("The shell"));
    expect(splash()).toBeNull();
  });

  it("takes the picture of the last visit away when the part did not load, and tries again", async () => {
    document.documentElement.setAttribute("data-openclaw-warm-frame", "");
    const load = vi.fn(() => Promise.resolve<Type<unknown>>(TestShell));
    load.mockRejectedValueOnce(new Error("broken"));
    const { element } = setup(load);
    await vi.waitFor(() =>
      expect(element.querySelector("[role=main] [role=alert]")).not.toBeNull(),
    );
    expect(document.documentElement.hasAttribute("data-openclaw-warm-frame")).toBe(false);
    element.querySelector("button")!.click();
    await vi.waitFor(() => expect(element.querySelector("test-shell")).not.toBeNull());
    expect(element.querySelector("[role=alert]")).toBeNull();
  });

  it("adds no second main region inside one", async () => {
    const { element, fixture } = setup(() => Promise.reject(new Error("broken")));
    fixture.componentRef.setInput("nested", true);
    await vi.waitFor(() => expect(element.querySelector("[role=alert]")).not.toBeNull());
    expect(element.querySelector("main, [role=main]")).toBeNull();
  });

  it("offers a reload when the build is gone, and waits for the gateway with it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    const stale = new TypeError("Failed to fetch dynamically imported module: /a.js");
    const { element } = setup(() => Promise.reject(stale));
    const button = () => element.querySelector("button");
    await vi.waitFor(() => expect(button()?.textContent?.trim()).toBe("Reload"));
    expect(words(element)).toContain("This view could not load");
    button()!.click();
    await vi.waitFor(() => expect(button()?.getAttribute("aria-busy")).toBe("true"));
  });
});

it("gives a document without a shell one sentence and a way out", () => {
  document.documentElement.setAttribute("data-openclaw-warm-frame", "");
  const fixture = TestBed.createComponent(DocumentMessage);
  const element: HTMLElement = fixture.nativeElement;
  const action = vi.fn();
  fixture.componentInstance.action.subscribe(action);
  fixture.componentRef.setInput("message", "You have no access.");
  TestBed.tick();
  expect(element.querySelector('[role="alert"]')?.textContent).toBe("You have no access.");
  expect(element.querySelector("button")).toBeNull();
  expect(document.documentElement.hasAttribute("data-openclaw-warm-frame")).toBe(false);
  fixture.componentRef.setInput("actionLabel", "Gateway settings");
  TestBed.tick();
  element.querySelector("button")!.click();
  expect(action).toHaveBeenCalledOnce();
});

it("sends an account that may see nothing to the settings of the connection", () => {
  const { navigate } = setupRoot();
  const fixture = TestBed.createComponent(NoAccess);
  const element: HTMLElement = fixture.nativeElement;
  TestBed.tick();
  expect(words(element.querySelector('[role="alert"]'))).toBe(
    "Your account can’t view anything on this Gateway. Ask an admin for access.",
  );
  const button = element.querySelector("button")!;
  expect(words(button)).toBe("Gateway settings");
  button.click();
  expect(navigate).toHaveBeenCalledWith("connection");
});

describe("FocusDocumentState", () => {
  const dashboard = {
    status: "valid",
    basePath: "",
    target: { kind: "dashboard", route: { pathname: "/dashboard/main/1", search: "", hash: "" } },
  } as const;
  const terminal = { status: "valid", basePath: "", target: { kind: "terminal" } } as const;

  function render(options: RootFixtureOptions, route?: FocusDashboardRouteState) {
    const root = setupRoot(options);
    TestBed.overrideProvider(DASHBOARD_LOADER, {
      useValue: async () => async () => route ?? { kind: "loading" },
    });
    const focus = TestBed.inject(FocusDocumentService);
    const close = vi.spyOn(focus, "close").mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(FocusDocumentState);
    const element: HTMLElement = fixture.nativeElement;
    document.body.append(element);
    fixture.autoDetectChanges();
    return {
      ...root,
      close,
      element,
      fixture,
      async loaded() {
        await focus.loadDashboard();
        await fixture.whenStable();
      },
    };
  }

  it("covers a dashboard until its session is there and connected", async () => {
    const { element, fixture, gateway, loaded } = render(
      { focusLocation: dashboard, snapshot: { phase: "connecting", lastError: null } },
      {
        kind: "session",
        data: {
          kind: "session",
          sessionKey: "agent:main:main",
          agentId: "main",
          face: "dashboard",
        },
      } as FocusDashboardRouteState,
    );
    const splash = () => element.querySelector("app-connecting-splash");
    expect(splash()).not.toBeNull();
    await loaded();
    expect(splash()).not.toBeNull();
    gateway.publish({ phase: "connected" });
    await fixture.whenStable();
    expect(element.children).toHaveLength(0);
  });

  it.each([
    [{ kind: "not-found" }, "status", "This session could not be found."],
    [{ kind: "error", message: "The gateway refused." }, "alert", "The gateway refused."],
  ] as const)("says why there is no dashboard: %o", async (route, role, text) => {
    const { close, element, loaded } = render({ focusLocation: dashboard }, route);
    await loaded();
    const sentence = element.querySelector(`[role="${role}"]`)!;
    expect(sentence.textContent).toContain(text);
    expect(sentence.classList.contains("failed")).toBe(role === "alert");
    const button = element.querySelector("button")!;
    expect(button.textContent?.trim()).toBe("Close dashboard");
    button.click();
    expect(close).toHaveBeenCalledOnce();
  });

  it("lets the person choose between the sessions of a short address", async () => {
    const candidate = (idPrefix: string, displayName: string) => ({
      agentId: "main",
      idPrefix,
      displayName,
      href: `/focus/dashboard/main/${idPrefix}`,
    });
    const { element, loaded } = render({ focusLocation: dashboard }, {
      kind: "ambiguous",
      data: {
        kind: "ambiguous",
        shortId: "12",
        candidates: [candidate("123", "Weekly report"), candidate("124", "Research")],
        truncated: true,
        face: "dashboard",
      },
    } as FocusDashboardRouteState);
    await loaded();
    expect(element.querySelector("h2")?.textContent).toBe("Choose a session");
    expect(words(element)).toContain("More than one session matches 12.");
    expect(words(element)).toContain("Search results remain.");
    const links = [...element.querySelectorAll("a")];
    expect(links.map((link) => [words(link), link.getAttribute("href")])).toEqual([
      ["Weekly report", "/focus/dashboard/main/123"],
      ["Research", "/focus/dashboard/main/124"],
    ]);
    expect(words(element.querySelector("li small"))).toBe("main · 123");
  });

  it("focuses the choice that the person comes back from", async () => {
    vi.stubGlobal("navigation", {
      updateCurrentEntry: vi.fn(),
      currentEntry: { index: 1, key: "choices" },
      activation: {
        navigationType: "traverse",
        entry: { index: -1, key: "choices", getState: () => "main/12345678b" },
        from: { index: 2, url: `${location.origin}/ui/focus/dashboard/main/research-12345678b` },
      },
    });
    const candidate = (idPrefix: string, displayName: string) => ({
      agentId: "main",
      idPrefix,
      displayName,
      href: `/focus/dashboard/main/${idPrefix}`,
    });
    const { element, loaded } = render({ focusLocation: dashboard }, {
      kind: "ambiguous",
      data: {
        kind: "ambiguous",
        shortId: "12345678",
        candidates: [candidate("12345678a", "Weekly report"), candidate("12345678b", "Research")],
        truncated: false,
        face: "dashboard",
      },
    } as FocusDashboardRouteState);
    await loaded();
    expect(document.activeElement).toBe(element.querySelectorAll("a")[1]);
  });

  it("covers the terminal while it connects, and says when the gateway offers none", async () => {
    const { close, element, fixture, gateway } = render({
      focusLocation: terminal,
      snapshot: { phase: "connecting", lastError: null },
    });
    expect(element.querySelector("app-connecting-splash")).not.toBeNull();
    gateway.publish({ phase: "connected" });
    await fixture.whenStable();
    expect(element.querySelector("app-connecting-splash")).toBeNull();
    expect(element.querySelector("p")?.textContent).toMatch(/terminal/iu);
    expect(element.querySelector("button")?.textContent?.trim()).toBe("Back");
    element.querySelector("button")!.click();
    expect(close).toHaveBeenCalledOnce();
  });

  it("draws nothing in other documents", () => {
    expect(render({}).element.children).toHaveLength(0);
  });
});

describe("pages that ui/src builds without Angular", () => {
  afterEach(() => {
    document.body.className = "";
    window.history.replaceState(null, "", "/");
  });

  it("styles the report about an unsupported browser", async () => {
    const { showUnsupportedBrowser } = await import("@ui/app/unsupported-browser.ts");
    showUnsupportedBrowser();
    const page = document.querySelector("main")!;
    expect(page.querySelector("h1")?.textContent).toBeTruthy();
    expect(getComputedStyle(page).position).toBe("fixed");
    expect(document.activeElement).toBe(page);
  });

  it("styles the end of a sign-in, and keeps its code out of the address", async () => {
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    window.history.replaceState(null, "", "/callback?state=abc&code=example-code");
    const { finishOpenClawIdCallback } = await import("@ui/lib/openclaw-id/sign-in-callback.ts");
    finishOpenClawIdCallback();
    expect(document.querySelector('main[role="status"]')?.textContent).toContain("Signed in.");
    expect(getComputedStyle(document.body).display).toBe("grid");
    expect(window.location.search).toBe("");
    localStorage.clear();
    vi.restoreAllMocks();
  });
});

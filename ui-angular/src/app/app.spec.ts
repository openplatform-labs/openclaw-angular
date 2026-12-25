import { BrowserPlatformLocation, PlatformLocation } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { App } from "./app";
import { appConfig } from "./app.config";
import { APPLICATION_CONTEXT } from "./core/runtime/application-context.token";
import { installGatewaySocket, type SocketHandlers } from "./core/runtime/testing/gateway-socket";
import { installDialogDom } from "./shared/dialogs/testing/dialog-dom";
import { stubLayout } from "./shell/frame/testing/frame-fixture";

/** The first test loads the code of the shell, and the first one with a chat that of the chat. */
const loaded = { timeout: 15_000 };
const SESSION_KEY = "agent:main:dashboard:12345678-90ab-cdef-1234-567890abcdef";
const handlers: SocketHandlers = {
  "agents.list": () => ({
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [{ id: "main" }],
  }),
  "sessions.resolve": () => ({
    ok: true,
    key: SESSION_KEY,
    agentId: "main",
    displayName: "Research",
  }),
  "sessions.messages.subscribe": () => ({ subscribed: true }),
  "chat.startup": () => ({ sessionId: "session", messages: [] }),
  "chat.history": () => ({ sessionId: "session", messages: [] }),
};

/** The application as main.ts starts it, on a scripted gateway. */
async function openApp(
  url: string,
  options: { handlers?: SocketHandlers; scopes?: string[] } = {},
) {
  const home = window.location.href;
  window.history.replaceState(null, "", url);
  const dom = installDialogDom();
  installGatewaySocket(options.handlers ?? handlers, {
    role: "operator",
    scopes: options.scopes ?? ["operator.admin"],
  });
  stubLayout();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      // TestBed replaces the address bar with a mock, which ui/src does not read.
      { provide: PlatformLocation, useClass: BrowserPlatformLocation },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  onTestFinished(() => {
    dom.restore();
    window.history.replaceState(null, "", home);
    document.head.querySelectorAll("link").forEach((link) => link.remove());
  });
  fixture.autoDetectChanges();
  const context = TestBed.inject(APPLICATION_CONTEXT);
  await vi.waitFor(() => expect(context.gateway.snapshot.phase).toBe("connected"));
  return {
    page,
    context,
    dom,
    main: () => page.querySelector("main"),
    /** The session that the chat page shows. */
    session: () =>
      page.querySelector<HTMLElement & { sessionKey?: string }>("main openclaw-chat-pane")
        ?.sessionKey,
  };
}

it("opens the page of the address in the main region of the shell", async () => {
  const { page, main, context, dom } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull(), loaded);
  expect(
    page.querySelector(
      "openclaw-app-shell > openclaw-link-reader-hovercard-provider > openclaw-session-progress-hovercard-provider > .shell > main",
    ),
  ).toBe(main());
  expect(main()?.id).toBe("control-ui-main");
  expect(main()?.contains(page.querySelector("app-cron-page"))).toBe(true);
  expect(context.routeOutlet).toBe(page.querySelector("openclaw-router-outlet"));

  void window.openclawControlUi;
  await vi.waitFor(async () => {
    // The sidebar is final once its rows were measured.
    await dom.completeFrames();
    expect(window.openclawControlUi?.snapshot()).toMatchObject({
      booted: true,
      gatewayPhase: "connected",
      routeReady: true,
    });
  }, loaded);
  await context.navigateAndWait("sessions");
  await vi.waitFor(() => expect(page.querySelector("app-sessions-page")).not.toBeNull());
  expect(page.querySelector("app-cron-page")).toBeNull();
}, 20_000);

it("resolves the link of a session, and does not hold background reads back for it", async () => {
  const { session, context } = await openApp("/chat/main/research-12345678");
  await vi.waitFor(() => expect(session()).toBe(SESSION_KEY), loaded);
  const read = vi.fn(async () => undefined);
  await context.connectionBootstrap.run("read", read, { background: true });
  expect(read).toHaveBeenCalledOnce();
}, 20_000);

it("says that the session of a link does not exist", async () => {
  const { main } = await openApp("/chat/main/research-12345678", {
    handlers: { ...handlers, "sessions.resolve": () => ({ ok: false }) },
  });
  await vi.waitFor(() => expect(main()?.textContent).toContain("Session not found"), loaded);
});

it("opens the session of the reader when an address leads to Chat without one", async () => {
  const { session } = await openApp("/settings");
  await vi.waitFor(() => expect(session()).toBe("agent:main:main"), loaded);
  expect(window.location.pathname).toBe("/chat/main");
});

it("opens an approval without the shell", async () => {
  const { page, main } = await openApp("/approve/abc");
  await vi.waitFor(() =>
    expect(main()?.querySelector("app-approval-page")).toBeInstanceOf(HTMLElement),
  );
  expect(page.querySelector("openclaw-app-shell")).toBeNull();
});

it("shows an account without access why it sees nothing", async () => {
  const { page, main } = await openApp("/cron", { scopes: [] });
  await vi.waitFor(() => expect(page.querySelector("openclaw-app-shell")).toBeNull());
  expect(main()?.textContent?.trim()).toBeTruthy();
});

it("asks for a connection when there is none", async () => {
  const { page, main, context } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  context.gateway.stop();
  await vi.waitFor(() => expect(page.querySelector("openclaw-app-shell")).toBeNull());
  await vi.waitFor(() =>
    expect(main()?.querySelector("openclaw-login-gate .login-gate__card")).toBeInstanceOf(
      HTMLElement,
    ),
  );
  expect(main()?.querySelector<HTMLInputElement>("#login-gate-url")?.value).toMatch(/^wss?:/);
});

it("says that an address is unknown, and leads to Chat", async () => {
  const { page, main, session } = await openApp("/no/such/page");
  await vi.waitFor(() =>
    expect(main()?.querySelector("app-route-not-found [role=alert]")?.textContent).toContain(
      "not found",
    ),
  );
  const link = main()?.querySelector<HTMLAnchorElement>("a[data-app-route]");
  expect(link?.getAttribute("href")).toBe("/chat");
  link?.click();
  await vi.waitFor(() => expect(session()).toBe("agent:main:main"), loaded);
  expect(page.querySelector("app-route-not-found")).toBeNull();
});

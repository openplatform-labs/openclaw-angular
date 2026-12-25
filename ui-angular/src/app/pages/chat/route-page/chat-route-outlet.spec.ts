import { Component, computed, ElementRef, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import type { ApplicationContextOwner } from "../../../core/runtime/application-context";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../../shell/outlet/route-page";
import { setupRouteOutlet } from "../../../shell/outlet/testing/route-outlet-fixture";
import { ChatSnapshotCache } from "../platform";
import { createChatPageState } from "./chat-page-state";
import { createChatRouteResolver } from "./chat-route-resolver";
import { createRouteContext, locationOf } from "./testing/route-fixture";

const sessionKey = "agent:main:dashboard:12345678-90ab-cdef-1234-567890abcdef";
let owner: ApplicationContextOwner;

/** The page component as it will be built: resolver and page state, without a template. */
@Component({
  selector: "test-chat-page",
  template: "",
  providers: [
    ChatSnapshotCache,
    { provide: APPLICATION_CONTEXT_OWNER, useFactory: () => owner },
    { provide: APPLICATION_CONTEXT, useFactory: () => owner.context },
  ],
})
class ChatPageProbe {
  static readonly created: ChatPageProbe[] = [];
  readonly page = inject(ROUTE_PAGE);
  readonly resolver = createChatRouteResolver();
  readonly session = computed(() => {
    const data = this.resolver.data();
    return data?.kind === "session" ? data : undefined;
  });
  readonly state = createChatPageState(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    {
      data: this.session,
      presented: this.page.presented,
      navDrawerOpen: signal(false),
      gatewayStatus: signal(null),
    },
    inject(APPLICATION_CONTEXT),
  );
  readonly shownKeys = computed(() =>
    this.state
      .snapshot()
      .columns.flatMap(({ cells }) => cells.map(({ options }) => options.pane.sessionKey)),
  );

  constructor() {
    ChatPageProbe.created.push(this);
  }
}

function setup() {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  const home = window.location.href;
  onTestFinished(() => {
    ChatPageProbe.created.length = 0;
    document.body.replaceChildren();
    window.history.replaceState(null, "", home);
    vi.unstubAllGlobals();
    localStorage.clear();
  });
  const outlet = setupRouteOutlet();
  outlet.pages.set("chat", async () => ChatPageProbe);
  const { context: base, request } = createRouteContext(undefined, [], { agentId: "main" });
  Object.assign(outlet.gateway.gateway, {
    connection: { gatewayUrl: "ws://outlet.test" },
    setSessionKey: vi.fn(),
    subscribeEvents: () => () => undefined,
  });
  outlet.gateway.publish({
    client: gatewayClient(async (method, parameters) => await request(method, parameters)),
    selfUser: { id: "reader" },
    sessionKey: "agent:main:main",
  });
  const replace = vi.fn<ApplicationContext["replace"]>((routeId, options) => {
    void outlet.router.open(routeId, options, "replace");
  });
  const report = { resolved: vi.fn(), failed: vi.fn(), close: vi.fn() };
  const context = {
    ...base,
    basePath: "/ui",
    gateway: outlet.gateway.gateway,
    router: outlet.router,
    replace,
    agentSelection: { state: { selectedId: "main" }, set: vi.fn() },
    placementStartup: { get: () => null, subscribe: () => () => undefined },
  } as unknown as ApplicationContext;
  // SAFETY: the page uses nothing else of the owner.
  owner = {
    context,
    foregroundChat: { openPage: () => report },
  } as unknown as ApplicationContextOwner;

  return {
    ...outlet,
    request,
    replace,
    report,
    probe() {
      const [probe, ...others] = ChatPageProbe.created.slice(-1);
      expect(others).toHaveLength(0);
      if (!probe) {
        throw new Error("The chat page was not created.");
      }
      return probe;
    },
    /** The pages check window.location, which the router of the fixture does not change. */
    async openChat(path: string) {
      window.history.replaceState(null, "", path);
      await outlet.router.open("chat", locationOf(path));
      await outlet.settle();
    },
    async shows(...keys: string[]) {
      await vi.waitFor(() => {
        TestBed.tick();
        expect(ChatPageProbe.created.at(-1)?.shownKeys()).toEqual(keys);
        expect(ChatPageProbe.created.at(-1)?.resolver.loading()).toBe(false);
      });
      await outlet.settle();
    },
  };
}

it("goes from a short to the canonical address in the same page", async () => {
  const f = setup();
  f.request.mockResolvedValue({
    ok: true,
    key: sessionKey,
    agentId: "main",
    displayName: "Deploy Monitor",
  });
  await f.openChat("/ui/chat/main/research-12345678#message");
  await f.shows(sessionKey);
  const element = f.onScreen();
  await vi.waitFor(() =>
    expect(f.probe().page.location().pathname).toBe("/ui/chat/main/deploy-monitor-12345678"),
  );
  await f.shows(sessionKey);

  expect(f.replace).toHaveBeenCalledOnce();
  expect(ChatPageProbe.created).toHaveLength(1);
  expect(f.onScreen()).toBe(element);
  expect(f.probe().page.location().hash).toBe("#message");
  expect(f.report.resolved).toHaveBeenLastCalledWith(
    f.probe().page.location(),
    expect.objectContaining({ kind: "session", sessionKey }),
  );
  expect(f.request).toHaveBeenCalledOnce();
});

it("keeps the page of a session when it is left, and shows the next session in it", async () => {
  const f = setup();
  await f.openChat("/ui/chat/main");
  await f.shows("agent:main:main");
  const element = f.onScreen();

  await f.open("sessions");
  expect(f.onScreen()).not.toBe(element);
  expect(element?.isConnected).toBe(true);
  expect(f.report.close).not.toHaveBeenCalled();

  await f.openChat("/ui/chat/research");
  await f.shows("agent:research:main");
  expect(f.onScreen()).toBe(element);
  expect(ChatPageProbe.created).toHaveLength(1);
});

it("ends the page when it is left without a session", async () => {
  const f = setup();
  f.request.mockResolvedValue({ ok: false });
  await f.openChat("/ui/chat/main/research-12345678#message");
  await vi.waitFor(() => {
    TestBed.tick();
    expect(f.probe().resolver.data()?.kind).toBe("missing-session");
  });
  await f.settle();
  const element = f.onScreen();
  expect(element?.localName).toBe("test-chat-page");
  await f.open("sessions");
  expect(element?.isConnected).toBe(false);
  expect(f.report.close).toHaveBeenCalledOnce();
});

it("builds the page anew for another account of the Gateway", async () => {
  const f = setup();
  await f.openChat("/ui/chat/main");
  await f.shows("agent:main:main");
  f.gateway.publish({ selfUser: { id: "someone-else" } });
  await vi.waitFor(() => expect(ChatPageProbe.created).toHaveLength(2));
  await f.shows("agent:main:main");
  expect(f.report.close).toHaveBeenCalledOnce();
});

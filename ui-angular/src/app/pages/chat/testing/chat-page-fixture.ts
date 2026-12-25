import { signal, untracked } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { CHAT_PANE_TAG } from "../../../chat/contracts/chat-pane";
import { CodeEditor } from "../../../chat/side-panel/files/code-editor";
import type { CreateFileEditor } from "../../../chat/side-panel/viewers";
import { scriptedEditors } from "../../../chat/side-panel/viewers/testing/scripted-editor";
import { simulateTranscriptLayout } from "../../../chat/transcript/engine/testing/transcript-layout";
import { startForegroundChat } from "../../../core/bootstrap/foreground-chat";
import { GatewayService } from "../../../core/gateway/gateway.service";
import type { ApplicationContextOwner } from "../../../core/runtime/application-context";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE, type RoutePage, type RoutePageSource } from "../../../shell/outlet/route-page";
import { ChatPage } from "../chat.page";
import type { ChatPane } from "../pane";
import { ChatPaneComponent } from "../pane-view/chat-pane.component";
import { createChatPaneApplication } from "../pane/testing/pane-core-fixture";

/** Test support only. The chat page, from the address to the files panel, on a scripted gateway. */

type RouterState = ReturnType<ApplicationContext["router"]["getState"]>;
type Navigate = ApplicationContext["navigate"];
type Application = Parameters<typeof createChatPaneApplication>[0];

const locationOf = (path: string): RouteLocation => {
  const { pathname, search, hash } = new URL(path, window.location.origin);
  return { pathname, search, hash };
};

/** The router and the outlet, for the routes of the chat page only. */
function createChatRouter(start: string) {
  window.history.replaceState(null, "", start);
  const listeners = new Set<(state: RouterState) => void>();
  const matchOf = (routeId: string, location: RouteLocation) => ({
    id: routeId,
    routeId,
    location,
    deps: "",
    status: "success",
    isFetching: false,
    updatedAt: 0,
    fetchCount: 1,
    abortController: new AbortController(),
    cause: "navigation",
    preload: false,
    invalid: false,
  });
  const page = {
    routeId: signal<string>("chat"),
    location: signal(locationOf(start)),
    presented: signal(true),
    connect: (source) => void (connected = source),
  } satisfies RoutePage;
  let connected: RoutePageSource | undefined;
  const stateOf = (location: RouteLocation) =>
    // SAFETY: the page reads only these members of a match.
    ({
      location,
      resolvedLocation: location,
      status: "success",
      matches: [matchOf(page.routeId(), location)],
      pendingMatches: [],
      cachedMatches: [],
    }) as unknown as RouterState;
  let state = stateOf(page.location());
  const go = (routeId: string, location: RouteLocation, replace: boolean) => {
    const href = `${location.pathname}${location.search}${location.hash}`;
    window.history[replace ? "replaceState" : "pushState"](null, "", href);
    page.routeId.set(routeId);
    page.location.set(location);
    state = stateOf(location);
    for (const listener of [...listeners]) {
      listener(state);
    }
  };
  const to =
    (replace: boolean): Navigate =>
    (routeId, options) =>
      untracked(() =>
        go(
          routeId,
          {
            pathname: options?.pathname ?? `/${routeId}`,
            search: options?.search ?? "",
            hash: options?.hash ?? "",
          },
          replace,
        ),
      );
  return {
    page,
    listeners,
    status: () => connected?.status(),
    router: {
      getState: () => state,
      subscribe(listener: (state: RouterState) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    navigate: vi.fn(to(false)),
    replace: vi.fn(to(true)),
    /** What a click on a link to a session does. */
    open: (path: string) => go("chat", locationOf(path), false),
  };
}

/** Opens the chat page at an address. */
export async function openChatPage(path: string, init: Application = {}) {
  const application = createChatPaneApplication(init);
  const { context } = application;
  const route = createChatRouter(path);
  Object.assign(context, {
    router: route.router,
    navigate: route.navigate,
    replace: route.replace,
    lifecycleAbortSignal: new AbortController().signal,
  });
  // The page says which session the application is in.
  Object.assign(context.agentSelection, {
    set: (selectedId: string) => application.selection.publish({ selectedId }),
  });
  Object.assign(context.gateway, {
    setSessionKey: (sessionKey: string) => application.publish({ sessionKey }),
  });
  const foregroundChat = startForegroundChat(context, { opensSession: true });
  const editors = scriptedEditors();
  const createEditor: CreateFileEditor = async (options) => (await editors.provide())(options);
  // SAFETY: the page uses nothing else of the owner.
  const owner = { context, foregroundChat } as unknown as ApplicationContextOwner;
  prepareJsdomForCarbon();
  TestBed.configureTestingModule({
    providers: [
      { provide: ROUTE_PAGE, useValue: route.page },
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_CONTEXT_OWNER, useValue: owner },
      { provide: CodeEditor, useValue: { create: createEditor } },
    ],
  });
  const layout = simulateTranscriptLayout();
  const listeners = () => ({ ...application.listeners(), router: route.listeners.size });
  // It listens for as long as the application lives.
  TestBed.inject(GatewayService);
  const before = listeners();
  const fixture = TestBed.createComponent(ChatPage);
  fixture.componentRef.setInput("routeId", "chat");
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  const close = () => {
    fixture.destroy();
    page.remove();
  };
  onTestFinished(() => {
    close();
    foregroundChat.dispose();
    layout.restore();
    window.history.replaceState(null, "", "/");
  });

  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      await layout.settle();
      await vi.dynamicImportSettled();
    }
  };
  /** For what a lazy part of the page shows: loading it takes longer on a busy computer. */
  const until = (check: () => void) =>
    vi.waitFor(
      async () => {
        await settle();
        check();
      },
      { timeout: 10_000 },
    );
  const visiblePane = () => {
    const pane = page.querySelector<HTMLElement>(`${CHAT_PANE_TAG}.chat-pane-cache__pane--visible`);
    if (!pane) {
      throw new Error("The page shows no pane.");
    }
    return pane;
  };
  await settle();
  return {
    ...application,
    route,
    foregroundChat,
    editors: editors.mounted,
    page,
    listeners,
    before,
    settle,
    until,
    close,
    panes: () => [...page.querySelectorAll<HTMLElement>(CHAT_PANE_TAG)],
    visiblePane,
    /** The logic behind the pane on screen. */
    pane(): ChatPane {
      const component = fixture.debugElement
        .queryAll(({ nativeElement }) => nativeElement === visiblePane())
        .map(({ componentInstance }) => componentInstance as ChatPaneComponent)[0];
      const pane = component?.pane();
      if (!pane) {
        throw new Error("The pane on screen is not ready.");
      }
      return pane;
    },
    texts: () =>
      [...visiblePane().querySelectorAll(".chat-bubble .chat-text")].map((text) =>
        text.textContent?.trim(),
      ),
    panel: (slot: string) =>
      visiblePane().querySelector<HTMLElement>(`[data-panel-slot="${slot}"]:not([hidden])`),
  };
}

export type OpenedChatPage = Awaited<ReturnType<typeof openChatPage>>;

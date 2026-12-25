import { provideLocationMocks } from "@angular/common/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, UrlSerializer } from "@angular/router";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import { onTestFinished, vi } from "vitest";
import { mockDocumentVisibility } from "../../../../core/adapters/testing/gateway-fixture";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import { RawUrlSerializer } from "../../../../core/routing/raw-url-serializer";
import { provideApplicationContext } from "../../../../core/runtime/application-context.providers";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import {
  installGatewaySocket,
  type SocketHandlers,
} from "../../../../core/runtime/testing/gateway-socket";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import type { SidebarInputs } from "../../session-data/sidebar-properties";
import { page } from "../../session-data/testing/sidebar-fixture";
import { AppSidebar } from "../app-sidebar";
import { SIDEBAR_INPUTS } from "../sidebar-context";

/** Test support only. The whole sidebar over the real application context and a scripted gateway. */

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({ template: "" })
class PageStub {}

export const TWO_AGENTS = {
  defaultId: "main",
  mainKey: "main",
  scope: "per-sender",
  agents: [{ id: "main", name: "Molty" }, { id: "research" }],
};

export type FrameOptions = {
  handlers?: SocketHandlers;
  rows?: () => readonly GatewaySessionRow[];
  inputs?: SidebarInputs;
  url?: string;
  auth?: Parameters<typeof installGatewaySocket>[1];
  /** Matches these media queries, for example a phone. */
  media?: (query: string) => boolean;
};

export async function mountSidebar(options: FrameOptions = {}) {
  const { rows = () => [], url = "/chat", media } = options;
  const home = window.location.href;
  window.history.replaceState(null, "", url);
  mockDocumentVisibility();
  sizeSessionList();
  const socket = installGatewaySocket(
    {
      "sessions.list": () => page(rows()),
      "sessions.subscribe": () => ({ subscribed: true }),
      "sessions.messages.subscribe": () => ({ subscribed: true }),
      "sessions.messages.unsubscribe": () => ({ subscribed: false }),
      "agents.list": () => ({ ...TWO_AGENTS, agents: [{ id: "main", name: "Main" }] }),
      ...options.handlers,
    },
    options.auth,
  );
  if (media) {
    setMedia(media);
  }
  const inputs = signal<SidebarInputs>({});
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        (["chat", "cron", "systems", "usage", "activity", "workboard"] as const).map((routeId) => ({
          matcher: (segments) =>
            routeIdFromPath(`/${segments.map(({ path }) => path).join("/")}`) === routeId
              ? { consumed: segments }
              : null,
          loadComponent: () => PageStub,
          data: { routeId },
        })),
      ),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      provideUiDialogs(),
      provideApplicationContext(),
      { provide: SIDEBAR_INPUTS, useValue: inputs },
    ],
  });
  const context = TestBed.inject(APPLICATION_CONTEXT);
  await TestBed.inject(APPLICATION_RUNTIME).start();
  await vi.waitFor(() => {
    if (context.gateway.snapshot.phase !== "connected") {
      throw new Error("The gateway has not connected.");
    }
  });
  await context.agents.ensureList();
  // No chat page is open that background reads would wait for.
  context.connectionBootstrap.setForegroundRoute(null);
  const onNavigate = vi.fn();
  inputs.set({
    connected: true,
    activeRouteId: "chat",
    sessionKey: "agent:main:main",
    sidebarEntries: [],
    onUpdateSidebarEntries: (sidebarEntries) => update({ sidebarEntries }),
    onNavigate,
    ...options.inputs,
  });
  const fixture = TestBed.createComponent(AppSidebar);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    window.history.replaceState(null, "", home);
  });
  fixture.autoDetectChanges();

  const settle = async () => {
    for (let turn = 0; turn < 3; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      TestBed.tick();
    }
  };
  const update = async (next: SidebarInputs) => {
    inputs.update((current) => ({ ...current, ...next }));
    await settle();
  };
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
    ...element.querySelectorAll<T>(selector),
  ];
  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const [found] = all<T>(selector);
    if (!found) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return found;
  };
  await settle();
  return {
    context,
    socket,
    fixture,
    element,
    sidebar: fixture.componentInstance,
    host: fixture.componentInstance.host,
    inputs,
    onNavigate,
    settle,
    update,
    all,
    get,
    async click(target: string | HTMLElement) {
      (typeof target === "string" ? get(target) : target).click();
      await settle();
    },
    until: (check: () => void) =>
      vi.waitFor(() => {
        TestBed.tick();
        check();
      }),
  };
}

/** jsdom has no layout, and the list of sessions renders only the rows that fit. */
function sizeSessionList(): void {
  const height = (element: Element) => (element.matches(".sidebar-shell__body") ? 4_000 : 0);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return height(this);
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return height(this);
  });
}

export type MountedSidebar = Awaited<ReturnType<typeof mountSidebar>>;

export function setMedia(matches: (query: string) => boolean): void {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: matches(media) }),
  );
}

/** The pins on the rail, in their order, and the button of the other pages as "more". */
export const railOrder = ({ all }: MountedSidebar) =>
  all(".sidebar-rail__pin, .sidebar-rail [data-rail-more]").map(
    ({ dataset }) => dataset["sidebarEntry"] ?? "more",
  );

export const railPin = ({ get }: MountedSidebar, entry: string) =>
  get(`.sidebar-rail [data-sidebar-entry="${entry}"]`);

export const railLink = (mounted: MountedSidebar, entry: string) => {
  const link = railPin(mounted, entry).querySelector("a");
  if (!link) {
    throw new Error(`The pin ${entry} has no link.`);
  }
  return link;
};

/** What a drag carries. jsdom has no DataTransfer. */
export function dataTransfer() {
  const data = new Map<string, string>();
  return {
    dropEffect: "none",
    effectAllowed: "all",
    get types() {
      return [...data.keys()];
    },
    getData: (type: string) => data.get(type) ?? "",
    setData: (type: string, value: string) => void data.set(type, value),
    setDragImage: () => undefined,
  };
}

export function drag(
  target: Element,
  type: string,
  transfer: ReturnType<typeof dataTransfer>,
  clientY = 0,
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    dataTransfer: { value: transfer },
    clientY: { value: clientY },
  });
  target.dispatchEvent(event);
  return event;
}

import {
  Component,
  ElementRef,
  inject,
  InjectionToken,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideLocationMocks } from "@angular/common/testing";
import { provideRouter, UrlSerializer } from "@angular/router";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import { RawUrlSerializer } from "../../../../core/routing/raw-url-serializer";
import { provideApplicationContext } from "../../../../core/runtime/application-context.providers";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import {
  installGatewaySocket,
  type SocketHandlers,
} from "../../../../core/runtime/testing/gateway-socket";
import type { SidebarOwnerOptions } from "../sidebar-owner";
import type { SidebarInputs } from "../sidebar-properties";
import { createSidebarSessions, type SidebarSessions } from "../sidebar-sessions";

/** Test support only. The sidebar over the real application context and a scripted gateway. */

const HOME = window.location.href;

@Component({ template: "" })
class PageStub {}

const INPUTS = signal<SidebarInputs>({});

const OPTIONS = new InjectionToken<SidebarOwnerOptions>("Options of the tested sidebar");

@Component({ selector: "test-sidebar", template: "" })
class SidebarHost {
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly sidebar = createSidebarSessions({
    ...inject(OPTIONS),
    host: this.element,
    inputs: INPUTS,
  });
}

export type ListParams = Record<string, unknown>;

export function row(key: string, extra: Partial<GatewaySessionRow> = {}): GatewaySessionRow {
  return {
    key: `agent:main:${key}`,
    sessionId: `${key}-id`,
    kind: "direct",
    label: key,
    updatedAt: Date.now(),
    ...extra,
  };
}

export function page(sessions: readonly GatewaySessionRow[], extra: object = {}) {
  return {
    ts: Date.now(),
    path: "(multiple)",
    count: sessions.length,
    totalCount: sessions.length,
    defaults: { modelProvider: null, model: null, contextTokens: null },
    sessions,
    ...extra,
  };
}

export type SidebarHarness = {
  context: ApplicationContext;
  socket: ReturnType<typeof installGatewaySocket>;
  sidebar: SidebarSessions;
  element: HTMLElement;
  inputs: WritableSignal<SidebarInputs>;
  /** Sends a gateway event and lets the frame that follows render. */
  emit(event: string, payload: unknown): Promise<void>;
  settle(): Promise<void>;
  /** Labels of the rows on screen, by section id. */
  sections(): Record<string, string[]>;
  destroy(): void;
};

export async function startSidebar(options: {
  handlers?: SocketHandlers;
  /** Read for each request, so a test can change what the Gateway has. */
  rows?: () => readonly GatewaySessionRow[];
  inputs?: SidebarInputs;
  owner?: SidebarOwnerOptions;
  url?: string;
  auth?: Parameters<typeof installGatewaySocket>[1];
  before?: () => void;
}): Promise<SidebarHarness> {
  const { rows = () => [], url = "/chat" } = options;
  window.history.replaceState(null, "", url);
  const socket = installGatewaySocket(
    {
      "sessions.list": () => page(rows()),
      "sessions.subscribe": () => ({ subscribed: true }),
      "sessions.messages.subscribe": () => ({ subscribed: true }),
      "sessions.messages.unsubscribe": () => ({ subscribed: false }),
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main", name: "Main" }],
      }),
      ...options.handlers,
    },
    options.auth,
  );
  options.before?.();
  TestBed.configureTestingModule({
    imports: [SidebarHost],
    providers: [
      provideRouter(
        (["chat", "cron", "systems"] as const).map((routeId) => ({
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
      { provide: OPTIONS, useValue: options.owner ?? {} },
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
  const activeRouteId: RouteId = "chat";
  INPUTS.set({
    connected: true,
    activeRouteId,
    sessionKey: "agent:main:main",
    ...options.inputs,
  });
  const fixture: ComponentFixture<SidebarHost> = TestBed.createComponent(SidebarHost);
  fixture.autoDetectChanges();
  document.body.append(fixture.nativeElement);
  const { sidebar, element } = fixture.componentInstance;
  onTestFinished(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    window.history.replaceState(null, "", HOME);
  });
  const settle = async () => {
    for (let turn = 0; turn < 3; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      TestBed.tick();
    }
  };
  await settle();
  return {
    context,
    socket,
    sidebar,
    element,
    inputs: INPUTS,
    async emit(event, payload) {
      socket.current().emit(event, payload);
      await settle();
    },
    settle,
    sections: () =>
      Object.fromEntries(
        sidebar
          .list()
          .sections.map((section) => [section.id, section.rows.map((session) => session.label)]),
      ),
    destroy: () => fixture.destroy(),
  };
}

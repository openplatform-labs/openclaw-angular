import { Component, ElementRef, inject, InjectionToken, signal, type Signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createRouter } from "@openclaw/uirouter";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  createGatewayBrowserClientFixture,
  createSessionContext,
} from "@ui/pages/chat/chat-application-context.test-support.ts";
import { createNewSessionRouteData } from "@ui/pages/new-session/location.test-support.ts";
import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { installResizeObserverStub } from "@ui/test-helpers/resize-observer.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { createNewSessionComposer } from "../../composer/new-session-composer";
import { TestInputDirective } from "../../composer/testing/composer-harness";
import { createNewSessionDraftPage } from "../draft-page";
import { createNewSessionDraftPageView } from "../draft-page-view";

export const NEW_SESSION_METHODS = [
  "agents.list",
  "agent.identity.get",
  "models.list",
  "sessions.list",
  "sessions.describe",
  "sessions.subscribe",
  "sessions.create",
  "sessions.groups.list",
  "sessions.groups.defaults",
];

type Data = NewSessionRouteData | undefined;
const TEST_DATA = new InjectionToken<Signal<Data>>("TestData");
const TEST_PRELOAD = new InjectionToken<() => void>("TestPreload");

/** Test support only: the page as O37 connects it, with a plain text area. */
@Component({
  selector: "app-test-draft-page",
  imports: [TestInputDirective],
  template: `
    @if (page.connected()) {
      <button type="button" class="chat-composer-model-control">Model</button>
      <button type="button" class="other">Other</button>
      @for (key of [composer.inputKey()]; track key) {
        <textarea
          [appTestInput]="composer"
          [disabled]="composer.input().disabled"
          [readOnly]="composer.input().readOnly"
        ></textarea>
      }
    }
  `,
})
export class TestDraftPageComponent {
  readonly page = createNewSessionDraftPage({
    data: inject(TEST_DATA),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    preloadSubmission: inject(TEST_PRELOAD),
  });
  readonly view = createNewSessionDraftPageView(
    this.page,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
  );
  readonly composer = createNewSessionComposer({
    options: this.view.composerOptions,
    textarea: () => this.page.owner().submission.composerTextarea,
  });
}

export type DraftPageContextOptions = {
  readonly methods?: readonly string[];
  readonly scopes?: string[];
  readonly agents?: readonly object[];
  readonly request?: (method: string, params?: unknown) => unknown;
};

export async function createDraftPageContext(options: DraftPageContextOptions = {}) {
  const request = vi.fn((method: string, params?: unknown): unknown => {
    const answer = options.request?.(method, params);
    if (answer !== undefined) {
      return answer;
    }
    switch (method) {
      case "agents.list":
        return {
          defaultId: "main",
          mainKey: "main",
          scope: "per-sender",
          sessionPlacement: {},
          agents: options.agents ?? [
            { id: "main", name: "Assistant" },
            { id: "research", name: "Research" },
          ],
        };
      case "agent.identity.get":
        return { agentId: "main", name: "Assistant" };
      case "models.list":
        return { models: [{ id: "fixture", provider: "openai", name: "Fixture" }] };
      case "sessions.list":
        return { sessions: [], count: 0, defaults: { modelProvider: "openai", model: "fixture" } };
      case "sessions.groups.list":
        return { groups: [] };
      default:
        return {};
    }
  });
  const context = createSessionContext(createGatewayBrowserClientFixture({ request }));
  const lifetime = new AbortController();
  onTestFinished(() => lifetime.abort());
  Object.assign(context, {
    lifecycleAbortSignal: lifetime.signal,
    navigate: vi.fn(),
    navigateAndWait: vi.fn(async () => undefined),
    preload: vi.fn(async () => undefined),
    router: createRouter<RouteId, ApplicationContext>({
      routes: [{ id: "new-session", path: "/new", component: () => ({}) }],
    }),
  });
  context.publishGatewaySnapshot({
    ...context.gateway.snapshot,
    hello: gatewayHelloForMethods([...(options.methods ?? NEW_SESSION_METHODS)], options.scopes),
  });
  await context.agents.ensureList();
  return { context, request };
}

export type DraftPageContext = Awaited<ReturnType<typeof createDraftPageContext>>["context"];

export function mountDraftPage(
  context: ApplicationContext,
  initial: Data = createNewSessionRouteData(),
) {
  installResizeObserverStub();
  vi.stubGlobal("matchMedia", (media: string) => createMediaQueryList(media, false));
  onTestFinished(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });
  const data = signal<Data>(initial);
  const preload = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: TEST_DATA, useValue: data },
      { provide: TEST_PRELOAD, useValue: preload },
    ],
  });
  return { data, preload, ...openDraftPage() };
}

/** Another component for the same address, as after leaving the page and coming back. */
export function openDraftPage() {
  const fixture = TestBed.createComponent(TestDraftPageComponent);
  const element: HTMLElement = fixture.nativeElement;
  const settle = async () => {
    TestBed.tick();
    // The owner synchronizes in a microtask, and what that publishes needs another render.
    for (let round = 0; round < 4; round += 1) {
      await Promise.resolve();
    }
    TestBed.tick();
    await Promise.resolve();
  };
  const textarea = () => {
    const field = element.querySelector("textarea");
    if (!field) {
      throw new Error("Expected composer textarea");
    }
    return field;
  };
  return {
    ...fixture.componentInstance,
    element,
    settle,
    textarea,
    owner: () => fixture.componentInstance.page.owner(),
    destroy: () => fixture.destroy(),
    type: async (value: string) => {
      const field = textarea();
      field.value = value;
      field.setSelectionRange(value.length, value.length);
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      await settle();
    },
  };
}

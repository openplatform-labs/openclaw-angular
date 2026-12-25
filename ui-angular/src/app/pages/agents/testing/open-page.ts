import { Component, computed, Injectable, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { viewQueries } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { AgentsPage } from "../agents.page";
import type { AgentsPageView } from "../state/agents-page-state";
import { AgentsPageService } from "../state/agents-page.service";
import { createPageFixture, settle, type Handlers } from "../state/testing/page-fixture";

export { eventually, settle } from "../state/testing/page-fixture";

const METHODS = [
  "agents.update",
  "agents.delete",
  "agents.files.list",
  "agents.files.get",
  "agents.files.set",
  "agents.avatar.generate",
  "agent.identity.get",
  "channels.status",
  "config.openFile",
  "cron.list",
  "cron.status",
  "cron.run",
  "doctor.memory.status",
  "models.list",
  "openclaw.chat",
  "skills.status",
  "tools.catalog",
  "tools.effective",
  "wiki.overview",
  "wiki.importInsights",
  "wiki.get",
];

export const HANDLERS: Handlers = {
  "agents.files.list": (params) => ({
    agentId: Object(params).agentId,
    workspace: "/work",
    files: [],
  }),
  "models.list": () => ({ models: [] }),
  "templates.scripts.list": () => ({ paths: [] }),
  "wiki.overview": () => ({ clusters: [] }),
  "wiki.importInsights": () => ({ clusters: [] }),
};

@Component({ template: "" })
class EmptyPage {}

export type Adjust = (page: AgentsPageView) => AgentsPageView;

/** The menus and Carbon's elements need this before the first test. */
export function prepareDom(): void {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
}

/** Every media query gets this answer until the test ends. */
export function answerMediaQueries(matches: (query: string) => boolean): void {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: matches(media) }),
  );
  onTestFinished(() => void vi.unstubAllGlobals());
}

/** Test support only. The real page with its real state, on a gateway that the test answers for. */
export async function openAgentsPage(
  options: {
    path?: string;
    config?: Record<string, unknown>;
    handlers?: Handlers;
    methods?: readonly string[];
    /** Not advertised, although the others are. */
    without?: readonly string[];
    scopes?: readonly string[];
    /** Replaces parts of what the state gives to the page. */
    adjust?: Adjust;
    providers?: Parameters<typeof TestBed.configureTestingModule>[0]["providers"];
  } = {},
) {
  let runtime: object;
  let context: object;
  const lifetime = new AbortController();
  const adjust = signal<Adjust>(options.adjust ?? ((page) => page));

  @Injectable()
  class AdjustedPageService extends AgentsPageService {
    constructor() {
      super();
      const real = this.view;
      Object.assign(this, { view: computed(() => adjust()(real()), { equal: () => false }) });
    }
  }

  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: EmptyPage }]),
      { provide: APPLICATION_RUNTIME, useFactory: () => runtime },
      { provide: APPLICATION_CONTEXT, useFactory: () => context },
      ...(options.providers ?? []),
    ],
  });
  TestBed.overrideComponent(AgentsPage, {
    set: { providers: [{ provide: AgentsPageService, useClass: AdjustedPageService }] },
  });
  const gateway = await createPageFixture({
    ...(options.config ? { config: options.config } : {}),
    ...(options.scopes ? { scopes: options.scopes } : {}),
    handlers: { ...HANDLERS, ...options.handlers },
    methods: (options.methods ?? METHODS).filter((name) => !options.without?.includes(name)),
  });
  const { context: owner } = gateway;
  const configListeners = new Set<() => void>();
  Object.assign(owner.config, {
    subscribe(listener: () => void) {
      configListeners.add(listener);
      return () => configListeners.delete(listener);
    },
  });
  context = owner;
  runtime = {
    basePath: "",
    resourceBasePath: "",
    signal: lifetime.signal,
    connectionBootstrap: null,
    preferences: { settings: { sidebarEntries: [] }, subscribe: () => () => {} },
    gateway: owner.gateway,
    agents: owner.agents,
    agentIdentity: owner.agentIdentity,
    agentSelection: owner.agentSelection,
    settingsAgentSelection: owner.settingsAgentSelection,
    config: owner.config,
    runtimeConfig: owner.runtimeConfig,
    sessions: owner.sessions,
  };
  const router = TestBed.inject(Router);
  await router.navigateByUrl(options.path ?? "/settings/agents/main");
  const fixture: ComponentFixture<AgentsPage> = TestBed.createComponent(AgentsPage);
  fixture.componentRef.setInput("routeId", "agents");
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    lifetime.abort();
    gateway.dispose();
    document.body.replaceChildren();
  });
  TestBed.tick();
  await settle();

  return {
    ...viewQueries(element),
    element,
    fixture,
    gateway,
    router,
    service: () => fixture.debugElement.injector.get(AgentsPageService),
    adjust(next: Adjust): void {
      adjust.set(next);
      TestBed.tick();
    },
    /** Publishes what a test changed in `gateway.context.config.current`. */
    notifyConfig(): void {
      for (const listener of configListeners) {
        listener();
      }
      TestBed.tick();
    },
    async visit(path: string): Promise<void> {
      await router.navigateByUrl(path);
      await settle();
    },
  };
}

export type OpenPage = Awaited<ReturnType<typeof openAgentsPage>>;

export const texts = (elements: Iterable<Element>): string[] =>
  [...elements].map((element) => (element.textContent ?? "").replace(/\s+/gu, " ").trim());

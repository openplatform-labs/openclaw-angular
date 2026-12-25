import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PluginListResult } from "@ui/lib/plugins/index.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { createPluginDetailView } from "../../state/plugin-detail-view";
import { PluginsPageService } from "../../state/plugins-page.service";
import { createPluginsPage, type PluginsSurface } from "../../state/plugins-page-state";
import { createPluginsView } from "../../state/plugins-view";
import { loadPluginsRouteData } from "../../state/route";
import {
  createClient,
  createContext,
  createGateway,
  createInspectResult,
  createPluginsRouteLocation,
  createResult,
  createRuntimeConfigHarness,
} from "../../state/testing/plugin-fixtures";

type Answer = (params: unknown) => unknown;

/** Test support only. The state of a plugin page with an answer for each method of the gateway. */
export function openPluginPage(options: {
  url: string;
  surface?: PluginsSurface;
  list?: PluginListResult;
  answers?: Record<string, Answer>;
  methods?: string[];
  scopes?: string[];
  connected?: boolean;
  config?: Record<string, unknown>;
  schema?: unknown;
  hints?: Record<string, unknown>;
}) {
  globalThis.IntersectionObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof IntersectionObserver;
  const { url, surface = "settings", list = createResult() } = options;
  const answers: Record<string, Answer> = {
    "plugins.list": () => list,
    "plugins.inspect": () => createInspectResult(),
    ...options.answers,
  };
  const { client, request } = createClient(
    async (method, params) => answers[method]?.(params) ?? {},
  );
  const connected = options.connected ?? true;
  const source = createGateway(client, connected);
  const known = source.gateway.snapshot.hello?.features?.methods ?? [];
  source.emit(client, connected, {
    hello: gatewayHelloForMethods(
      [...known, ...Object.keys(answers), ...(options.methods ?? [])],
      options.scopes,
    ),
  });
  const harness = createRuntimeConfigHarness(
    vi.fn(async () => undefined),
    { configFormDirty: false, lastError: null },
    () => source.gateway.snapshot.client,
  );
  const context = createContext(source.gateway, undefined, undefined, harness);
  const { config } = options;
  Object.assign(context, {
    agents: { state: { agentsList: null } },
    agentSelection: { intentRevision: 0, state: { selectedId: "main" } },
  });
  Object.assign(context.runtimeConfig, { canPatch: true });
  Object.assign(context.runtimeConfig.state, {
    connected,
    ...(config
      ? { configForm: config, configSnapshot: { config, sourceConfig: config, hash: "h1" } }
      : {}),
    ...(options.schema ? { configSchema: options.schema } : {}),
    configUiHints: options.hints ?? {},
  });

  const root = createRoot((dispose) => {
    const page = createPluginsPage({ context, element: () => document.body });
    const view = createPluginsView(page);
    return { dispose, page, view, detail: createPluginDetailView(page, view) };
  });
  onTestFinished(root.dispose);
  const { detail, page, view } = root;
  page.setRoute(
    loadPluginsRouteData(context, createPluginsRouteLocation(url), new AbortController().signal),
    surface,
  );
  return {
    context,
    detail,
    page,
    request,
    source,
    view,
    /** Changes the configuration in place, as the application does. */
    configure(state: Record<string, unknown>): void {
      Object.assign(context.runtimeConfig.state, state);
      harness.notify();
      flush();
    },
  };
}

export type OpenedPluginPage = ReturnType<typeof openPluginPage>;

/** Draws a view of the page, with the service that the page component provides. */
export function drawPluginView<T>(
  component: Type<T>,
  { detail, page, view }: OpenedPluginPage,
  inputs: Record<string, unknown> = { page, view },
): { host: HTMLElement; ref: ComponentRef<T> } {
  const ref = createComponent(component, {
    environmentInjector: createEnvironmentInjector(
      [{ provide: PluginsPageService, useValue: { detail, page, view } }],
      TestBed.inject(EnvironmentInjector),
    ),
    hostElement: document.body.appendChild(document.createElement("div")),
  });
  for (const [name, value] of Object.entries(inputs)) {
    ref.setInput(name, value);
  }
  TestBed.inject(ApplicationRef).attachView(ref.hostView);
  flush();
  onTestFinished(() => {
    ref.destroy();
    document.body.replaceChildren();
  });
  return { host: ref.location.nativeElement, ref };
}

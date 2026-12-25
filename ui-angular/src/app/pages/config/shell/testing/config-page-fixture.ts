import { signal, type Signal } from "@angular/core";
import { createRouter } from "@openclaw/uirouter";
import { resolveThemeBranding } from "@openclaw/gateway-protocol/theme";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings } from "@ui/app/settings.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import type { ConfigRouteData } from "@ui/pages/config/route-data.ts";
import { onTestFinished } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { createConfigEditor, type ConfigEditor } from "../../editor/config-editor";
import { createConfigPage, type ConfigPageRoute, type ConfigPageState } from "../config-page-state";
import { createConfigPageView, type ConfigPageView } from "../config-page-view";

/** Test support only. The parts of the application context that a test cares about. */
export type PartialContext = {
  [Key in keyof ApplicationContext]?: object | string | null | undefined;
};

const publications = new WeakMap<object, Set<() => void>>();
const subscribe = () => () => undefined;

/** Notifies everything that subscribed to a member of a completed context. */
export function publishConfigSource(source: object): void {
  for (const notify of [...(publications.get(source) ?? [])]) {
    notify();
  }
  flush();
}

function observe(source: { subscribe?: unknown }): void {
  if (publications.has(source)) {
    return;
  }
  const listeners = new Set<() => void>();
  publications.set(source, listeners);
  const original = source.subscribe;
  source.subscribe = (notify: () => void) => {
    listeners.add(notify);
    const stop: unknown =
      typeof original === "function" ? Reflect.apply(original, source, [notify]) : undefined;
    return () => {
      listeners.delete(notify);
      if (typeof stop === "function") {
        stop();
      }
    };
  };
}

/** Fills up what the config page needs of the context. Existing members stay the same objects. */
export function completeConfigContext(partial: PartialContext): ApplicationContext {
  // SAFETY: the members that the config page reads are filled in below.
  const context = partial as unknown as ApplicationContext;
  const defaults: PartialContext = {
    basePath: "",
    gateway: { snapshot: { phase: "disconnected" } },
    router: createRouter({ routes: [] }),
    config: {},
    settingsAgentSelection: { state: { selectedId: "main" } },
    agentSelection: { state: { selectedId: "main" } },
    agents: { state: { agentsList: null } },
    agentIdentity: { ensure: async () => undefined },
    theme: {},
    overlays: {},
    webPush: {},
    runtimeConfig: {
      state: { configSnapshot: null, configSchema: {}, configForm: {}, configRaw: "{}" },
    },
  };
  const addMissing = (target: object, values: object) => {
    for (const [key, value] of Object.entries(values)) {
      if (Reflect.get(target, key) === undefined) {
        Object.assign(target, { [key]: value });
      }
    }
  };
  addMissing(context, defaults);
  addMissing(context.config, { current: { assistantIdentity: { name: "OpenClaw" } } });
  addMissing(context.agentIdentity, { get: () => null });
  addMissing(context.overlays, { snapshot: {} });
  addMissing(context.webPush, { snapshot: {} });
  addMissing(context.theme, { branding: resolveThemeBranding(undefined) });
  if (!context.theme.settings) {
    Object.defineProperty(context.theme, "settings", { configurable: true, get: loadSettings });
  }
  addMissing(context.gateway, {
    connection: { gatewayUrl: "ws://config.test" },
    subscribeEvents: subscribe,
  });
  addMissing(context.runtimeConfig, {
    ensureLoaded: async () => undefined,
    ensureSchemaLoaded: async () => undefined,
  });
  const state: object = context.runtimeConfig.state;
  for (const [key, value] of Object.entries({
    connected: context.gateway.snapshot.phase === "connected",
    configLoading: false,
    configSchemaLoading: false,
    configSaving: false,
    configApplying: false,
    configFormDirty: false,
    configFormMode: "form",
    configForm: {},
    configFormOriginal: {},
    configRaw: "{}",
    configRawOriginal: "{}",
    configUiHints: {},
    configIssues: [],
    configValid: true,
  })) {
    if (!Object.hasOwn(state, key)) {
      Object.assign(state, { [key]: value });
    }
  }
  for (const owner of [
    context.gateway,
    context.config,
    context.settingsAgentSelection,
    context.agentSelection,
    context.agents,
    context.agentIdentity,
    context.theme,
    context.overlays,
    context.webPush,
    context.runtimeConfig,
    context.router,
    ...(context.nativeNotifications ? [context.nativeNotifications] : []),
  ]) {
    observe(owner);
  }
  return context;
}

/** A context with a loaded configuration and its schema, not connected. */
export function loadedConfigContext(members: PartialContext = {}): ApplicationContext {
  const config = { messages: { ackReaction: "!" }, tts: { provider: "synthetic" } };
  return completeConfigContext({
    gateway: { snapshot: { phase: "offline", client: null, hello: null } },
    runtimeConfig: {
      state: {
        connected: false,
        configSnapshot: { config, runtimeConfig: config, hash: "settings-defaults" },
        configSchema: {
          type: "object",
          properties: {
            messages: { type: "object", properties: { ackReaction: { type: "string" } } },
            tts: { type: "object", properties: { provider: { type: "string" } } },
          },
        },
        configForm: config,
        configFormOriginal: config,
        configRaw: JSON.stringify(config),
        configRawOriginal: JSON.stringify(config),
      },
    },
    ...members,
  });
}

export type MountedConfigPage = {
  readonly context: ApplicationContext;
  readonly state: ConfigPageState;
  readonly props: ConfigPageState["configProps"];
  readonly view: ConfigPageView;
  readonly editor: ConfigEditor;
  readonly route: Signal<ConfigPageRoute>;
  update(this: void, next: Partial<ConfigPageRoute>): void;
  dispose(this: void): void;
};

/** The page as ConfigPageService builds it, without a router. */
export function mountConfigPage(
  partial: PartialContext,
  initial: { pageId?: ConfigPageId; routeData?: ConfigRouteData | null } = {},
): MountedConfigPage {
  const context = completeConfigContext(partial);
  const route = signal<ConfigPageRoute>({
    pageId: initial.pageId ?? "advanced",
    routeData: initial.routeData ?? null,
  });
  const mounted = createRoot((dispose) => {
    const state = createConfigPage(context, route);
    const view = createConfigPageView(context, state, route);
    return {
      context,
      state,
      props: state.configProps,
      view,
      editor: createConfigEditor(view.editor),
      route: route.asReadonly(),
      update(next: Partial<ConfigPageRoute>) {
        route.update((current) => ({ ...current, ...next }));
        flush();
      },
      dispose,
    };
  });
  onTestFinished(mounted.dispose);
  flush();
  return mounted;
}

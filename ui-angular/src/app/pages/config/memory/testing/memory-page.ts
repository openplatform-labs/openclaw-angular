import type {
  ControlUiSettingsContext,
  ControlUiSettingsSnapshot,
} from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import {
  createRuntimeConfigCapability,
  type RuntimeConfigCapability,
} from "@ui/lib/config/runtime-config-capability.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { flush, waitForSettled } from "../../../agents/state/testing/page-root";
import {
  choose,
  controlText,
  flip,
  optionsOf,
  rowTitled,
} from "../../security/testing/settings-rows";
import { renderConfigSection } from "../../shell/testing/config-section-fixture";
import { MemorySection } from "../memory.section";

type CatalogReply = { plugins: readonly PluginCatalogItem[]; mutationAllowed?: boolean };

export function memoryEngine(id: string, enabled: boolean, name = id): PluginCatalogItem {
  return { ...memoryAddon(id, enabled), name, kind: ["memory"] };
}

export function memoryAddon(id: string, enabled: boolean): PluginCatalogItem {
  return { id, name: id, installed: true, enabled, state: enabled ? "enabled" : "disabled" };
}

export const committed = (pluginId: string, enabled: boolean, warnings: string[] = []) => ({
  ok: true,
  plugin: memoryAddon(pluginId, enabled),
  restartRequired: false,
  runtime: { operationId: pluginId, generation: 1, pluginIds: [pluginId] },
  warnings,
});

interface Options {
  /** After `/settings/memory`. */
  readonly address?: string;
  readonly config?: Record<string, unknown>;
  readonly catalog?: readonly PluginCatalogItem[];
  readonly listCatalog?: (call: number) => Promise<CatalogReply>;
  readonly setEnabled?: (id: string, enabled: boolean) => Promise<unknown>;
  readonly scopes?: readonly string[];
  readonly methods?: readonly string[];
  readonly request?: (method: string, params?: unknown) => Promise<unknown>;
  readonly waitForPendingWrites?: () => Promise<void>;
  readonly refresh?: () => Promise<void>;
  readonly pluginErrors?: readonly { pluginId: string; message: string }[];
  /** Brings settings views along that keep what they are given, in `settingsViews`. */
  readonly packaged?: boolean;
  /** The configuration capability of the application, answered by `request`. */
  readonly realConfig?: boolean;
}

/** Test support only. Port of ui/src/pages/config/memory-page.test-support.tsx. */
export async function renderMemory(options: Options = {}) {
  let listCalls = 0;
  const setEnabled = vi.fn(
    options.setEnabled ?? (async (id: string, enabled: boolean) => committed(id, enabled)),
  );
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    if (method === "plugins.list") {
      const reply: CatalogReply = options.listCatalog
        ? await options.listCatalog(listCalls++)
        : { plugins: options.catalog ?? [] };
      return { diagnostics: [], mutationAllowed: true, ...reply };
    }
    if (method === "plugins.setEnabled") {
      const { pluginId, enabled } = params as { pluginId: string; enabled: boolean };
      return setEnabled(pluginId, enabled);
    }
    return options.request?.(method, params) ?? {};
  });
  const hello = gatewayHelloForMethods(options.methods ?? [], options.scopes);
  const harness = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      pluginCapabilities: null,
      sessionKey: "main",
      hello: {
        ...hello,
        server: { version: "test", bootId: "memory-boot-a", connId: "memory-connection" },
      },
    }),
  );
  const { gateway } = harness;
  const lifecycle = createGatewayConnectionLifecycle(gateway.snapshot);

  const listeners = new Set<() => void>();
  const state = {
    client: {},
    connected: true,
    configSaving: false,
    configApplying: false,
    configForm: options.config ?? {},
    configSnapshot: configSnapshot(options.config ?? {}),
  };
  let queue: Promise<unknown> = Promise.resolve();
  const refresh = vi.fn(options.refresh ?? (async () => undefined));
  const patchForm = vi.fn();
  const fake = {
    state,
    canSet: true,
    canPatch: true,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    lookupSchemaPath: vi.fn(async () => ({ type: "object" })),
    patchForm,
    removeFormValue: vi.fn(),
    ensureLoaded: async () => undefined,
    refresh,
    runExternalMutation: vi.fn(
      (task: (client: unknown) => Promise<unknown>, how?: { canDispatch?: () => boolean }) => {
        const { client } = gateway.snapshot;
        const scope = lifecycle.capture();
        const run = async () => {
          await options.waitForPendingWrites?.();
          if (!scope || !lifecycle.isCurrent(scope) || how?.canDispatch?.() === false) {
            return { ok: false, error: "Connection changed before the update started." };
          }
          try {
            const value = await task(client);
            try {
              await refresh();
              return { ok: true, value, refresh: { ok: true } };
            } catch (error) {
              return { ok: true, value, refresh: { ok: false, error: (error as Error).message } };
            }
          } catch (error) {
            return { ok: false, error: (error as Error).message };
          }
        };
        const pending = queue.then(run, run);
        queue = pending;
        return pending;
      },
    ),
  };
  let real: RuntimeConfigCapability | undefined;
  if (options.realConfig) {
    real = createRuntimeConfigCapability(gateway);
    onTestFinished(() => real?.dispose());
    await real.ensureLoaded();
  }
  const runExternalMutation = real
    ? vi.spyOn(real, "runExternalMutation")
    : fake.runExternalMutation;

  const agentListeners = new Set<() => void>();
  const agents = {
    state: { selectedId: "main" },
    intentRevision: 0,
    subscribe: (notify: () => void) => {
      agentListeners.add(notify);
      return () => agentListeners.delete(notify);
    },
    set(selectedId: string) {
      agents.state = { selectedId };
      for (const notify of [...agentListeners]) notify();
      flush();
    },
  };
  const navigate = vi.fn();
  const settingsViews: {
    context: ControlUiSettingsContext;
    snapshot: ControlUiSettingsSnapshot;
  }[] = [];
  const loadSettingsView = vi.fn(async (_placement: object, signal: AbortSignal) => {
    if (!options.packaged) {
      throw new Error("Settings presentation requires one packaged owner.");
    }
    return {
      signal,
      settings: {},
      dispose: () => {},
      view: {
        mount(container: HTMLElement, mounted: ControlUiSettingsContext) {
          const view = { context: mounted, snapshot: mounted.props };
          settingsViews.push(view);
          container.append("Synthetic settings");
          return {
            update: (snapshot: ControlUiSettingsSnapshot) => {
              view.snapshot = snapshot;
            },
            dispose: () => {},
          };
        },
      },
    };
  });
  const {
    element,
    fixture,
    navigate: visit,
  } = renderConfigSection(MemorySection, {
    pageId: "memory",
    address: options.address ?? "/settings",
    context: {
      gateway,
      runtimeConfig: real ?? fake,
      settingsAgentSelection: agents,
      navigate,
      replace: vi.fn(),
      plugins: {
        errors: options.pluginErrors ?? [],
        subscribe: () => () => undefined,
        registrations: () => [],
        loadSettingsView,
      },
    },
  });

  const publish = (next: Partial<ApplicationGatewaySnapshot>) => {
    const snapshot = { ...gateway.snapshot, ...next };
    lifecycle.transition(snapshot);
    harness.publish(snapshot);
    flush();
  };
  const publishConfig = (next: Partial<typeof state>) => {
    fake.state = { ...fake.state, ...next };
    for (const notify of [...listeners]) notify();
    flush();
  };
  return {
    page: element,
    fixture,
    request,
    setEnabled,
    refresh,
    patchForm,
    runExternalMutation,
    navigate,
    loadSettingsView,
    settingsViews,
    agents,
    calls: (method: string) => request.mock.calls.filter(([name]) => name === method),
    /** Goes to another address of the page. */
    open: (address: string) => visit("memory", address),
    publishConfig,
    reconnect() {
      for (const phase of ["offline", "connected"] as const) {
        publishConfig({ connected: phase === "connected" });
        publish({ phase });
      }
    },
    disconnect() {
      publishConfig({ connected: false });
      publish({ phase: "offline" });
    },
    replaceClient: () => publish({ client: createTestGatewayClient(request) }),
    setMethods(methods: string[]) {
      const current = gateway.snapshot.hello!;
      publish({ hello: { ...current, features: { ...current.features, methods } } });
    },
    publishPlugins: (generation: number) =>
      publish({ pluginCapabilities: { ok: true, generation, descriptors: [] } }),
    setBootId(bootId: string | undefined) {
      const current = gateway.snapshot.hello!;
      publish({ hello: { ...current, server: { ...current.server!, bootId } } });
    },
    setScopes(scopes: string[]) {
      const current = gateway.snapshot.hello!;
      publish({ hello: { ...current, auth: { ...current.auth!, scopes } } });
    },
    async finish() {
      await Promise.allSettled(runExternalMutation.mock.results.map(({ value }) => value));
    },
  };
}

/** What stands on the right side of an add-on that nobody can switch here. */
export const addonStatus = (page: Element, label: string) => controlText(rowTitled(page, label));

export const addonSwitch = (page: Element, label: string) =>
  rowTitled(page, label).querySelector("cds-toggle");

export const isSaving = (page: Element, label: string) =>
  rowTitled(page, label).querySelector<HTMLElement>(".settings-row__status")?.dataset["status"] ===
  "saving";

export function toggleAddon(page: Element, label: string): void {
  const control = addonSwitch(page, label);
  if (!control) throw new Error(`Missing add-on switch: ${label}`);
  flip(control);
}

const ENGINE = "Memory engine";

export const engineRow = (page: Element) => rowTitled(page, ENGINE);
export const engineChoices = (page: Element) => optionsOf(engineRow(page));
export const activeEngine = (page: Element) =>
  engineChoices(page).find(({ selected }) => selected)?.value ?? null;
export const selectEngine = (page: Element, id: string) => choose(engineRow(page), id);

export const waitForAddon = (page: Element, label: string, checked: boolean) =>
  waitForSettled(() => expect(addonSwitch(page, label)?.toggled).toBe(checked));

import { signal } from "@angular/core";
import type { SessionsCatalogListResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ModelCatalogResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ThemeCatalogSnapshot } from "@ui/app/theme-catalog.ts";
import { setStoredSessionCatalogHidden } from "@ui/components/app-sidebar-session-types.ts";
import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  missingReadScopeErrorFixture,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  completeConfigContext,
  mountConfigPage,
  publishConfigSource,
} from "./testing/config-page-fixture";

const model = (name: string) => ({ id: name.toLowerCase(), name, provider: "synthetic" });

type Request = (
  method: string,
  params?: unknown,
  options?: Parameters<GatewayBrowserClient["request"]>[2],
) => unknown;

const catalogRequest = (read: (params: unknown) => unknown) =>
  vi.fn<Request>(async (method, params) => (method === "models.list" ? read(params) : {}));

function mount(client: GatewayBrowserClient, scopes: readonly string[] = ["operator.admin"]) {
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client,
      phase: "connected",
      hello: gatewayHelloForMethods(["system.info"], scopes),
    }),
  );
  const page = mountConfigPage(
    {
      gateway: source.gateway,
      runtimeConfig: { state: { configSnapshot: {}, configSchema: {} } },
    },
    { pageId: "appearance" },
  );
  page.props().onAppearanceDataNeeded();
  flush();
  return {
    ...page,
    source,
    publish(next: Partial<typeof source.gateway.snapshot>) {
      source.publish({ ...source.gateway.snapshot, ...next });
      flush();
    },
    models: () => page.props().sessionObserverModels.models.map(({ name }) => name),
  };
}

function selectAgent(context: ApplicationContext, agentId: string | null) {
  Object.assign(context.settingsAgentSelection.state, { selectedId: agentId });
  publishConfigSource(context.settingsAgentSelection);
}

const count = (request: ReturnType<typeof catalogRequest>, method: string) =>
  request.mock.calls.filter(([called]) => called === method).length;

beforeEach(() => {
  vi.stubGlobal("localStorage", createStorageMock());
  vi.useFakeTimers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("session observer models", () => {
  it("polls neither host details nor models with session access only", async () => {
    const request = catalogRequest(async () => ({ models: [] }));
    const { publish } = mount(createTestGatewayClient(request), ["operator.sessions.read"]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(request).not.toHaveBeenCalled();
    publish({ hello: gatewayHelloForMethods(["system.info"]) });
    await waitForSettled(() => expect(count(request, "system.info")).toBe(1));
    publish({ hello: gatewayHelloForMethods(["system.info"], ["operator.sessions.read"]) });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(count(request, "system.info")).toBe(1);
  });

  it.each(["visibility", "page"] as const)("pauses while the %s is inactive", async (scope) => {
    let visibility: DocumentVisibilityState = scope === "visibility" ? "hidden" : "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    const request = catalogRequest(async () => ({ models: [] }));
    const { update, dispose, props } = mount(createTestGatewayClient(request));
    const reads = () => count(request, "system.info");
    const activate = (active: boolean) => {
      if (scope === "visibility") {
        visibility = active ? "visible" : "hidden";
        document.dispatchEvent(new Event("visibilitychange"));
        flush();
      } else {
        update({ pageId: active ? "appearance" : "advanced" });
        props().onAppearanceDataNeeded();
        flush();
      }
    };
    const initial = scope === "visibility" ? 0 : 1;
    await vi.advanceTimersByTimeAsync(0);
    expect(reads()).toBe(initial);
    activate(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(reads()).toBe(initial);
    activate(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(reads()).toBe(initial + 1);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(reads()).toBe(initial + 1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads()).toBe(initial + 2);
    dispose();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(reads()).toBe(initial + 2);
  });

  it("ignores the models of a replaced client", async () => {
    const first = Promise.withResolvers<ModelCatalogResult>();
    const firstRequest = catalogRequest(() => first.promise);
    const secondRequest = catalogRequest(async () => ({ models: [model("Current")] }));
    const { publish, models } = mount(createTestGatewayClient(firstRequest));
    await waitForSettled(() => expect(count(firstRequest, "models.list")).toBe(1));
    publish({ client: createTestGatewayClient(secondRequest) });
    await waitForSettled(() => expect(models()).toEqual(["Current"]));
    first.resolve({ models: [model("Stale")] });
    await vi.advanceTimersByTimeAsync(0);
    expect(models()).toEqual(["Current"]);
    expect(count(secondRequest, "models.list")).toBe(1);
  });

  it("does not restore the models of another agent", async () => {
    const firstMain = Promise.withResolvers<ModelCatalogResult>();
    const secondMain = Promise.withResolvers<ModelCatalogResult>();
    const reads = vi
      .fn((_params: unknown) => secondMain.promise)
      .mockReturnValueOnce(firstMain.promise)
      .mockResolvedValueOnce({ models: [model("Writer")] });
    const { context, models, props } = mount(createTestGatewayClient(catalogRequest(reads)));
    await waitForSettled(() => expect(reads).toHaveBeenCalledOnce());
    const mainScope = props().sessionObserverModelsScope;
    selectAgent(context, "writer");
    expect(props().sessionObserverModelsScope).not.toBe(mainScope);
    await waitForSettled(() => expect(models()).toEqual(["Writer"]));
    expect(reads).toHaveBeenLastCalledWith({ agentId: "writer", view: "configured" });

    selectAgent(context, "main");
    await waitForSettled(() => expect(reads).toHaveBeenCalledTimes(3));
    firstMain.resolve({ models: [model("Stale")] });
    await vi.advanceTimersByTimeAsync(0);
    expect(models()).not.toContain("Stale");
    expect(props().sessionObserverModels.pending).toBe(true);
    secondMain.resolve({ models: [model("Main")] });
    await waitForSettled(() => expect(models()).toEqual(["Main"]));

    selectAgent(context, null);
    expect(models()).toEqual([]);
    expect(props().sessionObserverModelsUnavailable).toBe(true);
    expect(reads).toHaveBeenCalledTimes(3);
  });

  it("keeps a slow refresh through status polls", async () => {
    const slow = Promise.withResolvers<ModelCatalogResult>();
    const reads = vi.fn(() => slow.promise).mockResolvedValueOnce({ models: [model("Original")] });
    const request = catalogRequest(reads);
    const client = createTestGatewayClient(request);
    const { models } = mount(client);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reads).toHaveBeenCalledOnce();

    invalidateChatMetadataStore(client);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(models()).toEqual(["Original"]);
    expect(count(request, "system.info")).toBe(6);
    expect(reads).toHaveBeenCalledTimes(2);
    slow.resolve({ models: [model("Fresh")] });
    await waitForSettled(() => expect(models()).toEqual(["Fresh"]));
  });

  it("asks again after a denial only when the access changes", async () => {
    const reads = vi
      .fn(async (): Promise<ModelCatalogResult> => ({ models: [] }))
      .mockRejectedValueOnce(missingReadScopeErrorFixture());
    const { props, publish } = mount(createTestGatewayClient(catalogRequest(reads)));
    await waitForSettled(() => expect(props().sessionObserverModelsUnavailable).toBe(true));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(reads).toHaveBeenCalledOnce();
    publish({ hello: gatewayHelloForMethods(["system.info"]) });
    await waitForSettled(() => expect(reads).toHaveBeenCalledTimes(2));
    expect(props().sessionObserverModelsUnavailable).toBe(false);
  });

  it("recovers from a failure with the next poll", async () => {
    const reads = vi
      .fn(async (): Promise<ModelCatalogResult> => ({ models: [model("Small")] }))
      .mockRejectedValueOnce(new Error("catalog temporarily unavailable"));
    const { props, models } = mount(createTestGatewayClient(catalogRequest(reads)));
    await waitForSettled(() => expect(props().sessionObserverModels.error).toBeDefined());
    expect(props().sessionObserverModelsUnavailable).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    await waitForSettled(() => expect(models()).toEqual(["Small"]));
    expect(props().sessionObserverModels.error).toBeUndefined();
  });
});

describe("appearance catalogs", () => {
  it("passes on the theme catalog of the current profile", () => {
    const { context, props } = mount(createTestGatewayClient(catalogRequest(async () => ({}))));
    const publish = (catalog: Partial<ThemeCatalogSnapshot>) => {
      Object.assign(context.theme, { catalog });
      publishConfigSource(context.theme);
    };
    publish({ themes: [], error: "Theme catalog unavailable" });
    expect(props().themeCatalog).toMatchObject({ error: "Theme catalog unavailable" });
    publish({ themes: [], error: null });
    expect(props().themeCatalog).toMatchObject({ error: null });
  });

  it("reads a catalog that asks for the colours of a plugin theme while it is read", () => {
    const listeners = new Set<() => void>();
    const context = completeConfigContext({
      theme: {
        subscribe(listener: () => void) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    });
    const shell = signal(0);
    context.theme.subscribe(() => shell.update((value) => value + 1));
    const requested = new Set<string>();
    // The theme store announces a request at once, in the middle of the read that caused it.
    const request = (id: string) => {
      if (!requested.has(id)) {
        requested.add(id);
        listeners.forEach((notify) => notify());
      }
    };
    const { branding } = context.theme;
    Object.defineProperties(context.theme, {
      branding: {
        get() {
          request("plugin/current");
          return branding;
        },
      },
      catalog: {
        get(): ThemeCatalogSnapshot {
          request("plugin/one");
          request("plugin/two");
          return { themes: [], error: null, unavailableId: [...requested].join(" ") };
        },
      },
    });
    const { props, update } = mountConfigPage(context, { pageId: "appearance" });
    expect(props().themeCatalog?.unavailableId).toContain("plugin/one plugin/two");
    expect(shell()).toBe(3);
    requested.clear();
    publishConfigSource(context.theme);
    expect(props().themeCatalog?.unavailableId).toContain("plugin/two");
    update({ pageId: "updates" });
    requested.clear();
    publishConfigSource(context.theme);
    expect(props().themeCatalog).toBeUndefined();
    expect([...requested]).toEqual(["plugin/current"]);
  });

  it("recovers the discovery of session sources", async () => {
    const second = Promise.withResolvers<unknown>();
    let reads = 0;
    const request = vi.fn<Request>(async (method) => {
      if (method === "plugins.list") {
        if (reads++ === 0) {
          throw new Error("catalog unavailable");
        }
        return second.promise;
      }
      return method === "models.list" ? { models: [] } : {};
    });
    const { props, publish } = mount(createTestGatewayClient(request));
    const hello = () => gatewayHelloForMethods(["system.info", "plugins.list"]);
    publish({ hello: hello() });
    await waitForSettled(() => expect(props().sessionSourcePlugins.error).toBeDefined());
    publish({ hello: hello() });
    await waitForSettled(() => expect(reads).toBe(2));
    second.resolve({
      plugins: [{ id: "codex", name: "Codex", installed: true, enabled: true, state: "enabled" }],
      diagnostics: [],
      mutationAllowed: true,
    });
    await waitForSettled(() =>
      expect(props().sessionSourcePlugins).toMatchObject({ pending: false, error: undefined }),
    );
    expect([...(props().sessionSourcePlugins.value ?? [])]).toEqual(["codex"]);
  });

  it("keeps hidden sections restorable while their labels are read again", async () => {
    setStoredSessionCatalogHidden("synthetic-catalog", true);
    const first = Promise.withResolvers<SessionsCatalogListResult>();
    const second = Promise.withResolvers<SessionsCatalogListResult>();
    const labels = (label: string): SessionsCatalogListResult => ({
      catalogs: [
        {
          id: "synthetic-catalog",
          label,
          capabilities: { continueSession: false, archive: false },
          hosts: [],
        },
      ],
    });
    const signals: (AbortSignal | undefined)[] = [];
    const request = vi.fn<Request>(async (method, _params, options) => {
      if (method === "sessions.catalog.list") {
        signals.push(options?.signal);
        return signals.length === 1 ? first.promise : second.promise;
      }
      return method === "models.list" ? { models: [] } : {};
    });
    const { context, props, publish } = mount(createTestGatewayClient(request));
    publish({ hello: gatewayHelloForMethods(["system.info", "sessions.catalog.list"]) });
    await waitForSettled(() => expect(signals).toHaveLength(1));
    expect([...props().hiddenSessionCatalogIds]).toEqual(["synthetic-catalog"]);

    selectAgent(context, "other-agent");
    await waitForSettled(() => expect(signals).toHaveLength(2));
    expect(signals[0]?.aborted).toBe(true);
    const shown = () => [...(props().hiddenSessionCatalogLabels.value?.values() ?? [])];
    second.resolve(labels("Current synthetic sessions"));
    await waitForSettled(() => expect(shown()).toContain("Current synthetic sessions"));
    first.resolve(labels("Stale synthetic sessions"));
    await vi.advanceTimersByTimeAsync(0);
    expect(shown()).not.toContain("Stale synthetic sessions");

    props().setSessionCatalogHidden("synthetic-catalog", false);
    flush();
    expect([...props().hiddenSessionCatalogIds]).toEqual([]);
  });
});

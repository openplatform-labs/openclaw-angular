import type {
  ControlUiSettingsContext,
  ControlUiSettingsSnapshot,
} from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { provideContext } from "../testing/plugin-host";
import { PluginSettingsView } from "./plugin-settings-view";

type Hello = { auth: { scopes: string[]; recoveryScope: string } };

function fixture(
  options: {
    updateThrows?: boolean;
    loadThrows?: boolean;
    disposeThrows?: boolean;
    retireDuringMount?: boolean;
    scopes?: string[];
    advertisedMethods?: string[];
  } = {},
) {
  const runtime = new AbortController();
  const contexts: ControlUiSettingsContext[] = [];
  const viewDisposers: ReturnType<typeof vi.fn>[] = [];
  const viewUpdates: ReturnType<typeof vi.fn>[] = [];
  const assetDisposers: ReturnType<typeof vi.fn>[] = [];
  const request = vi.fn<(method: string, params?: unknown) => Promise<unknown>>(
    async () => "current",
  );
  const navigate = vi.fn();
  const gateway = {
    connectionRevision: 1,
    snapshot: {
      phase: "connected",
      hello: {
        auth: { scopes: options.scopes ?? ["operator.read"], recoveryScope: "account-a" },
      } as Hello | null,
      client: { request, recoveryScopeReady: true, offlineRecoveryRetired: false },
    },
  };
  let active = true;
  let snapshot: ControlUiSettingsSnapshot = {
    agentId: "main",
    agentsLoading: false,
    agentsError: null,
    engine: { kind: "default", id: "memory-core", availability: "enabled" },
    connected: true,
    connectionEpoch: 1,
    routeIntent: "overview",
    locale: "en",
    advertisedMethods: options.advertisedMethods,
  };
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const change = (patch: Partial<ControlUiSettingsSnapshot>, beforeNotify?: () => void) => {
    snapshot = { ...snapshot, ...patch };
    beforeNotify?.();
    notify();
  };
  const reportError = vi.fn();
  // Only what a settings view reads.
  provideContext({
    gateway,
    plugins: {
      reportError,
      async loadSettingsView(_placement: unknown, signal: AbortSignal) {
        if (options.loadThrows) {
          throw new TypeError("Synthetic plugin render failure");
        }
        const dispose = vi.fn();
        assetDisposers.push(dispose);
        const lifetime = AbortSignal.any([signal, runtime.signal]);
        lifetime.addEventListener("abort", dispose, { once: true });
        return {
          signal: lifetime,
          settings: {},
          dispose,
          view: {
            placement: { section: "memory", panel: "overview" },
            mount(container: HTMLElement, context: ControlUiSettingsContext) {
              contexts.push(context);
              container.append("Synthetic settings");
              const stop = vi.fn(() => {
                if (options.disposeThrows) {
                  throw new Error("dispose failed");
                }
              });
              viewDisposers.push(stop);
              if (options.retireDuringMount && contexts.length === 1) {
                change({ agentId: "writer" });
              }
              const update = vi.fn(() => {
                if (options.updateThrows) {
                  throw new Error("update failed");
                }
              });
              viewUpdates.push(update);
              return { update, dispose: stop };
            },
          },
        };
      },
    },
  } as unknown as ApplicationContext);
  const mounted = mountView(PluginSettingsView, {
    source: {
      placement: { section: "memory", panel: "overview" },
      readSnapshot: () => (active ? snapshot : null),
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      navigate,
      refreshAgents: () => {},
    },
  });
  return {
    ...mounted,
    notify,
    change,
    retire() {
      active = false;
      notify();
    },
    text: () => mounted.host.textContent?.trim(),
    container: () => mounted.host.querySelector("[data-plugin-settings]"),
    contexts,
    viewDisposers,
    viewUpdates,
    assetDisposers,
    request,
    navigate,
    runtime,
    gateway,
    reportError,
  };
}

const status = "doctor.memory.status";

describe("a settings view of a plugin", () => {
  it("cleans mounted views and assets when the first update throws", async () => {
    const f = fixture({ updateThrows: true, disposeThrows: true });
    await waitFor(() => expect(f.assetDisposers[0]).toHaveBeenCalledTimes(1));
    expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.reportError).toHaveBeenCalledWith("host", new Error("dispose failed"));
    flush();
    expect(f.host.querySelector("app-inline-alert")?.textContent).toContain("update failed");
  });

  it("retires a later failed update before callbacks or pending replies can escape", async () => {
    const f = fixture();
    await waitFor(() => expect(f.viewUpdates[0]).toHaveBeenCalledTimes(1));
    const old = f.contexts[0]!;
    const pending = old.request(status);
    f.viewUpdates[0]!.mockImplementationOnce(() => {
      throw new Error("later update failed");
    });
    expect(() => f.change({ locale: "fr" })).not.toThrow();
    expect(old.signal.aborted).toBe(true);
    flush();
    expect(f.text()).toBe("later update failed");
    await expect(pending).rejects.toThrow();
    await expect(old.request(status)).rejects.toThrow();
    expect(() => old.navigate("settings")).toThrow();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.navigate).not.toHaveBeenCalled();
    f.unmount();
    expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.assetDisposers[0]).toHaveBeenCalledTimes(1);
  });

  it("retires retained callbacks and disposes exactly once on runtime shutdown", async () => {
    const f = fixture();
    await waitFor(() => expect(f.contexts).toHaveLength(1));
    const old = f.contexts[0]!;
    f.runtime.abort();
    expect(old.signal.aborted).toBe(true);
    expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.assetDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.container()?.childNodes).toHaveLength(0);
    await expect(old.request(status)).rejects.toThrow();
    expect(() => old.navigate("settings")).toThrow();
    expect(f.request).not.toHaveBeenCalled();
    expect(f.navigate).not.toHaveBeenCalled();
  });

  it("retires an inactive placement before its component is destroyed", async () => {
    const f = fixture();
    await waitFor(() => expect(f.contexts).toHaveLength(1));
    const old = f.contexts[0]!;
    f.retire();
    expect(old.signal.aborted).toBe(true);
    expect(f.viewDisposers[0]).toHaveBeenCalledOnce();
    expect(f.assetDisposers[0]).toHaveBeenCalledOnce();
    f.notify();
    await waitFor(() => expect(f.assetDisposers).toHaveLength(1));
    await expect(old.request(status)).rejects.toThrow();
    expect(() => old.navigate("settings")).toThrow();
    f.unmount();
    expect(f.viewDisposers[0]).toHaveBeenCalledOnce();
  });

  const snapshotChanges: Record<string, Partial<ControlUiSettingsSnapshot>> = {
    agent: { agentId: "writer" },
    engine: { engine: { kind: "pinned", id: "custom-memory", availability: "unknown" } },
    route: { routeIntent: "overview?agent=writer" },
    "method catalog": { advertisedMethods: ["health"] },
  };
  it.each(Object.keys(snapshotChanges))(
    "rejects a retained callback and a late reply after %s changes",
    async (kind) => {
      const f = fixture();
      await waitFor(() => expect(f.contexts).toHaveLength(1));
      const old = f.contexts[0]!;
      const reply = createDeferred<unknown>();
      f.request.mockReturnValueOnce(reply.promise);
      const pending = old.request(status, { agentId: "main" });
      const rejected = expect(pending).rejects.toThrow();
      f.change(snapshotChanges[kind]!);
      reply.resolve({ marker: "retired response" });
      await rejected;
      await expect(old.request(status)).rejects.toThrow();
      expect(() => old.navigate("settings")).toThrow();
      expect(f.request).toHaveBeenCalledExactlyOnceWith(status, { agentId: "main" });
      expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    },
  );

  it("disposes a view that synchronously retires its authority while mounting", async () => {
    const f = fixture({ retireDuringMount: true });
    await waitFor(() => expect(f.contexts).toHaveLength(2));
    expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.assetDisposers[0]).toHaveBeenCalledTimes(1);
    expect(f.contexts[0]!.signal.aborted).toBe(true);
  });

  const gatewayChanges: Record<string, (gateway: ReturnType<typeof fixture>["gateway"]) => void> = {
    "client replacement": (gateway) => {
      gateway.snapshot.client = { ...gateway.snapshot.client };
    },
    "recovery-scope change": (gateway) => {
      gateway.snapshot.hello!.auth.recoveryScope = "account-b";
    },
    "access revocation": (gateway) => {
      gateway.snapshot.hello!.auth.scopes = [];
    },
    "retired offline recovery": (gateway) => {
      gateway.snapshot.client.offlineRecoveryRetired = true;
    },
    "connect rejection": (gateway) => {
      gateway.snapshot.phase = "reconnecting";
      gateway.snapshot.hello = null;
    },
  };
  it.each(Object.keys(gatewayChanges))("disposes the mounted view after %s", async (cause) => {
    const f = fixture();
    await waitFor(() => expect(f.contexts).toHaveLength(1));
    const old = f.contexts[0]!;
    f.change({}, () => gatewayChanges[cause]!(f.gateway));
    expect(old.signal.aborted).toBe(true);
    expect(f.viewDisposers[0]).toHaveBeenCalledTimes(1);
    await expect(old.request("memory.search")).rejects.toThrow();
    await waitFor(() => expect(f.contexts).toHaveLength(2));
  });

  it("keeps the view through a same-client reconnect but rejects the earlier reply", async () => {
    const f = fixture();
    await waitFor(() => expect(f.contexts).toHaveLength(1));
    const context = f.contexts[0]!;
    const reply = createDeferred<unknown>();
    f.request.mockReturnValueOnce(reply.promise);
    const pending = context.request("memory.search", { agentId: "main" });
    const rejected = expect(pending).rejects.toThrow("connection changed");
    f.change({ connected: false, connectionEpoch: 2 }, () => {
      f.gateway.snapshot.phase = "reconnecting";
    });
    await expect(context.request("memory.search")).rejects.toThrow("offline");
    f.change({ connected: true, connectionEpoch: 3 }, () => {
      f.gateway.snapshot.phase = "connected";
    });
    reply.resolve({ marker: "previous transport" });
    await rejected;
    expect(context.signal.aborted).toBe(false);
    await expect(context.request("memory.search")).resolves.toBe("current");
  });

  it("rejects an unauthorized caller before any request", async () => {
    const f = fixture({ scopes: [] });
    await waitFor(() => expect(f.contexts).toHaveLength(1));
    await expect(f.contexts[0]!.request(status)).rejects.toThrow("operator access");
    expect(f.request).not.toHaveBeenCalled();
  });

  it("tries a view that failed again with the next connection, not with every change", async () => {
    const f = fixture({ updateThrows: true });
    await waitFor(() => expect(f.host.querySelector("app-inline-alert")).not.toBeNull());
    const alert = f.host.querySelector("app-inline-alert");
    f.notify();
    f.change({ agentsLoading: true });
    flush();
    expect(f.contexts).toHaveLength(1);
    expect(f.host.querySelector("app-inline-alert")).toBe(alert);
    f.change({ connectionEpoch: 2 });
    await waitFor(() => expect(f.contexts).toHaveLength(2));
  });

  it("localizes the error of a view that cannot be shown", async () => {
    const f = fixture({ loadThrows: true });
    await waitFor(() => {
      flush();
      expect(f.text()).toContain(
        "Couldn’t show this part of the plugin. Reload the page to try again.",
      );
    });
  });
});

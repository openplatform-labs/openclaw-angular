import { GatewayRequestError } from "@ui/api/gateway.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { loadDevicesRouteData } from "./devices-route-data";
import {
  ALL_SCOPES,
  callCount,
  devicesHello,
  devicesRequest,
  GATEWAY_PRESENCE,
  mountDevices,
  responseFor,
} from "./testing/devices-fixture";

afterEach(() => {
  vi.useRealTimers();
});

describe("DevicesPageStore inventory", () => {
  it("is not ready until the first inventory settled, then keeps content while refreshing", async () => {
    const page = mountDevices();
    expect(page.store.inventoryReady()).toBe(false);
    await page.load();
    expect(page.store.nodes()).toHaveLength(1);

    const held = Promise.withResolvers<unknown>();
    page.request.mockImplementation((method) =>
      method === "node.list" ? held.promise : Promise.resolve(responseFor(method)),
    );
    page.store.reloadInventory();
    expect(page.store.inventoryPending()).toBe(true);
    expect(page.store.inventoryReady()).toBe(true);
    expect(page.store.nodes()).toHaveLength(1);
    held.resolve({ nodes: [] });
    await vi.waitFor(() => expect(page.store.nodes()).toEqual([]));
  });

  it("reads everything when the page opens before the connection does", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    const { client } = page.gateway.snapshot;
    page.publish({ phase: "connecting", client: null, hello: null });
    await page.load();
    expect(page.store.nodes()).toEqual([]);
    page.publish({ phase: "connected", client, hello: devicesHello(ALL_SCOPES, ["system.info"]) });
    await vi.waitFor(() => expect(page.store.nodes()).toHaveLength(1));
    expect(page.store.devicesList()?.paired).toHaveLength(1);
    expect(page.store.systemInfo()).not.toBeNull();
  });

  it("says what failed when the first read starts with the connection", async () => {
    const page = mountDevices();
    const { client } = page.gateway.snapshot;
    page.publish({ phase: "connecting", client: null, hello: null });
    await page.load();
    page.request.mockImplementation(async (method) => {
      if (method === "node.list" || method === "device.pair.list") {
        throw new Error(`No ${method}`);
      }
      return responseFor(method);
    });
    page.publish({ phase: "connected", client, hello: devicesHello() });
    await vi.waitFor(() => expect(page.store.nodesLoadError()).toContain("No node.list"));
    expect(page.store.devicesLoadError()).toContain("No device.pair.list");
  });

  it("rejects route data read before the connection was replaced", async () => {
    const page = mountDevices();
    const data = await loadDevicesRouteData(page.gateway);
    page.publish({ phase: "reconnecting" });
    page.publish({ phase: "connected", hello: devicesHello() });
    const reads = callCount(page.request, "node.list");
    page.store.setRouteData(data);
    expect(page.store.nodes()).toEqual([]);
    expect(page.store.presence()).toEqual([GATEWAY_PRESENCE]);
    expect(callCount(page.request, "node.list")).toBe(reads + 1);
    await vi.waitFor(() => expect(page.store.nodes()).toHaveLength(1));
  });

  it("clears everything when another client takes over", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    page.store.editSsh({ name: "box", host: "box.test", user: "root", port: 22 });
    expect(page.store.sshEditing()).not.toBeNull();
    const held = new Promise<unknown>(() => {});
    page.publish({ client: gatewayClient(() => held), hello: devicesHello(ALL_SCOPES) });
    expect(page.store.nodes()).toEqual([]);
    expect(page.store.devicesList()).toBeNull();
    expect(page.store.execApprovals().execApprovalsSnapshot).toBeNull();
    expect(page.store.sshEditing()).toBeNull();
    expect(page.store.inventoryReady()).toBe(false);
  });

  it("drops a node read of the previous connection", async () => {
    const page = mountDevices();
    await page.load();
    const held = Promise.withResolvers<unknown>();
    page.request.mockImplementation((method) =>
      method === "node.list" ? held.promise : Promise.resolve(responseFor(method)),
    );
    page.store.reloadInventory();
    page.publish({ phase: "reconnecting" });
    expect(page.store.nodesLoading()).toBe(false);
    held.resolve({ nodes: [{ nodeId: "late-1" }, { nodeId: "late-2" }] });
    await held.promise;
    await Promise.resolve();
    expect(page.store.nodes()).toHaveLength(1);
  });

  it("refreshes the list a pairing or node event names", async () => {
    const page = mountDevices();
    await page.load();
    page.request.mockClear();
    page.emitEvent("device.pair.changed");
    expect(callCount(page.request, "device.pair.list")).toBe(1);
    expect(callCount(page.request, "node.list")).toBe(0);
    page.emitEvent("node.pair.requested");
    expect(callCount(page.request, "node.list")).toBe(1);
  });

  it("reloads on connectivity changes but not on activity updates", async () => {
    const page = mountDevices();
    await page.load();
    page.request.mockClear();
    page.emitEvent("presence", { presence: [{ ...GATEWAY_PRESENCE, ts: 2_000 }] });
    expect(page.store.presence()).toEqual([{ ...GATEWAY_PRESENCE, ts: 2_000 }]);
    expect(callCount(page.request, "node.list")).toBe(0);
    page.emitEvent("presence", {
      presence: [GATEWAY_PRESENCE, { deviceId: "device-1", host: "mac", ts: 3_000 }],
    });
    expect(callCount(page.request, "node.list")).toBe(1);
    expect(callCount(page.request, "device.pair.list")).toBe(1);
  });

  it("polls every 30 seconds, recovers a list warning and stops when destroyed", async () => {
    const page = mountDevices();
    await page.load();
    page.request.mockImplementation(async (method) => {
      if (method === "node.list") {
        throw new Error("node inventory unavailable");
      }
      return responseFor(method);
    });
    page.store.reloadInventory();
    await vi.waitFor(() => expect(page.store.nodesLoadError()).toContain("unavailable"));
    expect(page.store.devicesLoadError()).toBeNull();
    expect(page.store.nodes()).toHaveLength(1);

    vi.useFakeTimers();
    page.publish({ phase: "reconnecting" });
    page.publish({ phase: "connected", hello: devicesHello() });
    await vi.advanceTimersByTimeAsync(0);
    page.request.mockImplementation(async (method) => responseFor(method));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(page.store.nodesLoadError()).toBeNull();

    page.destroy();
    page.request.mockClear();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(page.request).not.toHaveBeenCalled();
    expect(page.config.listeners.size).toBe(0);
  });
});

describe("DevicesPageStore access", () => {
  it("clears nodes and approvals when read and admin access are lost", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    expect(page.store.execApprovals().execApprovalsForm).toEqual({ version: 1 });
    page.publish({ hello: devicesHello(["operator.pairing"]) });
    expect(page.store.nodes()).toEqual([]);
    expect(page.store.presence()).toEqual([]);
    expect(page.store.execApprovals().execApprovalsForm).toBeNull();
    expect(page.store.devicesList()).not.toBeNull();
    expect(page.store.configForm()).toBeNull();
  });

  it("explains which access is missing", () => {
    const { store, publish } = mountDevices({ scopes: ALL_SCOPES });
    expect(store.readOnlyNotice()).toBeNull();
    const notices = [
      devicesHello(["operator.read", "operator.pairing"]),
      devicesHello(["operator.read"]),
      devicesHello(["operator.read"], [], true),
    ].map((hello) => {
      publish({ hello });
      return store.readOnlyNotice();
    });
    expect(new Set(notices).size).toBe(3);
    expect(notices.every((notice) => notice && !notice.startsWith("devices."))).toBe(true);
  });

  it("stops asking for denied host details until the connection resets", async () => {
    vi.useFakeTimers();
    const request = devicesRequest({
      "system.info": () => {
        throw new GatewayRequestError({
          code: "FORBIDDEN",
          message: "permission denied",
          details: {
            code: "MISSING_SCOPE",
            missingScope: "operator.read",
            requiredScopes: ["operator.read"],
          },
        });
      },
    });
    const page = mountDevices({ request, methods: ["system.info"] });
    page.store.setRouteData(await loadDevicesRouteData(page.gateway));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(callCount(request, "system.info")).toBe(1);
    page.publish({ phase: "reconnecting" });
    page.publish({ phase: "connected" });
    await vi.advanceTimersByTimeAsync(0);
    expect(callCount(request, "system.info")).toBe(2);
  });

  it("refreshes host details with the inventory poll and stops when destroyed", async () => {
    vi.useFakeTimers();
    const page = mountDevices({
      methods: ["system.info", "desktop.observe"],
      scopes: ALL_SCOPES,
    });
    page.store.setRouteData(await loadDevicesRouteData(page.gateway));
    await vi.advanceTimersByTimeAsync(0);
    page.request.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(callCount(page.request, "system.info")).toBe(2);
    expect(callCount(page.request, "environments.list")).toBe(2);
    page.destroy();
    page.request.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    page.emitEvent("node.hostStats");
    expect(page.request).not.toHaveBeenCalled();
  });

  it("drops host details that arrive for a replaced connection", async () => {
    const info = Promise.withResolvers<unknown>();
    const environments = Promise.withResolvers<unknown>();
    const page = mountDevices({
      methods: ["system.info", "desktop.observe"],
      scopes: ALL_SCOPES,
      request: devicesRequest({
        "system.info": () => info.promise,
        "environments.list": () => environments.promise,
      }),
    });
    await vi.waitFor(() => expect(callCount(page.request, "environments.list")).toBe(1));
    page.publish({ phase: "reconnecting" });
    page.request.mockImplementation(async (method) =>
      method === "system.info" ? { hostname: "fresh" } : responseFor(method),
    );
    page.publish({
      phase: "connected",
      hello: devicesHello(ALL_SCOPES, ["system.info", "desktop.observe"]),
    });
    await vi.waitFor(() => expect(page.store.systemInfo()).toEqual({ hostname: "fresh" }));
    info.resolve({ hostname: "stale" });
    environments.resolve({ environments: [{ id: "stale" }] });
    await new Promise((resolve) => setTimeout(resolve));
    expect(page.store.systemInfo()).toEqual({ hostname: "fresh" });
    expect(page.store.desktopEnvironments()).toEqual([]);
  });

  it("reads host details only when the gateway offers them", async () => {
    const without = mountDevices();
    await without.load();
    expect(callCount(without.request, "system.info")).toBe(0);
  });

  it("shows host details", async () => {
    const page = mountDevices({ methods: ["system.info"] });
    await page.load();
    await vi.waitFor(() => expect(page.store.systemInfo()).toEqual({ hostname: "host" }));
  });
});

describe("DevicesPageStore pairing decisions", () => {
  it("marks a request while its approval runs and reloads after it", async () => {
    const held = Promise.withResolvers<unknown>();
    const page = mountDevices({
      request: devicesRequest({ "device.pair.approve": () => held.promise }),
    });
    await page.load();
    const reads = callCount(page.request, "device.pair.list");
    page.store.approveDevice("request-1");
    expect([...page.store.decidingRequestIds()]).toEqual(["request-1"]);
    held.resolve({});
    await vi.waitFor(() => expect(page.store.decidingRequestIds().size).toBe(0));
    expect(callCount(page.request, "device.pair.list")).toBe(reads + 1);
  });

  it.each(["reconnect", "navigation"])("forgets a pending approval on %s", async (cause) => {
    const page = mountDevices({
      request: devicesRequest({ "node.pair.approve": () => new Promise(() => {}) }),
    });
    await page.load();
    page.store.approveNode("request-1");
    expect(page.store.decidingRequestIds().size).toBe(1);
    if (cause === "reconnect") {
      page.publish({ phase: "reconnecting" });
    } else {
      page.navigate("usage");
    }
    expect(page.store.decidingRequestIds().size).toBe(0);
  });

  it("opens the pairing dialog of the shell for connected administrators only", () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    page.store.openPairing();
    expect(page.openDevicePairSetup).toHaveBeenCalledTimes(1);
    page.publish({ hello: devicesHello(["operator.read", "operator.pairing"]) });
    page.store.openPairing();
    page.publish({ phase: "reconnecting", hello: devicesHello(ALL_SCOPES) });
    page.store.openPairing();
    expect(page.openDevicePairSetup).toHaveBeenCalledTimes(1);
  });

  it("sends no approval without pairing access", async () => {
    const page = mountDevices({ scopes: ["operator.read"] });
    await page.load();
    page.store.approveDevice("request-1");
    expect(callCount(page.request, "device.pair.approve")).toBe(0);
  });
});

describe("DevicesPageStore exec approvals", () => {
  it("keeps an edited policy through a reconnect of the same client", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    page.store.patchExecApprovals(["defaults", "security"], "full");
    page.publish({ phase: "reconnecting" });
    page.publish({ phase: "connected", hello: devicesHello(ALL_SCOPES) });
    await vi.waitFor(() => expect(page.store.execApprovals().execApprovalsLoading).toBe(false));
    expect(page.store.execApprovals()).toMatchObject({
      execApprovalsDirty: true,
      execApprovalsForm: { defaults: { security: "full" } },
    });
  });

  it("saves the draft and shows the saved notice for a moment", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    vi.useFakeTimers();
    page.store.patchExecApprovals(["defaults", "security"], "full");
    const saving = page.store.saveExecApprovals();
    expect(page.store.execApprovals().execApprovalsSaving).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    await saving;
    expect(page.request).toHaveBeenCalledWith("exec.approvals.set", {
      file: { version: 1, defaults: { security: "full" } },
      baseHash: "initial",
    });
    expect(page.store.execApprovals()).toMatchObject({
      execApprovalsSaving: false,
      execApprovalsDirty: false,
      execApprovalsSavedNotice: true,
    });
    await vi.advanceTimersByTimeAsync(2400);
    expect(page.store.execApprovals().execApprovalsSavedNotice).toBe(false);
  });

  it("keeps the draft and the reason after a rejected save", async () => {
    const page = mountDevices({
      scopes: ALL_SCOPES,
      request: devicesRequest({
        "exec.approvals.set": () => {
          throw new Error("policy changed");
        },
      }),
    });
    await page.load();
    page.store.patchExecApprovals(["defaults", "security"], "full");
    await page.store.saveExecApprovals();
    expect(page.store.execApprovals()).toMatchObject({
      execApprovalsDirty: true,
      execApprovalsSaving: false,
      execApprovalsSavedNotice: false,
    });
    expect(page.store.execApprovals().execApprovalsError).toContain("policy changed");
  });

  it("retires a pending save when the gateway is replaced", async () => {
    const page = mountDevices({
      scopes: ALL_SCOPES,
      request: devicesRequest({ "exec.approvals.set": () => new Promise(() => {}) }),
    });
    await page.load();
    page.store.patchExecApprovals(["defaults", "security"], "full");
    const saving = page.store.saveExecApprovals();
    page.publish({
      client: gatewayClient(async (method) => responseFor(method)),
      hello: devicesHello(ALL_SCOPES),
    });
    await saving;
    expect(page.store.execApprovals().execApprovalsSaving).toBe(false);
  });

  it("loads the policy of a chosen node, and none until one is chosen", async () => {
    const page = mountDevices({ scopes: ALL_SCOPES });
    await page.load();
    page.request.mockClear();
    await expect(page.store.selectExecApprovalsTarget("node")).resolves.toBe(true);
    expect(page.store.execApprovalsTarget()).toEqual({ kind: "node", nodeId: null });
    expect(page.request).not.toHaveBeenCalled();
    await page.store.selectExecApprovalsTarget("node", "node-1");
    await vi.waitFor(() =>
      expect(page.store.execApprovals().execApprovalsForm).toEqual({ version: 1 }),
    );
    expect(page.request).toHaveBeenCalledWith("exec.approvals.node.get", { nodeId: "node-1" });
  });
});

describe("DevicesPageStore queued refresh", () => {
  it("reads the nodes again when an event arrives during a read", async () => {
    const page = mountDevices();
    await page.load();
    const slow = Promise.withResolvers<unknown>();
    page.request.mockImplementation(async (method) =>
      method === "node.list" ? slow.promise : responseFor(method),
    );
    const before = callCount(page.request, "node.list");
    page.emitEvent("node.pair.resolved");
    page.emitEvent("node.pair.resolved");
    expect(callCount(page.request, "node.list")).toBe(before + 1);
    page.request.mockImplementation(async (method) =>
      method === "node.list"
        ? { nodes: [{ nodeId: "node-2", displayName: "New" }] }
        : responseFor(method),
    );
    slow.resolve({ nodes: [] });
    await vi.waitFor(() =>
      expect(page.store.nodes().map(({ nodeId }) => nodeId)).toEqual(["node-2"]),
    );
    expect(callCount(page.request, "node.list")).toBe(before + 2);
  });
});

describe("DevicesPageStore bindings and config", () => {
  it("writes and removes a default or agent binding", () => {
    const { store, config } = mountDevices({ scopes: ALL_SCOPES });
    store.bindNode("node-1");
    expect(config.patchForm).toHaveBeenCalledWith(["tools", "exec", "node"], "node-1");
    store.bindNode(null, "main");
    expect(config.agentEntry).toHaveBeenCalledWith("main", { ensure: false });
    expect(config.removeFormValue).toHaveBeenCalledWith([
      "agents",
      "entries",
      "main",
      "tools",
      "exec",
      "node",
    ]);
  });

  it("writes no binding without admin access", () => {
    const { store, config } = mountDevices();
    store.bindNode("node-1");
    expect(config.patchForm).not.toHaveBeenCalled();
  });

  it("refreshes config in the background without holding the inventory", async () => {
    const page = mountDevices();
    page.config.refresh.mockReturnValue(new Promise<undefined>(() => {}));
    await page.load();
    expect(page.config.refresh).toHaveBeenCalledWith({ background: true });
    expect(page.store.inventoryReady()).toBe(true);
  });

  it("surfaces a failed config read and retries it", async () => {
    let fail = true;
    const request = devicesRequest({
      "config.get": () => {
        if (fail) {
          throw new Error("config read failed");
        }
        return { valid: true, hash: "h1", config: { tools: {} }, raw: "{}" };
      },
    });
    const page = mountDevices({
      request,
      scopes: ALL_SCOPES,
      runtimeConfig: (gateway) => {
        const capability = createRuntimeConfigCapability(gateway);
        onTestFinished(() => capability.dispose());
        return capability;
      },
    });
    await page.load();
    await vi.waitFor(() => expect(page.store.configError()).toContain("config read failed"));
    expect(page.store.configForm()).toBeNull();
    fail = false;
    page.store.reloadConfig();
    await vi.waitFor(() => expect(page.store.configForm()).toEqual({ tools: {} }));
    expect(page.store.configError()).toBeNull();
    expect(page.store.savedConfig()).toEqual({ tools: {} });
    // A later failure keeps the bindings on screen, but nothing may trust them as saved.
    fail = true;
    page.store.reloadConfig();
    await vi.waitFor(() => expect(page.store.savedConfig()).toBeNull());
    expect(page.store.configForm()).toEqual({ tools: {} });
    expect(page.store.configError()).toBeNull();
  });
});

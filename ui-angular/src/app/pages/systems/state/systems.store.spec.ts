import { TestBed } from "@angular/core/testing";
import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import {
  gatewayHello,
  mockDocumentVisibility,
} from "../../../core/adapters/testing/gateway-fixture";
import { readSystemsChart } from "./systems-machine-model";
import type { SystemsStore } from "./systems.store";
import {
  cleanupSystems,
  cloud,
  emptyHistory,
  environment,
  host,
  type HostStats,
  laptop,
  node,
  nodeStats,
  offline,
  open,
  present,
  settle,
  setupHost,
  systemInfo,
  SYSTEMS_METHODS,
  systemsHarness,
} from "./testing/systems-fixture";

afterEach(cleanupSystems);

const chart = (store: SystemsStore, id: string) =>
  store.machine()?.charts.find((entry) => entry.id === id);
const reading = (store: SystemsStore, id: string) => {
  const entry = chart(store, id);
  return entry && readSystemsChart(entry, null).value;
};
const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name);

describe("inventory", () => {
  it("opens on the fleet and follows the selected machine", async () => {
    const test = systemsHarness(
      () => [host, laptop, offline],
      () => [node("laptop", nodeStats({ cpuModel: "Apple M5 Max" })), node("offline")],
    );
    await open(test);
    const { store } = test;
    expect(store.title()).toBe("Command center");
    expect(store.subtitle().text).toContain("Live");
    const fleet = store.fleet();
    expect(names(fleet.cards)).toEqual(["Test Gateway", "Laptop"]);
    expect(fleet.cards[1]).toMatchObject({ chip: "Apple M5 Max", busyPercent: 25, load: 2 });
    expect(fleet).toMatchObject({ onlineCount: 2, machineCount: 3, inviteMachine: false });
    expect(fleet.totals).toMatchObject({ cores: 12, load: 2.5, busyPercent: 21 });
    expect(names(fleet.offline)).toEqual(["Offline laptop"]);
    expect(store.sidebar().summary).toBe("2 online · 12 cores");
    expect(store.machine()).toBeNull();

    store.select(laptop.id);
    expect(store.title()).toBe("Laptop");
    expect(store.subtitle()).toMatchObject({ status: "available", kind: "Paired device" });
    expect(reading(store, "load")).toBe("2.00");
    expect(store.machine()?.chips).toContain("Apple M5 Max");
    store.selectOverview();
    expect(store.overviewSelected()).toBe(true);
  });

  it("does not count SSH machines as online", async () => {
    const test = systemsHarness(
      () => [host, environment("node:ssh:Cedar", "node", "Cedar")],
      () => [],
    );
    await open(test);
    expect(test.store.fleet()).toMatchObject({ onlineCount: 1, machineCount: 2 });
    test.store.select("node:ssh:Cedar");
    expect(test.store.subtitle()).toMatchObject({ kind: null });
    expect(test.store.subtitle().text).toContain("Connects when a command runs");
  });

  it("keeps loaded devices while a failed refresh is retried", async () => {
    let read: () => EnvironmentSummary[] | Promise<EnvironmentSummary[]> = () => [host, cloud];
    const test = systemsHarness(() => read());
    await open(test);
    const { store } = test;
    const loaded = store.inventory();
    const pending = Promise.withResolvers<EnvironmentSummary[]>();
    read = () => pending.promise;
    const refresh = store.refresh();
    expect(store.inventoryPending()).toBe(true);
    pending.reject(new Error("Inventory unavailable"));
    await refresh;
    await settle();
    expect(store.inventoryError()).toBe("Inventory unavailable");
    expect(store.inventory()).toBe(loaded);
    read = () => [host, cloud, offline];
    const retry = store.refresh();
    expect(store.inventoryError()).toBeNull();
    await retry;
    expect(store.rows()).toHaveLength(3);
  });

  it("reports an offline gateway before the first inventory arrived", async () => {
    const test = systemsHarness(() => Promise.reject(new Error("Device inventory unavailable")));
    present(test.store);
    await settle();
    expect(test.store.inventoryError()).toBe("Device inventory unavailable");
    expect(test.store.inventory()).toBeNull();
    test.source.publish({ phase: "reconnecting" });
    expect(test.store.connected()).toBe(false);
    expect(test.store.subtitle().text).toBe("Devices can refresh once the Gateway reconnects.");
    test.handlers["environments.list"] = () => ({ environments: [host] });
    test.source.publish({ phase: "connected" });
    await settle();
    expect(test.store.rows()).toHaveLength(1);
    expect(test.store.inventoryError()).toBeNull();
  });

  it("waits while hidden and catches up when shown", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const setVisibility = mockDocumentVisibility("hidden");
    let rows = [host, cloud];
    const test = systemsHarness(() => rows);
    present(test.store);
    await settle();
    expect(test.request).not.toHaveBeenCalled();
    setVisibility("visible");
    await settle();
    expect(test.store.rows()).toHaveLength(2);
    setVisibility("hidden");
    rows = [host];
    test.emit("presence", {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect(test.calls("environments.list")).toHaveLength(1);
    setVisibility("visible");
    await settle();
    expect(test.store.rows()).toHaveLength(1);
  });

  it("polls readings, and devices only while one is starting or stopping", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    let rows = [host, cloud];
    const test = systemsHarness(() => rows);
    const page = present(test.store);
    await settle();
    const poll = async () => {
      await vi.advanceTimersByTimeAsync(15_000);
      await settle();
    };
    await poll();
    expect(test.calls("system.info")).toHaveLength(2);
    expect(test.calls("environments.list")).toHaveLength(1);
    rows = [host, { ...cloud, status: "starting" }];
    test.emit("config.changed", {});
    await settle();
    await poll();
    expect(test.calls("environments.list")).toHaveLength(3);
    page.close();
    const sent = test.request.mock.calls.length;
    await poll();
    expect(test.request.mock.calls).toHaveLength(sent);
    expect(test.events.size).toBe(0);
  });

  it("re-reads devices when a session placement changes, and only then", async () => {
    const test = systemsHarness();
    await open(test);
    const place = (placement: unknown) =>
      test.emit("sessions.changed", { sessionKey: "agent:main:cloud", placement });
    place(null);
    test.emit("sessions.changed", { sessionKey: "agent:main:cloud", reason: "send" });
    expect(test.calls("environments.list")).toHaveLength(1);
    place({ state: "active", environmentId: cloud.id });
    expect(test.calls("environments.list")).toHaveLength(2);
    await settle();
    place({ state: "active", environmentId: cloud.id, updatedAtMs: 2 });
    expect(test.calls("environments.list")).toHaveLength(2);
  });
});

describe("lifetime", () => {
  it("drops a read that settles after the page left, and keeps choices for the next visit", async () => {
    const delayed = Promise.withResolvers<EnvironmentSummary[]>();
    const test = systemsHarness(() => delayed.promise);
    const page = present(test.store);
    test.store.setQuery("cloud");
    test.store.setRange("6h");
    page.presented.set(false);
    TestBed.tick();
    expect(test.calls("environments.list")[0]?.[2]?.signal?.aborted).toBe(true);
    expect(test.store.inventoryPending()).toBe(false);
    delayed.resolve([host]);
    await settle();
    expect(test.store.inventory()).toBeNull();
    page.presented.set(true);
    TestBed.tick();
    await settle();
    expect(test.store.rows()).toHaveLength(1);
    expect(test.store.query()).toBe("cloud");
    expect(test.store.range()).toBe("6h");
  });

  it("reloads for a new account while shown", async () => {
    const test = systemsHarness();
    await open(test);
    test.store.select(cloud.id);
    test.replaceAccount();
    expect(test.store.inventory()).toBeNull();
    expect(test.store.overviewSelected()).toBe(true);
    await settle();
    expect(test.store.rows()).toHaveLength(3);
    expect(test.store.current()).toBe(true);
  });

  it("starts over when the account changed between visits", async () => {
    const test = systemsHarness();
    const page = await open(test);
    test.store.setSortMode("name");
    test.store.select(cloud.id);
    page.close();
    test.replaceAccount();
    const pending = Promise.withResolvers<unknown>();
    test.handlers["environments.list"] = () => pending.promise;
    present(test.store);
    expect(test.store.rows()).toEqual([]);
    expect(test.store.sortMode()).toBe("online-first");
    expect(test.store.overviewSelected()).toBe(true);
    pending.resolve({ environments: [host] });
    await settle();
    expect(test.store.rows()).toHaveLength(1);
  });
});

describe("readings", () => {
  it.each(["system.info", "node.list"])(
    "keeps the last reading through a failed poll of %s and drops it on a failed refresh",
    async (method) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const test = systemsHarness(
        () => [host, laptop],
        () => [node("laptop", nodeStats())],
      );
      const { store } = test;
      present(store);
      await settle();
      store.select(method === "system.info" ? host.id : laptop.id);
      const before = reading(store, "load");
      expect(before).not.toBe("—");
      test.handlers[method] = () => {
        throw new Error("Telemetry unavailable");
      };
      await vi.advanceTimersByTimeAsync(15_000);
      await settle();
      expect(store.readingErrors()).toEqual(["Telemetry unavailable"]);
      expect(reading(store, "load")).toBe(before);
      await store.refresh();
      await settle();
      expect(store.readingErrors()).toEqual(["Telemetry unavailable"]);
      expect(store.machine()?.reporting).toBe(false);
      test.handlers[method] = () =>
        method === "system.info" ? systemInfo : { nodes: [node("laptop", nodeStats())] };
      await store.refresh();
      await settle();
      expect(store.readingErrors()).toEqual([]);
      expect(store.machine()?.reporting).toBe(true);
    },
  );

  it("charts live node reports without another request and leaves gaps", async () => {
    const start = Date.now() - 120_000;
    let row: EnvironmentSummary = laptop;
    const test = systemsHarness(
      () => [host, row],
      () => [node("laptop", nodeStats({ updatedAtMs: start }))],
    );
    await open(test);
    const { store } = test;
    store.select(laptop.id);
    expect(reading(store, "load")).toBe("2.00");
    expect(reading(store, "memory")).toBe("8.0 GB");
    expect(reading(store, "disk")).toBe("256 GB");
    expect(chart(store, "network")).toBeUndefined();
    expect(store.machine()?.collecting).toBe(true);

    const sent = test.request.mock.calls.length;
    const report = (nodeId: string, minutes: number, fields: Partial<HostStats>) =>
      test.emit("node.hostStats", {
        nodeId,
        hostStats: nodeStats({ updatedAtMs: start + minutes * 60_000, ...fields }),
      });
    report("unrelated", 1, { loadAverage: [7, 7, 7] });
    expect(reading(store, "load")).toBe("2.00");
    report("laptop", 1, {
      loadAverage: [4, 2, 1],
      networkRxBytes: 1_000,
      networkTxBytes: 1_000,
    });
    expect(reading(store, "load")).toBe("4.00");
    report("laptop", 2, {
      loadAverage: undefined,
      networkRxBytes: 61_000,
      networkTxBytes: 61_000,
    });
    expect(reading(store, "network")).toBe("2.0 KB/s");
    expect(reading(store, "load")).toBe("—");
    const load = chart(store, "load")!;
    expect(load.lines[0].points.map(({ value }) => value)).toEqual([2, 4, null]);
    expect(readSystemsChart(load, start + 70_000).value).toBe("4.00");
    expect(test.request.mock.calls).toHaveLength(sent);

    row = { ...laptop, status: "unavailable" };
    await store.refresh();
    expect(store.screen()).toMatchObject({ kind: "hint" });
    expect(store.machine()?.stale).toBe(false);
  });

  it("loads stored history once per window, then only newer samples", async () => {
    const now = Date.now();
    const sample = (minutesAgo: number, load: number) => ({
      atMs: now - minutesAgo * 60_000,
      loadAverage: [load, load, load] as [number, number, number],
      memoryTotalBytes: 8_192,
      memoryFreeBytes: 4_096,
    });
    const test = systemsHarness(undefined, undefined, {
      "systems.history": () => ({
        ...emptyHistory(),
        sampledAtMs: now,
        gateway: [sample(3, 1), sample(2, 3), sample(1, 2)],
      }),
    });
    await open(test);
    const windows = () => test.calls("systems.history").map(([, params]) => params);
    expect(windows()).toEqual([{ windowMs: 60 * 60_000 }]);
    expect(test.store.fleet().load.peak?.value).toBe(3);
    test.store.setRange("15m");
    test.store.setRange("1h");
    expect(windows()).toHaveLength(1);
    test.store.setRange("6h");
    await settle();
    expect(windows()[1]).toEqual({ windowMs: 6 * 60 * 60_000 });
    await test.store.refresh();
    await settle();
    expect(windows()[2]).toEqual({ windowMs: 6 * 60 * 60_000, sinceMs: now });
  });

  it("shows a failed history read and retries it", async () => {
    const test = systemsHarness(undefined, undefined, {
      "systems.history": () => {
        throw new Error("history offline");
      },
    });
    await open(test);
    expect(test.store.historyError()).toBe("history offline");
    test.handlers["systems.history"] = emptyHistory;
    test.store.retryHistory();
    expect(test.store.historyError()).toBeNull();
    await settle();
    expect(test.store.historyError()).toBeNull();
    expect(test.calls("systems.history")).toHaveLength(2);
  });

  it("says why earlier readings are missing when the gateway has no history", async () => {
    const test = systemsHarness();
    test.source.publish({
      hello: gatewayHello(SYSTEMS_METHODS.filter((method) => method !== "systems.history")),
    });
    await open(test);
    expect(test.store.historyError()).toBe("this Gateway doesn’t offer stored readings");
    expect(test.calls("systems.history")).toEqual([]);
  });
});

describe("sidebar", () => {
  const rows: EnvironmentSummary[] = [
    host,
    { ...offline, id: "node:delta", label: "Delta laptop" },
    { ...offline, id: "node:zulu", label: "Zulu laptop", status: "available" },
    { ...offline, id: "node:alpha", label: "Álpha" },
    { ...offline, id: "node:beta", label: "Be\u0301ta", status: "available" },
    cloud,
    { ...cloud, id: "worker-starting", label: "Preparing worker", status: "starting" },
    { ...cloud, id: "worker-offline", label: "Retained worker", status: "unavailable" },
  ];

  it("groups, sorts and filters devices without changing the selection", async () => {
    const test = systemsHarness(() => rows);
    await open(test);
    const { store } = test;
    const groups = () => {
      const { machines, workers, offline: away } = store.sidebar();
      return [names(machines), names(workers), names(away)];
    };
    const workers = ["Cloud worker", "Preparing worker", "Retained worker"];
    expect(groups()).toEqual([
      ["Test Gateway", "Be\u0301ta", "Zulu laptop"],
      workers,
      ["Álpha", "Delta laptop"],
    ]);
    expect(store.sidebar().offlineOpen).toBe(false);
    store.select("node:zulu");

    store.setSortMode("name");
    expect(groups()).toEqual([
      ["Álpha", "Be\u0301ta", "Delta laptop", "Test Gateway", "Zulu laptop"],
      workers,
      [],
    ]);
    store.setSortMode("offline-first");
    expect(store.sidebar()).toMatchObject({ offlineFirst: true, offlineOpen: true });
    expect(groups()[1]).toEqual(["Retained worker", "Cloud worker", "Preparing worker"]);
    store.setStatusFilter("offline");
    expect(groups()).toEqual([[], ["Retained worker"], ["Álpha", "Delta laptop"]]);
    store.setStatusFilter("online");
    expect(groups()[1]).toEqual(["Cloud worker"]);
    store.setQuery("  A\u0301LPHA  ");
    expect(store.sidebar().empty).toBe("No devices match your search.");
    store.setStatusFilter("all");
    expect(groups()).toEqual([[], [], ["Álpha"]]);
    store.setQuery("BÉTA");
    expect(groups()[0]).toEqual(["Be\u0301ta"]);
    expect(store.title()).toBe("Zulu laptop");
    expect(test.calls("environments.list")).toHaveLength(1);
  });

  it("folds device folders into one row under their machine", async () => {
    const folder = (id: string, status: EnvironmentSummary["status"] = "available") =>
      environment(id, "worker", "Folder", {
        status,
        worker: {
          providerId: "device",
          profileId: "device:laptop",
          state: "attached",
          ageMs: 1,
          attachedSessionIds: [],
          tunnelStatus: "stopped",
        },
      });
    const test = systemsHarness(
      () => [host, laptop, folder("worker:a"), folder("worker:b"), folder("worker:c", "stopping")],
      () => [node("laptop", nodeStats())],
    );
    await open(test);
    const { workspaces, workers } = test.store.sidebar();
    expect(workspaces).toEqual([{ hostId: laptop.id, count: 2, label: "2 folders on Laptop" }]);
    expect(workers.map(({ id, meta }) => [id, meta])).toEqual([["worker:c", "Stopping"]]);
  });
});

describe("screen", () => {
  const toggle = (detail: unknown) => {
    const event = new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, { detail, cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("shows the desktop on request and keeps a selection that disappears", async () => {
    let rows = [host, cloud];
    const test = systemsHarness(() => rows);
    const page = await open(test);
    const { store } = test;
    store.select(cloud.id);
    expect(store.canViewScreen()).toBe(true);
    expect(store.screenVisible()).toBe(false);
    store.setScreenOpen(true);
    expect(store.screenVisible()).toBe(true);
    expect(store.screen()).toMatchObject({ kind: "ready" });
    rows = [host];
    await store.refresh();
    expect(store.screenVisible()).toBe(false);
    expect(store.selectedId()).toBe(cloud.id);
    expect(store.title()).toBe("This device is no longer listed");

    expect(toggle({ open: true, environmentId: "unknown" })).toBe(true);
    expect(store.selectedId()).toBe("unknown");
    expect(test.calls("environments.list")).toHaveLength(3);
    expect(toggle({ open: false })).toBe(true);
    expect(store.screenRequested()).toBe(false);

    const panel = { handleToggleRequest: vi.fn() };
    const detach = store.attachDesktopPanel(panel);
    toggle({ open: true, environmentId: "unknown" });
    toggle({ open: false });
    expect(panel.handleToggleRequest).toHaveBeenCalledTimes(2);
    detach();
    page.close();
    expect(toggle({ open: true, environmentId: host.id })).toBe(false);
    expect(store.selectedId()).toBe("unknown");
  });

  it.each([
    [[], "You need admin access to view a desktop."],
    [["operator.admin"], "The Gateway isn’t offering desktop access to this device."],
  ])("tells missing permission from a missing service %#", async (scopes, text) => {
    const test = systemsHarness(() => [{ ...host, desktop: true }]);
    await open(test);
    test.store.select(host.id);
    test.source.publish({
      hello: gatewayHello(["environments.list", "node.list", "system.info"], scopes),
    });
    expect(test.store.screen()).toEqual({ kind: "hint", text });
  });

  it("enables the host desktop, reports a rejected write and can retry", async () => {
    const pending = Promise.withResolvers<boolean>();
    const test = systemsHarness(() => [setupHost]);
    await open(test);
    const { store, runtimeConfig } = test;
    vi.spyOn(runtimeConfig, "ensureLoaded").mockResolvedValue();
    const patch = vi.spyOn(runtimeConfig, "patch").mockReturnValueOnce(pending.promise);
    expect(store.canEnableHostDesktop()).toBe(false);
    store.select(host.id);
    expect(store.screen()).toMatchObject({ kind: "setup", action: "enable" });
    expect(store.canEnableHostDesktop()).toBe(true);
    const enabling = store.enableHostDesktop();
    expect(store.enablingHostDesktop()).toBe(true);
    await settle();
    expect(patch).toHaveBeenCalledOnce();
    pending.reject(new Error("Could not be saved"));
    await enabling;
    expect(store.enablingHostDesktop()).toBe(false);
    expect(store.hostDesktopError()).toBe("Could not be saved");
    patch.mockResolvedValueOnce(true);
    const reads = test.calls("environments.list").length;
    await store.enableHostDesktop();
    expect(store.hostDesktopError()).toBeNull();
    expect(test.calls("environments.list")).toHaveLength(reads + 1);
  });

  it("follows the configuration when only its owner publishes", async () => {
    let enabled = true;
    const test = systemsHarness(() => [setupHost], undefined, {
      "config.get": () => ({
        config: { desktop: { host: { enabled } } },
        hash: String(enabled),
        valid: true,
      }),
    });
    await open(test);
    test.store.select(host.id);
    await test.runtimeConfig.refresh();
    expect(test.store.screen()).toMatchObject({
      title: "Desktop access is enabled",
      action: null,
    });
    enabled = false;
    await test.runtimeConfig.refresh();
    expect(test.store.screen()).toMatchObject({ action: "enable" });
  });

  it.each(["selection", "authority", "route", "page"])(
    "cancels pending enablement when the %s changes",
    async (change) => {
      const loaded = Promise.withResolvers<void>();
      const test = systemsHarness(() => [setupHost, cloud]);
      const page = await open(test);
      const { store, runtimeConfig } = test;
      vi.spyOn(runtimeConfig, "ensureLoaded").mockReturnValue(loaded.promise);
      const patch = vi.spyOn(runtimeConfig, "patch");
      store.select(host.id);
      const enabling = store.enableHostDesktop();
      expect(store.hostDesktopBusy()).toBe(true);
      if (change === "selection") {
        store.select(cloud.id);
      } else if (change === "authority") {
        test.source.publish({ hello: gatewayHello(SYSTEMS_METHODS, ["operator.read"]) });
      } else if (change === "route") {
        test.openRoute("/debug");
        await enabling;
        expect(store.enablingHostDesktop()).toBe(false);
        page.close();
      } else {
        page.close();
      }
      loaded.resolve();
      await enabling;
      await settle();
      expect(store.hostDesktopBusy()).toBe(false);
      expect(store.enablingHostDesktop()).toBe(false);
      expect(patch).not.toHaveBeenCalled();
    },
  );
});

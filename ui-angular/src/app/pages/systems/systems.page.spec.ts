import { Component, input, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { selectSidebarContext } from "../../shell/sidebar/session-data/substitutes/sidebar-context-state";
import {
  cleanupSystems,
  cloud,
  emptyHistory,
  environment,
  host,
  laptop,
  node,
  nodeStats,
  offline,
  settle,
  setupHost,
  systemsHarness,
} from "./state/testing/systems-fixture";
import { SystemsPage } from "./systems.page";
import { SYSTEMS_DESKTOP_VIEW } from "./views/desktop-slot";
import { SystemsSidebar } from "./views/systems-sidebar";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
});
afterEach(cleanupSystems);

const text = (root: ParentNode, selector: string) =>
  root.querySelector(selector)?.textContent.replace(/\s+/gu, " ").trim();
const texts = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll(selector)].map((entry) =>
    entry.textContent.replace(/\s+/gu, " ").trim(),
  );
const click = (root: ParentNode, selector: string) =>
  root.querySelector<HTMLElement>(selector)!.click();
const button = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>(".systems-machine")].find(
    (entry) => text(entry, ".systems-machine__name") === name,
  )!;
const reading = (root: ParentNode, metric: string) =>
  text(root, `[data-metric="${metric}"] .systems-chart-row__value strong`);

async function eventually(check: () => void) {
  await vi.waitFor(() => {
    TestBed.tick();
    check();
  });
}

type Harness = ReturnType<typeof systemsHarness>;

async function mount(test: Harness) {
  const fixture = TestBed.createComponent(SystemsPage);
  fixture.componentRef.setInput("routeId", "systems");
  const list = TestBed.createComponent(SystemsSidebar);
  document.body.append(fixture.nativeElement, list.nativeElement);
  await settle();
  const page: HTMLElement = fixture.nativeElement;
  const sidebar: HTMLElement = list.nativeElement;
  return {
    page,
    sidebar,
    store: test.store,
    destroy: () => {
      list.destroy();
      fixture.destroy();
    },
  };
}

async function open(test: Harness) {
  const view = await mount(test);
  await eventually(() => {
    expect(test.store.inventory()).not.toBeNull();
    expect(test.store.inventoryPending()).toBe(false);
  });
  await settle();
  return view;
}

describe("command center", () => {
  it("shows totals, a card for each online machine and the offline devices", async () => {
    const test = systemsHarness(
      () => [host, laptop, offline],
      () => [node("laptop", nodeStats({ cpuModel: "Apple M5 Max" })), node("offline")],
    );
    const { page, sidebar } = await open(test);
    expect(text(page, "h1")).toBe("Command center");
    expect(texts(page, ".systems-card__head strong")).toEqual(["Test Gateway", "Laptop"]);
    const card = page.querySelectorAll<HTMLButtonElement>(".systems-card")[1]!;
    expect(text(card, ".systems-card__chip")).toBe("Apple M5 Max");
    expect(text(card, ".systems-card__percent")).toBe("25%");
    expect(text(card, ".systems-card__busy")).toContain("load 2.00");
    expect(texts(card, ".systems-meter__value")).toEqual(["8.0 GB / 16 GB", "256 GB free"]);
    expect(texts(page, ".systems-band__stats dd").slice(0, 3)).toEqual([
      "2 of 3",
      "12",
      "21% 2.5 cores",
    ]);
    expect(text(page, ".systems-offline-list")).toContain("Offline laptop");
    expect(page.querySelector(".systems-card--add")).toBeNull();

    const overview = sidebar.querySelector<HTMLButtonElement>(".systems-machine--overview")!;
    expect(overview.getAttribute("aria-pressed")).toBe("true");
    expect(text(overview, ".systems-machine__meta")).toBe("2 online · 12 cores");
    expect(text(button(sidebar, "Laptop"), ".systems-machine__busy")).toBe("25%");

    card.click();
    await settle();
    expect(text(page, "h1")).toBe("Laptop");
    expect(reading(page, "load")).toBe("2.00");
    expect(text(page, ".systems-chips")).toContain("Apple M5 Max");
    expect(button(sidebar, "Laptop").getAttribute("aria-pressed")).toBe("true");
    overview.click();
    await settle();
    expect(text(page, "h1")).toBe("Command center");
  });

  it("shows SSH machines on demand without counting them as online or paired", async () => {
    const test = systemsHarness(
      () => [host, environment("node:ssh:Cedar", "node", "Cedar")],
      () => [],
    );
    const { page, sidebar } = await open(test);
    expect(text(page, ".systems-band__stats dd")).toBe("1 of 2");
    expect(texts(page, ".systems-tag")).toEqual(["Gateway", "SSH"]);
    button(sidebar, "Cedar").click();
    await settle();
    expect(text(page, "h1")).toBe("Cedar");
    expect(page.textContent).toContain("Connects when a command runs");
    expect(page.textContent).not.toContain("Paired device");
  });

  it("invites a second machine while only the Gateway is online", async () => {
    const { page } = await open(
      systemsHarness(
        () => [host],
        () => [],
      ),
    );
    expect(page.querySelectorAll(".systems-card")).toHaveLength(1);
    expect(text(page, ".systems-card--add")).toContain("Add a machine");
    expect(page.querySelector(".systems-offline-list")).toBeNull();
  });

  it("retries earlier readings that did not load", async () => {
    const test = systemsHarness(undefined, undefined, {
      "systems.history": () => {
        throw new Error("history offline");
      },
    });
    const { page } = await open(test);
    await eventually(() =>
      expect(text(page, ".systems-history-error")).toContain("history offline"),
    );
    test.handlers["systems.history"] = emptyHistory;
    click(page, ".systems-history-error cds-button");
    await eventually(() => expect(page.querySelector(".systems-history-error")).toBeNull());
  });
});

describe("reading the devices", () => {
  it("shows a skeleton first, says what failed, and waits for a connection", async () => {
    const first = Promise.withResolvers<EnvironmentSummary[]>();
    let read: () => EnvironmentSummary[] | Promise<EnvironmentSummary[]> = () => first.promise;
    const test = systemsHarness(() => read());
    const { page, sidebar } = await mount(test);
    const skeleton = () => page.querySelector('.systems-fleet[aria-busy="true"]');
    expect(skeleton()).not.toBeNull();
    expect(page.querySelector(".systems-card")).toBeNull();
    expect(text(sidebar, '[role="status"]')).toBe("Loading devices…");

    first.reject(new Error("Device inventory unavailable"));
    await eventually(() =>
      expect(text(page, ".systems-callout--error")).toContain("Device inventory unavailable"),
    );
    expect(sidebar.querySelector(".systems-sidebar__empty")).toBeNull();
    expect(sidebar.querySelector(".systems-machine--overview")).toBeNull();
    expect(skeleton()).not.toBeNull();

    test.source.publish({ phase: "reconnecting" });
    await settle();
    expect(text(page, ".systems-state")).toBe("Devices can refresh once the Gateway reconnects.");
    expect(skeleton()).toBeNull();
    expect(page.querySelector(".systems-actions")).toBeNull();

    test.store.setQuery("fleet");
    read = () => [host];
    test.source.publish({ phase: "connected" });
    await eventually(() =>
      expect(text(sidebar, ".systems-sidebar__empty")).toBe("No devices match your search."),
    );
    test.store.setQuery("");
    await settle();
    expect(sidebar.querySelector(".systems-sidebar__empty")).toBeNull();
    expect(button(sidebar, "Test Gateway")).toBeDefined();
  });

  it("keeps the devices while a failed refresh is tried again from its message", async () => {
    let read: () => EnvironmentSummary[] | Promise<EnvironmentSummary[]> = () => [host, cloud];
    const test = systemsHarness(() => read());
    const { page, sidebar } = await open(test);
    const refresh = () => sidebar.querySelector<HTMLButtonElement>(".systems-filter__refresh")!;
    const pending = Promise.withResolvers<EnvironmentSummary[]>();
    read = () => pending.promise;
    refresh().click();
    await settle();
    expect(refresh().disabled).toBe(true);
    pending.reject(new Error("Inventory unavailable"));
    await eventually(() => expect(text(page, '[role="alert"]')).toContain("Inventory unavailable"));
    expect(sidebar.querySelectorAll(".systems-machine")).toHaveLength(3);

    read = () => [host, cloud, offline];
    click(page, '[role="alert"] cds-button');
    await eventually(() => expect(sidebar.querySelectorAll(".systems-machine")).toHaveLength(4));
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it("lists readings that could not be refreshed", async () => {
    const test = systemsHarness(undefined, undefined, {
      "node.list": () => {
        throw new Error("Telemetry unavailable");
      },
    });
    const { page } = await open(test);
    expect(text(page, ".systems-callout")).toContain("Telemetry unavailable");
    expect(text(page, ".systems-callout > summary")).toContain("Couldn’t refresh some device");
    test.handlers["node.list"] = () => ({ nodes: [] });
    await test.store.refresh("manual");
    await eventually(() => expect(page.querySelector(".systems-callout")).toBeNull());
  });
});

describe("machine", () => {
  it("marks one time in every chart while the pointer is over one", async () => {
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
        gateway: [sample(50, 1), sample(48, 3), sample(1, 2)],
      }),
    });
    test.store.select(host.id);
    const { page } = await open(test);
    await eventually(() => expect(test.store.machine()?.charts[0]?.lines[0].points.length).toBe(5));
    expect(reading(page, "load")).toBe("0.50");
    expect(page.querySelector(".cursor")).toBeNull();
    // A pause of more than five minutes breaks the line.
    const path = page.querySelector('[data-metric="load"] path.line')!.getAttribute("d")!;
    expect(path.match(/M/gu)).toHaveLength(2);

    const chart = page.querySelector<HTMLElement>('[data-metric="load"] app-systems-chart')!;
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 96));
    chart.dispatchEvent(new MouseEvent("pointermove", { clientX: 78 }));
    await settle();
    expect(reading(page, "load")).toBe("3.00");
    expect(page.querySelectorAll("svg line.cursor").length).toBe(
      page.querySelectorAll(".systems-chart-row").length,
    );
    chart.dispatchEvent(new MouseEvent("pointerleave"));
    await settle();
    expect(reading(page, "load")).toBe("0.50");
  });

  it("copies the identifier and says so for a moment", async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    const test = systemsHarness(() => [host, laptop]);
    test.store.select(laptop.id);
    const { page } = await open(test);
    const copy = page.querySelector<HTMLButtonElement>(".systems-copy")!;
    expect(copy.title).toBe("node:laptop");
    vi.useFakeTimers();
    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    expect(write).toHaveBeenCalledWith("laptop");
    expect(text(page, ".systems-facts [role='status']")).toBe("Copied");
    await vi.advanceTimersByTimeAsync(1500);
    TestBed.tick();
    expect(text(page, ".systems-facts [role='status']")).toBe("");
    vi.unstubAllGlobals();
  });

  it.each([
    [[], "You need admin access to view a desktop."],
    [["operator.admin"], "The Gateway isn’t offering desktop access to this device."],
  ])("tells missing permission from a missing service %#", async (scopes, hint) => {
    const test = systemsHarness(() => [{ ...host, desktop: true }]);
    test.store.select(host.id);
    const { page } = await open(test);
    test.source.publish({
      hello: gatewayHello(["environments.list", "node.list", "system.info"], scopes),
    });
    await eventually(() => expect(text(page, ".systems-screen")).toContain(hint));
  });

  it("shows that desktop access is being enabled, and what stopped it", async () => {
    const test = systemsHarness(() => [setupHost]);
    const pending = Promise.withResolvers<boolean>();
    vi.spyOn(test.runtimeConfig, "ensureLoaded").mockResolvedValue();
    const patch = vi.spyOn(test.runtimeConfig, "patch").mockReturnValue(pending.promise);
    test.store.select(host.id);
    const { page } = await open(test);
    const enable = page.querySelector<HTMLElement & { disabled: boolean }>(
      ".systems-screen__setup cds-button",
    )!;
    expect(enable.textContent).toContain("Enable desktop access in OpenClaw");
    enable.click();
    enable.click();
    await eventually(() => expect(patch).toHaveBeenCalledOnce());
    expect(enable.disabled).toBe(true);
    expect(enable.textContent).toContain("Enabling");
    pending.reject(new Error("Desktop configuration could not be saved"));
    await eventually(() =>
      expect(text(page, '.systems-screen [role="alert"]')).toContain("could not be saved"),
    );
    expect(enable.disabled).toBe(false);
  });

  it("returns to the command center from a device that is gone", async () => {
    let rows = [host, cloud, offline];
    const test = systemsHarness(() => rows);
    const { page, sidebar } = await open(test);
    button(sidebar, "Cloud worker").click();
    rows = [host, offline];
    await test.store.refresh();
    await settle();
    expect(text(page, "h1")).toBe("This device is no longer listed");
    expect(text(page, ".systems-state p")).toContain("Your selection hasn’t changed.");
    expect(page.querySelector(".systems-actions")).toBeNull();
    click(page, ".systems-state cds-button");
    await settle();
    expect(text(page, "h1")).toBe("Command center");
  });
});

@Component({ selector: "app-test-desktop", template: "{{ requestedSource() }}" })
class TestDesktop {
  readonly embedded = input(false);
  readonly client = input<unknown>();
  readonly available = input(false);
  readonly presented = input(false);
  readonly workspaceControls = input(false);
  readonly suppliedEnvironments = input<readonly EnvironmentSummary[]>([]);
  readonly requestedSource = input<string | null>(null);
  readonly basePath = input("");
  readonly handled = vi.fn();
  static last: TestDesktop | undefined;

  constructor() {
    TestDesktop.last = this;
  }

  handleToggleRequest(event: Event): void {
    this.handled(event);
  }
}

describe("screen", () => {
  const provide = (load: (() => Promise<Type<TestDesktop>>) | null) => [
    { provide: SYSTEMS_DESKTOP_VIEW, useValue: load },
  ];
  const viewButton = (page: ParentNode) =>
    page.querySelector<HTMLButtonElement>(".systems-actions button[appButton]")!;
  const toggle = (detail: object) =>
    window.dispatchEvent(new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, { cancelable: true, detail }));

  it("opens on demand and keeps one view through refreshes", async () => {
    let rows = [host, cloud, offline];
    const test = systemsHarness(
      () => rows,
      undefined,
      {},
      provide(async () => TestDesktop),
    );
    const { page, sidebar } = await open(test);
    button(sidebar, "Cloud worker").click();
    await settle();
    expect(page.querySelector("app-test-desktop")).toBeNull();
    expect(viewButton(page).textContent).toContain("View screen");
    expect(viewButton(page).getAttribute("aria-pressed")).toBe("false");
    viewButton(page).click();
    await eventually(() => expect(page.querySelector("app-test-desktop")).not.toBeNull());
    const element = page.querySelector("app-test-desktop");
    const view = TestDesktop.last!;
    expect(view.embedded()).toBe(true);
    expect(view.presented()).toBe(true);
    expect(view.requestedSource()).toBe(cloud.id);
    expect(view.client()).toBe(test.source.gateway.snapshot.client);
    expect(view.suppliedEnvironments()).toHaveLength(3);

    test.store.setRange("15m");
    await test.store.refresh();
    await settle();
    expect(page.querySelector("app-test-desktop")).toBe(element);
    toggle({ open: true, environmentId: cloud.id });
    expect(view.handled).toHaveBeenCalledOnce();

    rows = [host, offline];
    await test.store.refresh();
    await settle();
    expect(page.querySelector("app-test-desktop")).toBeNull();
    toggle({ open: true, environmentId: "worker-no-longer-known" });
    await settle();
    expect(test.store.selectedId()).toBe("worker-no-longer-known");
    expect(view.handled).toHaveBeenCalledOnce();
  });

  it("shows the panel of the remote desktop for the chosen machine", async () => {
    const observe = vi.fn(() => new Promise(() => {}));
    const test = systemsHarness(undefined, undefined, { "desktop.observe": observe });
    // The list of machines, which is there until the panel connects, names their sessions.
    const sessions = { subscribe: () => () => {}, canonicalListReady: false, state: {} };
    Object.assign(TestBed.inject(APPLICATION_CONTEXT), { sessions });
    test.store.select(cloud.id);
    const { page } = await open(test);
    viewButton(page).click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(page.querySelector(".systems-desktop .bp--embedded")).not.toBeNull();
    }, 10_000);
    await eventually(() => expect(observe).toHaveBeenCalledOnce());
    // The page chooses the machine, so the panel has no list of its own.
    expect(page.querySelector(".desktop-environment")).toBeNull();
    viewButton(page).click();
    await settle();
    expect(page.querySelector("openclaw-desktop-panel")).toBeNull();
  });

  it("says that the desktop cannot be shown, and hides it again", async () => {
    const test = systemsHarness(undefined, undefined, {}, provide(null));
    test.store.select(cloud.id);
    const { page } = await open(test);
    viewButton(page).click();
    await eventually(() =>
      expect(text(page, '.systems-desktop [role="alert"]')).toContain("not available"),
    );
    expect(viewButton(page).textContent).toContain("Hide screen");
    viewButton(page).click();
    await settle();
    expect(page.querySelector(".systems-desktop")).toBeNull();
  });
});

describe("sidebar", () => {
  const rows: EnvironmentSummary[] = [
    host,
    { ...offline, id: "node:delta", label: "Delta laptop" },
    { ...offline, label: "Zulu laptop", status: "available" },
    { ...offline, id: "node:alpha", label: "Álpha" },
    { ...cloud, desktop: false },
  ];
  const group = (sidebar: ParentNode, name: string) =>
    texts(sidebar, `[data-group="${name}"] .systems-machine__name`);
  const choose = async (sidebar: ParentNode, id: string) => {
    click(sidebar, ".systems-filter__sort");
    await overlaySettled();
    TestBed.tick();
    const [, value] = id.split(":");
    const label = { name: "Alphabetical", "offline-first": "Offline first", offline: "Offline" }[
      value!
    ]!;
    const item = [
      ...document.querySelectorAll<HTMLElement>('app-menu [role="menuitemradio"]'),
    ].find((entry) => entry.textContent.trim() === label)!;
    expect(item.getAttribute("aria-checked")).toBe("false");
    item.click();
    await overlaySettled();
    await settle();
  };

  it("groups, sorts and filters without replacing the selected machine", async () => {
    const { page, sidebar } = await open(systemsHarness(() => rows));
    expect(group(sidebar, "machines")).toEqual(["Test Gateway", "Zulu laptop"]);
    expect(group(sidebar, "workers")).toEqual(["Cloud worker"]);
    expect(group(sidebar, "offline")).toEqual(["Álpha", "Delta laptop"]);
    const offlineGroup = () =>
      sidebar.querySelector<HTMLDetailsElement>('details[data-group="offline"]');
    expect(offlineGroup()?.open).toBe(false);
    button(sidebar, "Zulu laptop").click();
    await settle();

    await choose(sidebar, "sort:name");
    expect(group(sidebar, "machines")).toEqual([
      "Álpha",
      "Delta laptop",
      "Test Gateway",
      "Zulu laptop",
    ]);
    expect(offlineGroup()).toBeNull();
    await choose(sidebar, "sort:offline-first");
    expect(texts(sidebar, ".systems-machine__name").slice(0, 3)).toEqual([
      "Command center",
      "Álpha",
      "Delta laptop",
    ]);
    expect(offlineGroup()?.open).toBe(true);
    await choose(sidebar, "status:offline");
    expect(texts(sidebar, ".systems-machine__name")).toEqual([
      "Command center",
      "Álpha",
      "Delta laptop",
    ]);
    expect(sidebar.querySelector(".systems-filter__sort--filtered")).not.toBeNull();
    expect(text(page, "h1")).toBe("Zulu laptop");

    const search = sidebar.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = "  A\u0301LPHA  ";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(texts(sidebar, ".systems-machine__name")).toEqual(["Command center", "Álpha"]);
  });

  it("folds agent workspaces into one row under their machine", async () => {
    const folder = (id: string) =>
      environment(id, "worker", "Folder", {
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
      () => [host, laptop, folder("worker:a"), folder("worker:b")],
      () => [node("laptop", nodeStats())],
    );
    const { sidebar } = await open(test);
    expect(text(sidebar, '[data-group="workspaces"]')).toContain("2 folders on Laptop");
    expect(sidebar.querySelector('[data-group="workers"]')).toBeNull();
    click(sidebar, '[data-group="workspaces"] button');
    expect(test.store.selectedId()).toBe(laptop.id);
  });

  it("keeps the focus on a row that moves", async () => {
    let first = { ...laptop, label: "Alder" };
    const second = { ...offline, status: "available" as const, label: "Birch" };
    const test = systemsHarness(() => [host, first, second]);
    const { sidebar } = await open(test);
    const row = button(sidebar, "Alder");
    row.focus();
    first = { ...first, label: "Willow" };
    await test.store.refresh("manual");
    await settle();
    expect(group(sidebar, "machines")).toEqual(["Test Gateway", "Birch", "Willow"]);
    expect(document.activeElement).toBe(row);
  });
});

it("stands in for the session list while it is open, and stops when it is left", async () => {
  const presented = signal(true);
  let source: RoutePageSource | undefined;
  const test = systemsHarness(undefined, undefined, {}, [
    {
      provide: ROUTE_PAGE,
      useValue: { presented, connect: (next: RoutePageSource) => (source = next) },
    },
  ]);
  const context = () =>
    selectSidebarContext({
      matches: [{ routeId: "systems", status: "success", error: undefined }],
      pendingMatches: [],
    } as unknown as Parameters<typeof selectSidebarContext>[0]);
  expect(context()).toBeUndefined();
  const { destroy } = await open(test);
  expect(context()?.view).toBe(SystemsSidebar);
  expect(source?.status()).toEqual({ kind: "ready" });
  const reads = test.calls("environments.list").length;
  await source?.reload?.();
  expect(test.calls("environments.list")).toHaveLength(reads + 1);

  presented.set(false);
  TestBed.tick();
  expect(test.store.presented()).toBe(false);
  test.emit("presence", {});
  destroy();
  expect(context()).toBeUndefined();
  expect(test.calls("environments.list")).toHaveLength(reads + 1);
});

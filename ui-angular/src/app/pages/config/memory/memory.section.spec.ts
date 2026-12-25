import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { use, waitForText } from "../security/testing/live-config";
import {
  buttonNamed,
  buttonsNamed,
  descriptionOf,
  errorOf,
  press,
  rowTitled,
  selectIn,
  textOf,
} from "../security/testing/settings-rows";
import {
  activeEngine,
  addonStatus,
  addonSwitch,
  committed,
  engineChoices,
  engineRow,
  isSaving,
  memoryAddon as addon,
  memoryEngine as engine,
  renderMemory,
  selectEngine,
  toggleAddon,
  waitForAddon,
} from "./testing/memory-page";

const ACTIVE = "Active memory";
const WIKI = "Memory wiki";
const addons = (active: boolean, wiki: boolean) => [
  addon("active-memory", active),
  addon("memory-wiki", wiki),
];
const lacks = (page: Element, text: string) =>
  waitForSettled(() => expect(page.textContent).not.toContain(text));

describe("the Memory page", () => {
  it("names itself and leads to its tabs by address", async () => {
    const { page, navigate, open } = await renderMemory({ address: "" });
    expect(textOf(page.querySelector("h1"))).toBe("Memory");
    expect(page.querySelector('[role="tabpanel"]')?.id).toBe("memory-settings-panel");
    expect(page.querySelector('[role="tabpanel"]')?.getAttribute("aria-labelledby")).toBe(
      "memory-tab-overview",
    );
    page.querySelector<HTMLElement>("#memory-tab-memories")!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("memory", {
      pathname: "/settings/memory/memories",
    });
    expect(page.querySelector("app-memory-settings")).toBeNull();
    open("/settings");
    expect(page.querySelector("app-memory-settings")).not.toBeNull();
    expect(page.querySelector("app-config-editor")).not.toBeNull();
  });

  it.each(["", "/memories"])("says that a plugin cannot draw its part at %j", async (address) => {
    const { page, loadSettingsView, open } = await renderMemory({ address });
    await waitForText(page, "Settings presentation requires one packaged owner.", '[role="alert"]');
    expect(loadSettingsView).toHaveBeenCalledExactlyOnceWith(
      { section: "memory", panel: address ? "memories" : "overview" },
      expect.any(AbortSignal),
    );
    const signal = loadSettingsView.mock.calls[0]![1];
    open("/settings");
    expect(signal.aborted).toBe(true);
    expect(page.textContent).not.toContain("packaged owner");
  });

  it("says why the import of Knowledge is not shown", async () => {
    const failed = { pluginId: "knowledge", message: "Synthetic plugin UI failure" };
    const { page, publishConfig, setScopes } = await renderMemory({
      address: "",
      pluginErrors: [failed],
    });
    expect(page.textContent).not.toContain(failed.message);
    publishConfig({ configForm: { plugins: { slots: { memory: "knowledge" } } } });
    expect(page.textContent).toContain(failed.message);
    setScopes(["operator.read"]);
    expect(page.textContent).not.toContain(failed.message);
  });
});

describe("the tabs that the plugin of the engine draws", () => {
  const packaged = { address: "", packaged: true };
  const latest = <T>(views: readonly T[]) => views.at(-1)!;

  it("follows the agent, and stays through a reconnect of the same client", async () => {
    const { agents, disconnect, reconnect, replaceClient, settingsViews } =
      await renderMemory(packaged);
    await waitForSettled(() => expect(settingsViews).toHaveLength(1));
    expect(latest(settingsViews).snapshot.agentId).toBe("main");
    const first = latest(settingsViews);
    agents.set("research");
    expect(first.context.signal.aborted).toBe(true);
    await waitForSettled(() => expect(settingsViews).toHaveLength(2));
    const current = latest(settingsViews);
    expect(current.snapshot.agentId).toBe("research");
    const epoch = current.snapshot.connectionEpoch;
    disconnect();
    expect(current.snapshot.connected).toBe(false);
    reconnect();
    expect(current.snapshot.connected).toBe(true);
    expect(current.snapshot.connectionEpoch).toBeGreaterThan(epoch);
    expect(current.context.signal.aborted).toBe(false);
    expect(settingsViews).toHaveLength(2);
    replaceClient();
    expect(current.context.signal.aborted).toBe(true);
    await waitForSettled(() => expect(settingsViews).toHaveLength(3));
  });

  it("gives another engine another view, and tells engines of one name apart", async () => {
    const { settingsViews, publishConfig } = await renderMemory({
      ...packaged,
      config: { plugins: { slots: { memory: "engine-a" } } },
      catalog: [engine("engine-a", true, "Archive"), engine("engine-b", true, "Archive")],
    });
    await waitForSettled(() =>
      expect(latest(settingsViews)?.snapshot.engine).toMatchObject({
        kind: "pinned",
        id: "engine-a",
        label: "Archive (engine-a)",
        availability: "enabled",
      }),
    );
    const first = latest(settingsViews);
    publishConfig({ configForm: { plugins: { slots: { memory: "engine-b" } } } });
    await waitForSettled(() => expect(latest(settingsViews).snapshot.engine.id).toBe("engine-b"));
    expect(first.context.signal.aborted).toBe(true);
  });

  it("tells the view when the catalog has arrived", async () => {
    const catalog = createDeferred<{ plugins: [] }>();
    const { settingsViews } = await renderMemory({
      ...packaged,
      config: { plugins: { slots: { memory: "synthetic-memory" } } },
      listCatalog: () => catalog.promise,
    });
    await waitForSettled(() =>
      expect(latest(settingsViews)?.snapshot.engine.availability).toBe("loading"),
    );
    catalog.resolve({ plugins: [] });
    await waitForSettled(() =>
      expect(latest(settingsViews).snapshot.engine.availability).toBe("missing"),
    );
    expect(settingsViews).toHaveLength(1);
  });

  it("leads the retired dreams tab to the overview", async () => {
    const { navigate, settingsViews } = await renderMemory({ ...packaged, address: "/memories" });
    await waitForSettled(() => expect(settingsViews).toHaveLength(1));
    latest(settingsViews).context.navigate("dreams");
    expect(navigate).toHaveBeenCalledExactlyOnceWith("memory", { pathname: "/settings/memory" });
  });

  it("ends callbacks and calls when the address of the same tab changes", async () => {
    const reply = createDeferred<unknown>();
    const { open, settingsViews } = await renderMemory({
      ...packaged,
      address: "?filter=first",
      request: async (method) => (method === "settings.test" ? reply.promise : {}),
    });
    await waitForSettled(() => expect(settingsViews).toHaveLength(1));
    const first = latest(settingsViews);
    const rejected = expect(first.context.request("settings.test")).rejects.toThrow();
    open("?filter=second");
    expect(first.context.signal.aborted).toBe(true);
    expect(() => first.context.navigate("settings")).toThrow();
    reply.resolve("obsolete");
    await rejected;
    await waitForSettled(() => expect(settingsViews).toHaveLength(2));
    expect(latest(settingsViews).snapshot.routeIntent).toContain("filter=second");
  });

  it.each([
    { tab: "", change: "client" },
    { tab: "/memories", change: "method catalog" },
    { tab: "/memories", change: "agent" },
  ])("ends callbacks and calls at once when the $change changes", async ({ tab, change }) => {
    const reply = createDeferred<unknown>();
    const { agents, calls, replaceClient, setMethods, settingsViews } = await renderMemory({
      ...packaged,
      address: tab,
      methods: ["memory.search", "agents.workspace.get"],
      request: async (method) => (method === "settings.test" ? reply.promise : {}),
    });
    await waitForSettled(() => expect(settingsViews).toHaveLength(1));
    const { context } = latest(settingsViews);
    const rejected = expect(context.request("settings.test")).rejects.toThrow();
    if (change === "client") {
      replaceClient();
    } else if (change === "agent") {
      agents.set("research");
    } else {
      setMethods(["memory.search"]);
    }
    expect(context.signal.aborted).toBe(true);
    await expect(context.request("settings.test")).rejects.toThrow();
    reply.resolve("obsolete");
    await rejected;
    expect(calls("settings.test")).toHaveLength(1);
  });

  it("refuses an answer from before a restart of the gateway, and keeps the view", async () => {
    const reply = createDeferred<unknown>();
    let calls = 0;
    const { setBootId, settingsViews } = await renderMemory({
      ...packaged,
      request: async (method) =>
        method === "settings.test" ? (calls++ ? "current" : reply.promise) : {},
    });
    await waitForSettled(() => expect(settingsViews).toHaveLength(1));
    const { context } = latest(settingsViews);
    const rejected = expect(context.request("settings.test")).rejects.toThrow("connection changed");
    setBootId("memory-boot-b");
    reply.resolve("obsolete");
    await rejected;
    expect(context.signal.aborted).toBe(false);
    await expect(context.request("settings.test")).resolves.toBe("current");
    expect(settingsViews).toHaveLength(1);
  });
});

describe("the memory engine", () => {
  const twoEngines = [engine("memory-core", true), engine("other", false)];

  it("defaults to the owner of the slot and offers to enable it", async () => {
    const { page, setEnabled } = await renderMemory({
      catalog: [
        engine("memory-lancedb", true, "Memory LanceDB"),
        engine("memory-core", false, "memory-core"),
      ],
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("memory-core"));
    expect(engineChoices(page).map(({ label }) => label)).toEqual([
      "OpenClaw Memory",
      "Memory LanceDB",
      "Off",
    ]);
    expect(page.textContent).toContain("This engine is disabled");
    use(page, "Enable");
    await waitForSettled(() =>
      expect(setEnabled).toHaveBeenCalledExactlyOnceWith("memory-core", true),
    );
  });

  it("keeps a configured engine that is not installed, and marks it", async () => {
    const { page } = await renderMemory({
      config: { plugins: { slots: { memory: "retired-memory" } } },
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("retired-memory"));
    expect(engineChoices(page).map(({ label }) => label)).toEqual([
      "retired-memory (Unavailable)",
      "Off",
    ]);
  });

  it("saves Off, and waits for that before it enables an engine again", async () => {
    const writes = createDeferred<void>();
    const { page, patchForm, publishConfig, runExternalMutation, setEnabled } = await renderMemory({
      config: { plugins: { slots: { memory: "memory-lancedb" } } },
      catalog: [engine("memory-core", false), engine("memory-lancedb", true)],
      waitForPendingWrites: () => writes.promise,
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("memory-lancedb"));
    selectEngine(page, "");
    expect(patchForm).toHaveBeenCalledExactlyOnceWith(["plugins", "slots", "memory"], "none");
    expect(setEnabled).not.toHaveBeenCalled();

    publishConfig({ configForm: { plugins: { slots: { memory: "none" } } } });
    expect(activeEngine(page)).toBe("");
    selectEngine(page, "memory-core");
    expect(activeEngine(page)).toBe("memory-core");
    await waitForSettled(() => expect(runExternalMutation).toHaveBeenCalledOnce());
    expect(setEnabled).not.toHaveBeenCalled();
    writes.resolve();
    await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
  });

  it("goes back when the gateway refuses, and says so in its row", async () => {
    let attempts = 0;
    const retry = createDeferred<unknown>();
    const { page } = await renderMemory({
      catalog: twoEngines,
      setEnabled: () =>
        attempts++ === 0 ? Promise.reject(new Error("engine rejected")) : retry.promise,
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("memory-core"));
    selectEngine(page, "other");
    expect(isSaving(page, "Memory engine")).toBe(true);
    await waitForSettled(() =>
      expect(errorOf(engineRow(page))).toBe(
        "Couldn’t change the memory engine. Try again. engine rejected",
      ),
    );
    expect(activeEngine(page)).toBe("memory-core");
    expect(isSaving(page, "Memory engine")).toBe(false);
    selectEngine(page, "other");
    expect(errorOf(engineRow(page))).toBe("");
    retry.resolve(committed("other", true));
    await waitForSettled(() => expect(isSaving(page, "Memory engine")).toBe(false));
  });

  it("ignores the selected engine and a gateway that allows no changes", async () => {
    const { page, runExternalMutation, patchForm } = await renderMemory({
      listCatalog: async () => ({ plugins: twoEngines, mutationAllowed: false }),
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("memory-core"));
    expect(selectIn(engineRow(page)).disabled).toBe(true);
    expect(addonSwitch(page, ACTIVE)).toBeNull();
    expect(runExternalMutation).not.toHaveBeenCalled();
    expect(patchForm).not.toHaveBeenCalled();
  });
});

describe("the add-ons", () => {
  it("are always there, in their order, also without a catalog", async () => {
    const reply = createDeferred<{ plugins: [] }>();
    const { page, disconnect } = await renderMemory({ listCatalog: () => reply.promise });
    const rows = () =>
      [ACTIVE, WIKI].map((label) => [
        descriptionOf(rowTitled(page, label)),
        addonStatus(page, label),
      ]);
    expect(rows()).toEqual([
      ["active-memory", "Loading…"],
      ["memory-wiki", "Loading…"],
    ]);
    expect(engineRow(page).textContent).not.toContain("Reconnect");
    reply.resolve({ plugins: [] });
    await waitForSettled(() => expect(addonStatus(page, ACTIVE)).toBe("Unknown"));
    disconnect();
    expect(rows()).toEqual([
      ["active-memory", "Unknown"],
      ["memory-wiki", "Unknown"],
    ]);
    expect(descriptionOf(engineRow(page))).toBe("Reconnect to change the memory engine.");
  });

  it.each(["connection", "plugin publication"])(
    "drop a catalog that a newer %s superseded",
    async (change) => {
      const first = createDeferred<{ plugins: ReturnType<typeof addon>[] }>();
      const second = createDeferred<{ plugins: ReturnType<typeof addon>[] }>();
      const { page, reconnect, publishPlugins } = await renderMemory({
        listCatalog: (call) => (call === 0 ? first : second).promise,
      });
      if (change === "connection") reconnect();
      else publishPlugins(1);
      expect(addonStatus(page, ACTIVE)).toBe("Loading…");
      second.resolve({ plugins: [addon("active-memory", true)] });
      await waitForAddon(page, ACTIVE, true);
      first.resolve({ plugins: [addon("active-memory", false)] });
      await first.promise;
      flush();
      expect(addonSwitch(page, ACTIVE)?.toggled).toBe(true);
    },
  );

  it("recover from a failed catalog and stay through a new one", async () => {
    const next = createDeferred<{ plugins: ReturnType<typeof addon>[] }>();
    const { page, publishPlugins } = await renderMemory({
      listCatalog: async (call) => {
        if (call === 0) throw new Error("catalog unavailable");
        return call === 1
          ? { plugins: [engine("memory-core", true), addon("active-memory", true)] }
          : next.promise;
      },
    });
    await waitForSettled(() => expect(addonStatus(page, ACTIVE)).toBe("Unknown"));
    publishPlugins(1);
    await waitForAddon(page, ACTIVE, true);
    const control = addonSwitch(page, ACTIVE);
    const list = selectIn(engineRow(page));
    publishPlugins(2);
    expect(addonSwitch(page, ACTIVE)).toBe(control);
    next.resolve({ plugins: [engine("memory-core", true), addon("active-memory", false)] });
    await waitForAddon(page, ACTIVE, false);
    expect(addonSwitch(page, ACTIVE)).toBe(control);
    expect(selectIn(engineRow(page))).toBe(list);
  });

  it("only show their state without operator.admin", async () => {
    const { page } = await renderMemory({
      catalog: addons(true, false),
      scopes: ["operator.read"],
    });
    await waitForSettled(() => expect(addonStatus(page, ACTIVE)).toBe("Enabled"));
    expect(addonStatus(page, WIKI)).toBe("Disabled");
    expect(addonSwitch(page, ACTIVE)).toBeNull();
    expect(page.querySelector("#memoryPage\\.importMemory")).toBeNull();
    expect(page.textContent).toContain("You need admin access to import memory.");
    const link = page.querySelector<HTMLAnchorElement>("a.memory-page__nav-row");
    expect(link?.textContent).toContain("All plugins");
    expect(link?.getAttribute("href")).toBe("/plugins?category=memory");
  });

  it("are not asked for without operator.read", async () => {
    const { page, calls, publishPlugins } = await renderMemory({
      catalog: addons(true, false),
      scopes: ["operator.sessions.read"],
    });
    expect(addonStatus(page, ACTIVE)).toBe("Unknown");
    publishPlugins(1);
    expect(calls("plugins.list")).toHaveLength(0);
  });

  it("carry the agent of the settings to the import", async () => {
    const { page, agents } = await renderMemory();
    const href = () =>
      page.querySelector('[id="memoryPage.importMemory"]')?.getAttribute("href") ?? "";
    expect(href()).toMatch(/\/memory-import\?agent=main$/u);
    agents.set("research");
    expect(href()).toMatch(/\?agent=research$/u);
  });

  it("explain what they do with Knowledge", async () => {
    const { page } = await renderMemory({
      config: { plugins: { slots: { memory: "knowledge" } } },
      catalog: addons(true, true),
    });
    await waitForAddon(page, ACTIVE, true);
    expect(descriptionOf(rowTitled(page, ACTIVE))).toContain("Recalls relevant Knowledge records");
    expect(descriptionOf(rowTitled(page, WIKI))).toContain("Knowledge records");
  });

  it("ignore the older of two reloads after parallel changes", async () => {
    const first = createDeferred<{ plugins: ReturnType<typeof addon>[] }>();
    const second = createDeferred<{ plugins: ReturnType<typeof addon>[] }>();
    const { page, calls } = await renderMemory({
      listCatalog: async (call) =>
        call === 0 ? { plugins: addons(true, false) } : (call === 1 ? first : second).promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    toggleAddon(page, WIKI);
    await waitForSettled(() => expect(calls("plugins.list")).toHaveLength(3));
    second.resolve({ plugins: addons(false, true) });
    await waitForSettled(() => expect(isSaving(page, WIKI)).toBe(false));
    first.resolve({ plugins: addons(false, false) });
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
    expect(addonSwitch(page, WIKI)?.toggled).toBe(true);
    expect(addonSwitch(page, ACTIVE)?.toggled).toBe(false);
  });

  it("read again when a change from before a reconnect comes through", async () => {
    const change = createDeferred<unknown>();
    const { page, calls, reconnect, setEnabled } = await renderMemory({
      listCatalog: async (call) => ({ plugins: addons(call < 2, false) }),
      setEnabled: () => change.promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
    reconnect();
    await waitForSettled(() => expect(calls("plugins.list")).toHaveLength(2));
    change.resolve(committed("active-memory", false));
    await waitForSettled(() => expect(calls("plugins.list")).toHaveLength(3));
    await waitForAddon(page, ACTIVE, false);
  });

  it("keep a warning of the running gateway until it starts again", async () => {
    const warning = "Review memory-wiki settings.";
    let changes = 0;
    const { page, reconnect, publishPlugins, setBootId } = await renderMemory({
      listCatalog: async (call) => ({ plugins: addons(true, call > 0) }),
      setEnabled: async (id, enabled) => {
        if (changes++ > 0) throw new Error("follow-up rejected");
        return committed(id, enabled, [warning]);
      },
    });
    await waitForAddon(page, WIKI, false);
    toggleAddon(page, WIKI);
    await waitForText(page, warning);
    expect(descriptionOf(rowTitled(page, "Needs attention"))).toBe(warning);
    await waitForSettled(() => expect(isSaving(page, WIKI)).toBe(false));
    toggleAddon(page, WIKI);
    await waitForText(page, "follow-up rejected");
    expect(page.textContent).toContain(warning);

    reconnect();
    await waitForAddon(page, WIKI, true);
    expect(page.textContent).toContain(warning);
    publishPlugins(2);
    expect(page.textContent).toContain(warning);
    setBootId("memory-boot-b");
    expect(page.textContent).not.toContain(warning);
  });

  it("show an error in the row it belongs to, and only until the next try", async () => {
    const retry = createDeferred<unknown>();
    let attempts = 0;
    const { page } = await renderMemory({
      catalog: addons(true, false),
      setEnabled: () =>
        attempts++ === 0 ? Promise.reject(new Error("enablement rejected")) : retry.promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    await waitForSettled(() =>
      expect(errorOf(rowTitled(page, ACTIVE))).toBe(
        "Couldn’t update Active memory. Try again. enablement rejected",
      ),
    );
    expect(errorOf(rowTitled(page, WIKI))).toBe("");
    expect(addonSwitch(page, ACTIVE)?.toggled).toBe(true);
    expect(isSaving(page, ACTIVE)).toBe(false);
    toggleAddon(page, ACTIVE);
    expect(errorOf(rowTitled(page, ACTIVE))).toBe("");
    expect(addonSwitch(page, ACTIVE)?.toggled).toBe(false);
    retry.resolve(committed("active-memory", false));
  });

  it("clear a warning after a later change of the same one", async () => {
    let enabled = true;
    let attempts = 0;
    const { page } = await renderMemory({
      listCatalog: async () => ({ plugins: [addon("active-memory", enabled)] }),
      setEnabled: async (id, next) => {
        enabled = next;
        return committed(id, next, attempts++ === 0 ? ["Earlier runtime warning."] : []);
      },
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    await waitForText(page, "Earlier runtime warning.");
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
    toggleAddon(page, ACTIVE);
    await lacks(page, "Earlier runtime warning.");
    await waitForAddon(page, ACTIVE, true);
  });
});

describe("a change of an add-on", () => {
  it("can finish while another one is still running", async () => {
    const first = createDeferred<unknown>();
    const second = createDeferred<unknown>();
    const { page, runExternalMutation, setEnabled } = await renderMemory({
      catalog: addons(true, false),
      setEnabled: (id) => (id === "active-memory" ? first : second).promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    toggleAddon(page, WIKI);
    await waitForSettled(() => expect(runExternalMutation).toHaveBeenCalledTimes(2));
    expect(addonSwitch(page, ACTIVE)?.toggled).toBe(false);
    expect(addonSwitch(page, WIKI)?.toggled).toBe(true);
    await waitForSettled(() =>
      expect(setEnabled).toHaveBeenCalledExactlyOnceWith("active-memory", false),
    );
    first.resolve(committed("active-memory", false, ["Review active-memory settings."]));
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
    expect(isSaving(page, WIKI)).toBe(true);
    second.resolve(committed("memory-wiki", true, ["Review memory-wiki settings."]));
    await waitForText(page, "Review memory-wiki settings.");
    expect(page.textContent).toContain("Review active-memory settings.");
  });

  it("says nothing after the page is gone", async () => {
    const change = createDeferred<unknown>();
    const { page, fixture, calls, setEnabled, finish } = await renderMemory({
      catalog: addons(true, false),
      setEnabled: () => change.promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
    fixture.destroy();
    change.resolve(committed("active-memory", false));
    await finish();
    expect(calls("plugins.list")).toHaveLength(1);
  });

  it.each(["reconnect", "boot", "admin scope", "read-only catalog"] as const)(
    "is not sent any more when %s changes while it waits",
    async (change) => {
      const writes = createDeferred<void>();
      let mutationAllowed = true;
      const memory = await renderMemory({
        listCatalog: async () => ({ plugins: [addon("active-memory", true)], mutationAllowed }),
        waitForPendingWrites: () => writes.promise,
      });
      const { page, runExternalMutation, setEnabled } = memory;
      await waitForAddon(page, ACTIVE, true);
      toggleAddon(page, ACTIVE);
      expect(runExternalMutation).toHaveBeenCalledOnce();
      if (change === "reconnect") memory.reconnect();
      else if (change === "boot") memory.setBootId("memory-boot-b");
      else if (change === "admin scope") memory.setScopes(["operator.read"]);
      else {
        mutationAllowed = false;
        memory.publishPlugins(1);
        await waitForSettled(() => expect(addonSwitch(page, ACTIVE)).toBeNull());
      }
      writes.resolve();
      await memory.finish();
      flush();
      expect(setEnabled).not.toHaveBeenCalled();
      expect(page.textContent).not.toContain("Couldn’t update Active memory");
    },
  );

  it.each(["admin scope", "read-only catalog"] as const)(
    "has no say any more after %s changed while it ran",
    async (change) => {
      const old = createDeferred<unknown>();
      let calls = 0;
      let mutationAllowed = true;
      const memory = await renderMemory({
        listCatalog: async () => ({ plugins: [addon("active-memory", true)], mutationAllowed }),
        setEnabled: async (id, enabled) => (calls++ === 0 ? old.promise : committed(id, enabled)),
      });
      const { page, setEnabled } = memory;
      const allow = (allowed: boolean) => {
        if (change === "admin scope") {
          memory.setScopes([allowed ? "operator.admin" : "operator.read"]);
        } else {
          mutationAllowed = allowed;
          memory.publishPlugins(allowed ? 2 : 1);
        }
      };
      await waitForAddon(page, ACTIVE, true);
      toggleAddon(page, ACTIVE);
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
      allow(false);
      await waitForSettled(() => expect(addonSwitch(page, ACTIVE)).toBeNull());
      allow(true);
      await waitForAddon(page, ACTIVE, true);
      toggleAddon(page, ACTIVE);
      old.reject(new Error("retired add-on failure"));
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledTimes(2));
      await memory.finish();
      flush();
      expect(page.textContent).not.toContain("retired add-on failure");
    },
  );

  it.each(["queued", "in flight"])("goes on, %s, while plugins change", async (phase) => {
    const writes = createDeferred<void>();
    const reply = createDeferred<unknown>();
    const { page, publishPlugins, runExternalMutation, setEnabled } = await renderMemory({
      catalog: [addon("active-memory", true)],
      waitForPendingWrites: () => writes.promise,
      setEnabled: () => reply.promise,
    });
    await waitForAddon(page, ACTIVE, true);
    toggleAddon(page, ACTIVE);
    if (phase === "in flight") {
      writes.resolve();
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
    }
    publishPlugins(1);
    publishPlugins(1);
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(true));
    expect(setEnabled).toHaveBeenCalledTimes(phase === "queued" ? 0 : 1);
    writes.resolve();
    await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
    reply.resolve(committed("active-memory", false, ["Review active-memory settings."]));
    await waitForText(page, "Review active-memory settings.");
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
    expect(runExternalMutation).toHaveBeenCalledOnce();
  });

  it.each(["add-on", "engine"] as const)(
    "of a new connection stays busy when the old %s change ends",
    async (kind) => {
      const first = createDeferred<unknown>();
      const second = createDeferred<unknown>();
      let calls = 0;
      const isEngine = kind === "engine";
      const label = isEngine ? "Memory engine" : ACTIVE;
      const id = isEngine ? "other" : "active-memory";
      const memory = await renderMemory({
        catalog: [
          engine("memory-core", true),
          engine("other", false),
          addon("active-memory", true),
        ],
        setEnabled: () => (calls++ === 0 ? first : second).promise,
      });
      const { page, setEnabled } = memory;
      const change = () => (isEngine ? selectEngine(page, "other") : toggleAddon(page, ACTIVE));
      await waitForAddon(page, ACTIVE, true);
      change();
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
      memory.reconnect();
      await waitForAddon(page, ACTIVE, true);
      expect(isSaving(page, label)).toBe(false);
      change();
      first.resolve(committed(id, isEngine));
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledTimes(2));
      await waitForSettled(() => expect(memory.calls("plugins.list")).toHaveLength(3));
      expect(isSaving(page, label)).toBe(true);
      expect(page.textContent).not.toContain("Couldn’t change the memory engine");
      second.resolve(committed(id, isEngine));
      await waitForSettled(() => expect(isSaving(page, label)).toBe(false));
    },
  );

  it.each(["memory-boot-b", undefined])(
    "brings no warning from before the gateway started as %s",
    async (bootId) => {
      const reply = createDeferred<unknown>();
      const memory = await renderMemory({
        catalog: [addon("active-memory", true)],
        setEnabled: () => reply.promise,
      });
      const { page, setEnabled } = memory;
      await waitForAddon(page, ACTIVE, true);
      toggleAddon(page, ACTIVE);
      await waitForSettled(() => expect(setEnabled).toHaveBeenCalledOnce());
      memory.setBootId(bootId);
      await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
      reply.resolve(committed("active-memory", false, ["Old boot runtime warning."]));
      await memory.finish();
      await waitForSettled(() => expect(memory.calls("plugins.list")).toHaveLength(3));
      flush();
      expect(page.textContent).not.toContain("Old boot runtime warning.");
      expect(page.textContent).not.toContain("Couldn’t update Active memory");
    },
  );

  it.each([
    [ACTIVE, WIKI],
    ["engine", ACTIVE],
    [ACTIVE, "engine"],
    [ACTIVE, "reconnect"],
  ])("clears the refresh warning of %s when %s reads the settings again", async (first, second) => {
    let refreshes = 0;
    const memory = await renderMemory({
      catalog: [engine("memory-core", true), engine("other", false), ...addons(true, false)],
      refresh: async () => {
        if (refreshes++ === 0) throw new Error("previous authoritative refresh failed");
      },
      setEnabled: async (id, enabled) =>
        committed(id, enabled, id === "active-memory" ? ["Review active-memory settings."] : []),
    });
    const { page } = memory;
    const change = (what: string) =>
      what === "engine" ? selectEngine(page, "other") : toggleAddon(page, what);
    await waitForAddon(page, ACTIVE, true);
    change(first);
    await waitForText(page, "previous authoritative refresh failed");
    if (first === "engine") {
      expect(rowTitled(page, "Needs attention")).not.toBeNull();
      expect(page.textContent).not.toContain("Couldn’t change the memory engine");
    }
    if (second === "reconnect") memory.reconnect();
    else change(second);
    await lacks(page, "previous authoritative refresh failed");
    if (first === ACTIVE) expect(page.textContent).toContain("Review active-memory settings.");
  });

  it("waits its turn behind an engine at the real configuration owner", async () => {
    const engineReply = createDeferred<unknown>();
    const addonReply = createDeferred<unknown>();
    let config = { plugins: { slots: { memory: "memory-core" } } };
    const { page, runExternalMutation, setEnabled } = await renderMemory({
      realConfig: true,
      methods: ["config.get", "config.set", "config.schema.lookup"],
      listCatalog: async () => ({
        plugins: [
          engine("memory-core", true),
          engine("other", config.plugins.slots.memory === "other"),
          addon("active-memory", false),
        ],
      }),
      request: async (method) =>
        method === "config.get"
          ? { config, sourceConfig: config, hash: "memory-actions", valid: true, issues: [] }
          : { type: "object" },
      setEnabled: async (id) => {
        if (id !== "other") return addonReply.promise;
        const result = await engineReply.promise;
        config = { plugins: { slots: { memory: "other" } } };
        return result;
      },
    });
    await waitForSettled(() => expect(activeEngine(page)).toBe("memory-core"));
    selectEngine(page, "other");
    expect(activeEngine(page)).toBe("other");
    expect(page.textContent).not.toContain("This engine is disabled");
    toggleAddon(page, ACTIVE);
    expect(runExternalMutation).toHaveBeenCalledTimes(2);
    expect(addonSwitch(page, ACTIVE)?.toggled).toBe(true);
    expect(isSaving(page, ACTIVE)).toBe(true);
    engineReply.resolve(committed("other", true));
    await waitForSettled(() => expect(setEnabled).toHaveBeenCalledWith("active-memory", true));
    await waitForSettled(() => expect(isSaving(page, "Memory engine")).toBe(false));
    expect(activeEngine(page)).toBe("other");
    expect(selectIn(engineRow(page)).disabled).toBe(false);
    expect(isSaving(page, ACTIVE)).toBe(true);
    expect(page.textContent).not.toContain("This engine is disabled");
    addonReply.resolve(committed("active-memory", true));
    await waitForSettled(() => expect(isSaving(page, ACTIVE)).toBe(false));
  });
});

describe("the switch to Knowledge", () => {
  const catalog = [
    engine("memory-core", true),
    { ...engine("knowledge", false), origin: "bundled" },
  ];
  const SWITCH = "Switch to Knowledge";

  it("is asked for once at a time, and a refusal goes with the settings it is about", async () => {
    const requests: unknown[] = [];
    const writes = createDeferred<void>();
    const { page, fixture, refresh, publishConfig } = await renderMemory({
      address: "",
      catalog,
      waitForPendingWrites: () => writes.promise,
      request: async (method, params) => {
        if (method !== "memory.knowledgeImport.start") return {};
        requests.push(params);
        if (requests.length === 2) throw new Error("Settings changed");
        return { blocked: requests.length === 1 ? "sessions" : null };
      },
    });
    const save = (hash: string) => publishConfig({ configSnapshot: configSnapshot({}, hash) });
    await waitForText(page, SWITCH);
    use(page, SWITCH);
    const running = buttonNamed(page, "Switching to Knowledge…");
    expect(running.getAttribute("aria-busy")).toBe("true");
    expect(page.querySelector("app-plugin-memory-panel")).toBeNull();
    press(running);
    writes.resolve();
    await waitForText(page, "Keep Memory Core to search past conversations", '[role="alert"]');
    expect(page.textContent).toContain("Can’t switch to Knowledge");
    expect(buttonsNamed(page, "Try again")).toHaveLength(0);
    expect(requests).toEqual([{ baseHash: "hash-1" }]);

    save("stale-settings");
    expect(page.textContent).not.toContain("Keep Memory Core");
    use(page, SWITCH);
    await waitForText(page, "Couldn’t switch to Knowledge");
    expect(refresh).toHaveBeenLastCalledWith({ background: true });
    expect(buttonsNamed(page, "Try again")).toHaveLength(1);

    save("new-settings");
    refresh.mockRejectedValueOnce(new Error("Settings unavailable"));
    use(page, SWITCH);
    await waitForText(page, "The switch was saved");
    expect(page.textContent).toContain("Check your memory import");
    expect(buttonsNamed(page, SWITCH)).toHaveLength(0);

    save("later-settings");
    refresh.mockImplementationOnce(async () => fixture.destroy());
    use(page, SWITCH);
    await waitForSettled(() => expect(requests).toHaveLength(4));
    expect(requests).toEqual(
      ["hash-1", "stale-settings", "new-settings", "later-settings"].map((baseHash) => ({
        baseHash,
      })),
    );
  });

  it.each([
    ["without admin access", { scopes: ["operator.read"] }],
    ["when Knowledge is refused", { config: { plugins: { deny: ["knowledge"] } } }],
    [
      "when Knowledge is off",
      { config: { plugins: { entries: { knowledge: { enabled: false } } } } },
    ],
    ["with another engine", { config: { plugins: { slots: { memory: "knowledge" } } } }],
    ["when the gateway does not bring Knowledge", { catalog: [engine("memory-core", true)] }],
  ])("is not offered %s", async (_name, options) => {
    const { page, calls } = await renderMemory({ address: "", catalog, ...options });
    await waitForSettled(() => expect(calls("plugins.list")).toHaveLength(1));
    await waitForText(page, "packaged owner");
    expect(page.textContent).not.toContain(SWITCH);
  });
});

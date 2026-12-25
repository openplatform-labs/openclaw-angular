import { describe, expect, it } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import {
  cloudConfig,
  createCloudServer,
  machineProfile,
  mountProfiles,
  mountReady,
  settle,
  waitFor,
  type Catalog,
  type MountedProfiles,
} from "./testing/cloud-workers-fixture";

const operatingSystems = [
  { id: "linux", label: "Linux", default: true },
  { id: "macos", label: "macOS" },
  { id: "windows/wsl2", label: "Windows (WSL2)" },
  { id: "future-os", label: "Future OS", disabledReason: "Upgrade the worker provider." },
];
const machines = [
  { id: "standard", label: "Standard", os: "linux", default: true },
  { id: "large", label: "Large", os: "linux" },
  { id: "windows-build", label: "Windows build", os: "windows/wsl2" },
];

function advertise(entry: Partial<Catalog[number]> = {}): Catalog {
  return [{ id: "worker", providerId: "crabbox", operatingSystems, machines, ...entry }];
}

function workerServer(catalog: Catalog = advertise(), settings = {}) {
  const server = createCloudServer(cloudConfig({ worker: machineProfile("standard", settings) }));
  server.catalog = () => catalog;
  return server;
}

async function openWorker(server = workerServer()): Promise<MountedProfiles> {
  const page = await mountReady(server);
  await waitFor(() => expect(page.state.profileStatus("worker")).toBe("advertised"));
  expect(page.edit("worker")).toBe(true);
  return page;
}

const CUSTOM = { value: "__custom_class__", label: "Custom device class…" };
const classes = ({ state }: MountedProfiles) =>
  state.machineClassChoice.options().map((option) => option.value);

describe("availability", () => {
  it("tells loading, advertised and unavailable profiles apart", async () => {
    const pending = Promise.withResolvers<Catalog>();
    const server = createCloudServer(
      cloudConfig({ worker: machineProfile(), other: machineProfile() }),
    );
    server.catalog = () => pending.promise;
    const { state } = await mountReady(server);
    expect(state.profileStatus("worker")).toBe("loading");
    pending.resolve(advertise());
    await waitFor(() => expect(state.profileStatus("worker")).toBe("advertised"));
    expect(state.profileStatus("other")).toBe("unavailable");
  });

  it("reports a failed first read", async () => {
    const server = workerServer();
    server.catalog = () => Promise.reject(new Error("Synthetic catalog unavailable"));
    const { state } = await mountReady(server);
    await waitFor(() =>
      expect(state.catalogError()).toBe(
        "Couldn’t load cloud device profiles. Try again. Synthetic catalog unavailable",
      ),
    );
    expect(state.profileStatus("worker")).toBe("unavailable");
  });

  it("retires a pending catalog when permissions change on the same connection", async () => {
    const pending = Promise.withResolvers<Catalog>();
    const server = workerServer();
    server.catalog = () => pending.promise;
    const { state, source, catalogCalls } = await mountReady(server);
    await waitFor(() => expect(catalogCalls().length).toBeGreaterThan(0));
    const options = catalogCalls().at(-1)?.[2];
    if (!(options instanceof Object && "signal" in options)) {
      throw new Error("The catalog request cannot be cancelled");
    }
    expect(options.signal).toMatchObject({ aborted: false });
    source.publish({ hello: gatewayHello([]) });
    await waitFor(() => expect(options.signal).toMatchObject({ aborted: true }));
    expect(state.profileStatus("worker")).toBe("unavailable");
    pending.resolve(advertise());
    await settle();
    expect(state.profileStatus("worker")).toBe("unavailable");
    expect(state.catalogError()).toBeNull();
  });

  it("does not read the catalog without admin access", async () => {
    const server = workerServer();
    const { state, catalogCalls } = await mountProfiles(server, {
      hello: gatewayHello(["config.patch", "environments.list"], ["operator.read"]),
    });
    await waitFor(() => expect(state.profiles()).toHaveLength(1));
    await settle();
    expect(catalogCalls()).toEqual([]);
    expect(state.profileStatus("worker")).toBe("unavailable");
  });
});

describe("refresh", () => {
  it("keeps the draft through an unapplied save, a failure and a retry", async () => {
    const server = workerServer();
    const page = await openWorker(server);
    const { state, runtimeConfig, catalogCalls } = page;
    const choice = state.machineClassChoice;
    state.patchDraft({ ttl: "9h" });
    expect(choice.showPicker()).toBe(true);
    const refresh = async (hash: string) => {
      const pending = Promise.withResolvers<Catalog>();
      server.catalog = () => pending.promise;
      server.hash = hash;
      server.appliedHash = undefined;
      const before = catalogCalls().length;
      await runtimeConfig.refresh();
      await waitFor(() => expect(catalogCalls().length).toBeGreaterThan(before));
      return pending;
    };

    const calls = catalogCalls().length;
    server.appliedHash = server.hash;
    server.hash = "saved-but-not-applied";
    await runtimeConfig.refresh();
    await waitFor(() => expect(choice.showPicker()).toBe(false));
    expect(catalogCalls()).toHaveLength(calls);

    const failing = await refresh("second");
    expect(choice.showPicker()).toBe(false);
    expect(choice.showInput()).toBe(true);
    choice.input("vendor-refresh");
    expect(state.profileStatus("worker")).toBe("advertised");
    failing.reject(new Error("Synthetic catalog unavailable"));
    await waitFor(() => expect(state.catalogError()).toContain("Synthetic catalog unavailable"));
    expect(state.draft()).toMatchObject({ ttl: "9h", machineClass: "vendor-refresh" });

    const retry = await refresh("third");
    expect(state.catalogError()).toContain("Synthetic catalog unavailable");
    retry.resolve(advertise());
    await waitFor(() => expect(state.catalogError()).toBeNull());
    expect(state.profileStatus("worker")).toBe("advertised");
    expect(state.draft()).toMatchObject({ ttl: "9h", machineClass: "vendor-refresh" });
    // The input the user types in stays, beside the classes that are known again.
    expect(choice.showPicker()).toBe(true);
    expect(choice.showInput()).toBe(true);
    expect(choice.selected()).toBe(CUSTOM.value);
  });

  it("ignores a late answer for an earlier configuration", async () => {
    const server = workerServer();
    const first = Promise.withResolvers<Catalog>();
    server.catalog = () => first.promise;
    const { state, runtimeConfig, catalogCalls } = await mountReady(server);
    await waitFor(() => expect(catalogCalls().length).toBeGreaterThan(0));
    const calls = catalogCalls().length;
    server.catalog = () => advertise({ id: "other" });
    server.hash = "second";
    await runtimeConfig.refresh();
    await waitFor(() => expect(catalogCalls().length).toBeGreaterThan(calls));
    first.resolve(advertise());
    await settle();
    expect(state.profileStatus("other")).toBe("advertised");
    expect(state.profileStatus("worker")).toBe("unavailable");
  });
});

describe("operating system", () => {
  it("lists systems the provider disabled without letting them be chosen", async () => {
    const { state } = await openWorker();
    expect(state.operatingSystemOptions()).toEqual([
      { value: "", label: "Provider default", disabled: false },
      { value: "linux", label: "Linux", disabled: false },
      { value: "macos", label: "macOS", disabled: false },
      { value: "windows/wsl2", label: "Windows (WSL2)", disabled: false },
      { value: "future-os", label: "Future OS — Upgrade the worker provider.", disabled: true },
    ]);
    state.selectOperatingSystem("macos");
    state.selectOperatingSystem("future-os");
    expect(state.draft().target).toBe("macos");
    state.selectOperatingSystem("");
    expect(state.draft().target).toBe("");
  });

  it("is hidden for a single system, but keeps a target that is no longer advertised", async () => {
    const linux = advertise({ operatingSystems: operatingSystems.slice(0, 1) });
    const single = await openWorker(workerServer(linux));
    expect(single.state.showOperatingSystem()).toBe(false);
    expect(single.state.operatingSystemDisabled()).toBe(true);
    single.state.patchDraft({ target: "retired-os" });
    expect(single.state.showOperatingSystem()).toBe(true);
    expect(single.state.operatingSystemDisabled()).toBe(false);
    expect(single.state.operatingSystemOptions().at(-1)).toEqual({
      value: "retired-os",
      label: "retired-os",
      disabled: false,
    });
  });
});

describe("machine class", () => {
  it("offers the classes of the draft's system and saves the choice", async () => {
    const page = await openWorker();
    const { state, server, edit, runtimeConfig } = page;
    const choice = state.machineClassChoice;
    expect(choice.options()).toEqual([
      { value: "standard", label: "Standard" },
      { value: "large", label: "Large" },
      CUSTOM,
    ]);
    expect(choice.selected()).toBe("standard");
    expect(choice.showInput()).toBe(false);
    choice.select("large");
    expect(state.draft().machineClass).toBe("large");
    state.selectOperatingSystem("windows/wsl2");
    expect(classes(page)).toEqual(["windows-build", "large", CUSTOM.value]);
    choice.select("windows-build");
    await state.saveProfile();
    expect(JSON.parse(server.patches[0]?.raw ?? "")).toMatchObject({
      cloudWorkers: {
        profiles: { worker: { settings: { class: "windows-build", target: "windows/wsl2" } } },
      },
    });

    // Saved but not applied: the catalog may not describe this configuration.
    await waitFor(() => expect(edit("worker")).toBe(true));
    expect(choice.showPicker()).toBe(false);
    expect(choice.showInput()).toBe(true);
    expect(state.draft().machineClass).toBe("windows-build");
    await runtimeConfig.refresh();
    await waitFor(() => expect(choice.showPicker()).toBe(true));
    expect(choice.selected()).toBe("windows-build");
  });

  it("keeps a custom class when the backend changes", async () => {
    const { state } = await openWorker();
    const choice = state.machineClassChoice;
    const focused = choice.focusRequests();
    choice.select(CUSTOM.value);
    expect(choice.focusRequests()).toBe(focused + 1);
    expect(choice.selected()).toBe(CUSTOM.value);
    expect(choice.showInput()).toBe(true);
    expect(state.draft().machineClass).toBe("standard");
    choice.input("provider-special");
    state.patchDraft({ backend: "other-provider" });
    expect(choice.showPicker()).toBe(false);
    expect(choice.showInput()).toBe(true);
    expect(state.draft().machineClass).toBe("provider-special");
    expect(choice.focusRequests()).toBe(focused + 1);

    // Another visit to the editor starts with the list again.
    state.closeEditor();
    state.editProfile(state.profiles()[0]!);
    expect(choice.showInput()).toBe(false);
    expect(choice.selected()).toBe("standard");
  });

  it("never confuses a class with the entry for custom ones", async () => {
    const page = await openWorker(
      workerServer(advertise({ machines: [{ id: CUSTOM.value, label: "Odd", os: "linux" }] })),
    );
    expect(classes(page)).toEqual([CUSTOM.value, "standard", `${CUSTOM.value}_`]);
    page.state.machineClassChoice.select(CUSTOM.value);
    expect(page.state.draft().machineClass).toBe(CUSTOM.value);
    expect(page.state.machineClassChoice.showInput()).toBe(false);
  });

  it.each([
    ["all classes share one system", ["macos", "macos"], ["a", "b"]],
    ["classes differ in system", ["macos", "linux"], []],
    ["a class names no system", ["macos", undefined], ["a", "b"]],
  ])("resolves the provider default without advertised systems when %s", async (_, os, offered) => {
    const page = await openWorker(
      workerServer(
        advertise({
          operatingSystems: [],
          machines: ["a", "b"].map((id, index) => ({
            id,
            label: id,
            ...(os[index] ? { os: os[index] } : {}),
          })),
        }),
      ),
    );
    expect(page.state.machineClassChoice.showPicker()).toBe(offered.length > 0);
    expect(classes(page)).toEqual([...offered, "standard", CUSTOM.value]);
  });

  it("does not guess the system after a saved target is cleared", async () => {
    const page = await openWorker(workerServer(advertise(), { target: "windows/wsl2" }));
    expect(classes(page)).toEqual(["windows-build", "standard", CUSTOM.value]);
    page.state.selectOperatingSystem("");
    expect(page.state.machineClassChoice.showPicker()).toBe(false);
  });
});

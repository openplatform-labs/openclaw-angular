import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { DIALOG_REF, type CustomDialogOptions } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { SessionPlacementChoice, type SessionPlacementCatalog } from "./placement-choice";
import {
  provideSessionPlacementDialog,
  showSessionPlacementTargetDialog,
  type SessionPlacementTargetOptions,
} from "./placement-picker";

@Component({ template: "" })
class PlacementView {
  readonly choice = inject(DIALOG_REF).data;
}

type Content = CustomDialogOptions<unknown>["content"];

function install(content: Content = PlacementView) {
  TestBed.configureTestingModule({ providers: [provideSessionPlacementDialog(content)] });
  return TestBed.inject(DialogService);
}

const moveOptions = (options: Partial<SessionPlacementTargetOptions> = {}) => ({
  mode: "move" as const,
  sessionLabel: "Example session",
  activeRun: false,
  loadCatalog: async () => ({ profiles: [], devices: [] }),
  ...options,
});

function open({
  profiles,
  ...options
}: Partial<SessionPlacementTargetOptions> & {
  profiles?: SessionPlacementCatalog["profiles"];
} = {}) {
  const dialogs = install();
  const result = showSessionPlacementTargetDialog(
    moveOptions({
      ...(profiles ? { loadCatalog: async () => ({ profiles, devices: [] }) } : {}),
      ...options,
    }),
  );
  const dialog = dialogs.active();
  if (dialog?.kind !== "custom" || !(dialog.data instanceof SessionPlacementChoice)) {
    throw new Error("The destination dialog is not open");
  }
  onTestFinished(async () => {
    dialog.abort();
    await result;
  });
  return { dialogs, dialog, choice: dialog.data, result };
}

async function openReady(options: Parameters<typeof open>[0] = {}) {
  const opened = open(options);
  await vi.waitFor(() => expect(opened.choice.status()).toBe("ready"));
  return opened;
}

const setting = (choice: SessionPlacementChoice, kind: "os" | "machine") =>
  choice.machineSettings().find((entry) => entry.kind === kind);
const labels = (choice: SessionPlacementChoice, kind: "os" | "machine") =>
  setting(choice, kind)?.choices.map(({ label }) => label);

describe.each(["dispatch", "move", "restart"] as const)("%s machine selection", (mode) => {
  it.each(["smaller", "configured", "explicit"] as const)(
    "submits the shown %s choice",
    async (selectionKind) => {
      const { choice, result } = await openReady({
        mode,
        profiles: [
          {
            id: "cloud",
            providerId: "worker",
            operatingSystems: [{ id: "linux", label: "Linux", default: true }],
            machines: [
              {
                id: "large",
                label: "Large",
                cpu: 32,
                memoryGb: 64,
                default: selectionKind === "configured",
              },
              { id: "small", label: "Small", cpu: 8, memoryGb: 16 },
            ],
          },
        ],
      });
      expect(choice.servers.rows().some(({ key }) => key === "gateway")).toBe(mode !== "dispatch");
      choice.select("cloud:cloud");
      if (selectionKind === "explicit") {
        choice.selectMachineSetting("machine", "large");
      }
      const machineClass = selectionKind === "smaller" ? "small" : "large";
      expect(setting(choice, "machine")?.selectedId).toBe(machineClass);
      expect(setting(choice, "os")).toBeUndefined();
      choice.submit();
      await expect(result).resolves.toEqual({
        kind: "profile",
        profileId: "cloud",
        os: "linux",
        machineClass,
      });
    },
  );
});

describe("destination choice", () => {
  it("ignores a catalog that arrives after cancellation", async () => {
    const catalog = Promise.withResolvers<SessionPlacementCatalog>();
    const { choice, dialogs, result } = open({ loadCatalog: () => catalog.promise });
    choice.cancel();
    await expect(result).resolves.toBeNull();
    expect(dialogs.dialogs()).toEqual([]);
    catalog.resolve({ profiles: [], devices: [] });
    await catalog.promise;
    await Promise.resolve();
    expect(choice.status()).toBe("loading");
  });

  it.each(["Device ID", ""])(
    "retries a failed catalog and names the source, first %j",
    async (label) => {
      const retried = Promise.withResolvers<SessionPlacementCatalog>();
      const loadCatalog = vi
        .fn<SessionPlacementTargetOptions["loadCatalog"]>()
        .mockRejectedValueOnce(new Error("Catalog unavailable"))
        .mockReturnValueOnce(retried.promise);
      const { choice } = open({
        source: { label, target: { kind: "device", deviceId: "device-a" } },
        loadCatalog,
      });
      expect(choice.source()?.label ?? "").toBe(label);
      expect(choice.canSubmit()).toBe(false);
      await vi.waitFor(() => expect(choice.error()).toContain("Catalog unavailable"));
      expect(choice.source()?.label ?? "").toBe(label);

      choice.retry();
      choice.retry();
      expect(loadCatalog).toHaveBeenCalledTimes(2);
      expect(choice.status()).toBe("loading");
      expect(choice.error()).toBeNull();
      retried.resolve({
        profiles: [],
        devices: [
          {
            deviceId: "device-a",
            label: "Desktop",
            facts: [],
            selectable: true,
            listedFirst: true,
          },
        ],
      });
      await vi.waitFor(() => expect(choice.source()?.label).toBe("Desktop"));
      choice.select("device:device-a");
      expect(choice.canSubmit()).toBe(false);
      choice.select("gateway");
      expect(choice.canSubmit()).toBe(true);
    },
  );

  it("orders available destinations by label before blocked ones", async () => {
    const { choice, result } = await openReady({
      gatewayDisabledReason: "Gateway unavailable",
      profileDisabledReason: (profile) => (profile.id === "production" ? "Blocked" : undefined),
      profiles: ["Zulu", "Alpha", "production"].map((id) => ({
        id,
        providerId: "worker",
        ...(id === "production" ? { trust: "persistent" as const } : {}),
      })),
    });
    expect(choice.servers.rows().map(({ key }) => key)).toEqual([
      "cloud:Alpha",
      "cloud:Zulu",
      "cloud:production",
      "gateway",
    ]);
    expect(choice.servers.rows()[2]?.support).toMatch(/^Blocked · ./u);
    expect(choice.focusKey()).toBe("cloud:Alpha");
    choice.select("cloud:production");
    expect(choice.selectedKey()).toBe("");
    choice.select("cloud:Alpha");
    choice.submit();
    await expect(result).resolves.toEqual({ kind: "profile", profileId: "Alpha" });
  });

  it("explains why a device cannot be chosen", async () => {
    const device = { facts: [], listedFirst: false };
    const { choice } = await openReady({
      loadCatalog: async () => ({
        profiles: [],
        devices: [
          { ...device, deviceId: "ready", label: "Studio", selectable: true },
          { ...device, deviceId: "asleep", label: "Laptop", selectable: false },
          {
            ...device,
            deviceId: "old",
            label: "Attic",
            selectable: false,
            disabledReason: "Update required",
          },
        ],
      }),
    });
    expect(
      choice.devices.rows().map(({ label, disabledReason }) => [label, disabledReason]),
    ).toEqual([
      ["Studio", undefined],
      ["Attic", "Update required"],
      ["Laptop", expect.stringMatching(/./u)],
    ]);
  });

  it("limits machines to the selected operating system", async () => {
    const { choice, result } = await openReady({
      profiles: [
        {
          id: "aws",
          providerId: "crabbox",
          operatingSystems: [
            { id: "linux", label: "Linux", default: true },
            { id: "windows/wsl2", label: "Windows (WSL2)" },
          ],
          machines: [
            { id: "tiny", label: "Linux tiny", os: "linux", default: true },
            { id: "fast", label: "Linux fast", os: "linux" },
            { id: "tiny", label: "Windows tiny", os: "windows/wsl2", default: true },
            { id: "portable", label: "Portable" },
          ],
        },
      ],
    });
    choice.select("cloud:aws");
    expect(setting(choice, "machine")?.selectedId).toBe("tiny");
    expect(labels(choice, "machine")).toEqual(["Linux tiny", "Linux fast", "Portable"]);
    choice.selectMachineSetting("machine", "fast");
    expect(setting(choice, "machine")?.selectedId).toBe("fast");
    expect(setting(choice, "os")?.selectedId).toBe("linux");
    choice.selectMachineSetting("os", "windows/wsl2");
    expect(labels(choice, "machine")).toEqual(["Windows tiny", "Portable"]);
    expect(setting(choice, "machine")?.selectedId).toBe("tiny");
    choice.selectMachineSetting("machine", "portable");
    choice.submit();
    await expect(result).resolves.toEqual({
      kind: "profile",
      profileId: "aws",
      os: "windows/wsl2",
      machineClass: "portable",
    });
  });

  it.each([undefined, "Gateway unavailable"])(
    "needs an explicit choice and respects the Gateway blocker %s",
    async (gatewayDisabledReason) => {
      const { choice, dialogs } = await openReady({ gatewayDisabledReason });
      expect(choice.servers.rows()[0]?.disabledReason).toBe(gatewayDisabledReason);
      expect(choice.selectedKey()).toBe("");
      choice.submit();
      expect(dialogs.dialogs()).toHaveLength(1);
      choice.select("gateway");
      expect(choice.canSubmit()).toBe(gatewayDisabledReason === undefined);
    },
  );

  it.each([
    ["removed OS", "windows", "small", false, false],
    ["removed machine", "linux", "retired", false, false],
    ["disabled OS", "windows", "small", true, false],
    ["supported nondefault machine", "linux", "large", false, true],
  ] as const)(
    "reconciles %s with the current catalog",
    async (_name, sourceOs, machineClass, disabledOs, unchanged) => {
      const { choice, result } = await openReady({
        source: {
          label: "cloud",
          target: { kind: "profile", profileId: "cloud", os: sourceOs, machineClass },
        },
        profiles: [
          {
            id: "cloud",
            providerId: "worker",
            operatingSystems: [
              { id: "linux", label: "Linux", default: !disabledOs },
              ...(disabledOs
                ? [{ id: "windows", label: "Windows", default: true, disabledReason: "Blocked" }]
                : []),
            ],
            machines: [
              { id: "small", label: "Small", os: "linux", default: true },
              ...(unchanged ? [{ id: "large", label: "Large", os: "linux" }] : []),
            ],
          },
        ],
      });
      choice.select("cloud:cloud");
      if (disabledOs) {
        choice.selectMachineSetting("os", "windows");
        expect(setting(choice, "os")?.selectedId).toBe("linux");
      }
      if (unchanged) {
        expect(setting(choice, "machine")?.selectedId).toBe("large");
        expect(choice.canSubmit()).toBe(false);
        choice.selectMachineSetting("machine", "small");
      } else {
        expect(labels(choice, "machine")).toEqual(["Small"]);
      }
      expect(choice.canSubmit()).toBe(true);
      choice.submit();
      await expect(result).resolves.toEqual({
        kind: "profile",
        profileId: "cloud",
        os: "linux",
        machineClass: "small",
      });
    },
  );

  it("leaves the machine to a required profile", async () => {
    const { choice, result } = await openReady({
      allowMachineOverrides: false,
      profiles: [
        { id: "cloud", providerId: "worker", machines: [{ id: "small", label: "Small" }] },
      ],
    });
    choice.select("cloud:cloud");
    expect(choice.machineSettings()).toEqual([]);
    choice.submit();
    await expect(result).resolves.toEqual({ kind: "profile", profileId: "cloud" });
  });

  it("keeps a row chosen from the full list in the shortened one", async () => {
    const { choice } = await openReady({
      mode: "dispatch",
      profiles: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, providerId: "worker" })),
    });
    const shown = () => choice.servers.visibleRows().map(({ label }) => label);
    expect(choice.servers.canExpand()).toBe(true);
    expect(shown()).toEqual(["a", "b", "c", "d"]);
    choice.servers.toggle();
    expect(shown()).toHaveLength(6);
    choice.select("cloud:f");
    expect(choice.servers.expanded()).toBe(false);
    expect(shown()).toEqual(["a", "b", "c", "f"]);
  });

  it("keeps the full list open while the arrow keys move through it", async () => {
    const { choice } = await openReady({
      mode: "dispatch",
      profiles: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, providerId: "worker" })),
      profileDisabledReason: ({ id }) => (id === "e" ? "Offline" : undefined),
    });
    choice.servers.toggle();
    choice.selectAdjacent("cloud:d");
    choice.selectAdjacent("cloud:f");
    expect(choice.selectedKey()).toBe("cloud:f");
    expect(choice.servers.expanded()).toBe(true);
    expect(choice.servers.visibleRows()).toHaveLength(6);
    choice.selectAdjacent("cloud:e");
    expect(choice.selectedKey()).toBe("cloud:f");
    choice.servers.toggle();
    expect(choice.servers.visibleRows().map(({ label }) => label)).toContain("f");
  });

  it.each([
    [{ mode: "move", activeRun: false }, false],
    [{ mode: "move", activeRun: true }, true],
    [{ mode: "dispatch", activeRun: true }, false],
    [{ mode: "restart", activeRun: false }, true],
  ] as const)("warns about the effect of %o: %s", (options, warning) => {
    const { choice } = open(options);
    expect(choice.notice()).toEqual({ text: expect.stringMatching(/ /u), warning });
  });
});

describe("opening the choice", () => {
  it("answers a second request with null while the first is open", async () => {
    const { choice, dialogs, result } = await openReady();
    await expect(showSessionPlacementTargetDialog(moveOptions())).resolves.toBeNull();
    expect(dialogs.dialogs()).toHaveLength(1);
    choice.select("gateway");
    choice.submit();
    await expect(result).resolves.toEqual({ kind: "gateway" });
  });

  it("can open again after its view failed to load", async () => {
    const load = vi
      .fn<() => Promise<typeof PlacementView>>()
      .mockRejectedValueOnce(new Error("Dialog code unavailable"))
      .mockResolvedValue(PlacementView);
    const dialogs = install({ load });
    await expect(showSessionPlacementTargetDialog(moveOptions())).rejects.toThrow(
      "Dialog code unavailable",
    );
    const result = showSessionPlacementTargetDialog(moveOptions());
    expect(dialogs.dialogs()).toHaveLength(1);
    dialogs.active()?.cancel();
    await expect(result).resolves.toBeNull();
  });

  it("rejects while no view is installed, and again once its owner is gone", async () => {
    await expect(showSessionPlacementTargetDialog(moveOptions())).rejects.toThrow(
      "does not support",
    );
    install();
    TestBed.resetTestingModule();
    await expect(showSessionPlacementTargetDialog(moveOptions())).rejects.toThrow(
      "does not support",
    );
  });

  it("hands the choice to an open surface and releases it once", async () => {
    const release = vi.fn();
    const present = vi.fn<NonNullable<SessionPlacementTargetOptions["presentation"]>>(
      () => release,
    );
    const result = showSessionPlacementTargetDialog(moveOptions({ presentation: present }));
    const { title, choice, cancel } = present.mock.calls[0]![0];
    expect(title).toBe(choice.title());
    await vi.waitFor(() => expect(choice.status()).toBe("ready"));
    choice.select("gateway");
    choice.submit();
    cancel();
    await expect(result).resolves.toEqual({ kind: "gateway" });
    expect(release).toHaveBeenCalledOnce();
  });

  it("recovers from a surface that cancels at once or cannot open", async () => {
    const release = vi.fn();
    const cancelled = showSessionPlacementTargetDialog(
      moveOptions({
        presentation: ({ cancel }) => {
          cancel();
          return release;
        },
      }),
    );
    await expect(cancelled).resolves.toBeNull();
    expect(release).toHaveBeenCalledOnce();
    const failed = showSessionPlacementTargetDialog(
      moveOptions({
        presentation: () => {
          throw new Error("No surface");
        },
      }),
    );
    await expect(failed).rejects.toThrow("No surface");
  });
});

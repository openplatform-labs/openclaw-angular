import type { DraftCloudProfile, DraftEnvironment } from "@ui/pages/new-session/discovery.ts";
import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  cardOf,
  device,
  find,
  findAll,
  get,
  openWhereChip,
  option,
  textOf,
  type,
  whereChip,
} from "./testing/picker-fixture";

prepareJsdomForPopovers();

const values = (selector: string) => findAll(selector).map((row) => row.dataset["value"]);
const trigger = () => get<HTMLButtonElement>("#new-session-where-trigger");
const search = () => get<HTMLInputElement>('input[type="search"]');
const suggestedProfile = { id: "cloud", providerId: "crabbox", providerDisplayId: "aws" };

describe("environment picker", () => {
  it("loads the menu on first open, focuses its search, and gives the focus back", async () => {
    const { hostedEnvironments, open } = whereChip(true, {}, { open: false });
    hostedEnvironments.mockClear();
    expect(find(".new-session-page__environment-list")).toBeNull();
    expect(hostedEnvironments).not.toHaveBeenCalled();
    trigger().focus();
    trigger().click();
    await vi.waitFor(() => expect(find(".new-session-page__environment-list")).not.toBeNull());
    expect(open()).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(trigger().getAttribute("aria-controls")).toBe("new-session-where-popover");
    await vi.waitFor(() => expect(document.activeElement).toBe(search()));
    trigger().click();
    await vi.waitFor(() => expect(trigger().getAttribute("aria-expanded")).toBe("false"));
    expect(open()).toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it("offers the suggested Cloud profile with its provider icon before adoption", async () => {
    const { adopt } = await openWhereChip(true, { cloudProfiles: [] }, { suggestedProfile });
    const item = option("suggested-cloud");
    expect(item?.textContent.trim()).toBe("Cloud");
    expect(item?.querySelector('[data-provider-icon="aws"]')).not.toBeNull();
    expect(find('[data-action="manage-cloud-workers"]')).toBeNull();
    item?.click();
    expect(adopt).toHaveBeenCalledOnce();
  });

  it.each([
    { isAdmin: false, cloudProfiles: [] },
    { isAdmin: true, cloudProfiles: [{ id: "configured", providerId: "crabbox" }] },
  ])(
    "does not offer a suggestion without admin authority or beside configured profiles: %j",
    async ({ isAdmin, cloudProfiles }) => {
      await openWhereChip(isAdmin, { cloudProfiles }, { suggestedProfile });
      expect(option("suggested-cloud")).toBeNull();
    },
  );

  it("keeps the trigger and focused search through a delayed first catalog read", async () => {
    const completion = Promise.withResolvers<void>();
    await openWhereChip(
      true,
      { environments: null, cloudProfiles: [] },
      { catalogRead: completion.promise },
    );
    const skeletons = () => findAll(".new-session-page__environment-skeletons");
    expect(skeletons()).toHaveLength(2);
    expect(find('[data-section="devices"]')).not.toBeNull();
    expect(find('[data-section="cloud"]')).not.toBeNull();
    const [button, field] = [trigger(), search()];
    expect(button.disabled).toBe(false);
    expect(find('[data-action="manage-cloud-workers"]')).toBeNull();
    field.focus();
    completion.resolve();
    await vi.waitFor(() => expect(skeletons()).toHaveLength(0));
    expect(trigger()).toBe(button);
    expect(search()).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(find('[role="alert"]')).toBeNull();
  });

  it.each([
    ["Work MacBook Pro", "darwin", "laptop"],
    ["Office Mac-mini", "darwin", "mini"],
    ["Build Mac Studio", "macOS", "studio"],
  ] as const)(
    "uses the same device outline in the selected row and trigger: %s / %s",
    async (label, platform, form) => {
      await openWhereChip(true, {
        deviceId: "model-device",
        environments: [device("model-device", label, { platform })],
      });
      for (const selector of [
        '[data-value="device:model-device"] .session-menu__icon',
        "#new-session-where-trigger .new-session-page__target-icon",
      ]) {
        const marker = get(`${selector} .new-session-page__device-icon`);
        expect(marker.dataset["form"]).toBe(form);
        expect(marker.querySelector("svg path")).not.toBeNull();
      }
    },
  );

  it("places usable devices before disabled devices while preserving each group's order", async () => {
    await openWhereChip(true, {
      environments: [
        device("offline", "Offline", { status: "offline", workerSlots: undefined }),
        device("ready", "Ready"),
        device("busy", "Busy", { workerSlots: { total: 2, available: 0 } }),
        device("ready2", "Ready two"),
      ],
    });
    expect(values('[data-value^="device:"]')).toEqual([
      "device:ready",
      "device:ready2",
      "device:busy",
      "device:offline",
    ]);
  });

  it("keeps matching Local, Devices and Cloud in order with device facts searchable", async () => {
    await openWhereChip(
      true,
      {
        environments: [
          device("zulu", "Zulu runner", { platform: "linux" }),
          device("alpha", "Alpha runner", { platform: "linux" }),
        ],
        cloudProfiles: [{ id: "linux-worker", providerId: "crabbox", trust: "persistent" }],
      },
      { gatewayName: "Linux Studio", environmentQuery: "LINUX" },
    );
    expect(
      values('.new-session-page__environment-list [data-value]:not([data-value="auto-device"])'),
    ).toEqual(["gateway", "device:alpha", "device:zulu", "cloud:linux-worker"]);
    expect((await cardOf(option("device:alpha"))).textContent).toContain("Linux");
  });

  it("keeps explicit destinations selectable while Auto is enabled", async () => {
    const view = await openWhereChip(true, { autoDevice: true });
    expect((await cardOf(option("device:runner"))).textContent).toContain(
      "1 of 2 session slots in use",
    );
    const destinations = values(
      '.new-session-page__environment-list [data-value]:not([data-value="auto-device"])',
    );
    expect(destinations.length).toBeGreaterThan(4);
    for (const value of destinations) {
      const row = option(value ?? "");
      expect(row?.disabled).toBe(false);
      row?.click();
    }
    expect(view.selectDevice).toHaveBeenCalledWith("runner");
    expect(view.selectDevice).toHaveBeenCalledWith("");
    expect(view.selectCloudProfile).toHaveBeenCalledExactlyOnceWith("aws");
    expect(search().disabled).toBe(false);
    type(search(), "cloud");
    expect(view.changeQuery).toHaveBeenCalledExactlyOnceWith("cloud");
    const connect = get<HTMLButtonElement>('[data-action="connect-machine"]');
    expect(connect.disabled).toBe(false);
    connect.click();
    expect(view.connectMachine).toHaveBeenCalledOnce();
  });

  it("closes with a choice", async () => {
    const view = await openWhereChip(true);
    option("device:runner")?.click();
    expect(view.selectDevice).toHaveBeenCalledExactlyOnceWith("runner");
    await vi.waitFor(() => expect(view.open()).toBe(false));
  });

  it("preserves aws while filtering its cloud card from search", async () => {
    await openWhereChip(
      true,
      {
        cloudProfileId: "aws",
        os: "windows/wsl2",
        machineClass: "tiny",
        cloudProfiles: [
          {
            id: "aws",
            providerId: "crabbox",
            operatingSystems: [
              { id: "linux", label: "Linux", default: true },
              { id: "windows/wsl2", label: "Windows (WSL2)" },
            ],
            machines: [
              { id: "tiny", label: "Tiny Linux", os: "linux", default: true },
              { id: "tiny", label: "Tiny Windows", os: "windows/wsl2", default: true },
              { id: "custom", label: "Custom" },
            ],
          },
        ],
      },
      { environmentQuery: "unmatched-environment" },
    );
    expect(option("cloud:aws")).toBeNull();
    expect(textOf(".new-session-page__trigger-label")).toBe("aws");
    expect(textOf(".new-session-page__trigger-summary")).toBe("Windows (WSL2) · Tiny Windows");
    expect(trigger().getAttribute("aria-label")).toBe("Where: aws, Windows (WSL2) · Tiny Windows");
  });

  it.each([true, false])(
    "renders granted cloud profiles while Connect and setup remain admin-only (admin=%s)",
    async (isAdmin) => {
      await openWhereChip(isAdmin);
      expect(option("auto-device")?.getAttribute("aria-pressed")).toBe("false");
      expect(option("device:runner")).not.toBeNull();
      expect(find(".session-menu__sub, .session-menu__description")).toBeNull();
      expect(option("cloud:aws")).not.toBeNull();
      expect(find('[data-action="connect-machine"]') !== null).toBe(isAdmin);
      expect(find('[data-action="manage-cloud-workers"]') !== null).toBe(isAdmin);
      expect((await cardOf(option("auto-device"))).textContent).toContain(
        "Chooses the least-busy connected device",
      );
    },
  );

  it("disables device placements when the selected runtime cannot dispatch to devices", async () => {
    const reason = "This harness doesn’t support paired devices.";
    const view = await openWhereChip(true, {
      environments: [device("macbook", "MacBook", { workerSlots: { total: 1, available: 1 } })],
      cloudProfiles: [],
      deviceDisabledReason: reason,
    });
    const row = option("device:macbook");
    expect(row?.matches(':disabled, [aria-disabled="true"]')).toBe(true);
    expect(row?.querySelector(".session-menu__description")).toBeNull();
    const card = await cardOf(row);
    expect(card.querySelector(".new-session-page__capacity-caption")).toBeNull();
    expect(card.textContent).toContain(reason);
    row?.click();
    expect(view.selectDevice).not.toHaveBeenCalled();
    expect(view.open()).toBe(true);
  });

  it.each<[DraftEnvironment["issues"], RegExp]>([
    [undefined, /no devices have session hosting enabled/iu],
    [
      [
        {
          code: "update-required",
          action: "update-and-reconnect",
          updateCommand: "openclaw update",
          headlessReconnectCommand: "openclaw node restart",
        },
      ],
      /stop its node, run openclaw update, then start the node again/iu,
    ],
  ])("disables automatic selection with actionable remediation for %j", async (issues, reason) => {
    await openWhereChip(false, {
      environments: [
        device("other", "Other", { status: "offline", sessionHost: false, workerSlots: undefined }),
        device("macbook", "MacBook", { sessionHost: false, workerSlots: undefined, issues }),
      ],
      cloudProfiles: [],
    });
    const automatic = option("auto-device");
    expect(automatic?.disabled).toBe(true);
    expect(automatic?.getAttribute("aria-description")).toMatch(reason);
    expect(automatic?.querySelector(".session-menu__description")).toBeNull();
  });

  it.each(["invocable", "unauthorized"] as const)(
    "gates remote execution on %s command authority, not capacity",
    async (state) => {
      const disabled = state === "unauthorized";
      const command = "codex.exec-server.stdio.v1";
      await openWhereChip(true, {
        environments: [
          device("runner", "Build runner", {
            workerSlots: { total: 1, available: disabled ? 1 : 0 },
            capabilities: [command],
            invocableCommands: disabled ? [] : [command],
            requiredNodeCommand: { command, state },
          }),
        ],
        cloudProfiles: [],
        devicePlacement: { requiredNodeCommands: [command], consumesWorkerSlot: false },
      });
      const row = option("device:runner");
      expect(row?.matches(':disabled, [aria-disabled="true"]')).toBe(disabled);
      const card = await cardOf(row);
      expect(card.querySelector(".new-session-page__capacity-caption")?.textContent.trim()).toBe(
        disabled ? undefined : "1 of 1 session slots in use",
      );
      if (disabled) {
        expect(card.textContent).toContain(
          "Ask an admin to allow the required command on this device, or pick another device.",
        );
      }
    },
  );

  it("orders actual backend groups while retaining missing selections", async () => {
    const cloudProfiles: DraftCloudProfile[] = [
      { id: "AWS", providerId: "crabbox", providerDisplayId: "local-container" },
      { id: "Azure", providerId: "crabbox", providerDisplayId: "incus" },
      { id: "custom", providerId: "custom-worker" },
      { id: "local", providerId: "crabbox", providerDisplayId: "machine0" },
      { id: "production", providerId: "crabbox", providerDisplayId: "aws" },
    ];
    await openWhereChip(true, { cloudProfiles, cloudProfileId: "missing" });
    expect(values('[data-value^="cloud:"]')).toEqual([
      "cloud:local",
      "cloud:production",
      "cloud:AWS",
      "cloud:Azure",
      "cloud:custom",
      "cloud:missing",
    ]);
    expect(option("cloud:missing")?.getAttribute("aria-pressed")).toBe("true");
    expect(option("cloud:missing")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("uses the backend rather than the profile name in both trigger and filtered menu", async () => {
    const { selectCloudProfile } = await openWhereChip(
      true,
      {
        cloudProfileId: "aws",
        cloudProfiles: [
          {
            id: "aws",
            providerId: "crabbox",
            providerDisplayId: "azure",
            operatingSystems: [{ id: "linux", label: "Linux", default: true }],
            machines: [{ id: "standard", label: "Standard", default: true }],
          },
        ],
      },
      { environmentQuery: "Azure" },
    );
    const row = get('[data-value="cloud:aws"]');
    for (const element of [trigger(), row]) {
      expect(element.querySelector('[data-provider-icon="azure"]')).not.toBeNull();
      expect(element.getAttribute("aria-description")).toBe("Cloud provider: Azure");
      expect(element.textContent).toContain("Linux");
      expect(element.textContent).toContain("Standard");
    }
    expect(trigger().getAttribute("aria-label")).toBe("Where: aws, Linux · Standard");
    expect(row.hasAttribute("aria-label")).toBe(false);
    expect(row.querySelector(".session-menu__text")?.textContent.replace(/\s+/gu, " ").trim()).toBe(
      "aws Linux · Standard",
    );
    row.click();
    expect(selectCloudProfile).toHaveBeenCalledExactlyOnceWith("aws");
  });
});

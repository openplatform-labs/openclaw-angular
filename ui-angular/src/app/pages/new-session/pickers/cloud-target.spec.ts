import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  CloudProfileMenuItems,
  type CloudProfileMenuItemsOptions,
} from "./cloud-profile-menu-items";
import { SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";
import { cardOf, find, findAll, option, render } from "./testing/picker-fixture";

prepareJsdomForPopovers();

const COMMANDS = ["openclaw node stop", "openclaw update", "openclaw node start"];
const GUIDE = "https://docs.openclaw.ai/install/updating/automatic-updates#update-a-node-by-hand";

const commands = (card: Element) =>
  [...card.querySelectorAll("code")].map((command) => command.textContent.trim());

async function openCard(overrides: Partial<SessionMenuItemData>) {
  const item = signal<SessionMenuItemData>({
    value: "device:old",
    label: "Device",
    compact: true,
    disabled: true,
    checked: false,
    onSelect: vi.fn(),
    title: "Update required",
    remediation: "update-device",
    ...overrides,
  });
  render(SessionMenuItem, { item });
  const card = await cardOf(option("device:old"));
  return {
    card,
    button: () => card.querySelector<HTMLButtonElement>("button"),
    change: (next: Partial<SessionMenuItemData>) => {
      item.update((current) => ({ ...current, ...next }));
      TestBed.tick();
    },
  };
}

describe("card of a device", () => {
  it("renders saved-pairing remediation commands", async () => {
    const { card } = await openCard({
      title: "Hosting disabled",
      remediation: "enable-session-hosting",
    });
    expect(card.textContent).toContain(
      "Session hosting is disabled. Run these commands on the paired device:",
    );
    expect(commands(card)).toEqual([
      "openclaw config set nodeHost.workerRuns.enabled true",
      "openclaw node install --force",
    ]);
  });

  it("requests a device update and shows the refusal with a retry", async () => {
    const refused = Promise.withResolvers<void>();
    const onUpdate = vi.fn(() => refused.promise);
    const { card, button } = await openCard({ onUpdate });
    expect(card.querySelector("code")).toBeNull();
    button()?.click();
    expect(onUpdate).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(card.textContent).toContain("Preparing the update"));
    expect(button()).toBeNull();
    refused.reject(new Error("This device is offline."));
    await vi.waitFor(() => expect(card.textContent).toContain("Update failed"));
    expect(card.textContent).toContain("This device is offline.");
    expect(button()?.textContent.trim()).toBe("Update");
    expect(commands(card)).toEqual(COMMANDS);
    expect(card.querySelector("a")?.getAttribute("href")).toBe(GUIDE);
  });

  it("drops a request error once a newer update reports its result", async () => {
    const { card, button, change } = await openCard({
      onUpdate: () => Promise.reject(new Error("The request timed out.")),
    });
    button()?.click();
    await vi.waitFor(() => expect(card.textContent).toContain("The request timed out."));
    change({
      updateStatus: { requestId: "request-1", phase: "done", targetVersion: "2026.12.17" },
    });
    expect(card.textContent).toContain("Updated to 2026.12.17");
    expect(card.textContent).not.toContain("The request timed out.");
  });

  it.each([
    ["waiting", "Waiting for active work.", "Waiting for active work.", false],
    ["restarting", undefined, "Restarting into 2026.12.17…", false],
    ["failed", "state schema 9 is not supported", "Update failed: state schema 9", true],
    ["done", "Already on the newest usable version.", "Already on the newest", true],
  ] as const)("shows the %s step of a device update", async (phase, reason, text, retry) => {
    const { card, button } = await openCard({
      onUpdate: vi.fn(),
      updateStatus: { requestId: "request-1", phase, targetVersion: "2026.12.17", reason },
    });
    expect(card.textContent).toContain(text);
    expect(button() !== null).toBe(retry);
    expect(commands(card)).toEqual(retry ? COMMANDS : []);
  });

  it("offers an update on an older device that stays selectable", async () => {
    const { card, button } = await openCard({
      disabled: false,
      title: undefined,
      remediation: undefined,
      onUpdate: vi.fn(),
    });
    expect(card.textContent).toContain("older OpenClaw version than the Gateway");
    expect(button()?.textContent.trim()).toBe("Update");
    expect(card.querySelector("a")).toBeNull();
  });

  it.each(["refused", "failed"] as const)(
    "links to the update guide when a selectable device's update is %s",
    async (outcome) => {
      const { card, button } = await openCard({
        disabled: false,
        title: undefined,
        remediation: undefined,
        onUpdate: () => Promise.reject(new Error("Only an admin can update another device.")),
        updateStatus:
          outcome === "failed"
            ? { requestId: "request-1", phase: "failed", targetVersion: "2026.12.17" }
            : undefined,
      });
      if (outcome === "refused") {
        button()?.click();
      }
      await vi.waitFor(() => expect(card.querySelector("a")?.getAttribute("href")).toBe(GUIDE));
      expect(commands(card)).toEqual([]);
    },
  );

  it.each([
    ["no free slots", undefined, "No session slots are available."],
    ["hosting off", "enable-session-hosting", "Session hosting is disabled."],
    ["update still required", "update-device", "This device needs an update."],
  ] as const)(
    "shows a finished update beside another blocker (%s)",
    async (_, remediation, blocker) => {
      const { card } = await openCard({
        title: blocker,
        remediation,
        updateStatus: { requestId: "request-1", phase: "done", targetVersion: "2026.12.17" },
      });
      expect(card.textContent).toContain("Updated to 2026.12.17");
      expect(card.textContent).toContain(blocker);
      expect(card.textContent.includes("openclaw update")).toBe(remediation === "update-device");
    },
  );

  it("keeps the update commands for a device that cannot update itself", async () => {
    const { card, button } = await openCard({});
    expect(button()).toBeNull();
    expect(commands(card)).toEqual(COMMANDS);
  });
});

function cloud(overrides: Partial<CloudProfileMenuItemsOptions>) {
  const params = signal<CloudProfileMenuItemsOptions>({
    profiles: [],
    selectedId: "aws",
    submitting: false,
    onSelect: vi.fn(),
    ...overrides,
  });
  render(CloudProfileMenuItems, { params });
  return {
    openConfiguration: async () => {
      await cardOf(option("cloud:aws")?.closest("app-session-menu-item"));
    },
    update: (next: Partial<CloudProfileMenuItemsOptions>) => {
      params.update((current) => ({ ...current, ...next }));
      TestBed.tick();
    },
  };
}

describe("cloud profiles", () => {
  it("selects suggested defaults before editing provider configuration and disables submission edits", async () => {
    const onSelect = vi.fn();
    const onSelectOs = vi.fn();
    const onSelectMachine = vi.fn();
    const { openConfiguration, update } = cloud({
      profiles: [
        {
          id: "aws",
          providerId: "aws",
          operatingSystems: [
            { id: "linux", label: "Linux", default: true },
            { id: "windows", label: "Windows" },
          ],
          machines: [
            { id: "small", label: "Small", default: true },
            { id: "standard", label: "Standard" },
          ],
        },
      ],
      selectedId: "",
      onSelect,
      onSelectOs,
      onSelectMachine,
    });
    await openConfiguration();
    expect(option("os:linux")?.dataset["suggested"]).toBe("true");
    expect(option("os:linux")?.getAttribute("aria-pressed")).toBe("true");
    expect(option("machine:small")?.getAttribute("aria-pressed")).toBe("true");
    option("os:linux")?.click();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("aws", true);
    expect(onSelectOs).toHaveBeenCalledExactlyOnceWith("linux");
    update({ selectedId: "aws" });
    expect(option("os:linux")?.getAttribute("data-suggested")).toBeNull();
    expect(option("os:linux")?.getAttribute("aria-pressed")).toBe("true");
    onSelectOs.mockClear();
    option("machine:standard")?.click();
    option("os:windows")?.click();
    expect(onSelectMachine).toHaveBeenCalledExactlyOnceWith("standard");
    expect(onSelectOs).toHaveBeenCalledExactlyOnceWith("windows");
    update({ submitting: true });
    expect(
      findAll<HTMLButtonElement>('[data-value^="os:"], [data-value^="machine:"]').every(
        (button) => button.disabled,
      ),
    ).toBe(true);
  });

  it.each([
    [{ cpu: 32, memoryGb: 64 }, "32 vCPU · 64 GB"],
    [{ cpu: 48 }, "48 vCPU"],
    [{ memoryGb: 256 }, "256 GB"],
    [{}, "Custom"],
  ] as const)("renders a single machine as fixed configuration: %j", async (shape, expected) => {
    const { openConfiguration } = cloud({
      profiles: [
        { id: "aws", providerId: "aws", machines: [{ id: "fixed", label: "Custom", ...shape }] },
      ],
      selectedMachine: "fixed",
    });
    await openConfiguration();
    const machine = option("machine:fixed");
    expect(machine?.classList.contains("new-session-page__fixed-machine")).toBe(true);
    expect(machine?.textContent).toContain(expected);
    expect(machine?.tagName).toBe("SPAN");
  });

  it("omits unavailable OS choices even when they are the current selection", async () => {
    const { openConfiguration } = cloud({
      profiles: [
        {
          id: "aws",
          providerId: "aws",
          operatingSystems: [
            { id: "linux", label: "Linux" },
            { id: "windows", label: "Windows", disabledReason: "Install WSL2" },
          ],
        },
      ],
      selectedOs: "windows",
    });
    await openConfiguration();
    expect(option("os:linux")?.textContent.trim()).toBe("Linux");
    expect(option("os:linux")?.tagName).toBe("SPAN");
    expect(option("os:linux")?.hasAttribute("aria-pressed")).toBe(false);
    expect(option("os:windows")).toBeNull();
    expect(find('.new-session-page__cloud-configuration [aria-pressed="true"]')).toBeNull();
  });

  it.each([true, false])(
    "disables cloud profiles with a runtime-wide blocker: %s",
    (everywhere) => {
      const reason = "This runtime cannot use the cloud worker.";
      const onSelect = vi.fn();
      cloud({
        profiles: [
          { id: "aws", providerId: "crabbox" },
          { id: "ssh", providerId: "static-ssh" },
        ],
        selectedId: "",
        disabled: everywhere,
        disabledReason: reason,
        profileDisabledReason: everywhere
          ? undefined
          : (profile) => (profile.id === "aws" ? reason : undefined),
        onSelect,
      });
      const disabled = option("cloud:aws");
      const enabled = option("cloud:ssh");
      expect(disabled?.getAttribute("aria-disabled")).toBe("true");
      expect(disabled?.getAttribute("aria-description")).toContain(reason);
      disabled?.click();
      expect(onSelect).not.toHaveBeenCalled();
      expect(enabled?.disabled).toBe(false);
      expect(enabled?.getAttribute("aria-disabled")).toBe(everywhere ? "true" : null);
      expect(enabled?.getAttribute("aria-description")).toBe(
        `Cloud provider: static-ssh${everywhere ? `, ${reason}` : ""}`,
      );
    },
  );
});

import { describe, expect, it, vi } from "vitest";
import {
  showSessionPlacementTargetDialog,
  type SessionPlacementTargetOptions,
} from "../../../../pages/sessions/state/operations/placement-picker";
import { press } from "../../../floating/testing/fixture";
import { renderSessionDialogs } from "../testing/dialog-fixture";

type Catalog = Awaited<ReturnType<SessionPlacementTargetOptions["loadCatalog"]>>;

const row = (key: string) => `button[role="radio"][data-value="${key}"]`;
const device = (id: string, label = id): Catalog["devices"][number] => ({
  deviceId: id,
  label,
  facts: [],
  selectable: true,
  listedFirst: true,
});

async function open({
  catalog = {},
  ...options
}: Partial<SessionPlacementTargetOptions> & { catalog?: Partial<Catalog> } = {}) {
  const page = await renderSessionDialogs();
  const result = showSessionPlacementTargetDialog({
    mode: "move",
    sessionLabel: "Example session",
    activeRun: false,
    loadCatalog: async () => ({ profiles: [], devices: [], ...catalog }),
    ...options,
  });
  await page.settle();
  const submit = () => page.button("Move session");
  const values = () =>
    [...document.querySelectorAll<HTMLElement>('button[role="radio"]')]
      .filter((radio) => !radio.closest("[hidden]"))
      .map((radio) => radio.dataset["value"]);
  return { ...page, result, submit, values };
}

const AWS: Catalog["profiles"][number] = {
  id: "aws",
  providerId: "aws",
  operatingSystems: [
    { id: "linux", label: "Linux", default: true },
    { id: "windows/wsl2", label: "Windows (WSL2)" },
  ],
  machines: [
    { id: "tiny", label: "Linux tiny", os: "linux", default: true, cpu: 2, memoryGb: 4 },
    { id: "fast", label: "Linux fast", os: "linux" },
    { id: "tiny", label: "Windows tiny", os: "windows/wsl2", default: true },
    { id: "portable", label: "Portable" },
  ],
};

describe("the dialog that asks where a session should run", () => {
  it("moves with the chosen system and a size of that system", async () => {
    const { click, get, result, submit } = await open({ catalog: { profiles: [AWS] } });
    expect(submit().disabled).toBe(true);
    await click(row("cloud:aws"));
    expect(get(row("cloud:aws")).getAttribute("aria-checked")).toBe("true");
    const choose = async (setting: string, label: string) => {
      const trigger = get(`.session-move__config-trigger[aria-label^="${setting}"]`);
      await click(trigger);
      const menu = document.getElementById(trigger.getAttribute("aria-controls")!)!;
      const rows = [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
      const labels = rows.map((item) => item.getAttribute("aria-label") ?? item.textContent);
      await click(rows[labels.findIndex((text) => text?.includes(label))] ?? expect.fail(label));
      return labels.join("|");
    };
    expect(await choose("Device size", "Linux fast")).not.toContain("Windows tiny");
    await choose("Operating system", "Windows (WSL2)");
    expect(get('.session-move__config-trigger[aria-label^="Device size"]').textContent).toContain(
      "Windows tiny",
    );
    expect(await choose("Device size", "Portable")).not.toContain("Linux");
    await click(submit());
    await expect(result).resolves.toEqual({
      kind: "profile",
      profileId: "aws",
      os: "windows/wsl2",
      machineClass: "portable",
    });
  });

  it("goes through both groups with the arrow keys and past what is off", async () => {
    const { click, get, settle, values } = await open({
      catalog: {
        devices: [device("desk", "Desk")],
        profiles: [
          { id: "aws", providerId: "aws" },
          { id: "blocked", providerId: "aws" },
        ],
      },
      profileDisabledReason: ({ id }) => (id === "blocked" ? "Unavailable" : undefined),
    });
    expect(values()).toEqual(["device:desk", "cloud:aws", "gateway", "cloud:blocked"]);
    expect(get(row("cloud:blocked")).title).toBe("Unavailable");
    expect((get(row("cloud:blocked")) as HTMLButtonElement).disabled).toBe(true);
    await click(row("device:desk"));
    const seen: (string | undefined)[] = [];
    for (let step = 0; step < 3; step += 1) {
      press("ArrowDown");
      await settle();
      seen.push((document.activeElement as HTMLElement).dataset["value"]);
    }
    expect(seen).toEqual(["cloud:aws", "gateway", "device:desk"]);
    expect(get(row("device:desk")).getAttribute("aria-checked")).toBe("true");
    expect(document.querySelectorAll('button[role="radio"][tabindex="0"]')).toHaveLength(1);
  });

  it("shortens a long list and keeps the choice from the full one", async () => {
    const devices = ["a", "b", "c", "d", "e", "f"].map((id) => device(id));
    const { click, find, get, values } = await open({ catalog: { devices } });
    const shown = () => values().filter((key) => key?.startsWith("device:"));
    expect(shown()).toHaveLength(4);
    const more = get(".session-move__disclosure");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await click(more);
    expect(shown()).toHaveLength(6);
    await click(row("device:f"));
    expect(shown()).toEqual(["device:a", "device:b", "device:c", "device:f"]);
    expect(document.activeElement).toBe(find(row("device:f")));
  });

  it("keeps the focus on Cancel through a failure and a retry", async () => {
    const first = Promise.withResolvers<Catalog>();
    const second = Promise.withResolvers<Catalog>();
    const loadCatalog = vi
      .fn<SessionPlacementTargetOptions["loadCatalog"]>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { button, click, find, get, result, settle, submit } = await open({
      loadCatalog,
      source: { label: "Device ID", target: { kind: "device", deviceId: "device-a" } },
    });
    const cancel = button("Cancel");
    cancel.focus();
    expect(get('.session-move__status[role="status"]').textContent).toBeTruthy();
    expect(get(".session-move__origin").textContent).toContain("Device ID");
    first.reject(new Error("Catalog unavailable"));
    await settle();
    expect(get('.session-move__status[role="alert"]').textContent).toContain("Catalog unavailable");
    expect(document.activeElement).toBe(cancel);
    button("Retry").click();
    await settle();
    expect(loadCatalog).toHaveBeenCalledTimes(2);
    second.resolve({ profiles: [], devices: [device("device-a", "Desktop")] });
    await settle();
    expect(find(".session-move__status")).toBeNull();
    expect(get(".session-move__origin").textContent).toContain("Desktop");
    expect(button("Cancel")).toBe(cancel);
    expect(document.activeElement).toBe(cancel);
    expect(submit().disabled).toBe(true);
    await click(row("gateway"));
    expect(submit().disabled).toBe(false);
    cancel.click();
    await expect(result).resolves.toBeNull();
  });

  it("announces the warning for a running session", async () => {
    const { get, settle, isOpen, result } = await open({ activeRun: true });
    expect(get(".session-move__notice--warning").getAttribute("role")).toBe("alert");
    press("Escape");
    await settle();
    expect(isOpen()).toBe(false);
    await expect(result).resolves.toBeNull();
  });
});

import { signal } from "@angular/core";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { focused, press } from "../../../shared/floating/testing/fixture";
import { ownerProfiles } from "../../../shared/session-actions/testing/menu-harness";
import type { IdentityMenuExtension } from "./sidebar-identity-menu";
import {
  IDENTITY_MENU as MENU,
  identityRow as item,
  openIdentity,
} from "./testing/identity-fixture";

describe("the identity menu", () => {
  it("opens the profile of the owner when nobody signed in", async () => {
    const { get, click, find, onNavigate } = await openIdentity();
    expect(get(`${MENU}__name`).textContent).toBe("Owner");
    expect(get(`${MENU}__avatar`).textContent).toContain("O");
    await click(item("command:profile"));
    expect(onNavigate).toHaveBeenCalledWith("profile", { hash: "#settings-profile-identity" });
    expect(find(MENU)).toBeNull();
  });

  it("shows the account and the pages in their order", async () => {
    const name = "Ada Lovelace With A Deliberately Long Display Name";
    const email = "ada.with.a.deliberately.long.address@example.test";
    const { get, all, context, settle } = await openIdentity({
      handlers: {
        "users.self": () => ({ profile: { ...ownerProfiles(name).profiles[0], emails: [email] } }),
      },
    });
    await context.gateway.loadSelfProfile();
    await settle();
    for (const [field, value] of Object.entries({ name, email })) {
      const detail = get(`${MENU}__${field}`);
      expect(detail.textContent).toBe(value);
      expect(detail.title).toBe(value);
    }
    const menu = get(MENU);
    expect(
      all(`${MENU} [data-value]`)
        .filter((row) => row.closest('[role="menu"]') === menu)
        .map((row) => row.getAttribute("data-value")),
    ).toEqual([
      "command:profile",
      "command:apps",
      "command:settings",
      "command:updates",
      "command:usage",
      "command:debug-overlay",
      "command:help",
      "command:theme",
    ]);
    expect(get(item("command:help")).getAttribute("aria-haspopup")).toBe("menu");
    expect(get(`${item("command:settings")} kbd`)).not.toBeNull();
  });

  it("shows a new release beside Updates until it is installed", async () => {
    const { context, get, find, open, settle, click, onNavigate } = await openIdentity();
    const { overlays } = context;
    const state = overlays.snapshot;
    const release = (currentVersion: string) => ({
      ...state,
      updateAvailable: { currentVersion, latestVersion: "2026.8.2", channel: "stable" as const },
      updateSchedule: null,
      updateStatusBanner: null,
    });
    const snapshot = vi.spyOn(overlays, "snapshot", "get").mockReturnValue(release("2026.8.1"));
    const subscribe = vi.spyOn(overlays, "subscribe");
    await open();
    await open();
    const updates = get(item("command:updates"));
    expect(updates.getAttribute("aria-label")).toBe("Updates. Update available");
    expect(updates.querySelector(`${MENU}__update-badge`)?.textContent).toBe("Available");
    snapshot.mockReturnValue(release("2026.8.2"));
    subscribe.mock.calls.forEach(([notify]) => notify(overlays.snapshot));
    await settle();
    expect(get(item("command:updates")).textContent).not.toContain("Available");
    expect(find(`${MENU}__update-badge`)).toBeNull();
    await click(item("command:updates"));
    expect(onNavigate).toHaveBeenCalledWith("updates");
  });

  it("keeps the picture while the name changes", async () => {
    const { context, get, settle } = await openIdentity({
      handlers: { "users.self": () => ({ profile: ownerProfiles("Ada").profiles[0] }) },
    });
    await context.gateway.loadSelfProfile();
    await settle();
    const picture = get(`${MENU}__avatar openclaw-viewer-avatar`);
    context.gateway.updateSelfUser?.({ name: "Ada Lovelace" });
    await settle();
    expect(get(`${MENU}__name`).textContent).toBe("Ada Lovelace");
    expect(get(`${MENU}__avatar openclaw-viewer-avatar`)).toBe(picture);
  });

  it("names the build as a row that leads to the page about it", async () => {
    const before = { ...CONTROL_UI_BUILD_INFO };
    onTestFinished(() => void Object.assign(CONTROL_UI_BUILD_INFO, before));
    const commit = "0123456789abcdef";
    Object.assign(CONTROL_UI_BUILD_INFO, { commit, branch: "main", dirty: false, release: false });
    const { get, click, onNavigate, find } = await openIdentity();
    const row = get(item("command:about"));
    expect(row.getAttribute("role")).toBe("menuitem");
    expect(row.getAttribute("href")).toBe("/settings/about");
    expect(row.textContent).toContain("git@0123456");
    await click(row);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("about");
    expect(find(MENU)).toBeNull();
  });

  it("offers the links of the community as links", async () => {
    const { get, click, all } = await openIdentity();
    await click(item("command:help"));
    const links = all('[role="menu"] a[data-new-tab-action]');
    expect(links).toHaveLength(5);
    const support = links.find((link) => link.textContent?.includes("Get support"));
    expect(support?.getAttribute("href")).toBe("https://community.openclaw.ai/");
    expect(support?.getAttribute("target")).toBe("_blank");
    expect(support?.getAttribute("rel")).toContain("noopener");
    expect(get(MENU)).not.toBeNull();
  });

  it("wraps from the profile to the colour mode and goes through the modes", async () => {
    const { get, context, settle, find, inputs } = await openIdentity();
    const profile = get(item("command:profile"));
    expect(focused()).toBe(profile);
    press("ArrowUp");
    await settle();
    const toggle = get(".theme-mode-toggle");
    expect(focused()).toBe(toggle);
    expect(toggle.getAttribute("role")).toBe("menuitem");
    const modes = [];
    for (let click = 0; click < 3; click += 1) {
      toggle.click();
      const { mode } = context.theme;
      modes.push(mode);
      inputs.update((value) => ({ ...value, themeMode: mode }));
      await settle();
      expect(toggle.getAttribute("aria-label")?.toLowerCase()).toContain(mode);
    }
    expect(modes).toEqual(["light", "dark", "system"]);
    expect(get(".theme-mode-toggle")).toBe(toggle);
    expect(find(MENU)).not.toBeNull();
    press("ArrowDown");
    await settle();
    expect(focused()).toBe(profile);
  });

  it("offers to connect again only while the Gateway is away", async () => {
    const onRetryConnect = vi.fn();
    const { inputs, settle, find, click } = await openIdentity({ inputs: { onRetryConnect } });
    expect(find(item("command:retry-connect"))).toBeNull();
    inputs.update((value) => ({ ...value, connectionStatus: "offline" }));
    await settle();
    await click(item("command:retry-connect"));
    expect(onRetryConnect).toHaveBeenCalledOnce();
    expect(find(MENU)).toBeNull();
  });

  it("lets another account add its rows and its own choices", async () => {
    const onSelect = vi.fn((id: string) => id.startsWith("account:"));
    const extension = signal<IdentityMenuExtension>({
      identity: { name: "Grace Hopper", detail: "grace@example.test" },
      entries: [{ id: "account:billing", label: "Billing" }],
      signOut: [{ id: "account:sign-out", label: "Sign out" }],
      onSelect,
    });
    const { get, values, click, settle } = await openIdentity({
      viewInputs: () => ({ identityExtension: extension() }),
    });
    expect(get(`${MENU}__name`).textContent).toBe("Grace Hopper");
    expect(get(".sidebar-openclaw-id__initial").textContent).toBe("G");
    expect(values(MENU).indexOf("account:billing")).toBe(1);
    extension.update((value) => ({
      ...value,
      entries: [...value.entries, { id: "account:team", label: "Team" }],
    }));
    await settle();
    expect(values(MENU).slice(0, 3)).toEqual([
      "command:profile",
      "account:billing",
      "account:team",
    ]);
    await click(item("account:sign-out"));
    expect(onSelect).toHaveBeenCalledWith("account:sign-out");
  });
});

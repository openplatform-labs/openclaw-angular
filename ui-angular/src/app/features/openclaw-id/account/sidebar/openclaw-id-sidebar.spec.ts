import {
  openClawIdFeatureSignal,
  startOpenClawIdFeatureLifetime,
} from "@ui/lib/openclaw-id/feature-lifetime.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountSidebar } from "../../../../shell/sidebar/frame/testing/sidebar-frame-fixture";
import { signOutOfOpenClawId } from "../substitutes/account";
import { account, linked, signIn, status } from "../testing/account-fixture";
import { watchClipboard } from "../testing/dialog-fixture";

const MENU = ".sidebar-identity-menu";
const row = (id: string) => document.querySelector<HTMLElement>(`${MENU} [data-value="${id}"]`);

async function openSidebar(answer: OpenClawIdStatusResult) {
  const mounted = await mountSidebar({
    handlers: {
      "openclawId.status": () => answer,
      "openclawId.people": () => ({ link: answer.link }),
      "openclawId.reset": () => ({ state: "idle" }),
      "openclawId.enrollment.pending": () => ({ pending: null }),
    },
  });
  const trigger = document.createElement("button");
  document.body.append(trigger);
  return {
    ...mounted,
    /** The switch in Labs, which the Gateway tells with its configuration. */
    async turn(openclawIdEnabled: boolean) {
      vi.stubGlobal("fetch", async () =>
        Response.json({ basePath: "", pluginAssetsRequireAuth: false, openclawIdEnabled }),
      );
      await mounted.context.config.refresh();
      await vi.dynamicImportSettled();
      await mounted.settle();
    },
    async openMenu() {
      mounted.host.menus.toggleIdentityMenu(trigger);
      await vi.dynamicImportSettled();
      await mounted.settle();
    },
  };
}

describe("OpenClawIdSidebar", () => {
  afterEach(() => {
    signOutOfOpenClawId();
    vi.restoreAllMocks();
  });

  it("adds to the identity menu only while the feature is on, and ends its dialogs with it", async () => {
    startOpenClawIdFeatureLifetime()();
    const current = status({ connection: { kind: "local" }, link: linked });
    const sidebar = await openSidebar(current);
    await sidebar.openMenu();
    expect(document.querySelector(MENU)).not.toBeNull();
    expect(row("openclaw-id:sign-in")).toBeNull();
    expect(openClawIdFeatureSignal().aborted).toBe(true);

    await sidebar.turn(true);
    await sidebar.until(() => expect(row("openclaw-id:sign-in")).not.toBeNull());
    const lifetime = openClawIdFeatureSignal();
    expect(lifetime.aborted).toBe(false);
    expect(document.querySelector(`${MENU}__name`)?.textContent).toBe("Local access");
    expect(document.querySelector(`${MENU}__email`)?.textContent).toBe("This computer");
    expect(document.querySelector(".sidebar-openclaw-id__initial")?.textContent).toBe("L");

    await sidebar.turn(false);
    expect(row("openclaw-id:sign-in")).toBeNull();
    expect(document.querySelector(`${MENU}__name`)?.textContent).toBe("Owner");
    expect(lifetime.aborted).toBe(true);
    expect(document.querySelector("app-openclaw-id-sidebar")).toBeNull();
  });

  it("asks the Gateway again for each opening of the menu", async () => {
    const sidebar = await openSidebar(status({ link: linked }));
    await sidebar.turn(true);
    const reads = () => sidebar.socket.calls("openclawId.status").length;
    const before = reads();
    await sidebar.openMenu();
    await sidebar.until(() => expect(row("openclaw-id:sign-in")).not.toBeNull());
    expect(reads()).toBe(before + 1);
    await sidebar.openMenu();
    expect(document.querySelector(MENU)).toBeNull();
    await sidebar.openMenu();
    await sidebar.until(() => expect(reads()).toBe(before + 2));
  });

  it("renders the sign-in card with its reason as a control that cannot be pressed", async () => {
    const reason =
      "OpenClaw ID is not set up for this claw. Ask the person who manages it to finish setup.";
    const sidebar = await openSidebar(
      status({ services: { issuerUrl: null, discoveryUrl: null, loaderDomain: null } }),
    );
    await sidebar.turn(true);
    await sidebar.openMenu();
    await sidebar.until(() => expect(row("openclaw-id:sign-in")).not.toBeNull());
    const card = row("openclaw-id:sign-in") as HTMLButtonElement;
    expect(card.classList.contains("sidebar-openclaw-id__card")).toBe(true);
    expect(card.disabled).toBe(true);
    expect(card.textContent).toContain(reason);
    expect(card.getAttribute("aria-description")).toBe(reason);
    expect(card.getAttribute("aria-label")).toBe("Sign in with OpenClaw ID");
  });

  it("shows the address of the Claw and copies it without closing the menu", async () => {
    const current = status({
      link: linked,
      status: { state: "on", tunnel: { state: "running", relayOnline: true } },
      connection: { kind: "local", accountEmail: account.email, accountName: account.name },
    });
    const sidebar = await openSidebar(current);
    await signIn(current);
    const copied = watchClipboard();
    await sidebar.turn(true);
    await sidebar.openMenu();
    await sidebar.until(() => expect(row("openclaw-id:copy-link")).not.toBeNull());
    const copy = row("openclaw-id:copy-link");
    expect(copy?.textContent).toContain(linked.hostname);
    expect(copy?.querySelector('[data-online="true"]')?.textContent).toContain("Online");
    copy?.click();
    await sidebar.settle();
    expect(copied).toEqual([`https://${linked.hostname}`]);
    expect(row("openclaw-id:copy-link")?.getAttribute("data-copied")).toBe("true");
    expect(row("openclaw-id:sign-out")).not.toBeNull();
  });

  it("offers the setup of the remote access in the sidebar and in the menu", async () => {
    const sidebar = await openSidebar(
      status({ connection: { kind: "local" }, protocol: { active: null, offered: "v2" } }),
    );
    await sidebar.turn(true);
    const banner = () => document.querySelector('[data-testid="remote-access-banner"]');
    await sidebar.until(() => expect(banner()?.textContent?.trim()).toBe("Set up remote access"));
    // Under the list, before the branch. Beside the shell it would be a column of its own.
    await sidebar.update({ devGitBranch: "topic/banner" });
    const [content, notices, footer] = sidebar.get(".sidebar-shell").children;
    expect(content?.className).toBe("sidebar-shell__content");
    expect(notices?.contains(banner())).toBe(true);
    expect(footer?.className).toBe("sidebar-shell__footer");
    await sidebar.openMenu();
    await sidebar.until(() =>
      expect(row("openclaw-id:remote-setup")?.textContent).toContain("Set up remote access"),
    );
    await sidebar.turn(false);
    expect(banner()).toBeNull();
  });
});

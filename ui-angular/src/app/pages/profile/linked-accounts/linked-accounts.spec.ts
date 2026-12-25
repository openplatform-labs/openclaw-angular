import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus } from "../../../shared/model/testing/carbon-fields";
import { openProfile, type Handlers } from "../testing/open-profile";
import { ChannelAccounts } from "./channel-accounts";
import { DiscordIdentity } from "./discord-identity";
import { OpenClawIdIdentity } from "./openclaw-id-identity";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(() => delegateCarbonFocus());
beforeEach(() => i18n.setLocale("en"));

const account = (channelId: string, accountId: string, senderIds: string[] = []) => ({
  channelId,
  accountId,
  label: channelId === "slack" ? "Slack" : "Discord",
  available: true,
  senderIds,
});
type Action = { action: string; accountId?: string; channelId?: string };

describe("the channel accounts", () => {
  const open = (answer: (params: Action) => unknown) =>
    openProfile({
      component: ChannelAccounts,
      handlers: { "users.channelIdentity": answer as Handlers[string] },
    });

  it("names the account when a channel has several, and keeps the rows", async () => {
    let accounts = [account("slack", "main"), account("slack", "work")];
    const page = open(() => ({ status: "ready", accounts }));
    const titles = () => page.texts(".settings-subrows .settings-row__title");
    await page.settled(() => expect(titles()).toEqual(["Slack · main", "Slack · work"]));
    const first = page.get(".settings-subrows .settings-row");
    accounts = accounts.slice(0, 1);
    page.emitEvent("sessions.changed", { reason: "profile-identity" });
    await page.settled(() => expect(titles()).toEqual(["Slack"]));
    expect(page.get(".settings-subrows .settings-row")).toBe(first);
  });

  it("shows the code to send, and withdraws it", async () => {
    const expiresAt = Date.now() + 600_000;
    const page = open(({ action }) =>
      action === "code"
        ? { status: "pending", code: "7F3K2Q", expiresAt }
        : { status: "ready", accounts: [account("slack", "main")] },
    );
    await page.settled(() => expect(page.button("Connect Slack")).toBeDefined());
    page.press(page.button("Connect Slack"));
    await page.settled(() =>
      expect(page.texts(".profile-channel-code__value")).toEqual(["link 7F3K2Q"]),
    );
    const time = new Date(expiresAt).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    expect(page.text(page.get(".profile-channel-code"))).toContain(time);
    page.press(page.button("Cancel"));
    await page.settled(() => expect(page.query(".profile-channel-code")).toBeNull());
    expect(page.calls("users.channelIdentity")).toContainEqual({
      action: "disconnect",
      channelId: "slack",
      accountId: "main",
    });
  });

  it("removes a linked account and gives the focus to the next button of its row", async () => {
    let senderIds = ["U123", "U456"];
    const page = open(({ action }) => {
      if (action === "disconnect") senderIds = [];
      return { status: "ready", accounts: [account("slack", "main", senderIds)] };
    });
    await page.settled(() => expect(page.text()).toContain("U123, U456"));
    const remove = page.button("Remove Slack link");
    remove.focus();
    page.press(remove);
    await page.settled(() => expect(page.text()).not.toContain("U123"));
    await page.settled(() => expect(document.activeElement).toBe(page.button("Connect Slack")));
  });

  it("says that there are none, and reads again after a failure", async () => {
    let failing = true;
    const page = open(() => {
      if (failing) throw new Error("Slack is not reachable.");
      return { status: "ready", accounts: [] };
    });
    await page.settled(() => expect(page.text()).toContain("Slack is not reachable."));
    failing = false;
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.text()).toContain("No channel accounts are set up"));
    expect(page.text()).not.toContain("Slack is not reachable.");
  });
});

describe("the Discord account", () => {
  const open = (answer: (params: Action) => unknown) =>
    openProfile({
      component: DiscordIdentity,
      handlers: { "users.channelIdentity": answer as Handlers[string] },
    });

  it("connects in a new window and can be cancelled", async () => {
    const popup = { location: { href: "" }, close: vi.fn(), opener: null };
    const openWindow = vi
      .spyOn(window, "open")
      .mockReturnValue(popup as unknown as ReturnType<typeof window.open>);
    const url = "https://discord.example.test/oauth";
    const page = open(({ action }) =>
      action === "start"
        ? { status: "pending", requestId: "r1", authorizationUrl: url }
        : { status: "ready", accounts: [account("discord", "team")] },
    );
    await page.settled(() => expect(page.button("Connect Discord").disabled).toBe(false));
    page.press(page.button("Connect Discord"));
    await page.settled(() => expect(page.text()).toContain("Waiting"));
    const link = page.button("Continue in Discord") as HTMLElementTagNameMap["cds-button"];
    expect(link).toMatchObject({ href: url, target: "_blank", linkRole: "link" });
    page.press(page.button("Cancel"));
    await page.settled(() => expect(page.button("Connect Discord").disabled).toBe(false));
    expect(page.calls("users.channelIdentity")).toContainEqual({
      action: "cancel",
      channelId: "discord",
      accountId: "team",
      requestId: "r1",
    });
    openWindow.mockRestore();
  });

  it("says what a linked account may do, and offers the others", async () => {
    const team = { ...account("discord", "team", ["ada#1"]), roleDmAccess: true };
    const page = open(() => ({
      status: "ready",
      accounts: [team, account("discord", "community")],
    }));
    await page.settled(() => expect(page.text()).toContain("ada#1"));
    expect(page.findButton("Disconnect")?.disabled).toBe(false);
    expect(page.query(".profile-account-picker")).not.toBeNull();
    expect(page.texts("app-settings-status")).toHaveLength(2);
  });

  it("says who can help when the gateway has no Discord account", async () => {
    const page = open(() => ({ status: "ready", accounts: [] }));
    await page.settled(() =>
      expect(page.text(page.get(".profile-discord-description > :last-child"))).toContain(
        "An admin needs to set up a Discord account",
      ),
    );
    expect(page.texts("app-settings-status")).toEqual(["Not connected"]);
    expect(page.query("cds-button")).toBeNull();
  });
});

describe("the OpenClaw ID", () => {
  const status = (accountSignIn: "popup" | "device" | null, state = "on") => ({
    status: { state },
    link: { linked: true, hostname: "studio-e61zr.crabd.xyz" },
    channel: null,
    accountSignIn,
    services: { issuerUrl: null, discoveryUrl: null, loaderDomain: null },
  });
  const open = (handlers: Handlers, enabled = true) => {
    const page = openProfile({ component: OpenClawIdIdentity, handlers });
    page.config.publish({ openclawIdEnabled: enabled });
    return page;
  };

  it("names the claw of its owner and unlinks the account", async () => {
    let linked = [{ email: "josh@id.test", owner: true }];
    const page = open({
      "openclawId.status": () => status("device"),
      "openclawId.account": ({ action }) => {
        if (action === "unlink") linked = [];
        return { linked };
      },
    });
    await page.settled(() => expect(page.text()).toContain("josh@id.test · Owner of studio"));
    page.press(page.button("Unlink"));
    await page.settled(() => expect(page.text()).toContain("Not linked"));
  });

  it("has no row where the gateway does not use it", async () => {
    const page = open({ "openclawId.status": () => status("device", "off") });
    await page.settled(() => expect(page.calls("openclawId.status")).toHaveLength(1));
    await Promise.resolve();
    TestBed.tick();
    expect(page.query(".settings-row")).toBeNull();
  });

  it("keeps its place while it loads, and reads again after a failure", async () => {
    const gate = Promise.withResolvers<void>();
    let failing = true;
    const page = open({
      "openclawId.status": async () => {
        await gate.promise;
        if (failing) throw new Error("gateway unavailable");
        return status("device");
      },
      "openclawId.account": () => ({ linked: [] }),
    });
    expect(page.text()).toContain("OpenClaw ID");
    expect(page.text()).toContain("Loading");
    gate.resolve();
    await page.settled(() => expect(page.text()).toContain("Couldn’t load your OpenClaw ID link."));
    failing = false;
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.text()).toContain("Not linked"));
  });
});

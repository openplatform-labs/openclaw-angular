import { createComponent, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { startOpenClawIdFeatureLifetime } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import type { OpenClawIdPublication, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import {
  beginOpenClawIdDeviceSignIn,
  finishOpenClawIdDeviceSignIn,
} from "@ui/lib/openclaw-id/device-sign-in.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import type { MenuEntry, MenuItem } from "../../../../shared/floating/menu-types";
import { installDialogDom } from "../../../../shared/dialogs/testing/dialog-dom";
import { openClawIdAccount, signOutOfOpenClawId } from "../substitutes/account";
import { account, clientOf, linked, signIn, status } from "../testing/account-fixture";
import { renderToasts, watchClipboard } from "../testing/dialog-fixture";
import {
  openClawIdMenuEntries,
  openClawIdMenuIdentity,
  openClawIdSignOutEntries,
} from "./account-menu";
import { selectOpenClawIdMenuValue } from "./select-menu-value";

function flatten(entries: readonly MenuEntry[]): MenuEntry[] {
  return entries.flatMap((entry) =>
    entry.kind === "group"
      ? flatten(typeof entry.items === "function" ? entry.items() : entry.items)
      : [entry],
  );
}

function textOf(entry: MenuEntry): string {
  if (!("content" in entry) || !entry.content) {
    return "";
  }
  if (typeof entry.content === "string") {
    return entry.content;
  }
  if (!("component" in entry.content)) {
    throw new Error("The rows are components.");
  }
  const { component, inputs = {} } = entry.content;
  const row = createComponent(component, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
  });
  for (const [name, value] of Object.entries(inputs)) {
    row.setInput(name, value);
  }
  row.changeDetectorRef.detectChanges();
  const text = row.location.nativeElement.textContent.replaceAll(/\s+/gu, " ").trim();
  row.destroy();
  return text;
}

function menu(
  current: OpenClawIdStatusResult | null,
  publication?: OpenClawIdPublication,
  canManageDevices = false,
) {
  const entries = flatten([
    ...openClawIdMenuEntries(current, publication, undefined, canManageDevices),
    ...openClawIdSignOutEntries(current),
  ]);
  const rows = entries.filter((entry): entry is MenuItem => !("kind" in entry));
  return {
    labels: rows.map((entry) => entry.label),
    rows,
    ids: entries.map((entry) => entry.id),
    text: entries.map(textOf).join(" "),
  };
}

function installConfirm(answer = true) {
  const confirm = vi.fn(async (_options: unknown) => answer);
  TestBed.configureTestingModule({
    providers: [provideUiDialogs(), { provide: DialogService, useValue: { confirm } }],
  });
  TestBed.inject(EnvironmentInjector);
  return confirm;
}

function installToasts() {
  const dom = installDialogDom();
  onTestFinished(() => dom.restore());
  return renderToasts();
}

// Port of ui/src/components/openclaw-id/account-menu.test.tsx.
describe("the OpenClaw ID in the identity menu", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));

  afterEach(() => {
    vi.useRealTimers();
    signOutOfOpenClawId();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["local_operator", true, true, true],
    ["local_operator", true, false, false],
    ["local_operator", false, true, true],
    ["local_operator", false, false, false],
    ["tunnel", true, true, false],
    [null, true, true, false],
  ] as const)(
    "shows reset only for a local v2 claw (channel %s, linked %s, v2 %s)",
    (channel, isLinked, v2, visible) => {
      const current = status({ channel, link: { ...linked, linked: isLinked } });
      expect(menu(current, undefined, v2).labels.includes("Reset remote access")).toBe(visible);
    },
  );

  it("opens only the account confirmation for v2 unlink, and only locally", () => {
    const accountUnlinkUrl = "https://claws.example.test/?unlink=example";
    const local = status({ link: { ...linked, version: 2, accountUnlinkUrl } });
    const remote = { ...local, channel: "tunnel" as const };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { client, request } = clientOf(() => undefined);
    expect(menu(local, undefined, true).labels).toContain("Unlink from OpenClaw ID");
    expect(menu(remote, undefined, true).labels).not.toContain("Unlink from OpenClaw ID");
    selectOpenClawIdMenuValue("openclaw-id:unlink", { status: remote, client, basePath: "" });
    expect(open).not.toHaveBeenCalled();
    selectOpenClawIdMenuValue("openclaw-id:unlink", { status: local, client, basePath: "" });
    expect(open).toHaveBeenCalledWith(accountUnlinkUrl, "_blank", "noopener,noreferrer");
    expect(request).not.toHaveBeenCalled();
  });

  it("offers reset to a signed-in local v2 operator instead of legacy key operations", async () => {
    const current = status({
      link: {
        ...linked,
        version: 2,
        accountUnlinkUrl: "https://claws.example.test/?unlink=example",
      },
    });
    await signIn(current);
    const { labels } = menu(current, undefined, true);
    expect(labels).toContain("Unlink from OpenClaw ID");
    expect(labels).not.toContain("Signed-in devices");
    expect(labels).toContain("Reset remote access");
    expect(labels).not.toContain("Move to new keys");
  });

  it("offers approval without a legacy link or local sign-in, including beside reset", async () => {
    const local = status();
    const tunnel = status({ channel: "tunnel", owner: false, connection: { kind: "none" } });
    const approve = "Approve another device";
    expect(menu(local, undefined, true).labels).toContain(approve);
    expect(menu(tunnel, undefined, true).labels).toEqual([approve]);
    expect(menu(tunnel).labels).not.toContain(approve);
    await signIn(local);
    expect(menu(local, undefined, true).labels).toEqual([
      approve,
      "Reset remote access",
      "Sign out of OpenClaw ID",
    ]);
  });

  it("signs in over a personal sign-in with a device code and shows the account", async () => {
    vi.useFakeTimers();
    const personal = status({
      channel: null,
      accountSignIn: "device",
      owner: false,
      connection: { kind: "none" },
    });
    expect(openClawIdMenuIdentity(personal)).toBeNull();
    let polls = 0;
    const { client } = clientOf((method, params) => {
      expect(method).toBe("openclawId.account");
      if (params["action"] === "device_begin") {
        return {
          state: "d1",
          userCode: "WDJB-MJHT",
          verificationUri: "https://issuer.example.test/device",
          verificationUriComplete: "https://issuer.example.test/device?user_code=WDJB-MJHT",
          expiresAt: Date.now() + 600_000,
          interval: 5,
        };
      }
      expect(params).toEqual({ action: "device_poll", state: "d1" });
      polls += 1;
      return polls < 2 ? { pending: true, interval: 5 } : { account, idToken: "device-token" };
    });
    const started = await beginOpenClawIdDeviceSignIn(client);
    const finished = finishOpenClawIdDeviceSignIn({
      client,
      started,
      basePath: "",
      signal: new AbortController().signal,
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(polls).toBe(0);
    await vi.advanceTimersByTimeAsync(10_001);
    await expect(finished).resolves.toMatchObject({ signedIn: { email: "owner@example.test" } });
    expect(openClawIdAccount()?.idToken).toBe("device-token");
    expect(openClawIdMenuIdentity(personal)).toEqual({
      name: "Owner",
      detail: "owner@example.test · OpenClaw ID",
    });
    const signedIn = menu(personal);
    expect(signedIn.labels).toContain("Sign out of OpenClaw ID");
    expect(signedIn.labels).not.toContain("Move to new keys");
    expect(signedIn.labels).not.toContain("Signed-in devices");
  });

  it("retires a device sign-in when this origin signs out while it starts", async () => {
    const begun = Promise.withResolvers<unknown>();
    const { client } = clientOf(() => begun.promise);
    const starting = beginOpenClawIdDeviceSignIn(client);
    window.localStorage.setItem("openclaw.openclawId.signedOut", "another-tab");
    begun.resolve({
      state: "d1",
      userCode: "WDJB-MJHT",
      verificationUri: "https://issuer.example.test/device",
      verificationUriComplete: null,
      expiresAt: Date.now() + 600_000,
      interval: 5,
    });
    await expect(starting).rejects.toThrow("You signed out while sign-in was in progress");
  });

  it("stops polling a device sign-in when it is cancelled", async () => {
    vi.useFakeTimers();
    const { client, request } = clientOf(() => ({ pending: true, interval: 5 }));
    const stop = new AbortController();
    const finished = finishOpenClawIdDeviceSignIn({
      client,
      started: {
        state: "d1",
        userCode: "WDJB-MJHT",
        verificationUri: "https://issuer.example.test/device",
        verificationUriComplete: null,
        expiresAt: Date.now() + 600_000,
        interval: 5,
        signOutGeneration: window.localStorage.getItem("openclaw.openclawId.signedOut"),
      },
      basePath: "",
      signal: stop.signal,
    });
    const settled = expect(finished).rejects.toBeDefined();
    await vi.advanceTimersByTimeAsync(5_000);
    stop.abort();
    await settled;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledOnce();
    expect(openClawIdAccount()).toBeNull();
  });

  it("is absent when the Labs flag is off", () => {
    expect(menu(null).labels).toEqual([]);
    expect(menu(status({ status: { state: "off" } })).text.trim()).toBe("");
  });

  it("local signed-out shows sign-in, keeps the local identity, and still offers Unlink", () => {
    const current = status({ link: linked });
    expect(openClawIdMenuIdentity(current)).toEqual({
      name: "Local access",
      detail: "This computer",
    });
    expect(menu(current).labels).toEqual(["Sign in with OpenClaw ID", "Unlink from OpenClaw ID"]);
    expect(menu(status()).labels).toEqual(["Sign in with OpenClaw ID"]);
    expect(menu(status({ channel: null, link: linked })).labels).not.toContain(
      "Unlink from OpenClaw ID",
    );
  });

  it("puts a standby copy's explanation first, signed in or not", () => {
    const current = status({
      status: { state: "standby", reason: "held_elsewhere", hostname: "studio-e61zr.crabd.xyz" },
    });
    const { text, ids } = menu(current);
    expect(text).toContain("Another copy of this claw is running");
    expect(text).toContain("studio-e61zr.crabd.xyz");
    expect(text).toContain("stop the Gateway on the old computer");
    expect(text).toContain("up to 5 minutes");
    expect(ids.indexOf("openclaw-id-standby")).toBe(0);
    expect(ids).toContain("openclaw-id:sign-in");
    expect(menu(status({ status: { state: "standby", reason: "checking" } })).text).not.toContain(
      "Another copy",
    );
    expect(
      menu(status({ channel: "tunnel", status: { state: "standby", reason: "stale" } })).text,
    ).not.toContain("out of date");
  });

  it.each([
    [status(), null],
    [
      status({ channel: null, accountSignIn: null, owner: false, connection: { kind: "none" } }),
      "Sign in through Tailscale or another personal sign-in, or on the computer that runs this claw.",
    ],
    [
      status({
        channel: null,
        accountSignIn: "device",
        owner: false,
        connection: { kind: "none" },
      }),
      null,
    ],
    [
      status({ services: { issuerUrl: null, discoveryUrl: null, loaderDomain: null } }),
      "OpenClaw ID is not set up for this claw. Ask the person who manages it to finish setup.",
    ],
  ])("gives the sign-in card its availability reason", (current, reason) => {
    const { rows } = menu(current);
    const card = rows.find((entry) => entry.id === "openclaw-id:sign-in");
    expect(card?.class).toContain("sidebar-openclaw-id__card");
    expect(card?.label).toBe("Sign in with OpenClaw ID");
    expect(card?.disabled).toBe(Boolean(reason));
    expect(card?.attributes?.["aria-description"]).toBe(reason ?? undefined);
    expect(textOf(card!)).toBe(`Sign in with OpenClaw ID${reason ?? ""}`);
  });

  it("remote owner shows verified account, encrypted device and no local actions", () => {
    const current = status({
      channel: "tunnel",
      link: linked,
      connection: {
        kind: "owner",
        deviceLabel: "Owner phone",
        ownerAccountId: account.sub,
        accountEmail: account.email,
        accountName: account.name,
      },
    });
    expect(openClawIdMenuIdentity(current)).toEqual({
      name: "Owner",
      detail: "owner@example.test · Owner",
    });
    expect(menu(current).labels).toEqual(["Signed-in devices"]);
    expect(menu(current).text).toContain("End-to-end encryptedOwner phone · this device");
    expect(menu(current).text).not.toMatch(
      /reachable|crabd|People|\bAccess\b|Sign in|Regenerate|never-display/u,
    );
    expect(menu(current).rows[0]?.details).toBeUndefined();
  });

  it.each([
    ["viewer", "Viewer"],
    ["operator", "Operator"],
    ["guest", "guest"],
  ] as const)(
    "remote %s shows own identity and member device actions without owner controls",
    (role, label) => {
      const current = status({
        channel: "tunnel",
        owner: false,
        link: linked,
        connection: {
          kind: "member",
          role,
          accountId: "member-id",
          email: "member@example.test",
          displayName: "Member",
          invitedBy: { name: "Owner", email: "owner@example.test" },
        },
      });
      expect(openClawIdMenuIdentity(current)).toEqual({
        name: "member@example.test",
        detail: `${label} on studio`,
      });
      expect(menu(current).labels).toEqual(["Approve a new device", "Signed-in devices"]);
      expect(menu(current).text).toContain("Invited by Owner");
      expect(menu(current).text).not.toMatch(/People|\bAccess\b|Regenerate|Remote access|Sign in/u);
    },
  );

  it("omits the unknown inviter rather than inventing one", () => {
    const current = status({
      channel: "tunnel",
      owner: false,
      connection: {
        kind: "member",
        role: "viewer",
        accountId: "secret-id",
        email: null,
        displayName: null,
      },
    });
    expect(openClawIdMenuIdentity(current)?.name).toBe("OpenClaw ID account");
    expect(menu(current).text).not.toContain("Invited by");
  });

  it("shows this browser's own account before a v2 claw is linked", async () => {
    const current = status({
      protocol: { active: null, offered: "v2" },
      connection: { kind: "local", accountEmail: null, accountName: null },
    });
    expect(openClawIdMenuIdentity(current)?.name).toBe("Local access");
    await signIn(current);
    expect(openClawIdMenuIdentity(current)).toEqual({
      name: account.name,
      detail: `${account.email} · Local access`,
    });
  });

  it("does not claim Owner when tunnel identity is unavailable", () => {
    const current = status({ channel: "tunnel", owner: false, connection: { kind: "none" } });
    expect(openClawIdMenuIdentity(current)).toEqual({
      name: "OpenClaw ID account",
      detail: "End-to-end encrypted",
    });
    expect(menu(current).labels).toEqual([]);
  });

  it("uses the account fallback, never a raw ID, when the owner email is missing", () => {
    const current = status({
      channel: "tunnel",
      link: linked,
      connection: { kind: "owner", deviceLabel: null, ownerAccountId: account.sub },
    });
    expect(openClawIdMenuIdentity(current)).toEqual({
      name: "OpenClaw ID account",
      detail: "Owner",
    });
    expect(menu(current).text).not.toContain(account.sub);
  });

  it.each([true, false])(
    "local linked reflects relayOnline=%s and offers a copy link and devices",
    async (relayOnline) => {
      const current = status({
        link: linked,
        status: { state: "on", tunnel: { state: "running", relayOnline } },
        connection: { kind: "local", accountEmail: account.email, accountName: account.name },
      });
      await signIn(current);
      expect(openClawIdMenuIdentity(current)?.detail).toBe("owner@example.test · Local access");
      expect(menu(current).labels).toEqual([
        "Copy claw link",
        "Move to new keys",
        "Unlink from OpenClaw ID",
        "Signed-in devices",
        "Sign out of OpenClaw ID",
      ]);
      expect(menu(current).text).toContain(`Remote access on${relayOnline ? "Online" : "Offline"}`);
      expect(menu(current).text).not.toMatch(/People|\bAccess\b|Regenerate|Turn off remote/u);
    },
  );

  it("points to the account menu when copying the Claw link fails", async () => {
    const toasts = installToasts();
    watchClipboard(false);
    const onLinkCopied = vi.fn();
    selectOpenClawIdMenuValue("openclaw-id:copy-link", {
      status: status({ link: linked }),
      client: null,
      basePath: "",
      onLinkCopied,
    });
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        {
          severity: "error",
          message:
            "OpenClaw couldn’t copy the Claw link. Try copying it again from the account menu.",
        },
      ]),
    );
    expect(onLinkCopied).not.toHaveBeenCalled();
  });

  it("offers another sign-in when OpenClaw ID sign-in does not finish", async () => {
    const toasts = installToasts();
    vi.stubGlobal("webkit", {
      messageHandlers: {
        openclawIdSignIn: {
          postMessage: vi.fn(async () => ({ state: "fixture", code: null, error: null })),
        },
      },
    });
    const { client, request } = clientOf(() => ({
      authorizationUrl: "https://issuer.example.test/authorize",
      state: "fixture",
    }));
    selectOpenClawIdMenuValue("openclaw-id:sign-in", { status: status(), client, basePath: "" });
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        {
          severity: "error",
          message: "Sign-in with OpenClaw ID didn’t finish. You can start sign-in again.",
          durationMs: 12_000,
        },
      ]),
    );
    expect(request).toHaveBeenCalledOnce();
  });

  it("only offers Make reachable after sign-in, without trusting browser profile storage", async () => {
    const confirm = installConfirm();
    const current = status();
    const request = await signIn(current);
    expect(menu(current).labels).toEqual(["Turn on remote access", "Sign out of OpenClaw ID"]);
    expect(openClawIdMenuIdentity(current)?.name).toBe("OpenClaw ID account");
    expect(request).toHaveBeenLastCalledWith("openclawId.authority", {
      action: "account_complete",
      state: "s1",
      code: "test-code",
    });
    selectOpenClawIdMenuValue("openclaw-id:sign-out", {
      status: current,
      client: null,
      basePath: "",
    });
    expect(confirm).toHaveBeenCalledWith({
      title: "Sign out of OpenClaw ID",
      message: "This claw stays reachable for you and the people you've invited.",
      confirmLabel: "Sign out of OpenClaw ID",
    });
    await vi.waitFor(() => expect(menu(current).labels).toEqual(["Sign in with OpenClaw ID"]));
  });

  it("keeps the local account when the reachability confirmation is cancelled", async () => {
    const confirm = installConfirm(false);
    const current = status({ link: linked });
    await signIn(current);
    selectOpenClawIdMenuValue("openclaw-id:sign-out", {
      status: current,
      client: null,
      basePath: "",
    });
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    await confirm.mock.results[0]?.value;
    await Promise.resolve();
    expect(menu(current).labels).toContain("Sign out of OpenClaw ID");
  });

  it("warns about unusable or superseded keys on this computer, each with its fix", async () => {
    const refused = status({
      link: linked,
      status: { state: "keys_refused", key: "gateway", reason: "keys_missing" },
    });
    await signIn(refused);
    const keys = menu(refused);
    expect(keys.text).toContain("Remote access is off: a key file is missing");
    expect(keys.text).not.toContain("Remote access on");
    expect(keys.labels).toContain("Move to new keys");
    expect(keys.labels).not.toContain("Unlink from OpenClaw ID");
    const endpointRefused = menu(
      status({
        link: linked,
        status: { state: "keys_refused", key: "endpoint", reason: "key_mismatch" },
      }),
    );
    expect(endpointRefused.text).toContain("Remote access is off: a key file has the wrong key");
    expect(endpointRefused.labels).toContain("Unlink from OpenClaw ID");
    const superseded = menu(status({ link: linked }), {
      state: "failed",
      code: "binding_superseded",
      message: "x",
    });
    expect(superseded.text).toContain("Newer keys are in use for this claw");
    expect(superseded.labels).toContain("Move to new keys");
    const pending = menu(status({ link: linked }), {
      state: "failed",
      code: "needs_link_code",
      message: "x",
    });
    expect(pending.text).toContain("New keys aren't published yet");
    expect(pending.labels).toContain("Publish new keys");
    const remote = menu(status({ channel: "tunnel", link: linked, connection: { kind: "none" } }), {
      state: "failed",
      code: "binding_superseded",
      message: "x",
    });
    expect(remote.text).not.toContain("Newer keys");
    expect(remote.labels).not.toContain("Move to new keys");
    expect(remote.labels).not.toContain("Unlink from OpenClaw ID");
  });

  it("publishes new keys with a link code fetched from the signed-in account", async () => {
    const current = status({ link: linked });
    await signIn(current);
    const { client, request } = clientOf((_method, params) =>
      params["action"] === "account_link_code"
        ? { code: "ACCOUNT-CODE" }
        : { publication: { state: "published", ownerAccountId: "a", snapshotSeq: 3 } },
    );
    const onKeysChanged = vi.fn();
    selectOpenClawIdMenuValue("openclaw-id:publish-keys", {
      status: current,
      client,
      basePath: "",
      onKeysChanged,
    });
    await vi.waitFor(() =>
      expect(request).toHaveBeenLastCalledWith("openclawId.authority", {
        action: "publish",
        enrollmentCode: "ACCOUNT-CODE",
      }),
    );
    expect(request).toHaveBeenCalledWith("openclawId.authority", {
      action: "account_link_code",
      idToken: "test-token",
    });
    await vi.waitFor(() => expect(onKeysChanged).toHaveBeenCalledOnce());
  });

  it("explains who can set up v2, and shows nothing extra to an admin who can", async () => {
    const v2 = (overrides: Partial<OpenClawIdStatusResult>) =>
      status({
        channel: null,
        remoteAccessSetup: null,
        accountSignIn: null,
        owner: false,
        connection: { kind: "none" },
        protocol: { active: null, offered: "v2" },
        ...overrides,
      });
    expect(menu(v2({})).text).toContain(
      "sign in as an admin through Tailscale or another personal sign-in, or open OpenClaw on the computer that runs this claw.",
    );
    await signIn(status());
    expect(menu(v2({ accountSignIn: "device" })).text).toContain(
      "Only an admin can turn on remote access for this claw.",
    );
    const admin = menu(v2({ accountSignIn: "device", remoteAccessSetup: "personal_admin" }));
    expect(admin.text).not.toContain("Set up remote access");
    signOutOfOpenClawId();
    const member = menu(v2({ accountSignIn: "device" }));
    expect(member.labels).toContain("Sign in with OpenClaw ID");
    expect(member.text).toContain("Only an admin can turn on remote access for this claw.");
    const unconfigured = menu(v2({ channel: "local_operator", status: { state: "unconfigured" } }));
    expect(unconfigured.text).toContain("Remote access is not set up for this claw");
    const missing = { state: "unconfigured" as const, missing: ["discoveryUrl", "relayUrl"] };
    expect(menu(v2({ channel: "local_operator", status: missing })).text).toContain(
      "An admin needs to add these OpenClaw ID settings first: discovery URL, relay URL.",
    );
  });

  it("offers Turn on remote access to an admin on a personal sign-in, not to other people", async () => {
    await signIn(status());
    const personal = (remoteAccessSetup: OpenClawIdStatusResult["remoteAccessSetup"]) =>
      status({
        channel: null,
        remoteAccessSetup,
        accountSignIn: "device",
        owner: false,
        connection: { kind: "none" },
      });
    const admin = menu(personal("personal_admin"));
    expect(admin.labels).toEqual(["Turn on remote access", "Sign out of OpenClaw ID"]);
    expect(admin.rows[0]?.disabled).toBeFalsy();
    const graham = menu(personal(null)).rows[0];
    expect(graham?.label).toBe("Turn on remote access");
    expect(graham?.disabled).toBe(true);
    expect(graham?.focusableWhenDisabled).toBe(true);
    expect(graham?.title).toBe("Only an admin can turn on remote access for this claw.");
    const linkedAdmin = menu(
      status({
        channel: null,
        remoteAccessSetup: "personal_admin",
        accountSignIn: "device",
        owner: false,
        connection: { kind: "none" },
        link: linked,
        publication: { state: "failed", code: "needs_link_code", message: "x" },
      }),
    );
    expect(linkedAdmin.text).toContain("New keys aren't published yet");
    expect(linkedAdmin.labels).toContain("Publish new keys");
    expect(linkedAdmin.labels).not.toContain("Move to new keys");
    expect(linkedAdmin.labels).not.toContain("Copy claw link");
    const { client, request } = clientOf((_method, params) =>
      params["action"] === "account_link_code" ? { code: "ACCOUNT-CODE" } : { publication: null },
    );
    selectOpenClawIdMenuValue("openclaw-id:publish-keys", {
      status: personal("personal_admin"),
      client,
      basePath: "",
    });
    await vi.waitFor(() =>
      expect(request).toHaveBeenLastCalledWith("openclawId.authority", {
        action: "publish",
        enrollmentCode: "ACCOUNT-CODE",
      }),
    );
  });

  it("offers remote sign-out only with the loader's real service worker", () => {
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage: vi.fn() } } });
    expect(menu(status({ channel: "tunnel", link: linked })).labels).toContain(
      "Sign out of OpenClaw ID",
    );
    expect(
      selectOpenClawIdMenuValue("command:settings", { status: null, client: null, basePath: "" }),
    ).toBe(false);
  });

  it("says that a dialog could not open instead of doing nothing", async () => {
    const toasts = installToasts();
    // The feature is on, but nothing on this page can show a dialog.
    onTestFinished(startOpenClawIdFeatureLifetime());
    const current = status({ link: linked });
    selectOpenClawIdMenuValue("openclaw-id:unlink", {
      status: current,
      client: createTestGatewayClient(async () => undefined),
      basePath: "",
    });
    await vi.waitFor(() =>
      expect(toasts()).toEqual([expect.objectContaining({ severity: "error" })]),
    );
  });
});

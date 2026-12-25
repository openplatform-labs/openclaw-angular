import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { profileNotice, SetupProfileNotice, type ProfileNotice } from "./setup-profile-notice";
import { signOutOfOpenClawId } from "./substitutes/account";
import { account, clientOf } from "./testing/account-fixture";
import { attach, hasButton, openClawIdPage } from "./testing/dialog-fixture";

const begun = {
  state: "state",
  userCode: "ABCD-EFGH",
  verificationUri: "https://id.example.test/device",
  verificationUriComplete: null,
  expiresAt: 4_102_444_800_000,
  interval: 0,
};
const LINK = "Link your profile";

async function openNotice(client: GatewayBrowserClient) {
  const notice = signal<ProfileNotice | null>(profileNotice("sign_in_not_held"));
  const active = signal(true);
  @Component({
    imports: [SetupProfileNotice],
    template: `@if (notice(); as current) {
      <app-setup-profile-notice
        [notice]="current"
        [client]="client"
        [active]="active"
        (noticeChange)="notice.set($event)"
      />
    }`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Setup {
    readonly notice = notice;
    readonly client = client;
    readonly active = active;
  }
  const page = await openClawIdPage();
  attach(Setup);
  return { ...page, notice, active };
}

describe("SetupProfileNotice", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));
  afterEach(() => {
    signOutOfOpenClawId();
    vi.unstubAllGlobals();
  });

  it("offers to link only where another sign-in can help", () => {
    expect(profileNotice("linked")).toBeNull();
    expect(profileNotice("sign_in_not_held")?.canLink).toBe(true);
    for (const outcome of [null, "linked_elsewhere", "link_approval_required", "profile_linked"]) {
      expect(profileNotice(outcome)).toEqual({ message: expect.any(String), canLink: false });
    }
  });

  it("links the profile with a new sign-in and disappears", async () => {
    const { client, request } = clientOf((_method, params) =>
      params["action"] === "device_begin"
        ? begun
        : { account, idToken: "test-token", link: "linked" },
    );
    const page = await openNotice(client);
    await page.click(LINK);
    await page.settled(() => expect(page.notice()).toBeNull());
    expect(request).toHaveBeenCalledWith(
      "openclawId.account",
      expect.objectContaining({ action: "device_poll", link: true }),
    );
    await page.settled(() => expect(openModals()).toHaveLength(0));
  });

  it("explains a refusal in place of the offer", async () => {
    const { client } = clientOf((_method, params) =>
      params["action"] === "device_begin"
        ? begun
        : { account, idToken: "test-token", link: "linked_elsewhere" },
    );
    const page = await openNotice(client);
    await page.click(LINK);
    await page.settled(() => expect(page.notice()).toEqual(profileNotice("linked_elsewhere")));
    await page.settled(() => expect(hasButton(LINK)).toBe(false));
  });

  it("keeps the offer after a cancelled sign-in and does nothing once the setup is gone", async () => {
    const { client, request } = clientOf(() => ({ ...begun, interval: 600 }));
    const page = await openNotice(client);
    await page.click(LINK);
    await page.shows(begun.userCode);
    await page.click("Cancel");
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(page.notice()?.canLink).toBe(true);
    page.active.set(false);
    await page.click(LINK);
    expect(openModals()).toHaveLength(0);
    expect(request).toHaveBeenCalledOnce();
  });
});

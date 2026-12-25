import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { OpenClawIdIdentity } from "../../../pages/profile/linked-accounts/openclaw-id-identity";
import { createProfileGateway } from "../../../pages/profile/state/testing/profile-fixture";
import { openProfile } from "../../../pages/profile/testing/open-profile";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { viewQueries } from "../../github-connections/testing/view-queries";
import { provideOpenClawIdLinker } from "./linker";
import { signOutOfOpenClawId } from "./substitutes/account";
import { clientOf } from "./testing/account-fixture";
import { attach, openClawIdPage } from "./testing/dialog-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const status = {
  status: { state: "on" },
  link: { linked: true, hostname: "studio-e61zr.crabd.xyz" },
  channel: null,
  accountSignIn: "device",
};

/** The row of Profile with the real dialogs, but without the sidebar. */
async function openRow(client: GatewayBrowserClient) {
  const { gateway } = createProfileGateway({ client });
  const config = { current: { openclawIdEnabled: true }, subscribe: () => () => undefined };
  const page = await openClawIdPage({
    feature: false,
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: APPLICATION_RUNTIME, useValue: { config } },
      provideOpenClawIdLinker(),
    ],
  });
  const row = attach(OpenClawIdIdentity);
  const view = viewQueries(row.location.nativeElement as HTMLElement);
  return {
    ...page,
    row,
    view,
    async link() {
      await page.settled(() => expect(view.findButton("Link OpenClaw ID")?.disabled).toBe(false));
      view.button("Link OpenClaw ID").click();
      await page.settle();
    },
    alert: () => view.query('[role="alert"]')?.textContent?.trim(),
  };
}

function holdSignIn() {
  const key = "openclaw.openclawId.account";
  const account = JSON.stringify({
    idToken: "fixture-only-token",
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  localStorage.setItem(key, account);
  window.dispatchEvent(new StorageEvent("storage", { key, newValue: account }));
}

// Port of the cases that link in ui/src/pages/profile/openclaw-id-identity.test.tsx.
describe("linking an OpenClaw ID in Profile", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));
  afterEach(() => {
    signOutOfOpenClawId();
    vi.unstubAllGlobals();
  });

  it("is on the page", async () => {
    const page = openProfile({
      handlers: {
        "openclawId.status": () => status,
        "openclawId.account": () => ({ linked: [] }),
        "github.connections.list": () => ({ connections: [] }),
      },
    });
    page.config.publish({ openclawIdEnabled: true });
    await page.settled(() => expect(page.findButton("Link OpenClaw ID")?.disabled).toBe(false));
  });

  it("opens Link without sidebar notifications and closes it on Cancel or unmount", async () => {
    const { client, request } = clientOf((method, params) => {
      if (method === "openclawId.status") {
        return status;
      }
      if (params["action"] === "device_begin") {
        return {
          state: "fixture",
          userCode: "DEMO-ONLY",
          verificationUri: "https://id.example.test/device",
          verificationUriComplete: null,
          expiresAt: Date.now() + 600_000,
          interval: 0.4,
        };
      }
      return { linked: [] };
    });
    const page = await openRow(client);
    const expectPollingStopped = async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(request).not.toHaveBeenCalledWith(
        "openclawId.account",
        expect.objectContaining({ action: "device_poll" }),
      );
    };
    await page.link();
    await page.shows("DEMO-ONLY");
    expect(request).toHaveBeenCalledWith("openclawId.account", { action: "device_begin" });
    await page.click("Cancel");
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(document.body.textContent).not.toContain("DEMO-ONLY");
    await expectPollingStopped();
    await page.link();
    await page.shows("DEMO-ONLY");
    page.row.destroy();
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(document.body.textContent).not.toContain("DEMO-ONLY");
    await expectPollingStopped();
  });

  it("offers supported conflict recovery without merging profiles and clears the error after a later link", async () => {
    holdSignIn();
    const outcomes = ["linked_elsewhere", "linked"];
    let linked: unknown[] = [];
    const { client, request } = clientOf((method, params) => {
      if (method === "openclawId.status") {
        return status;
      }
      if (params["action"] === "link_held") {
        const link = outcomes.shift();
        linked = link === "linked" ? [{ email: "person@example.test", owner: false }] : [];
        return { link };
      }
      return { linked };
    });
    const page = await openRow(client);
    await page.settled(() => expect(page.view.text()).toContain("Not linked"));
    await page.link();
    await page.settled(() => expect(page.alert()).toBeTruthy());
    expect.soft(page.alert()).toContain("Unlink it from that profile first.");
    expect
      .soft(page.alert())
      .toContain("If both profiles belong to you, an admin can merge them instead.");
    await page.link();
    await page.settled(() => expect(page.view.findButton("Unlink")).not.toBeNull());
    expect(page.alert()).toBeUndefined();
    expect(request).toHaveBeenCalledWith("openclawId.account", {
      action: "link_held",
      idToken: "fixture-only-token",
    });
    expect(request).not.toHaveBeenCalledWith("users.merge", expect.anything());
    expect(request).not.toHaveBeenCalledWith("openclawId.account", { action: "unlink" });
    expect(openModals()).toHaveLength(0);
  });

  it("explains when self-linking requires a Claw owner's approval", async () => {
    holdSignIn();
    const { client } = clientOf((method, params) =>
      method === "openclawId.status"
        ? status
        : params["action"] === "link_held"
          ? { link: "link_approval_required" }
          : { linked: [] },
    );
    const page = await openRow(client);
    await page.settled(() => expect(page.view.text()).toContain("Not linked"));
    expect(page.view.text()).toContain("same verified email as this sign-in");
    await page.link();
    await page.settled(() =>
      expect(page.alert()).toBe(
        "You can link this OpenClaw ID yourself only if its verified email matches the email you signed in with. Otherwise, ask a Claw owner to invite it to your profile and approve your request in People.",
      ),
    );
  });
});

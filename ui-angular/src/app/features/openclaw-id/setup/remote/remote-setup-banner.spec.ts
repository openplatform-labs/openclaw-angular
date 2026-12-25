import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createGatewayHarness } from "@ui/app/overlays-access.test-support.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { button } from "../../../../shared/dialogs/testing/dialog-dom";
import { attach, hasButton, openClawIdPage } from "../../account/testing/dialog-fixture";
import { active, first, hostname, pendingSetup, upgrade } from "../testing/remote-setup-fixture";
import { LOAD_REMOTE_SETUP_DIALOG, RemoteSetupBanner } from "./remote-setup-banner";
import type { showRemoteSetupDialog } from "./remote-setup-dialog";
import { remoteSetupAction, type RemoteSetupOwner } from "./remote-setup-offer";

type Show = typeof showRemoteSetupDialog;
const UPGRADE = "Upgrade remote access";
const interruption = `openclaw.remoteUpgrade.${hostname}`;

/** The banner over a Gateway with this status. The dialog behind it only reports its opening. */
async function mountBanner(status: OpenClawIdStatusResult, people: unknown = null) {
  const answers: Record<string, unknown> = {
    "openclawId.status": status,
    "openclawId.formerPeople": people,
  };
  const request = vi.fn(async (method: string) => {
    const answer = answers[method];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
  const harness = createGatewayHarness(createTestGatewayClient(request));
  const { gateway } = harness;
  const show = vi.fn<Show>(async () => true);
  const load = vi.fn(async () => ({ showRemoteSetupDialog: show }));
  const navigate = vi.fn();
  const context = { gateway, basePath: "/claw", navigate } as unknown as ApplicationContext;
  const page = await openClawIdPage({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: LOAD_REMOTE_SETUP_DIALOG, useValue: load },
    ],
  });
  const owner = signal<RemoteSetupOwner | null>(null);
  @Component({
    imports: [RemoteSetupBanner],
    template: `@for (current of owner() ? [owner()!] : []; track current) {
      <app-remote-setup-banner [owner]="current" />
    }`,
    changeDetection: ChangeDetectionStrategy.OnPush,
  })
  class Sidebar {
    readonly owner = owner;
  }
  const connect = () =>
    owner.set({ client: gateway.snapshot.client!, revision: gateway.connectionRevision });
  connect();
  attach(Sidebar);
  await page.settle();
  return {
    ...page,
    harness,
    gateway,
    request,
    show,
    load,
    navigate,
    connect,
    disconnect: () => owner.set(null),
    answer: (method: string, value: unknown) => {
      answers[method] = value;
    },
    banner: () => document.querySelector('[data-testid="remote-access-banner"]'),
  };
}

describe("RemoteSetupBanner", () => {
  beforeEach(() => void vi.stubGlobal("sessionStorage", createStorageMock()));

  it("leaves an interrupted upgrade on the banner when Discovery lacks v2", async () => {
    sessionStorage.setItem(interruption, "1");
    const page = await mountBanner(upgrade("unavailable"));
    await page.shows(UPGRADE);
    expect(page.load).not.toHaveBeenCalled();
  });

  it.each(["unmount", "reconnect"])("retires a held dialog import on %s", async (change) => {
    const page = await mountBanner(upgrade("available"));
    await page.settled(() => expect(remoteSetupAction(page.gateway)).toBeTruthy());
    const held = Promise.withResolvers<{ showRemoteSetupDialog: Show }>();
    page.load.mockReturnValueOnce(held.promise as ReturnType<typeof page.load>);
    const pending = remoteSetupAction(page.gateway)!.open();
    if (change === "reconnect") {
      page.harness.update({ phase: "reconnecting" });
    }
    page.disconnect();
    await page.settle();
    expect(remoteSetupAction(page.gateway)).toBeNull();
    if (change === "reconnect") {
      page.harness.update({ phase: "connected" });
      page.connect();
      await page.settled(() => expect(remoteSetupAction(page.gateway)).toBeTruthy());
    }
    page.request.mockClear();
    held.resolve({ showRemoteSetupDialog: page.show });
    await pending;
    expect(page.show).not.toHaveBeenCalled();
    expect(page.request).not.toHaveBeenCalled();
  });

  it.each([
    { state: "a first setup", status: first, label: "Set up remote access" },
    { state: "an upgrade", status: upgrade("available"), label: UPGRADE },
  ])("waits for a click before $state", async ({ status, label }) => {
    const page = await mountBanner(status);
    await page.settled(() => expect(page.banner()?.textContent?.trim()).toBe(label));
    expect(page.show).not.toHaveBeenCalled();
    expect(remoteSetupAction(page.gateway)?.label).toBe(label);
    button(label).click();
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    expect(page.show).toHaveBeenCalledWith(
      expect.objectContaining({
        status,
        gateway: page.gateway,
        basePath: "/claw",
        interrupted: false,
      }),
    );
  });

  it.each([
    { state: "a saved setup", status: pendingSetup, stored: false },
    { state: "an upgrade under way", status: upgrade("switching"), stored: false },
    { state: "an upgrade this tab left", status: upgrade("available"), stored: true },
    { state: "a failed upgrade", status: upgrade("failed"), stored: false },
  ])("goes on with $state by itself", async ({ status, stored }) => {
    if (stored) {
      sessionStorage.setItem(interruption, "1");
    }
    const page = await mountBanner(status);
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    expect(page.show).toHaveBeenCalledWith(expect.objectContaining({ interrupted: stored }));
  });

  it("opens for the people to invite back and stays out of the sidebar with them", async () => {
    sessionStorage.setItem(interruption, "1");
    const page = await mountBanner(active, {
      ownerDevices: [],
      members: [],
      nodes: [],
      pendingInvites: 0,
    });
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    expect(page.banner()).toBeNull();
    expect(remoteSetupAction(page.gateway)?.label).toBe("Reconnect people");
    expect(sessionStorage.getItem(interruption)).toBeNull();
    // Nobody is left, so the offer goes.
    page.answer("openclawId.formerPeople", null);
    page.harness.emitEvent("openclawId.people.changed", {});
    await page.settled(() => expect(remoteSetupAction(page.gateway)).toBeNull());
  });

  it.each([
    { state: "somebody else owns the Claw", status: { ...active, owner: false } },
    { state: "the OpenClaw ID is off", status: { ...first, status: { state: "off" } } },
    { state: "this connection may not set it up", status: { ...first, remoteAccessSetup: null } },
  ])("offers nothing when $state", async ({ status }) => {
    const page = await mountBanner(status as OpenClawIdStatusResult);
    await page.settled(() => expect(page.request).toHaveBeenCalled());
    await page.settle();
    expect(page.banner()).toBeNull();
    expect(remoteSetupAction(page.gateway)).toBeNull();
    expect(page.show).not.toHaveBeenCalled();
  });

  it("opens with the latest status when it changes during the import", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    const held = Promise.withResolvers<{ showRemoteSetupDialog: Show }>();
    page.load.mockReturnValueOnce(held.promise as ReturnType<typeof page.load>);
    button(UPGRADE).click();
    button(UPGRADE).click();
    page.answer("openclawId.status", upgrade("switching"));
    page.harness.emitEvent("openclawId.people.changed", {});
    held.resolve({ showRemoteSetupDialog: page.show });
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    expect(page.show).toHaveBeenCalledWith(
      expect.objectContaining({ status: upgrade("switching") }),
    );
  });

  it("asks again when something changes while it reads the status", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    const slow = Promise.withResolvers<OpenClawIdStatusResult>();
    page.request.mockReturnValueOnce(slow.promise);
    button(UPGRADE).click();
    await page.settled(() => expect(page.load).toHaveBeenCalled());
    page.answer("openclawId.status", upgrade("retiring"));
    page.harness.emitEvent("openclawId.people.changed", {});
    slow.resolve(upgrade("available"));
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    expect(page.show).toHaveBeenCalledWith(
      expect.objectContaining({ status: upgrade("retiring") }),
    );
  });

  it("goes to the request in Access that the setup returns", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    page.show.mockResolvedValueOnce({ search: "?request=one" });
    await page.click(UPGRADE);
    await page.settled(() =>
      expect(page.navigate).toHaveBeenCalledExactlyOnceWith("access", { search: "?request=one" }),
    );
  });

  it("notes an attempt for this tab only while it is under way", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    await page.click(UPGRADE);
    await page.settled(() => expect(page.show).toHaveBeenCalledOnce());
    const { attempt } = page.show.mock.calls[0]![0];
    attempt(true);
    expect(sessionStorage.getItem(interruption)).toBe("1");
    attempt(false);
    expect(sessionStorage.getItem(interruption)).toBeNull();
  });

  it("reports a dialog that could not open and offers it again", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    page.show.mockRejectedValueOnce(new Error("Private diagnostic"));
    await page.click(UPGRADE);
    await page.settled(() =>
      expect(page.toasts()).toEqual([expect.objectContaining({ severity: "error" })]),
    );
    expect(document.body.textContent).not.toContain("Private diagnostic");
    await page.settled(() => expect(hasButton(UPGRADE)).toBe(true));
    await page.click(UPGRADE);
    await page.settled(() => expect(page.show).toHaveBeenCalledTimes(2));
  });

  it("ignores activity and follows other changes", async () => {
    const page = await mountBanner(upgrade("available"));
    await page.shows(UPGRADE);
    page.request.mockClear();
    page.harness.emitEvent("openclawId.people.changed", { activityOnly: true });
    await page.settle();
    expect(page.request).not.toHaveBeenCalled();
    page.answer("openclawId.status", new Error("offline"));
    page.harness.emitEvent("openclawId.people.changed", {});
    await page.settled(() => expect(page.banner()).toBeNull());
  });
});

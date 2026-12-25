import type { OpenClawIdSignedIn, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { describe, expect, it, vi } from "vitest";
import { button, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { isDisabled, watchClipboard } from "../../account/testing/dialog-fixture";
import { checkboxes } from "../../people/testing/controls";
import {
  active,
  bindingDigest,
  canAdvance,
  discoveryUnavailable,
  fakeServices,
  first,
  hostname,
  kitCode,
  mockPrepared,
  openRemoteSetup,
  pendingSetup,
  refusal,
  signedInAs,
  staleApproval,
  step,
  upgrade,
  watchDownloads,
} from "../testing/remote-setup-fixture";

const text = () => document.body.textContent ?? "";
const checked = () => checkboxes().map((box) => box.checked);

/** An upgrade with a saved kit and a compared code, right before the switch. */
async function readyToSwitch(
  next: OpenClawIdStatusResult,
  prepare: (services: ReturnType<typeof fakeServices>) => ReturnType<typeof mockPrepared> = (
    services,
  ) => mockPrepared(services),
) {
  const services = fakeServices();
  const approve = prepare(services);
  const downloads = watchDownloads();
  const setup = await openRemoteSetup(upgrade("available"), { next, services });
  await setup.click("Sign in to continue");
  await setup.click("Download as text file");
  const [file] = downloads;
  expect(file?.name).toMatch(
    /^studio\.example\.test-recovery-\d{4}-\d{2}-\d{2}-KITID0123456\.txt$/u,
  );
  const content = await file!.text;
  expect(content).toContain(`Recovery code: ${kitCode}\n`);
  expect(content).toContain("Account ID: owner\nClaw ID: next\n");
  expect(content).not.toContain("{");
  const copied = watchClipboard();
  await setup.click("Copy");
  await setup.settled(() => expect(copied).toEqual([content.trimEnd()]));
  expect(checked()).toEqual([false]);
  expect(canAdvance()).toBe(false);
  await setup.tick();
  await setup.click("Continue");
  await setup.settled(() => expect(step()).toBe("confirm"));
  expect(canAdvance()).toBe(false);
  await setup.tick();
  return { ...setup, services, approve };
}

// Port of ui/src/components/openclaw-id/remote-setup-dialog.test.tsx, the setup and the upgrade.
describe("showRemoteSetupDialog", () => {
  it.each([
    ["preparing", "Preparing remote access"],
    ["confirmed", "Address confirmed"],
    ["switching", "If this was interrupted, we’re checking whether it finished."],
    ["retiring", "Disconnecting old devices"],
  ] as const)("reads progress from %s without repeating confirmation", async (state, progress) => {
    const { request, shows, click } = await openRemoteSetup(upgrade(state));
    await shows(progress);
    if (state === "switching" || state === "retiring") {
      expect(text()).not.toContain("Sign in to cancel");
    }
    await click("Refresh");
    await shows("Remote access is ready");
    expect(request).not.toHaveBeenCalledWith("openclawId.authority", expect.anything());
  });

  it.each(["preparing", "confirmed"] as const)(
    "signs in to cancel a reopened %s upgrade and refreshes the review",
    async (state) => {
      const { request, result, reopen, services, click, shows } = await openRemoteSetup(
        upgrade(state),
        { next: upgrade("available") },
      );
      await click("Close");
      expect(await result).toBe(false);
      expect(request).not.toHaveBeenCalled();
      const reopened = reopen();
      await click("Sign in to cancel");
      await shows("Upgrade remote access");
      expect(checkboxes()[1]?.labelText).toBe("Morgan · operator");
      expect(services.signIn).toHaveBeenCalledTimes(1);
      expect(services.signIn).toHaveBeenCalledBefore(request);
      expect(services.requestLinkCode).not.toHaveBeenCalled();
      expect(request.mock.calls).toEqual([
        ["openclawId.authority", { action: "setup_cancel" }],
        ["openclawId.status", {}],
      ]);
      await click("Cancel");
      expect(await reopened).toBe(false);
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it("does not cancel if the dialog closes during sign-in", async () => {
    const services = fakeServices();
    const signIn = Promise.withResolvers<OpenClawIdSignedIn>();
    services.signIn.mockReturnValueOnce(signIn.promise);
    const { request, result, click, settle } = await openRemoteSetup(upgrade("confirmed"), {
      services,
    });
    await click("Sign in to cancel");
    await click("Close");
    expect(await result).toBe(false);
    signIn.resolve(signedInAs("owner"));
    await settle();
    expect(request).not.toHaveBeenCalled();
  });

  it("clears the interruption when the preparation is already gone", async () => {
    const { request, attempt, click, shows } = await openRemoteSetup(upgrade("preparing"), {
      next: upgrade("available"),
    });
    request.mockRejectedValueOnce(refusal("setup_refused"));
    await click("Sign in to cancel");
    await shows("Sign in to continue");
    expect(attempt).toHaveBeenLastCalledWith(false);
    expect(text()).not.toContain("Cancel setup in the original tab");
  });

  it("explains a refused cancellation and follows the Gateway into switching", async () => {
    const { request, click, shows } = await openRemoteSetup(upgrade("preparing"), {
      next: upgrade("switching"),
    });
    request
      .mockRejectedValueOnce(refusal("setup_refused"))
      .mockResolvedValueOnce(upgrade("confirmed"));
    await click("Sign in to cancel");
    await shows("Cancel setup in the original tab");
    expect(text()).not.toContain("Private server diagnostic");
    request.mockRejectedValueOnce(refusal("setup_refused"));
    await click("Sign in to cancel");
    await shows("Switching remote access");
    expect(text()).not.toContain("Sign in to cancel");
    expect(text()).not.toContain("Cancel setup in the original tab");
  });

  it.each(["available", "switching", "retiring"] as const)(
    "shows Gateway instructions while the upgrade is %s",
    async (state) => {
      const { shows } = await openRemoteSetup(
        upgrade(state, { reason: "Stop build-1 on worker-17." }),
      );
      await shows("Stop build-1 on worker-17.");
    },
  );

  it("keeps Start again on the latest reason while the upgrade is blocked", async () => {
    const reason = "Finish pending unlinks before upgrading remote access.";
    const { request, click, shows } = await openRemoteSetup(upgrade("failed"), {
      next: upgrade("failed", { reason }),
    });
    await shows("Check Discovery");
    await click("Start again");
    await shows(reason);
    expect(text()).toContain("Start again");
    expect(request.mock.calls).toEqual([["openclawId.status", {}]]);
  });

  it("offers eligible members on Start again when the upgrade becomes available", async () => {
    const { click, settled } = await openRemoteSetup(upgrade("failed"), {
      next: upgrade("available"),
    });
    await click("Start again");
    await settled(() => expect(checkboxes()).toHaveLength(3));
    const members = checkboxes().slice(1);
    expect(members.map((box) => box.labelText)).toEqual(["Morgan · operator", "Sam · reader"]);
    expect(members.every((box) => box.checked && !box.disabled)).toBe(true);
  });

  it("explains an expired attempt", async () => {
    const { click, shows } = await openRemoteSetup(upgrade("switching"), {
      next: upgrade("available"),
    });
    await click("Refresh");
    await shows("The upgrade didn't finish");
    await click("Start again");
    await shows("Upgrade remote access");
  });

  it("stops unsupported browsers before sign-in or setup", async () => {
    const services = fakeServices();
    services.supportsOwnerKit.mockResolvedValue(false);
    const { request, click, shows } = await openRemoteSetup(first, { services });
    await click("Continue");
    await shows("Chrome 160");
    expect(request).not.toHaveBeenCalled();
    expect(services.signIn).not.toHaveBeenCalled();
  });

  it("shows the Discovery refusal when the saved setup remains pending", async () => {
    const { request, click, shows } = await openRemoteSetup(pendingSetup, { next: pendingSetup });
    request.mockRejectedValueOnce(discoveryUnavailable);
    await click("Sign in with OpenClaw ID");
    await shows("Discovery doesn’t support OpenClaw ID v2 yet");
  });

  it("resumes the first publication using a fresh sign-in and the saved digest", async () => {
    const { request, click, shows } = await openRemoteSetup(pendingSetup);
    await shows(hostname);
    await click("Sign in with OpenClaw ID");
    await shows("Remote access is ready");
    expect(request.mock.calls.filter(([method]) => method === "openclawId.authority")).toEqual([
      [
        "openclawId.authority",
        {
          action: "setup_resume",
          idToken: "fresh",
          enrollmentCode: "new-code",
          bindingDigest,
          confirmed: true,
        },
      ],
    ]);
  });

  it("keeps the modal open on dismissal during a name check and settles once ready", async () => {
    const { request, result, click, shows, settle } = await openRemoteSetup(first);
    await click("Continue");
    await click("Sign in with OpenClaw ID");
    const check = Promise.withResolvers<{ hostname: string; available: boolean }>();
    request.mockReturnValueOnce(check.promise);
    await click("Check name");
    press("Escape");
    await settle();
    expect(step()).toBe("address");
    check.resolve({ hostname, available: true });
    await shows(hostname);
    press("Escape");
    expect(await result).toBe(false);
  });

  it("asks for another name when the name is taken", async () => {
    const { request, click, shows, settled } = await openRemoteSetup(first);
    await click("Continue");
    await click("Sign in with OpenClaw ID");
    request.mockResolvedValueOnce({ hostname, available: false });
    await click("Check name");
    await shows(`https://${hostname} is taken`);
    expect(request).toHaveBeenCalledWith("openclawId.authority", {
      action: "check_name",
      name: "claw",
      enrollmentCode: "new-code",
    });
    const name = document.querySelector("cds-text-input")!;
    const type = (value: string) => {
      name.value = value;
      name.dispatchEvent(new Event("input", { bubbles: true }));
    };
    type("  ");
    await settled(() => expect(canAdvance()).toBe(false));
    type(" Studio ");
    await settled(() => expect(text()).not.toContain("is taken"));
    await click("Check name");
    expect(request).toHaveBeenLastCalledWith(
      "openclawId.authority",
      expect.objectContaining({ action: "check_name", name: "studio" }),
    );
  });

  it("keeps the focus in the dialog when the next step starts with a disabled button", async () => {
    const services = fakeServices();
    mockPrepared(services, 5000);
    const { click, shows } = await openRemoteSetup(first, { services });
    await click("Continue");
    await click("Sign in with OpenClaw ID");
    await click("Check name");
    await shows(hostname);
    button("Continue")!.focus();
    await click("Continue");
    await shows("Save your recovery kit");
    expect(canAdvance()).toBe(false);
    expect(document.activeElement).toBe(document.querySelector("dialog"));
  });

  it("checks the name and cancels the prepared attempt", async () => {
    const services = fakeServices();
    mockPrepared(services, 5000);
    const { request, result, actions, click, shows } = await openRemoteSetup(first, { services });
    await click("Continue");
    await click("Sign in with OpenClaw ID");
    await click("Check name");
    await shows(hostname);
    await click("Continue");
    await shows("Save your recovery kit");
    request.mockRejectedValueOnce(new Error("Unavailable"));
    await click("Cancel");
    await shows("Setup couldn’t finish");
    await click("Cancel");
    expect(actions("setup_cancel")).toEqual([
      ["openclawId.authority", { action: "setup_cancel" }],
      ["openclawId.authority", { action: "setup_cancel" }],
    ]);
    expect(await result).toBe(false);
  });

  it("keeps a published but inactive address in progress until registration succeeds", async () => {
    const { request, click, shows } = await openRemoteSetup({
      ...active,
      status: { state: "standby", reason: "held_elsewhere" },
    });
    await shows("Another copy of this claw is running");
    expect(request).not.toHaveBeenCalled();
    await click("Refresh");
    await shows("Remote access is ready");
  });

  const secureDiscovery =
    "Remote access needs a secure (https) Discovery address. Check gateway.openclawId.discoveryUrl.";

  it("blocks insecure Discovery on the first upgrade step, before sign-in or kit creation", async () => {
    const { request, services, shows } = await openRemoteSetup({
      ...upgrade("available"),
      services: { ...first.services, discoveryUrl: "http://discovery.example.test" },
    });
    await shows(secureDiscovery);
    expect(step()).toBe("changes");
    expect(canAdvance()).toBe(false);
    expect(services.signIn).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("returns to the first step when setup_key reports an insecure address", async () => {
    const services = fakeServices();
    services.prepare.mockRejectedValueOnce(refusal("upgrade_requires_https"));
    const { click, shows } = await openRemoteSetup(upgrade("available"), { services });
    await click("Sign in to continue");
    await shows(secureDiscovery);
    expect(step()).toBe("changes");
    expect(canAdvance()).toBe(false);
    expect(services.prepare).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      { hostname, accountId: "owner", audience: "https://discovery.example.test" },
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("starts the approval clock only after the kit is saved", async () => {
    const services = fakeServices();
    const approve = mockPrepared(services, 120_000);
    const { click, shows, tick } = await openRemoteSetup(upgrade("available"), { services });
    await click("Sign in to continue");
    await shows("Save your new recovery kit");
    expect(text()).toContain("KITID0123456");
    await tick();
    expect(approve).not.toHaveBeenCalled();
    await click("Continue");
    await shows("Confirm and switch");
    expect(approve).toHaveBeenCalledOnce();
  });

  const expiringApproval = (services: ReturnType<typeof fakeServices>) => {
    const approve = mockPrepared(services, 120_000);
    approve.mockResolvedValueOnce(staleApproval());
    return approve;
  };

  it("asks to sign in again when the approval expires before confirming and keeps the kit", async () => {
    const { request, services, approve, actions, click, shows, tick } = await readyToSwitch(
      active,
      expiringApproval,
    );
    await click("Switch remote access");
    await shows("Your sign-in expired before you confirmed");
    expect(text()).not.toContain("Setup couldn’t finish");
    expect(text()).toContain("KITID0123456");
    expect(request).not.toHaveBeenCalled();
    services.signIn.mockResolvedValueOnce(signedInAs("other"));
    await click("Sign in again");
    await shows("Sign in with the same OpenClaw ID account");
    expect(approve).toHaveBeenCalledOnce();
    await click("Sign in again");
    await shows("Confirm and switch");
    expect(approve).toHaveBeenCalledTimes(2);
    expect(services.prepare).toHaveBeenCalledOnce();
    expect(checked()).toEqual([false]);
    await tick();
    await click("Switch remote access");
    await shows("Remote access is ready");
    expect(request).toHaveBeenCalledWith(
      "openclawId.authority",
      expect.objectContaining({ action: "setup_commit", ownerProof: "proof", bindingDigest }),
    );
    expect(actions("setup_cancel")).toEqual([]);
  });

  it("renews the link code when the approval starts so a slow kit save cannot outlive it", async () => {
    const { request, click, shows } = await readyToSwitch(active, (services) => {
      services.requestLinkCode
        .mockResolvedValueOnce("sign-in-code")
        .mockResolvedValueOnce("confirm-code");
      return mockPrepared(services);
    });
    await click("Switch remote access");
    await shows("Remote access is ready");
    expect(request).toHaveBeenCalledWith(
      "openclawId.authority",
      expect.objectContaining({ action: "setup_commit", enrollmentCode: "confirm-code" }),
    );
  });

  it("shows the expired step when the sign-in lapses while the approval is requested", async () => {
    const now = Date.now();
    const services = fakeServices();
    services.signIn.mockResolvedValueOnce(signedInAs("owner", 61));
    mockPrepared(services, 120_000).mockImplementationOnce(async () => {
      const clock = vi.spyOn(Date, "now").mockReturnValue(now + 2_000);
      queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => clock.mockRestore())));
      throw new Error("You signed out while linking was in progress. Sign in again.");
    });
    const { click, shows, tick } = await openRemoteSetup(upgrade("available"), { services });
    await click("Sign in to continue");
    await tick();
    await click("Continue");
    await shows("Your sign-in expired before you confirmed");
    expect(text()).not.toContain("Setup couldn’t finish");
  });

  it("offers to sign in again when the link code request reports a signed-out account", async () => {
    const services = fakeServices();
    mockPrepared(services, 120_000);
    services.requestLinkCode
      .mockResolvedValueOnce("sign-in-code")
      .mockRejectedValueOnce(refusal("signed_out"));
    const { click, shows, tick } = await openRemoteSetup(upgrade("available"), { services });
    await click("Sign in to continue");
    await tick();
    await click("Continue");
    await shows("Your sign-in expired before you confirmed");
  });

  async function signingInAgain() {
    const setup = await readyToSwitch(upgrade("available"), expiringApproval);
    await setup.click("Switch remote access");
    await setup.shows("Your sign-in expired before you confirmed");
    const signIn = Promise.withResolvers<OpenClawIdSignedIn>();
    setup.services.signIn.mockReturnValueOnce(signIn.promise);
    await setup.click("Sign in again");
    expect(isDisabled(button("Cancel"))).toBe(false);
    return {
      ...setup,
      async finishSignIn() {
        signIn.resolve(signedInAs("owner"));
        await setup.settle();
      },
    };
  }

  it("cancels the attempt when closed while signing in again after expiry", async () => {
    const { approve, actions, result, click, finishSignIn } = await signingInAgain();
    await click("Cancel");
    expect(actions("setup_cancel")).toEqual([["openclawId.authority", { action: "setup_cancel" }]]);
    expect(await result).toBe(false);
    await finishSignIn();
    expect(approve).toHaveBeenCalledOnce();
  });

  it("does not approve again when sign-in returns while cancel is pending", async () => {
    const { request, approve, click, finishSignIn } = await signingInAgain();
    request
      .mockReturnValueOnce(Promise.withResolvers<unknown>().promise)
      .mockResolvedValueOnce(upgrade("confirmed"));
    await click("Cancel");
    await finishSignIn();
    expect(approve).toHaveBeenCalledOnce();
  });

  it("stays open when cancel is refused while signing in again", async () => {
    const { request, approve, result, click, shows, finishSignIn } = await signingInAgain();
    const cancel = Promise.withResolvers<unknown>();
    request.mockReturnValueOnce(cancel.promise).mockResolvedValueOnce(upgrade("confirmed"));
    await click("Cancel");
    cancel.reject(refusal("setup_refused"));
    await shows("Sign in to cancel");
    await finishSignIn();
    expect(await result).toBe(false);
    expect(approve).toHaveBeenCalledOnce();
  });

  it("starts with an unchecked new kit after canceling a rejected confirmation", async () => {
    const { request, actions, click, shows } = await readyToSwitch(upgrade("available"));
    request
      .mockRejectedValueOnce(refusal("setup_refused"))
      .mockResolvedValueOnce(upgrade("confirmed"));
    await click("Switch remote access");
    await click("Sign in to cancel");
    await click("Sign in to continue");
    await shows("Save your new recovery kit");
    expect(checked()).toEqual([false]);
    await click("Cancel");
    expect(actions("setup_cancel")).toHaveLength(2);
  });

  it("makes an unmatched OpenClaw ID the owner only after the admin confirms it", async () => {
    const remote: OpenClawIdStatusResult = {
      ...first,
      channel: null,
      owner: false,
      accountSignIn: "device",
      remoteAccessSetup: "personal_admin",
    };
    const services = fakeServices();
    const device = (sub: string, emailVerified: boolean) => ({
      signedIn: {
        ...signedInAs(sub),
        idToken: "held",
        email: "pat@example.test",
        emailVerified,
      },
    });
    services.signInOnDevice
      .mockResolvedValueOnce(device("other", false))
      .mockResolvedValueOnce(device("owner", true));
    mockPrepared(services);
    const refused = { details: { code: "account_unconfirmed" } };
    services.prepare.mockRejectedValueOnce(refused).mockRejectedValueOnce(refused);
    services.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { request, click, shows, settled, tick } = await openRemoteSetup(remote, {
      next: { ...remote, protocol: { active: "v2", offered: "v2" }, link: active.link },
      services,
    });
    await click("Continue");
    for (const attempt of [1, 2]) {
      await click("Sign in with OpenClaw ID");
      await click("Check name");
      await click("Continue");
      await settled(() => expect(services.confirm).toHaveBeenCalledTimes(attempt));
    }
    const [asked, askedAgain] = services.confirm.mock.calls;
    expect(asked?.[0].message).toMatch(/isn’t verified.*account ID other/u);
    expect(askedAgain?.[0].message).toMatch(/pat@example.test\..*account ID owner/u);
    await shows("Save your recovery kit");
    expect(services.prepare).toHaveBeenCalledTimes(3);
    expect(services.prepare.mock.lastCall?.[4]?.()).toEqual({
      idToken: "held",
      ownerAccountId: "owner",
    });
    await tick();
    await click("Continue");
    await settled(() => expect(step()).toBe("confirm"));
    await tick();
    request.mockResolvedValueOnce({ profileLink: "link_approval_required" });
    await click("Finish setup");
    await shows("Your devices will appear as the shared owner here");
    expect(text()).not.toContain("Create invite link");
  });

  it.each([
    ["profile_linked", "Your profile already uses a different OpenClaw ID. Sign in with that one."],
    ["linked_elsewhere", "This OpenClaw ID belongs to someone else on this Gateway."],
  ])("asks for the right account on %s without suggesting an unlink", async (code, message) => {
    const { request, click, shows } = await readyToSwitch(upgrade("available"));
    request.mockRejectedValueOnce(refusal(code));
    await click("Switch remote access");
    await shows(message);
    expect(text()).not.toContain("Unlink");
  });

  it("says a profile changed when the Gateway refuses to save setup", async () => {
    const { request, click, shows } = await readyToSwitch(upgrade("available"));
    request.mockRejectedValueOnce(refusal("profile_links_changed"));
    await click("Switch remote access");
    await shows("A profile on this Gateway changed during setup, so nothing was saved.");
  });

  it("keeps the saved kit when a profile changes after setup is saved", async () => {
    const { request, click, shows } = await readyToSwitch(pendingSetup);
    request.mockRejectedValueOnce(refusal("profile_links_changed"));
    await click("Switch remote access");
    await shows("Your kit is saved. Sign in again to finish setting up this address.");
    expect(text()).not.toContain("nothing was saved");
  });

  it.each([
    ["first setup", first],
    ["a saved setup", pendingSetup],
  ])("explains why %s can't start before sign-in", async (_name, current) => {
    const { services, shows } = await openRemoteSetup({
      ...current,
      setupProblem: "Transport missing",
    });
    await shows("Transport missing");
    expect(services.signIn).not.toHaveBeenCalled();
    expect(text()).not.toContain("Continue");
  });

  it("names a Discovery without v2 when it refuses the setup confirmation", async () => {
    const { request, click, shows } = await readyToSwitch(upgrade("available"));
    request.mockRejectedValueOnce(discoveryUnavailable);
    await click("Switch remote access");
    await shows("Discovery doesn’t support OpenClaw ID v2 yet");
    await shows("Start again");
    expect(text()).not.toContain("Private server diagnostic");
  });

  it.each([
    ["upgrade_work_unconfirmed", "Reconnect the affected workers", undefined],
    ["upgrade_work_unconfirmed", "Stop build-1 on worker-17.", "Stop build-1 on worker-17."],
    ["upgrade_binding_changed", "Check the address and start again.", undefined],
    ["upgrade_inventory_unavailable", "Check Automations and try again.", undefined],
    ["upgrade_gateway_key_unavailable", "Restore the original Gateway key", undefined],
  ] as const)("explains %s after a discarded attempt: %s", async (code, reason, projected) => {
    const { request, click, shows } = await readyToSwitch(
      upgrade("available", projected ? { reason: projected } : {}),
    );
    request.mockRejectedValueOnce(refusal(code));
    await click("Switch remote access");
    await shows("Start again");
    expect(text()).toContain(reason);
    expect(text()).not.toContain("Private server diagnostic");
    expect(request).toHaveBeenCalledWith("openclawId.status", {});
  });

  it("leaves unassigned members out of Select all until reconnect", async () => {
    const { shows, tick } = await openRemoteSetup(
      upgrade("available", {
        members: [
          { accountId: "morgan", label: "Morgan", role: "operator" },
          { accountId: "sam", label: "Sam", role: null },
        ],
      }),
    );
    await shows("choose a role in Reconnect people");
    const unassigned = checkboxes()[2];
    expect(unassigned?.labelText).toBe("Sam · Unassigned");
    expect(unassigned?.disabled).toBe(true);
    expect(checked()).toEqual([true, true, false]);
    await tick(0);
    expect(checked()).toEqual([false, false, false]);
    await tick(0);
    expect(checked()).toEqual([true, true, false]);
  });

  it.each([
    [
      "all",
      [
        { accountId: "morgan", role: "operator" },
        { accountId: "sam", role: "reader" },
      ],
    ],
    ["some", [{ accountId: "morgan", role: "operator" }]],
    ["duplicate labels", [{ accountId: "morgan", role: "operator" }]],
    ["none", []],
  ] as const)("commits only the reviewed member selection: %s", async (choice, members) => {
    const services = fakeServices();
    mockPrepared(services);
    const duplicate = choice === "duplicate labels";
    const { request, click, shows, tick } = await openRemoteSetup(
      upgrade("available", {
        members: [
          { accountId: "morgan", label: "Morgan", role: "operator" },
          duplicate
            ? { accountId: "sam", label: "Morgan", role: "operator" }
            : { accountId: "sam", label: "Sam", role: "reader" },
        ],
      }),
      { services },
    );
    expect(checked()).toEqual([true, true, true]);
    if (duplicate) {
      expect(
        checkboxes()
          .slice(1)
          .map((box) => box.labelText),
      ).toEqual(["Morgan (morgan) · operator", "Morgan (sam) · operator"]);
    }
    if (choice !== "all") {
      await tick(choice === "none" ? 0 : 2);
      expect(checkboxes()[0]?.indeterminate).toBe(choice !== "none");
    }
    await click("Sign in to continue");
    await shows("Save your new recovery kit");
    expect(checked()).toEqual([false]);
    await tick();
    await click("Continue");
    await shows("Confirm and switch");
    if (duplicate) {
      expect(text()).toContain("Morgan (morgan) · operator");
      expect(text()).not.toContain("Morgan (sam)");
    } else {
      expect(text().includes("Sam · reader")).toBe(choice === "all");
    }
    expect(text()).toContain("can’t be undone");
    await tick();
    await click("Switch remote access");
    await shows("Remote access is ready");
    expect(request).toHaveBeenCalledWith(
      "openclawId.authority",
      expect.objectContaining({
        action: "setup_commit",
        reinvite: { members },
        confirmed: true,
        ownerProof: "proof",
      }),
    );
  });

  it.each(["Close", "Sign in to cancel", "Wrong account"])(
    "recovers from expired setup cancellation: %s",
    async (action) => {
      const services = fakeServices();
      mockPrepared(services);
      const { request, result, actions, toasts, click, shows } = await openRemoteSetup(
        upgrade("available"),
        { next: upgrade("preparing"), services },
      );
      await click("Sign in to continue");
      await shows("Save your new recovery kit");
      request.mockRejectedValueOnce(refusal("setup_refused"));
      await click("Cancel");
      await shows("Sign in to cancel");
      expect(toasts()).toEqual([]);
      if (action === "Wrong account") {
        services.signIn.mockResolvedValueOnce(signedInAs("other"));
        await click("Sign in to cancel");
        await shows("Closing this dialog won’t cancel setup");
        await click("Close");
      } else {
        await click(action);
      }
      expect(await result).toBe(false);
      const signingIn = action === "Sign in to cancel";
      expect(services.signIn).toHaveBeenCalledTimes(action === "Close" ? 1 : 2);
      expect(services.requestLinkCode).toHaveBeenCalledTimes(1);
      expect(services.prepare).toHaveBeenCalledTimes(1);
      expect(actions("setup_cancel")).toHaveLength(signingIn ? 2 : 1);
      expect(toasts()).toHaveLength(signingIn ? 1 : 0);
    },
  );

  it("warns that the new kit is inactive when canceled before save confirmation", async () => {
    const services = fakeServices();
    mockPrepared(services);
    const { request, result, toasts, click, shows } = await openRemoteSetup(upgrade("available"), {
      services,
    });
    await click("Sign in to continue");
    await shows("Save your new recovery kit");
    const code = document.querySelector<HTMLInputElement>("#openclaw-recovery-kit-password")!;
    expect(code.value === kitCode).toBe(true);
    await click("Cancel");
    await result;
    expect(request).toHaveBeenCalledWith("openclawId.authority", { action: "setup_cancel" });
    expect(toasts().map(({ message }) => message)).toEqual([
      "Setup canceled. The new kit never became active.",
    ]);
    expect(code.value).toBe("");
  });

  it.each(["preparing", "available"] as const)(
    "refreshes changed members while %s without replaying the commit",
    async (state) => {
      const services = fakeServices();
      mockPrepared(services);
      const before = upgrade("available", {
        members: [
          { accountId: "morgan", label: "Morgan", role: "operator" },
          { accountId: "sam", label: "Sam", role: "reader" },
          { accountId: "removed", label: "Robin", role: "reader" },
        ],
      });
      const latest = upgrade("available", {
        members: [
          { accountId: "sam", label: "Sam", role: "reader" },
          { accountId: "new", label: "Avery", role: "operator" },
          { accountId: "morgan", label: "Morgan", role: "reader" },
        ],
      });
      const { request, actions, click, shows, tick } = await openRemoteSetup(before, {
        next: latest,
        services,
      });
      await click("Sign in to continue");
      await tick();
      await click("Continue");
      await shows("Confirm and switch");
      await tick();
      request.mockRejectedValueOnce(refusal("upgrade_members_changed"));
      if (state === "preparing") {
        request.mockResolvedValueOnce(upgrade("preparing"));
      }
      await click("Switch remote access");
      await shows("The member list changed. Review who to invite back.");
      expect(checkboxes().map((box) => box.labelText)).toEqual([
        "",
        "Sam · reader",
        "Avery · operator",
        "Morgan · reader",
      ]);
      expect(checked()).toEqual([false, true, false, false]);
      expect(actions("setup_commit").map(([, params]) => params["reinvite"])).toEqual([
        {
          members: [
            { accountId: "morgan", role: "operator" },
            { accountId: "sam", role: "reader" },
            { accountId: "removed", role: "reader" },
          ],
        },
      ]);
      expect(actions("setup_cancel")).toHaveLength(state === "preparing" ? 1 : 0);
      await click("Sign in to continue");
      await shows("Save your new recovery kit");
      expect(checked()).toEqual([false]);
    },
  );

  it("closes when the connection it was opened for is gone", async () => {
    const { harness, result } = await openRemoteSetup(upgrade("available"));
    harness.update({ phase: "reconnecting" });
    expect(await result).toBe(false);
  });
});

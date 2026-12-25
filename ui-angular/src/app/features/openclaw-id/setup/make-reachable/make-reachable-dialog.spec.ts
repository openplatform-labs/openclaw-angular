import type { OpenClawIdSignedIn } from "@ui/lib/openclaw-id/types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import { openModals, press } from "../../../../shared/dialogs/testing/dialog-dom";
import {
  hasButton,
  isDisabled,
  openClawIdPage,
  watchClipboard,
} from "../../account/testing/dialog-fixture";
import { checkboxes, toggle } from "../../people/testing/controls";
import { signedInForTest } from "../testing/stored-account";
import { showMakeReachableDialog } from "./make-reachable-dialog";
import { MAKE_REACHABLE_SERVICES, type MakeReachableOptions } from "./make-reachable.state";

const signedIn: OpenClawIdSignedIn = {
  sub: "owner",
  email: "owner@example.test",
  name: null,
  exp: 4_102_444_800,
  idToken: "synthetic",
};
const prepared = { claw_id: "synthetic-claw", hostname: "studio-test.claws.test", available: true };
const LINK = "Link your profile";

type Params = Record<string, unknown>;
type Answer = (method: string, params: Params) => unknown;

/** A Gateway that links the Claw. `online` answers one check of the relay after the other. */
function gateway({
  publication = { state: "published" },
  profileLink = null,
  online = [true],
  signInResult = null,
}: {
  publication?: unknown;
  profileLink?: string | null;
  online?: boolean[];
  signInResult?: string | Error | null;
} = {}): Answer {
  let reads = 0;
  return (method, params) => {
    if (method === "openclawId.status") {
      const relayOnline = online[Math.min(reads++, online.length - 1)];
      return { status: { state: "on", tunnel: { state: "running", relayOnline } } };
    }
    switch (params["action"]) {
      case "account_link_code":
        return { code: "synthetic-code" };
      case "commit":
        return { publication, profileLink };
      case "device_begin":
        return {
          state: "state",
          userCode: "ABCD-EFGH",
          verificationUri: "https://id.example.test/device",
          verificationUriComplete: null,
          expiresAt: 4_102_444_800_000,
          interval: signInResult === null ? 600 : 0,
        };
      case "device_poll":
        if (signInResult instanceof Error) {
          throw signInResult;
        }
        return { account: signedIn, idToken: "fresh", link: signInResult };
      default:
        return prepared;
    }
  };
}

async function open(answer: Answer, options: Partial<MakeReachableOptions> = { signedIn }) {
  if (options.signedIn) {
    signedInForTest(options.signedIn);
  }
  const page = await openClawIdPage({ providers: [provideUiDialogs()] });
  const events: string[] = [];
  const request = vi.fn(async (method: string, params: Params) => answer(method, params));
  const discard = vi.fn();
  const confirm = vi.fn(MAKE_REACHABLE_SERVICES.confirm);
  // SAFETY: the steps only hand the keys on. Their own tests cover them.
  const services = {
    ...MAKE_REACHABLE_SERVICES,
    createCeremony: () => ({
      createKit: async () => ({ text: "synthetic kit", rootFingerprint: "synthetic fingerprint" }),
      sign: async () => ({}),
      discard,
    }),
    ensureDevice: async () => {
      events.push("stored");
      return {};
    },
    announceDevice: () => events.push("announced"),
    confirm,
  } as unknown as typeof MAKE_REACHABLE_SERVICES;
  const client = createTestGatewayClient((method, params) =>
    request(method, (params ?? {}) as Params),
  );
  const result = showMakeReachableDialog(
    { client, loaderDomain: "claws.test", ...options },
    services,
  );
  await page.settle();
  const enabled = (label: string) =>
    page.settled(() => {
      expect(topButton(label), label).toBeDefined();
      expect(isDisabled(topButton(label)!), label).toBe(false);
    });
  const click = async (label: string) => {
    await enabled(label);
    topButton(label)!.click();
    await page.settle();
  };
  return {
    ...page,
    request,
    services,
    confirm,
    discard,
    events,
    result,
    enabled,
    click,
    actions: (action: string) =>
      request.mock.calls.filter(([, params]) => params["action"] === action).map(([, p]) => p),
    async save() {
      toggle(checkboxes()[0]);
      await page.settle();
    },
    async complete() {
      await click("Continue");
      await page.settled(() => expect(password()).not.toBeNull());
      toggle(checkboxes()[0]);
      await click("Continue");
      await page.shows("Your claw address");
    },
  };
}

/** The button of the dialog on top, when more than one has it. */
const topButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("cds-button, button")].findLast(
    (candidate) => candidate.textContent?.trim() === label,
  );
const password = () =>
  document.querySelector<HTMLInputElement>('input[autocomplete="new-password"]');
const linkState = (index: number) =>
  document.querySelectorAll<HTMLElement>(".openclaw-id-steps__item")[index]?.dataset["state"];
const pinState = () => linkState(1);
const relayState = () => linkState(3);
const warning = () =>
  document.querySelector<HTMLButtonElement>(
    '.openclaw-id-steps__item[data-state="warning"] button',
  );
const notice = () => document.querySelector(".openclaw-id-setup__profile");

/** Types into a Carbon field as a person does, up to leaving it. */
function enter(selector: string, value: string): void {
  const field = document.querySelector<HTMLElementTagNameMap["cds-text-input"]>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

// Port of ui/src/components/openclaw-id/make-reachable-dialog.test.tsx.
describe("Make reachable publication outcome", () => {
  const publicationStopped =
    "OpenClaw couldn’t publish this Claw’s address. Check the remote access settings on the computer running OpenClaw.";

  it.each([
    { code: "unavailable", retryable: true, expected: "will keep trying", online: true },
    { code: "internal", retryable: true, expected: "will keep trying", online: true },
    {
      code: "registration_mismatch",
      retryable: false,
      expected:
        "OpenClaw couldn’t match this Claw to its registration in OpenClaw ID. Ask the person who manages this Claw to check its setup.",
      online: false,
    },
    { code: "unavailable", retryable: false, expected: publicationStopped, online: true },
    {
      code: "registration_unavailable",
      retryable: false,
      expected: publicationStopped,
      online: true,
    },
  ])(
    "maps publication $code (retryable $retryable) without claiming readiness",
    async ({ code, retryable, expected, online }) => {
      const page = await open(
        gateway({
          publication: { state: "failed", code, message: "HTTP 503", retryable },
          online: [online],
        }),
      );
      page.request.mockImplementation(async (method, params) => {
        if (params["action"] === "commit") {
          page.events.push("commit");
        }
        return gateway({
          publication: { state: "failed", code, message: "HTTP 503", retryable },
          online: [online],
        })(method, params);
      });
      await page.click("Continue");
      await page.settled(() => expect(password()?.value).toBe("synthetic kit"));
      expect(page.actions("commit")).toEqual([]);
      const field = password()!;
      const submitted = vi.fn();
      field.form!.addEventListener("submit", submitted);
      await page.save();
      await page.click("Continue");
      await page.settled(() => expect(warning()).not.toBeNull());
      expect(page.events).toEqual(["stored", "commit", "announced"]);
      expect(submitted).toHaveBeenCalledOnce();
      expect(field.value).toBe("");
      expect(page.discard).toHaveBeenCalled();
      expect(document.querySelectorAll(".openclaw-id-steps li")).toHaveLength(4);
      expect(relayState()).toBe(online ? "done" : "running");
      expect(warning()!.getAttribute("aria-label")).toContain(expected);
      if (online && !retryable) {
        expect(warning()!.getAttribute("aria-label")).not.toContain("will keep trying");
      }
      warning()!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      await page.settled(() => {
        const tooltip = document.getElementById(warning()!.getAttribute("aria-describedby")!);
        expect(tooltip?.textContent).toContain(expected);
        expect(tooltip?.textContent).toContain("HTTP 503");
      });
      expect(document.body.textContent).not.toMatch(/add an enrollment code/i);
      await page.click("Close");
      expect(await page.result).toBe(true);
    },
  );
});

describe("Make reachable over a personal sign-in", () => {
  const profileSignInCopy =
    "OpenClaw can’t use your previous sign-in to link this profile. Choose Link your profile to sign in again.";
  const profileInviteHandoff =
    "Ask the owner to send you the invite link privately. Open the link and sign in with this OpenClaw ID. Ask the Claw owner to choose Approve under People.";

  it("toasts failed kit export and unknown link outcome without losing recovery controls", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    onTestFinished(() => opened.mockRestore());
    const answer = gateway();
    const page = await open((method, params) => {
      if (params["action"] === "commit") {
        throw new Error("Connection interrupted");
      }
      return answer(method, params);
    });
    await page.click("Continue");
    await page.click("Print or save as PDF");
    expect(page.toasts()).toEqual([
      expect.objectContaining({
        severity: "error",
        message:
          "Couldn’t save the recovery kit that way. Choose another option, such as Download as text file.",
      }),
    ]);
    expect(checkboxes()[0]?.checked).toBe(false);
    await page.save();
    await page.click("Continue");
    await page.settled(() =>
      expect(page.toasts()).toContainEqual(
        expect.objectContaining({
          message: expect.stringContaining("Could not confirm that setup finished."),
        }),
      ),
    );
    expect(document.querySelector('.openclaw-id-steps__item[data-state="failed"]')).not.toBeNull();
    expect(document.body.textContent).not.toContain("Connection interrupted");
    press("Escape");
    await page.settle();
    expect(await page.result).toBe(false);
  });

  it.each([
    { linkProfile: true, profileLink: "linked", expected: null, canLink: false },
    {
      linkProfile: true,
      profileLink: "sign_in_not_held",
      expected: profileSignInCopy,
      canLink: true,
    },
    {
      linkProfile: true,
      profileLink: "not_admin",
      expected: "Your OpenClaw ID isn't linked to your profile yet.",
      canLink: false,
    },
    {
      linkProfile: true,
      profileLink: "link_approval_required",
      expected: profileInviteHandoff,
      canLink: false,
    },
    {
      linkProfile: true,
      profileLink: "profile_linked",
      expected:
        "use Unlink in Settings → Profile to remove this profile’s existing OpenClaw ID links",
      canLink: false,
    },
    { linkProfile: false, profileLink: null, expected: null, canLink: false },
  ])(
    "links the admin's profile at commit (linkProfile $linkProfile, result $profileLink)",
    async ({ linkProfile, profileLink, expected, canLink }) => {
      const page = await open(gateway({ profileLink }), { signedIn, linkProfile });
      await page.complete();
      const [commit] = page.actions("commit");
      if (linkProfile) {
        expect(commit).toMatchObject({ idToken: "synthetic" });
      } else {
        expect(commit).not.toHaveProperty("idToken");
      }
      expect(pinState()).toBe("done");
      if (expected) {
        expect(notice()?.textContent).toContain(expected);
        expect(notice()?.textContent?.includes("Invite someone")).toBe(
          profileLink === "link_approval_required",
        );
      } else {
        expect(notice()).toBeNull();
      }
      expect(hasButton(LINK)).toBe(canLink);
      await page.click(expected ? "Close" : "Done");
      expect(await page.result).toBe(true);
      expect(page.actions("device_begin")).toEqual([]);
    },
  );

  it.each([
    { outcome: "linked", expected: null },
    { outcome: "linked_elsewhere", expected: "already linked to another profile" },
    { outcome: "link_approval_required", expected: profileInviteHandoff },
  ])(
    "links the profile with a fresh sign-in after sign_in_not_held (outcome $outcome)",
    async ({ outcome, expected }) => {
      const page = await open(gateway({ profileLink: "sign_in_not_held", signInResult: outcome }), {
        signedIn,
        linkProfile: true,
      });
      await page.complete();
      await page.click(LINK);
      await page.settled(() =>
        expect(page.actions("device_poll")).toEqual([expect.objectContaining({ link: true })]),
      );
      if (expected) {
        await page.settled(() => expect(notice()?.textContent).toContain(expected));
        await page.settled(() => expect(openModals()).toHaveLength(1));
        await page.click("Close");
      } else {
        await page.settled(() => expect(notice()).toBeNull());
        await page.click("Done");
      }
      expect(await page.result).toBe(true);
    },
  );

  it("keeps the offer after the person cancels the sign-in", async () => {
    const page = await open(gateway({ profileLink: "sign_in_not_held" }), {
      signedIn,
      linkProfile: true,
    });
    await page.complete();
    await page.click(LINK);
    await page.shows("ABCD-EFGH");
    press("Escape");
    await page.settled(() => expect(openModals()).toHaveLength(1));
    expect(notice()?.textContent).toContain(profileSignInCopy);
    await page.click("Close");
    expect(await page.result).toBe(true);
  });

  it("keeps the note and offers the link again when the sign-in fails", async () => {
    const page = await open(
      gateway({
        profileLink: "sign_in_not_held",
        signInResult: new Error("Sign-in timed out. Try again."),
      }),
      { signedIn, linkProfile: true },
    );
    await page.complete();
    await page.click(LINK);
    await page.settled(() => expect(page.actions("device_poll")).toHaveLength(1));
    press("Escape");
    await page.settled(() => expect(openModals()).toHaveLength(1));
    await page.enabled(LINK);
    expect(notice()).not.toBeNull();
  });

  it("describes an unconfirmed relay check until the relay comes online", async () => {
    const page = await open(
      gateway({ profileLink: "linked", online: [...Array<boolean>(16).fill(false), true] }),
      { signedIn, linkProfile: true },
    );
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    onTestFinished(() => void vi.useRealTimers());
    await page.complete();
    expect(relayState()).toBe("running");
    await page.enabled("Done");
    await vi.advanceTimersByTimeAsync(30_000);
    await page.settle();
    expect(relayState()).toBe("warning");
    expect(warning()?.getAttribute("aria-label")).toBe(
      "OpenClaw hasn’t confirmed that remote access is connected. This dialog will keep checking while it’s open.",
    );
    await vi.advanceTimersByTimeAsync(2_000);
    await page.settle();
    expect(relayState()).toBe("done");
    await page.click("Done");
    expect(await page.result).toBe(true);
  });

  it("stops the checks of the relay when the dialog closes", async () => {
    const page = await open(gateway({ online: [false] }));
    await page.complete();
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    onTestFinished(() => void vi.useRealTimers());
    await page.click("Done");
    expect(await page.result).toBe(true);
    const checks = page.request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(page.request).toHaveBeenCalledTimes(checks);
  });

  it("copies the address of the Claw", async () => {
    const page = await open(gateway());
    await page.complete();
    expect(document.querySelector("app-address-message")?.textContent).toBe(
      "Your claw address is https://studio-test.claws.test. Keep your recovery kit safe.",
    );
    const copied = watchClipboard();
    await page.click("Copy claw link");
    expect(copied).toEqual(["https://studio-test.claws.test"]);
  });
});

describe("Make reachable preparation", () => {
  it.each([
    {
      failure: "blocked",
      expected:
        "Couldn’t save the recovery kit that way. Choose another option, such as Download as text file.",
    },
    {
      failure: "thrown",
      expected:
        "OpenClaw couldn’t save the recovery kit this way. Choose one of the other options.",
    },
  ])("keeps the recovery kit unsaved when printing is $failure", async ({ failure, expected }) => {
    const opened = vi.spyOn(window, "open").mockImplementation(() => {
      if (failure === "thrown") {
        throw new Error("Synthetic browser failure");
      }
      return null;
    });
    onTestFinished(() => opened.mockRestore());
    const page = await open(gateway());
    await page.click("Continue");
    await page.click("Print or save as PDF");
    expect(checkboxes()[0]?.checked).toBe(false);
    expect(document.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(page.toasts()).toEqual([expect.objectContaining({ message: expected })]);
  });

  it.each([false, true])(
    "prepares once after account-code loading (manual fallback: %s)",
    async (manualCode) => {
      const preparations: ((value: unknown) => void)[] = [];
      const enrollment = Promise.withResolvers<{ code: string }>();
      const answer = gateway();
      const page = await open((method, params) => {
        switch (params["action"]) {
          case "prepare":
            return new Promise((resolve) => {
              preparations.push(resolve);
            });
          case "account_link_code":
            return enrollment.promise;
          default:
            return answer(method, params);
        }
      });
      expect(document.querySelector("#openclaw-id-claw-name")).not.toBeNull();
      expect(document.querySelector("#openclaw-id-link-code")).toBeNull();
      await page.shows("Signed in as owner@example.test.");
      if (manualCode) {
        enrollment.reject(new Error("Synthetic link-code failure"));
        await page.settled(() =>
          expect(document.querySelector("#openclaw-id-link-code")).not.toBeNull(),
        );
        expect(document.querySelector('a[href="https://claws.claws.test/link"]')).not.toBeNull();
        enter("#openclaw-id-link-code", "synthetic-code");
        await page.enabled("Continue");
        document
          .querySelector("#openclaw-id-link-code")!
          .dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        enrollment.resolve({ code: "synthetic-code" });
      }
      await page.enabled("Continue");
      await page.settled(() =>
        expect(page.actions("check_name")).toContainEqual(
          expect.objectContaining({ enrollmentCode: "synthetic-code", name: "claw" }),
        ),
      );
      const next = topButton("Continue")!;
      next.click();
      next.click();
      await page.settle();
      expect(preparations).toHaveLength(1);
      preparations[0]!(prepared);
      await page.settled(() => expect(password()).not.toBeNull());
      expect(preparations).toHaveLength(1);

      const field = password()!;
      page.confirm.mockRejectedValueOnce(new Error("Confirmation dialog could not load"));
      await page.click("Cancel");
      await page.settled(() =>
        expect(document.querySelector('[role="alert"]')?.textContent ?? "").toContain(
          "Could not confirm that setup finished",
        ),
      );
      expect(password()).toBe(field);
      expect(field.value).toBe("synthetic kit");
      await page.click("Cancel");
      await page.click("Back");
      expect(document.querySelector('[role="alert"]')).toBeNull();
      expect(password()).not.toBeNull();
      press("Escape");
      await page.settled(() => expect(openModals()).toHaveLength(2));
      await page.click("Cancel");
      expect(await page.result).toBe(false);
      await page.settled(() => expect(field.value).toBe(""));
      expect(page.discard).toHaveBeenCalled();
    },
  );

  it("says that a name is taken and goes on with another one", async () => {
    const answer = gateway();
    const page = await open((method, params) =>
      params["action"] === "check_name"
        ? { hostname: `${params["name"]}.claws.test`, available: params["name"] !== "claw" }
        : answer(method, params),
    );
    await page.settled(() =>
      expect(document.querySelector("#openclaw-id-name-status")?.textContent).toContain(
        "claw.claws.test",
      ),
    );
    const name =
      document.querySelector<HTMLElementTagNameMap["cds-text-input"]>("#openclaw-id-claw-name")!;
    expect(name.invalid).toBe(true);
    expect(isDisabled(topButton("Continue")!)).toBe(true);
    enter("#openclaw-id-claw-name", "Studio");
    name.dispatchEvent(new Event("change", { bubbles: true }));
    await page.settled(() =>
      expect(document.querySelector("#openclaw-id-name-status strong")?.textContent).toBe(
        "https://studio.claws.test",
      ),
    );
    expect(name.invalid).toBe(false);
    await page.enabled("Continue");
  });
});

describe("Make reachable and the Labs switch", () => {
  it("opens nothing while the feature is off", async () => {
    const page = await openClawIdPage({ feature: false });
    const request = vi.fn();
    const linked = await showMakeReachableDialog({
      client: createTestGatewayClient(request),
      loaderDomain: "claws.test",
    });
    await page.settle();
    expect(linked).toBe(false);
    expect(openModals()).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it("closes an open dialog when the feature turns off", async () => {
    const page = await open(gateway(), {});
    expect(openModals()).toHaveLength(1);
    page.endFeature();
    expect(await page.result).toBe(false);
    await page.settled(() => expect(openModals()).toEqual([]));
  });
});

import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { RebindCommitResult, RebindPlan } from "@ui/lib/openclaw-id/rebind.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it, vi } from "vitest";
import { openModals, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { openClawIdPage } from "../../account/testing/dialog-fixture";
import { signedInForTest, storeAccount } from "../testing/stored-account";
import { showMoveKeysDialog } from "./move-keys-dialog";
import type { REBIND_SERVICES } from "./move-keys.state";

const hostname = "studio.example.test";
const signedIn = { sub: "s", email: null, name: null, exp: 4_102_444_800, idToken: "t" };
const retryNotice = "OpenClaw couldn’t verify the keys for this Claw. Select Check to try again.";

/** What the field and the native input in it still hold. */
const secretOf = (field: HTMLElementTagNameMap["cds-text-input"]) => [
  field.value,
  field.shadowRoot?.querySelector("input")?.value,
];

const plan: RebindPlan = {
  assertCurrent: () => {},
  hostname,
  code: "c",
  // SAFETY: the dialog hands it on and never looks into it.
  binding: {} as RebindPlan["binding"],
  root: "ROOT",
  bindingSeq: { from: 1, to: 2 },
  endpoint: { from: "A", to: "B" },
  gateway: { from: "C", to: "D" },
};

async function open() {
  signedInForTest(signedIn);
  const page = await openClawIdPage();
  const commit = Promise.withResolvers<RebindCommitResult>();
  const services = {
    prepare: vi.fn<(typeof REBIND_SERVICES)["prepare"]>(async () => ({ ok: true, plan })),
    commit: vi.fn<(typeof REBIND_SERVICES)["commit"]>(() => commit.promise),
    cancel: vi.fn(async (_client: GatewayBrowserClient) => {}),
  };
  const client = createTestGatewayClient(() => {
    throw new Error("Unexpected call");
  });
  const result = showMoveKeysDialog({ client, signedIn, hostname }, services);
  await page.settle();
  const field = () => document.querySelector("cds-text-input");
  return {
    ...page,
    services,
    commit,
    result,
    field,
    async enter(code: string) {
      const input = field()!;
      input.value = code;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await page.settle();
    },
  };
}

// Port of ui/src/components/openclaw-id/move-keys-dialog.test.tsx.
describe("showMoveKeysDialog", () => {
  it.each([
    {
      reason: "an unreadable recovery code",
      refusal: { ok: false, code: "bad_kit" } as const,
      notice:
        "OpenClaw couldn’t read that recovery code. Paste the full code from your recovery kit and select Check.",
    },
    {
      reason: "an unavailable published-key lookup",
      refusal: { ok: false, code: "published_unavailable" } as const,
      notice: retryNotice,
    },
    {
      reason: "a binding sequence refusal",
      refusal: { ok: false, code: "binding_seq_too_low" } as const,
      notice: retryNotice,
    },
  ])("explains $reason without advancing to confirmation", async ({ refusal, notice }) => {
    const { services, field, enter, click, result } = await open();
    services.prepare.mockResolvedValueOnce(refusal as Awaited<ReturnType<typeof services.prepare>>);
    await enter("NOT A RECOVERY CODE");
    await click("Check");
    expect(document.querySelector('[role="alert"]')?.textContent.trim()).toBe(notice);
    expect(field()?.disabled).toBe(false);
    expect(field()?.value).toBe("NOT A RECOVERY CODE");
    expect(document.body.textContent).not.toContain("Confirm the new keys");
    await click("Cancel");
    expect(await result).toBe(false);
    expect(services.commit).not.toHaveBeenCalled();
    expect(services.cancel).not.toHaveBeenCalled();
  });

  it("explains a missing link and keeps the diagnostic behind the details", async () => {
    const { services, enter, click } = await open();
    services.prepare.mockRejectedValueOnce(
      Object.assign(new Error("this claw is not linked"), { details: { code: "not_linked" } }),
    );
    await enter("MISSING LINK FIXTURE, NOT A RECOVERY CODE");
    await click("Check");
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      "OpenClaw couldn’t find a remote-access link for this Claw.",
    );
    expect(alert?.querySelector("details")?.open).toBe(false);
    expect(alert?.querySelector("details")?.textContent).toContain("this claw is not linked");
  });

  it("names the owner of a kit that belongs to another Claw", async () => {
    const { services, enter, click, shows } = await open();
    services.prepare.mockResolvedValueOnce({
      ok: false,
      code: "wrong_kit",
      kitRoot: "OTHER-ROOT",
    } as Awaited<ReturnType<typeof services.prepare>>);
    await enter("OCK1-synthetic");
    await click("Check");
    await shows("OTHER-ROOT");
  });

  it("checks with Enter, drops the code after the check and takes the preparation back", async () => {
    const { services, field, enter, shows, settle, result } = await open();
    await enter("OCK1-synthetic");
    const input = field()!;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await shows("Confirm the new keys");
    expect(services.prepare).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kitText: "OCK1-synthetic", signedIn }),
    );
    await shows("ROOT matches your recovery kit");
    expect(secretOf(input)).toEqual(["", ""]);
    press("Escape");
    await settle();
    expect(await result).toBe(false);
    expect(services.cancel).toHaveBeenCalledOnce();
    expect(services.commit).not.toHaveBeenCalled();
  });

  it.each(["success", "follow-up-failed", "retired-follow-up-failed"])(
    "stays open through commit and reports %s without inviting another move",
    async (outcome) => {
      const { services, commit, enter, click, settle, toasts, endFeature, result } = await open();
      await enter("OCK1-synthetic");
      await click("Check");
      await click("Move to new keys");
      expect(services.commit).toHaveBeenCalledOnce();
      press("Escape");
      await settle();
      expect(openModals()).toHaveLength(1);
      if (outcome === "retired-follow-up-failed") {
        endFeature();
      }
      commit.resolve(
        outcome === "success"
          ? { ok: true, moved: true, bindingSeq: 2 }
          : {
              ok: true,
              moved: true,
              bindingSeq: 2,
              published: null,
              followUpError: "tunnel restart failed",
              nextStep: "openclaw id status",
            },
      );
      expect(await result).toBe(true);
      expect(services.commit).toHaveBeenCalledOnce();
      expect(services.cancel).not.toHaveBeenCalled();
      expect(toasts()).toEqual([
        outcome === "success"
          ? expect.objectContaining({
              severity: "success",
              message: "This claw now uses new keys.",
            })
          : expect.objectContaining({
              severity: "warning",
              message: "This claw now uses new keys.",
              description:
                "OpenClaw couldn’t restart remote access with the new keys. Run openclaw id status on the computer running OpenClaw. Don’t move to new keys again.",
            }),
      ]);
    },
  );

  it("discards the confirmation on another tab's account replacement", async () => {
    const { services, field, enter, click, shows, settle, result } = await open();
    await enter("OCK1-synthetic");
    const input = field()!;
    await click("Check");
    await shows("ROOT");
    storeAccount({ ...signedIn, sub: "other", idToken: "other" });
    expect(await result).toBe(false);
    await settle();
    expect(secretOf(input)).toEqual(["", ""]);
    expect(openModals()).toEqual([]);
    expect(services.commit).not.toHaveBeenCalled();
  });

  it("clears a code that was not checked yet when the feature is turned off", async () => {
    const { field, enter, settle, endFeature, result } = await open();
    await enter("OCK1-synthetic");
    const input = field()!;
    endFeature();
    expect(await result).toBe(false);
    await settle();
    expect(secretOf(input)).toEqual(["", ""]);
  });

  it("settles a dispatched commit after Labs is turned off", async () => {
    const { services, commit, enter, click, settle, toasts, endFeature, result } = await open();
    await enter("OCK1-synthetic");
    await click("Check");
    await click("Move to new keys");
    expect(services.commit).toHaveBeenCalledOnce();
    let settled = false;
    void result.then(() => {
      settled = true;
    });
    endFeature();
    await settle();
    expect(settled).toBe(false);
    commit.reject(new Error("stopped before commit"));
    expect(await result).toBe(false);
    expect(toasts()).toEqual([expect.objectContaining({ severity: "error" })]);
  });
});

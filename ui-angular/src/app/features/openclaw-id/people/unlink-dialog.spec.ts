import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it, vi } from "vitest";
import { openModals, press } from "../../../shared/dialogs/testing/dialog-dom";
import { openClawIdPage } from "../account/testing/dialog-fixture";
import { showUnlinkDialog } from "./unlink-dialog";

const preview = {
  claw_id: "c".repeat(32),
  hostname: "studio-k7x2q.claws.example.test",
  people: 1,
  devices: 3,
  ownerDevices: 1,
  memberDevices: 2,
  nodes: 0,
};

type Answer = (action: string, clawId: string | undefined) => unknown;

function client(answer: Answer) {
  const actions: string[] = [];
  const request = vi.fn(async (_method: string, params?: unknown): Promise<unknown> => {
    const { action, clawId } = params as { action: string; clawId?: string };
    actions.push(clawId ? `${action}:${clawId}` : action);
    return answer(action, clawId);
  });
  return { client: createTestGatewayClient(request), actions };
}

const unlinked = (discovery: string) => ({
  ok: true,
  unlinked: true,
  hostname: preview.hostname,
  discovery,
});
const unlinks =
  (discovery: string): Answer =>
  (action) =>
    action === "unlink_preview" ? preview : unlinked(discovery);
const alert = () => document.querySelector('app-inline-alert[role="alert"]');
const warning = () => document.querySelector("[data-testid=openclaw-id-unlink-warning]");

async function open(
  gateway: GatewayBrowserClient,
  page?: Awaited<ReturnType<typeof openClawIdPage>>,
) {
  page ??= await openClawIdPage();
  const result = showUnlinkDialog({ client: gateway, hostname: preview.hostname });
  await page.settled(() => expect(warning()).not.toBeNull());
  return { ...page, page, result };
}

// Port of ui/src/components/openclaw-id/unlink-dialog.test.tsx.
describe("showUnlinkDialog", () => {
  it("shows the live counts, the address and the retired name before unlinking", async () => {
    const { client: gateway, actions } = client(unlinks("confirmed"));
    const { result, click, toasts } = await open(gateway);
    expect([...(warning()?.querySelectorAll("li") ?? [])].map((item) => item.textContent)).toEqual([
      "1 person and 3 devices lose access now. Every member is removed; linking again starts with no one.",
      "https://studio-k7x2q.claws.example.test stops working at once.",
      "The name “studio” can never be used again, by any account, including yours.",
      "Conversations and everything else on this computer stay. You can link it again later as a new claw.",
    ]);
    expect(actions).toEqual(["unlink_preview"]);
    await click("Unlink");
    await expect(result).resolves.toBe(true);
    expect(actions).toEqual(["unlink_preview", `unlink:${preview.claw_id}`]);
    expect(toasts()).toEqual([
      {
        severity: "success",
        message: "studio-k7x2q.claws.example.test is unlinked from OpenClaw ID.",
      },
    ]);
  });

  it("shows host recovery guidance when the Gateway key cannot sign the unlink", async () => {
    const { client: gateway, actions } = client((action) => {
      if (action === "unlink_preview") {
        return preview;
      }
      throw Object.assign(new Error("Fixture: the Gateway key cannot sign"), {
        details: { code: "keys_refused" },
      });
    });
    const { result, click, settled } = await open(gateway);
    await click("Unlink");
    await settled(() => expect(alert()).not.toBeNull());
    expect(alert()?.querySelector("app-openclaw-id-error > div")?.textContent).toBe(
      "If you have the original key files, restore them on the computer running OpenClaw and restart the Gateway. Or use your recovery kit to move to new keys on that computer.",
    );
    expect(alert()?.querySelector("details")?.open).toBe(false);
    expect(alert()?.querySelector("button, cds-button, a")).toBeNull();
    await click("Cancel");
    await expect(result).resolves.toBe(false);
    expect(actions).toEqual(["unlink_preview", `unlink:${preview.claw_id}`]);
  });

  it("explains how to get a fresh preview when the link changes before unlinking", async () => {
    let currentPreview = preview;
    const { client: gateway, actions } = client((action, clawId) => {
      if (action === "unlink_preview") {
        return currentPreview;
      }
      if (clawId !== currentPreview.claw_id) {
        throw Object.assign(new Error("Fixture: the preview is stale"), {
          details: { code: "claw_changed" },
        });
      }
      return unlinked("confirmed");
    });
    const { result: stale, page } = await open(gateway);
    currentPreview = { ...preview, claw_id: "d".repeat(32) };
    await page.click("Unlink");
    await page.settled(() =>
      expect(alert()?.querySelector("app-openclaw-id-error > div")?.textContent).toBe(
        "OpenClaw stopped the unlink because the Claw’s remote-access link changed. Select Cancel, then reopen Unlink from OpenClaw ID to review the current link.",
      ),
    );
    await page.click("Cancel");
    await expect(stale).resolves.toBe(false);

    const { result: fresh } = await open(gateway, page);
    await page.click("Unlink");
    await expect(fresh).resolves.toBe(true);
    expect(actions).toEqual([
      "unlink_preview",
      `unlink:${preview.claw_id}`,
      "unlink_preview",
      `unlink:${currentPreview.claw_id}`,
    ]);
  });

  it("unlinks nothing when cancelled", async () => {
    const { client: gateway, actions } = client(() => preview);
    const { result, click } = await open(gateway);
    await click("Cancel");
    await expect(result).resolves.toBe(false);
    expect(actions).toEqual(["unlink_preview"]);
  });

  it.each([
    {
      discovery: "pending",
      severity: "warning",
      description:
        "OpenClaw ID hasn’t confirmed the unlink. This computer retries automatically while OpenClaw ID is enabled.",
    },
    {
      discovery: "local_only",
      severity: "success",
      description: "OpenClaw ID never registered this claw, so it had no address to retire.",
    },
    {
      discovery: "refused",
      severity: "warning",
      description:
        "OpenClaw ID refused to retire the address. It may still be listed, but this computer no longer accepts connections through it.",
    },
  ])("says what is left when Discovery answers $discovery", async (outcome) => {
    const { client: gateway } = client(unlinks(outcome.discovery));
    const { result, click, toasts } = await open(gateway);
    await click("Unlink");
    await expect(result).resolves.toBe(true);
    expect(toasts()).toEqual([
      {
        severity: outcome.severity,
        message: "studio-k7x2q.claws.example.test is unlinked from OpenClaw ID.",
        description: outcome.description,
      },
    ]);
  });

  it("stays open while the Gateway unlinks, also when the feature is turned off", async () => {
    const unlinking = Promise.withResolvers<unknown>();
    const { client: gateway } = client((action) =>
      action === "unlink_preview" ? preview : unlinking.promise,
    );
    const { result, click, settle, endFeature } = await open(gateway);
    await click("Unlink");
    press("Escape", openModals()[0]);
    endFeature();
    await settle();
    expect(openModals()).toHaveLength(1);
    unlinking.resolve(unlinked("confirmed"));
    await expect(result).resolves.toBe(true);
  });

  it("closes with the feature before anything was sent", async () => {
    const { client: gateway, actions } = client(() => preview);
    const { result, endFeature, settle } = await open(gateway);
    endFeature();
    await expect(result).resolves.toBe(false);
    await settle();
    expect(openModals()).toHaveLength(0);
    expect(actions).toEqual(["unlink_preview"]);
    await expect(showUnlinkDialog({ client: gateway, hostname: "x" })).resolves.toBe(false);
  });
});

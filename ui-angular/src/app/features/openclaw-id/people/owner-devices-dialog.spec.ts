import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { ownerDeviceKey } from "../../../pages/access/testing/owner-key";
import { button, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { hasButton, isDisabled, openClawIdPage } from "../account/testing/dialog-fixture";
import { showOwnerDevicesDialog } from "./owner-devices-dialog";

type Answer = (method: string) => unknown;

async function open(answer: Answer) {
  const page = await openClawIdPage();
  const request = vi.fn(async (method: string, _params?: unknown): Promise<unknown> =>
    answer(method),
  );
  const result = showOwnerDevicesDialog({ client: createTestGatewayClient(request) });
  await page.settle();
  return {
    ...page,
    request,
    result,
    async leave() {
      document.querySelector<HTMLElement>('button[aria-label="Close"]')?.click();
      await page.settle();
      await result;
    },
  };
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="listitem"]')];
const row = (label: string) =>
  rows().find((item) => item.querySelector("strong")?.textContent === label);
const has = (item: HTMLElement | undefined, label: string) =>
  [...(item?.querySelectorAll("cds-button") ?? [])].some(
    (candidate) => candidate.textContent?.trim() === label,
  );
const text = () => document.body.textContent;

// Port of owner-devices-dialog.test.tsx in ui/src/components/openclaw-id.
describe("showOwnerDevicesDialog", () => {
  it("says how to try again when the devices cannot be read", async () => {
    const dialog = await open(() => {
      throw new Error("offline");
    });
    await dialog.settled(() =>
      expect(
        document.querySelector('[role="alert"] app-openclaw-id-error > div')?.textContent,
      ).toBe(
        "OpenClaw couldn’t load your signed-in devices. Close and reopen Signed-in devices to try again.",
      ),
    );
    await dialog.leave();
  });

  it.each(["local_operator", "tunnel", null])(
    "shows devices and security details without management controls when keyless (%s)",
    async (channel) => {
      const dialog = await open((method) =>
        method === "openclawId.people"
          ? {
              link: {
                linked: true,
                rootPub: `ed25519:${"11".repeat(32)}`,
                ownerDevices: [
                  { devicePub: "ed25519:other", label: "Laptop", peerKeys: [], approvedBy: "root" },
                ],
              },
            }
          : { channel },
      );
      expect(dialog.request).toHaveBeenCalledWith("openclawId.status", {});
      const security = () => document.querySelector<HTMLButtonElement>("button[aria-expanded]");
      await dialog.settled(() => expect(security()).not.toBeNull());
      expect(document.querySelector<HTMLElement>('[role="list"]')?.tabIndex).toBe(0);
      expect(rows()[0]?.textContent).toContain("Laptop");
      expect(document.querySelector('[role="note"]')).toBeNull();
      expect(text()).not.toContain("Remove access");
      const details = document.getElementById(security()?.getAttribute("aria-controls") ?? "");
      expect(details?.hidden).toBe(true);
      security()?.click();
      await dialog.settle();
      expect(details?.hidden).toBe(false);
      expect(security()?.getAttribute("aria-expanded")).toBe("true");
      expect(details?.textContent).toContain("Recovery kit ID");
      expect(details?.querySelector("dd")?.textContent).toMatch(/\S+/);
      expect(hasButton("Approve a new device")).toBe(false);
      expect(document.querySelector("a[href]")).toBeNull();
      expect(text()).not.toContain("Reset owner access");
      await dialog.leave();
    },
  );

  it("offers the loader approval route to a remote owner", async () => {
    const own = `ed25519:${"11".repeat(32)}`;
    const dialog = await open((method) =>
      method === "openclawId.people"
        ? {
            link: {
              linked: true,
              clawId: "remote-owner-proof",
              seq: 1,
              rootPub: own,
              ownerDevices: [
                {
                  devicePub: own,
                  deviceFp: "fp:owner",
                  peerKeys: [],
                  label: "Safari on iOS",
                  approvedBy: "root",
                },
              ],
            },
          }
        : { channel: "tunnel", owner: true },
    );
    await dialog.shows("Approve a new device");
    expect(document.querySelector("a[href]")?.getAttribute("href")).toBe(
      "/_loader/?stay=1&view=approve",
    );
    await dialog.leave();
  });

  it("goes on to the approval from the browser that holds the key", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    const own = await ownerDeviceKey("claw-1");
    const dialog = await open((method) =>
      method === "openclawId.people"
        ? {
            link: {
              linked: true,
              clawId: "claw-1",
              seq: 1,
              ownerDevices: [
                { devicePub: own, deviceFp: "fp", label: "Mac", peerKeys: [], approvedBy: "root" },
              ],
            },
          }
        : { channel: "local_operator" },
    );
    await dialog.shows("This browser");
    expect(has(row("Mac"), "Remove access")).toBe(false);
    await dialog.click("Approve a new device");
    await dialog.result;
    await dialog.settled(() => {
      expect(openModals()).toHaveLength(1);
      expect(document.querySelector("h2")?.textContent).toBe("Approve a new device");
    });
  });

  it.each([true, false])(
    "keeps rows until the Gateway confirms removal (%s)",
    async (confirmed) => {
      vi.stubGlobal("indexedDB", new IDBFactory());
      const own = await ownerDeviceKey("claw-1");
      const device = (name: string, approvedBy: string, devicePub = `ed25519:${name}`) => ({
        devicePub,
        deviceFp: `fp:${name}`,
        label: name,
        peerKeys: [],
        approvedBy,
        lastSeen: 0,
        cert: {},
      });
      let ownerDevices = [
        device("Phone", "fp:Laptop", `ed25519:${"11".repeat(32)}`),
        device("Tablet", "fp:Phone"),
        device("Watch", "fp:gone"),
        device("Laptop", "root", own),
      ];
      const submission = Promise.withResolvers<void>();
      const dialog = await open(async (method) => {
        if (method === "openclawId.authority") {
          await submission.promise;
          ownerDevices = ownerDevices.filter((entry) => !["Phone", "Tablet"].includes(entry.label));
          return { status: "applied" };
        }
        return method === "openclawId.people"
          ? { link: { linked: true, clawId: "claw-1", seq: 1, ownerDevices } }
          : { channel: "tunnel" };
      });
      await dialog.settled(() => expect(has(row("Phone"), "Remove access")).toBe(true));
      // Without the animation, the rows go at once.
      vi.stubGlobal("matchMedia", () =>
        Object.assign(new EventTarget(), { matches: true, media: "" }),
      );
      expect(rows()[0]?.textContent).toContain("Laptop");
      expect(text()).toContain("Approved with the recovery kit");
      expect(text()).toContain("Approved by Laptop");
      expect(text()).toContain("Approved by a device that was removed");
      button("Remove access", row("Phone")).click();
      await dialog.settle();
      button("Remove access", row("Watch")).click();
      await dialog.settled(() => expect(has(row("Watch"), "Cancel")).toBe(true));
      expect(has(row("Phone"), "Cancel")).toBe(false);
      button("Remove access", row("Phone")).click();
      await dialog.settle();
      const note = () => [...(row("Phone")?.querySelectorAll('[role="note"] p') ?? [])];
      expect(
        note()
          .map((sentence) => sentence.textContent)
          .join(""),
      ).toBe(
        "Phone loses access now, and so do the devices it approved: Tablet. To restore access, approve them from another device or use your recovery kit.",
      );
      expect(note().at(-1)?.textContent).toBe(
        "To restore access, approve them from another device or use your recovery kit.",
      );
      button("Remove access for Phone", row("Phone")).click();
      await dialog.settled(() =>
        expect(dialog.request).toHaveBeenCalledWith("openclawId.authority", expect.anything()),
      );
      expect(isDisabled(button("Remove access for Phone"))).toBe(true);
      expect(text()).toContain("Tablet");
      if (confirmed) {
        submission.resolve();
        await dialog.settled(() => expect(row("Phone")).toBeUndefined());
        expect(row("Tablet")).toBeUndefined();
        expect(dialog.toasts()).toEqual([]);
      } else {
        submission.reject(new Error("Connection interrupted"));
        await dialog.settled(() =>
          expect(dialog.toasts()).toEqual([
            {
              severity: "error",
              message:
                "OpenClaw couldn’t confirm that access was removed. Check whether the device still appears in Signed-in devices before trying again.",
            },
          ]),
        );
        expect(row("Phone")).toBeDefined();
        expect(row("Tablet")).toBeDefined();
      }
      expect(row("Watch")).toBeDefined();
      await dialog.leave();
    },
  );
});

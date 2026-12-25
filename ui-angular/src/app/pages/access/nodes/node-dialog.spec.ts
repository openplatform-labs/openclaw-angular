import type { CreatedNodeInvite } from "@ui/pages/access/nodes.ts";
import type { NodeInvite } from "@ui/pages/access/types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHost, fill, mountAccess, text } from "../testing/access-harness";
import { NodeDialog } from "./node-dialog";

/** Port of node-dialog.test.tsx in ui/src/pages/access. */

const pending: NodeInvite = {
  inviteId: "test",
  label: "Build machine",
  createdAt: 1,
  expiresAt: 9_999_999_999,
  status: "pending",
  pending: {
    peerKey: `iroh:${"a".repeat(64)}`,
    requestedAt: 1,
    decideBy: 9_999_999_999,
    verificationCode: "004219",
    description: {
      display_name: "<b>Builder</b>",
      platform: "linux",
      commands: ["system.run", "browser.proxy", "fs.read", "system.execApprovals.get"],
      caps: ["browser"],
    },
  },
};
const joinLink = "openclaw-node://join#i=synthetic";

async function open(inputs: Record<string, unknown> = {}) {
  const page = await mountAccess(
    NodeDialog,
    createHost(() => undefined),
    { canCreate: true, create: async () => undefined, decide: async () => undefined, ...inputs },
  );
  return {
    ...page,
    field: () => page.find<HTMLElementTagNameMap["cds-text-input"]>("cds-text-input")!,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("NodeDialog", () => {
  it("creates, waits with a countdown, then expires without a stale link", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: 100_000 });
    const create = vi.fn(async () => ({
      inviteId: "test",
      expiresAt: 102,
      joinLink,
      commands: { command: "npx synthetic", installedCommand: "openclaw synthetic" },
    }));
    const decide = vi.fn();
    const page = await open({ create, decide });
    expect(page.button("Create invite")?.disabled).toBe(true);
    fill(page.field(), " Builder ");
    await page.settled();
    page.press("Create invite");
    await page.settled();
    expect(create).toHaveBeenCalledExactlyOnceWith("Builder");
    expect(page.text()).toContain("Waiting for the device");
    expect(page.text()).toContain("0:02");
    expect(page.button("Copy invite link")).toBeDefined();
    expect(document.activeElement).toBe(page.button("Copy invite link"));
    expect(text(page.find("pre code"))).toBe(joinLink);
    const details = page.find<HTMLDetailsElement>("details")!;
    expect(details.open).toBe(false);
    expect(text(details.querySelector("summary"))).toBe("Use the command line");
    expect(text(details)).toContain("npx synthetic");
    vi.advanceTimersByTime(2_000);
    await page.settled();
    expect(page.text()).toContain("invitation expired");
    expect(page.root.innerHTML).not.toMatch(/npx synthetic|i=synthetic/u);
    expect(decide).not.toHaveBeenCalled();
  });

  it("limits a label and says why no node can be added without the relay", async () => {
    const create = vi.fn();
    const page = await open({ create, canCreate: false });
    fill(page.field(), "x".repeat(200));
    await page.settled();
    expect(page.field().value).toHaveLength(128);
    expect(page.text()).toContain("The Gateway relay must be running before you can add a node.");
    expect(page.button("Create invite")?.disabled).toBe(true);
    page
      .field()
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }));
    expect(create).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "requires a decision with the code and everything declared in view (approve=%s)",
    async (approve) => {
      const decide = vi.fn(async () => true);
      const page = await open({ decide });
      await page.set("invite", pending);
      expect(page.text()).toContain("004-219");
      expect(page.text()).toContain("Compare all 6 digits");
      expect(page.text()).toContain("<b>Builder</b>");
      expect(page.find("b")).toBeNull();
      expect(page.all(".ocid-node-dialog__sensitive")).toHaveLength(4);
      expect(page.text()).toContain("system.run · Sensitive access");
      expect(decide).not.toHaveBeenCalled();
      page.press(approve ? "Codes match — approve node" : "Deny node");
      await page.settled();
      expect(decide).toHaveBeenCalledExactlyOnceWith(pending, approve);
      expect(page.text()).toContain(approve ? "Node approved" : "Node denied");
      expect(page.text()).not.toContain("004-219");
    },
  );

  it("keeps the question when the decision was refused", async () => {
    const page = await open({ invite: pending, decide: async () => undefined });
    page.press("Codes match — approve node");
    await page.settled();
    expect(page.text()).toContain("004-219");
    await page.set("error", "Could not approve.");
    expect(text(page.find('[role="alert"]'))).toBe("Could not approve.");
    await page.set("disabled", true);
    expect(page.button("Codes match — approve node")?.disabled).toBe(true);
    expect(page.button("Deny node")?.disabled).toBe(true);
  });

  it("keeps the link and explains the missing command", async () => {
    const page = await open({
      create: async () => ({
        inviteId: "test",
        expiresAt: 9_999_999_999,
        joinLink,
        commands: null,
      }),
    });
    fill(page.field(), "Builder");
    await page.settled();
    page.press("Create invite");
    await page.settled();
    expect(page.text()).toContain(
      "Configure the OpenClaw ID Discovery address on the Gateway to get a command",
    );
    expect(page.all("pre")).toHaveLength(1);
    expect(page.button("Copy command")).toBeUndefined();
  });

  it("drops a link that is ready after the dialog has gone", async () => {
    const made = Promise.withResolvers<CreatedNodeInvite | undefined>();
    const created = vi.fn();
    const page = await open({ create: () => made.promise, created });
    fill(page.field(), "Builder");
    await page.settled();
    page.press("Create invite");
    page.destroy();
    made.resolve({ inviteId: "test", expiresAt: 9_999_999_999, joinLink, commands: null });
    await made.promise;
    await Promise.resolve();
    expect(created).not.toHaveBeenCalled();
  });
});

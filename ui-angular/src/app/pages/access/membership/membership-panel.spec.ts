import type { Membership } from "@ui/lib/openclaw-id/membership.ts";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import type { StatusResult } from "@ui/pages/access/types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAW, HEAD, KIT, linked, membership } from "../testing/access-fixtures";
import { choose, fill, openPeople, screen, text } from "../testing/access-harness";

/** Port of membership-panel.test.tsx and owner-devices.test.tsx in ui/src/pages/access. */

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function open(
  self: Membership["role"] = "owner",
  params: AccessParams = {},
  change?: (inventory: Membership) => void,
) {
  const inventory = membership(self);
  change?.(inventory);
  const status: StatusResult = {
    ...linked(""),
    owner: self === "owner",
    link: { linked: true, clawId: CLAW },
    connection:
      self === "owner"
        ? { kind: "owner" }
        : { kind: "member", accountId: inventory.accountId, role: "viewer" },
  };
  const mutate = vi.fn(async (_params: unknown): Promise<unknown> => ({ ok: true }));
  const list = vi.fn(async () => structuredClone(inventory));
  const page = await openPeople((method, sent) => {
    if (method === "openclawId.status") return status;
    if (method !== "openclawId.membership") throw new Error(`Unexpected request ${method}`);
    return sent?.["action"] === "list" ? list() : mutate(sent);
  }, params);
  await page.waitFor(() => expect(page.find("app-access-membership")).not.toBeNull());
  return { ...page, inventory, mutate, list };
}
type Page = Awaited<ReturnType<typeof open>>;

const NODE_LINK = "openclaw-node://claw.example.test/join#v=2&inviteId=node";

async function labelNode(page: Page): Promise<void> {
  page.press("Add node");
  await page.settled();
  fill(page.find(".ocid-node-dialog cds-text-input")!, "Builder");
  await page.settled();
}

/** Opens the window of the recovery kit and answers for it. */
async function kitWindow(page: Page) {
  const frame = document.body.appendChild(document.createElement("iframe"));
  const source = frame.contentWindow!;
  const opened = vi.spyOn(window, "open").mockReturnValue(source);
  page.press("Save recovery kit");
  return {
    opened,
    send: (data: unknown, from: Partial<MessageEventInit> = {}) =>
      window.dispatchEvent(
        new MessageEvent("message", { data, origin: location.origin, source, ...from }),
      ),
  };
}

describe("MembershipPanel", () => {
  it("approves the displayed member, code and revision without reading again", async () => {
    const page = await open("owner", { request: "member:inv-a" });
    expect(page.text()).toContain("ABCD-2345");
    expect(page.text()).toContain("acct-b");
    expect(page.text()).not.toContain("Builder");
    expect(page.button("Create invite link")).toBeUndefined();
    Object.assign(page.inventory, { revision: 4, digest: "replacement", invites: [] });
    page.press("Codes match — approve");
    await page.waitFor(() => expect(page.text()).toContain("no longer available"));
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "approve",
      inviteId: "inv-a",
      code: "ABCD-2345",
    });
    expect(page.writes()).toEqual([]);
  });

  it("offers no approval for a request without a code", async () => {
    const page = await open("owner", {}, (inventory) => {
      inventory.invites[0]!.pending!.code = "";
    });
    expect(page.button("Codes match — approve")?.disabled).toBe(true);
    expect(page.button("Deny")?.disabled).toBe(false);
  });

  it("sends a member of a native dashboard to an approved browser for the kit", async () => {
    vi.stubGlobal("webkit", {
      messageHandlers: { openclawIdSignMembership: { postMessage: vi.fn() } },
    });
    const page = await open("member");
    expect(page.text()).toContain("open claw.example.test in a browser approved for your account");
    expect(page.button("Save recovery kit")).toBeUndefined();
    expect(page.button("Replace recovery kit")).toBeUndefined();
  });

  it("offers both service commands for a new node", async () => {
    const page = await open();
    page.mutate.mockResolvedValue({
      inviteId: "node",
      url: NODE_LINK,
      version: "1.2.3",
      discoveryUrl: "https://discovery.example.test",
    });
    await labelNode(page);
    page.inventory.invites.push({
      inviteId: "node",
      kind: "node",
      label: "Builder",
      expiresAtMs: Date.now() + 60_000,
    });
    page.press("Create invite");
    const suffix = `node join '${NODE_LINK}' --discovery-url 'https://discovery.example.test' --service`;
    await page.waitFor(() => expect(page.text()).toContain(`npx -y 'openclaw@1.2.3' ${suffix}`));
    expect(page.text()).toContain(`openclaw ${suffix}`);
    page.inventory.invites = [];
    page.emit();
    await page.waitFor(() => expect(page.dialog()).toBeNull());
  });

  it("keeps the link of a new node when the read after it fails", async () => {
    const page = await open();
    await labelNode(page);
    page.mutate.mockImplementationOnce(async () => {
      page.list.mockRejectedValue(new Error("Gateway unavailable"));
      return { inviteId: "node", url: NODE_LINK };
    });
    page.press("Create invite");
    await page.waitFor(() => expect(page.text()).toContain("Gateway unavailable"));
    expect(text(page.find(".ocid-node-dialog__command code"))).toBe(NODE_LINK);
    expect(page.button("Copy invite link")).toBeDefined();
  });

  it("reviews the whole code and commands of a node, and sends that request", async () => {
    const page = await open("owner", { request: "node:inv-b" });
    page.press("Review node");
    await page.settled();
    expect(page.text()).toContain("PQRS-2345");
    expect(page.text()).toContain("system.run");
    expect(page.text()).not.toContain("ABCD-2345");
    page.press("Codes match — approve node");
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "approve",
      inviteId: "inv-b",
      code: "PQRS-2345",
    });
  });

  it("issues a link for the chosen existing person", async () => {
    const page = await open();
    page.mutate.mockResolvedValue({
      inviteId: "fresh",
      url: "https://example.test/join#synthetic",
    });
    choose(page.find("cds-select")!, "Friend");
    fill(page.find(".ocid-access__email")!, "FRIEND@example.test");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() => expect(page.text()).toContain("https://example.test/join#synthetic"));
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "inviteMember",
      audience: { kind: "email", value: "friend@example.test" },
      role: "operator",
      profileId: "profile-1",
      expiresAtMs: expect.any(Number),
    });
  });

  it("limits a member to themselves and protects the current device and its ancestor", async () => {
    const page = await open("member");
    page.connect({ canAdmin: false });
    await page.settled();
    expect(page.text()).toContain("Your role: Viewer");
    expect(page.text()).not.toMatch(
      /other-account|Builder|invited@example|Create invite|Change role/u,
    );
    expect(page.button("Remove")).toBeUndefined();
    const removals = page
      .all("button, cds-button")
      .filter((candidate) => text(candidate) === "Remove device");
    expect(removals).toHaveLength(1);
    page.press("Remove device");
    await page.settled();
    page.press("Remove Other browser");
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "removeDevice",
      peerKey: "other",
    });
    page.connect({ connected: false });
    await page.settled();
    expect(page.text()).not.toContain("Other browser");
  });

  it("accepts the kit of its own window only, and sends the public key once", async () => {
    const page = await open("member");
    const { opened, send } = await kitWindow(page);
    expect(opened).toHaveBeenCalledWith(
      new URL("/_loader/v2.html?member-kit", location.href).href,
      "_blank",
    );
    const recoveryKey = "A".repeat(3456);
    const data = { ...KIT, recoveryKey, unrelated: "not sent" };
    send(data, { source: window });
    send(data, { origin: "https://other.example" });
    expect(page.mutate).not.toHaveBeenCalled();
    send(data);
    await page.waitFor(() => expect(page.text()).toContain("ready to use"));
    send(data);
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "setRecoveryKey",
      recoveryKey,
    });
  });

  it("does not register a kit of an earlier membership", async () => {
    const page = await open("member");
    const { send } = await kitWindow(page);
    send({ ...KIT, grantId: "old-grant", recoveryKey: "A".repeat(3456) });
    await page.waitFor(() => expect(page.text()).toContain("could not be registered"));
    expect(page.mutate).not.toHaveBeenCalled();
  });

  it("says when the browser blocks the window of the kit", async () => {
    const page = await open("member");
    vi.spyOn(window, "open").mockReturnValue(null);
    page.press("Save recovery kit");
    await page.settled();
    expect(page.find('[role="alert"]')).not.toBeNull();
    expect(page.mutate).not.toHaveBeenCalled();
  });

  it("changes a role after a second step, and does not send it again after a refusal", async () => {
    const page = await open();
    const row = ".ocid-access__row--member";
    page.rolePicker(row).valueChange.emit("operator");
    await page.settled();
    expect(page.mutate).not.toHaveBeenCalled();
    page.mutate.mockRejectedValueOnce(
      Object.assign(new Error("changed"), { code: "seq_conflict" }),
    );
    Object.assign(page.inventory, { revision: 4, digest: "new-head" });
    page.press("Change role");
    await page.waitFor(() => expect(page.text()).toContain("review the current access"));
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "setRole",
      accountId: "acct-a",
      role: "operator",
    });
    // The choice belonged to the old list.
    expect(page.button("Change role")).toBeUndefined();
    expect(page.rolePicker(row).value()).toBe("viewer");
  });

  it("closes a request at the deadline of the Gateway", async () => {
    const page = await open("owner", { request: "member:inv-a" });
    expect(page.text()).toContain("ABCD-2345");
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    // Read again, so that the deadline starts with these timers.
    page.connect({ connected: false });
    page.connect({ connected: true });
    await vi.advanceTimersByTimeAsync(0);
    await page.dom.completeFrames();
    expect(page.text()).toContain("ABCD-2345");
    await vi.advanceTimersByTimeAsync(60_001);
    await page.dom.completeFrames();
    expect(page.text()).toContain("no longer available");
    expect(page.button("Codes match — approve")).toBeUndefined();
    expect(page.mutate).not.toHaveBeenCalled();
  });

  it("clears the kit of one member after a second click", async () => {
    const page = await open();
    page.press("Clear recovery kit");
    await page.settled();
    expect(text(document.activeElement)).toBe("Cancel");
    page.press("Cancel");
    await page.settled();
    expect(document.activeElement).toBe(page.button("Clear recovery kit"));
    page.press("Clear recovery kit");
    await page.settled();
    expect(page.mutate).not.toHaveBeenCalled();
    page.press("Disable this recovery kit");
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "clearMemberKit",
      accountId: "other-account",
    });
  });

  it("closes an open question when the list has changed", async () => {
    const page = await open();
    page.press("Remove");
    await page.settled();
    expect(page.button("Remove acct-a")).toBeDefined();
    page.inventory.revision = 4;
    page.emit();
    await page.waitFor(() => expect(page.button("Remove acct-a")).toBeUndefined());
    expect(page.mutate).not.toHaveBeenCalled();
  });

  it("revokes an open invitation", async () => {
    const page = await open("owner", {}, (inventory) => {
      delete inventory.invites[0]!.pending;
    });
    page.press("Revoke invitation");
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "revokeInvite",
      inviteId: "inv-a",
    });
  });

  it("says why an owner without administrator access cannot change anything", async () => {
    const page = await open();
    page.connect({ canAdmin: false });
    await page.settled();
    for (const label of ["Remove", "Deny", "Add node", "Clear recovery kit"]) {
      expect(page.button(label)?.disabled, label).toBe(true);
    }
    expect(text(page.find("app-inline-alert"))).toContain("approved owner browser");
  });

  it("refuses a list for another claw", async () => {
    const inventory = { ...membership(), clawId: "claw-2" };
    const page = await openPeople((method) =>
      method === "openclawId.status"
        ? { ...linked(""), link: { linked: true, clawId: CLAW } }
        : inventory,
    );
    await page.waitFor(() => expect(page.find('[role="alert"]')).not.toBeNull());
    expect(page.find("app-access-membership")).toBeNull();
  });
});

describe("MembershipPanel: devices of the owner", () => {
  const device = (
    peerKey: string,
    label: string,
    removable: boolean,
    approvedByPeerKey?: string,
  ) => ({ peerKey, label, removable, approvedByPeerKey, enrolledAtMs: 1_000 });
  const withDevices = (inventory: Membership) =>
    Object.assign(inventory, {
      members: [],
      invites: [],
      ownerDevices: [
        device("parent", "Home Mac", false),
        device("current", "Laptop", false, "parent"),
        device("old", "Old browser", true),
        device("child", "Office Mac", true, "old"),
      ],
      nodes: [
        {
          nodeId: "node",
          peerKey: "tools",
          parentPeerKey: "child",
          description: { display_name: "Office tools", platform: "macOS", commands: [], caps: [] },
        },
      ],
    });

  it("protects the owner chain and names the tools that stop with a device", async () => {
    const page = await open("owner", {}, withDevices);
    const list = page.find('ul[aria-label="Your devices"]')!;
    expect(text(list)).toContain("This device");
    expect(text(list)).toContain("Runs tools");
    const devices = [...list.querySelectorAll("li")];
    expect(
      devices
        .filter((row) => screen(row).button("Remove device"))
        .map((row) => text(row.querySelector(".ocid-access__title"))),
    ).toEqual(["Old browser", "Office Mac"]);
    screen(list).press("Remove device");
    await page.settled();
    expect(text(list)).toContain("2 devices will be removed");
    expect(text(list)).toContain("Office Mac stops running tools");
    expect(page.mutate).not.toHaveBeenCalled();
    Object.assign(page.inventory, {
      revision: 6,
      digest: "next",
      ownerDevices: page.inventory.ownerDevices!.slice(0, 2),
      nodes: [],
    });
    screen(list).press("Remove Old browser");
    await page.waitFor(() => expect(page.text()).not.toContain("Office Mac"));
    expect(page.mutate).toHaveBeenCalledExactlyOnceWith({
      ...HEAD,
      action: "removeDevice",
      peerKey: "old",
    });
  });

  it("does not show them to a member", async () => {
    const page = await open("member", {}, withDevices);
    expect(page.text()).toContain("Your devices");
    expect(page.text()).not.toMatch(/Home Mac|Office Mac|Old browser/u);
  });
});

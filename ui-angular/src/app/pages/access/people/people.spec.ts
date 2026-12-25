import type { AccessParams } from "@ui/pages/access/access-location.ts";
import type { Link, StatusResult } from "@ui/pages/access/types.ts";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  CLAW,
  device,
  linked as linkedFor,
  member,
  pendingInvite,
  recoveryUse,
  role,
} from "../testing/access-fixtures";
import { choose, fill, openPeople, screen, servePeople, text } from "../testing/access-harness";
import { ownerDeviceKey } from "../testing/owner-key";

/** Port of people-page.test.tsx and people-page.recovery.test.tsx in ui/src/pages/access. */

let own = "";
beforeAll(async () => {
  own = await ownerDeviceKey(CLAW);
});
afterEach(() => {
  vi.useRealTimers();
});

const linked = (link?: Partial<Link>): StatusResult => linkedFor(own, link);
const open = (statuses: StatusResult[], submitted?: unknown, params?: AccessParams) =>
  openPeople(servePeople(statuses, submitted), params);
type Page = Awaited<ReturnType<typeof open>>;

const email = (page: Page) =>
  page.find<HTMLElementTagNameMap["cds-text-input"]>(".ocid-access__email")!;
const busy = (page: Page, label: string) => page.button(label)?.getAttribute("aria-busy");
/** What the signed statement asks for. */
const targets = (page: Page) =>
  page.writes().map(([, params]) => {
    const { statement } = params as { statement?: { body?: { target?: unknown } } };
    return statement?.body?.target;
  });
const reads = (page: Page) =>
  page.request.mock.calls.filter(([method]) => method === "openclawId.people").length;
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
/** Lets the reads of the key store pass while the timers of the page stand still. */
async function pass(page: Page, milliseconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(milliseconds);
  for (let round = 0; round < 12; round += 1) {
    await nextTask();
    await page.dom.completeFrames();
  }
}
/** Angular waits for a timer before it draws, so from here on only `pass` draws. */
const stopTimers = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

describe("Remote access", () => {
  it("directs unlinked owners to turn on remote access on the claw's computer", async () => {
    const page = await open([linked({ linked: false })]);
    await page.waitFor(() =>
      expect(page.text()).toContain("Turn on remote access before inviting people."),
    );
    expect(page.text()).toContain("On the computer that runs this claw");
    expect(page.request).not.toHaveBeenCalledWith("openclawId.people", {});
  });

  it("says that OpenClaw ID is off", async () => {
    const page = await open([{ ...linked(), status: { state: "off" } }]);
    await page.waitFor(() => expect(page.text()).toContain("OpenClaw ID is off."));
  });

  it("keeps the existing-person selection local to invite registration", async () => {
    const page = await open([
      linked({ existingProfiles: [{ id: "person-mia", displayName: "Mia's existing profile" }] }),
    ]);
    await page.waitFor(() => expect(page.find("cds-select")).not.toBeNull());
    const person = () => page.find<HTMLElementTagNameMap["cds-select"]>("cds-select")!.value;
    const nobody = person();
    expect(text(page.find("cds-select-item"))).toBe("Create a new person");
    choose(page.find("cds-select")!, "Mia's existing profile");
    fill(email(page), "friend@example.test");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() =>
      expect(page.request).toHaveBeenCalledWith(
        "openclawId.authority",
        expect.objectContaining({ action: "register_invite", existingProfileId: "person-mia" }),
      ),
    );
    const { cap } = page.writes()[0]![1] as { cap: { body: object } };
    expect(cap.body).toMatchObject({
      audience: { value: "friend@example.test" },
      role: "operator",
    });
    expect(JSON.stringify(cap)).not.toContain("person-mia");
    await page.waitFor(() => expect(page.button("Invite someone")).toBeDefined());
    page.press("Invite someone");
    await page.settled();
    expect(person()).toBe(nobody);
  });

  it("shows the chosen profile before approval and a persisted fallback after it", async () => {
    const bound = {
      ...pendingInvite,
      existingProfile: { id: "person-mia", displayName: "Mia's existing profile" },
    };
    const page = await open([
      linked({ invites: [bound] }),
      linked({
        invites: [
          {
            ...bound,
            status: "approved",
            pending: undefined,
            existingProfile: {
              ...bound.existingProfile,
              fallbackReason:
                "This person is already linked to another OpenClaw ID. A new profile was created.",
            },
          },
        ],
      }),
    ]);
    await page.waitFor(() => expect(page.text()).toContain("Will join as Mia's existing profile"));
    page.emit();
    await page.waitFor(() => expect(page.text()).toContain("A new profile was created."));
    expect(page.text()).not.toContain("Will join as");
  });

  it("lists defined roles with summaries and confirms administrator invites", async () => {
    const page = await open([
      linked({
        roles: [
          role("viewer", { sessions: "view" }),
          role("root-helper", { admin: true }),
          role("operator"),
          role("isolated", { sessions: "none", requiresSandbox: true }),
          { name: "deleted", defined: false, requiresSandbox: false },
        ],
      }),
    ]);
    await page.waitFor(() => expect(page.button("Create invite link")).toBeDefined());
    const picker = page.rolePicker();
    expect(picker.options().map((option) => option.value)).toEqual([
      "operator",
      "isolated",
      "root-helper",
      "viewer",
    ]);
    expect(picker.value()).toBe("operator");
    const summaries = picker.options().map((option) => option.description);
    expect(summaries.join()).toContain("No access to other people's sessions");
    expect(summaries.join()).toContain("Sandbox required");
    expect(summaries.join()).toContain("Administrator access");
    fill(email(page), "friend@example.test");
    picker.valueChange.emit("root-helper");
    await page.settled();
    page.press("Create invite link");
    await page.settled();
    expect(page.writes()).toEqual([]);
    expect(page.text()).toContain("change Gateway settings");
    expect(text(document.activeElement)).toBe("Cancel");
    page.press("Confirm administrator invite");
    await page.waitFor(() =>
      expect(page.writes()[0]?.[1]).toMatchObject({ action: "register_invite" }),
    );
  });

  it.each([
    { roles: [], first: "" },
    { roles: [role("viewer", { sessions: "view" })], first: "viewer" },
  ])("starts with the role $first without operator", async ({ roles, first }) => {
    const page = await open([linked({ roles })]);
    await page.waitFor(() => expect(page.button("Create invite link")).toBeDefined());
    expect(page.rolePicker().value() ?? "").toBe(first);
    expect(page.text().includes("No roles are defined on this claw")).toBe(!first);
    expect(page.button("Create invite link")?.disabled).toBe(true);
  });

  it("asks again when the role became administrative before the invite was signed", async () => {
    const initial = linked({
      members: [member("blocked", { role: "deleted", roleDefined: false })],
    });
    let current = initial;
    const page = await openPeople((method, params) => servePeople([current])(method, params));
    await page.waitFor(() => expect(page.button("Create invite link")).toBeDefined());
    expect(page.text()).toContain("deleted");
    current = linked({ roles: [role("operator", { admin: true })] });
    page.request.mockImplementation(async (method) =>
      method === "openclawId.people"
        ? { link: current.link }
        : method === "openclawId.status"
          ? current
          : {},
    );
    fill(email(page), "friend@example.test");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() => expect(page.button("Confirm administrator invite")).toBeDefined());
    expect(page.text()).toContain("change Gateway settings");
    expect(page.writes()).toEqual([]);
    page.press("Confirm administrator invite");
    await page.waitFor(() =>
      expect(page.writes()[0]?.[1]).toMatchObject({ action: "register_invite" }),
    );
  });

  it("shows a member their own role without requesting people or exposing controls", async () => {
    const page = await open([
      { ...linked(), owner: false, connection: { kind: "member", role: "researcher" } },
    ]);
    await page.waitFor(() => expect(page.text()).toContain("Your role: researcher"));
    expect(page.request).not.toHaveBeenCalledWith("openclawId.people", {});
    expect(page.all("button, cds-button")).toEqual([]);
  });

  it("shows who is asking, from which device, and which invite they used", async () => {
    const page = await open([linked()]);
    await page.waitFor(() => expect(page.text()).toMatch(/Device ID: fp:[a-f0-9]{64}/u));
    expect(page.text()).toContain("Operator invite · Falkenstein, DE · decide by");
    expect(page.text().match(/member@example\.test/gu)).toHaveLength(1);
    const details = page.find<HTMLDetailsElement>("details")!;
    expect(details.open).toBe(false);
    expect(text(details.querySelector("code"))).toMatch(/^fp:[a-f0-9]{64}$/u);
    expect(text(details)).toContain(
      "OpenClaw ID provided this email and approximate location. Device details are unavailable.",
    );
    expect(text(page.find("header h1"))).toBe("Remote access");
    expect(text(page.find("#ocid-access-people"))).toBe("People");
    expect(page.button("Add node")?.disabled).toBe(false);
    expect(page.find('[aria-labelledby="ocid-access-people"] #ocid-nodes')).toBeNull();
    expect(page.button("Refresh")).toBeUndefined();
    expect(page.text()).not.toContain("Old laptop");
  });

  it("keeps node controls usable while only the invite card is creating", async () => {
    const peerKey = `iroh:${"d".repeat(64)}` as const;
    const pending = Promise.withResolvers<object>();
    const page = await open(
      [
        linked({
          nodes: [
            {
              peerKey,
              label: "Office",
              description: { display_name: "office", platform: "linux", commands: [], caps: [] },
              addedBy: "root",
              lastSeen: 1_800_000_000,
              inviteId: "old",
            },
          ],
          nodeInvites: [
            {
              inviteId: "node-open",
              label: "Build box",
              status: "open",
              createdAt: 1_800_000_000,
              expiresAt: 1_800_600_000,
            },
          ],
        }),
      ],
      pending.promise,
    );
    await page.waitFor(() => expect(page.button("Add node")?.disabled).toBe(false));
    expect(page.text()).toContain("Added by recovery kit");
    fill(email(page), "friend@example.test");
    await page.settled();
    page.press("Create invite link");
    await page.waitFor(() =>
      expect(page.writes()[0]?.[1]).toMatchObject({ action: "register_invite" }),
    );
    expect(busy(page, "Create invite link")).toBe("true");
    page.press("Create invite link");
    expect(email(page).disabled).toBe(true);
    expect(page.rolePicker().disabled()).toBe(true);
    for (const label of ["Add node", "Remove node", "Review node", "Approve", "Deny"]) {
      expect(page.button(label)?.disabled, label).toBe(false);
    }
    page.press("Remove node");
    await page.settled();
    expect(page.text()).toContain("It needs a new invitation to return.");
    page.press("Remove Office");
    await page.waitFor(() =>
      expect(targets(page)).toEqual([undefined, { op: "remove_node", peer_key: peerKey }]),
    );
    pending.resolve({});
    await page.waitFor(() => expect(page.text()).toContain("Send this link privately."));
    expect(page.button("Add node")?.disabled).toBe(false);
  });

  it.each(["operator", "viewer", "guest"])(
    "approves a pending %s request with its exact owner-signed role",
    async (name) => {
      const page = await open([
        linked({ invites: [{ ...pendingInvite, role: name }] }),
        linked({ invites: [], members: [member("member", { role: name })] }),
      ]);
      await page.waitFor(() => expect(page.button("Approve")?.disabled).toBe(false));
      page.press("Approve");
      await page.waitFor(() =>
        expect(targets(page)).toEqual([
          {
            op: "add",
            account_id: "acct-member",
            role: name,
            peer_keys: [pendingInvite.pending!.peerKey],
            invite_id: "inv-1",
          },
        ]),
      );
      await page.waitFor(() => expect(page.text()).toContain("No one is waiting for approval."));
      expect(page.text()).toContain("member@example.test");
    },
  );

  it.each([false, true])(
    "lets a decided row close before it goes (reduced=%s)",
    async (reduced) => {
      const page = await open([linked(), linked({ invites: [] })]);
      page.dom.setMedia(reduced);
      await page.waitFor(() => expect(page.button("Deny")?.disabled).toBe(false));
      const row = page.find(".ocid-access__row--request")!;
      stopTimers();
      page.press("Deny");
      for (let round = 0; round < 50 && reads(page) < 3; round += 1) await pass(page, 0);
      await pass(page, 0);
      expect(page.writes()).toHaveLength(1);
      if (!reduced) {
        expect(row.isConnected).toBe(true);
        expect(row.classList).toContain("ocid-access__gone");
        expect(page.button("Deny")?.disabled).toBe(true);
        await pass(page, 279);
        expect(row.isConnected).toBe(true);
        await pass(page, 1);
      }
      expect(row.isConnected).toBe(false);
      expect(page.text()).toContain("No one is waiting for approval.");
    },
  );

  it("shows what each member's devices run, and says what a removal cut", async () => {
    const bob = member("acct-bob", {
      role: "operator",
      peerKeys: ["iroh:bob"],
      email: "bob@example.test",
      displayName: "Bob",
      devices: [
        device("iroh:bob", {
          label: "Chrome on Linux (11111111)",
          connections: 1,
          lastSeenAt: Date.now(),
          runs: [{ runId: "r1", sessionKey: "agent:main:trip" }],
        }),
      ],
    });
    const page = await open(
      [
        linked({ invites: [{ ...pendingInvite, status: "open" }], members: [bob] }),
        linked({ invites: [], members: [bob] }),
        linked({ invites: [], members: [] }),
      ],
      { removal: { devices: 1, connectionsClosed: 1, runsCancelled: 1 } },
    );
    await page.waitFor(() =>
      expect(page.text()).toContain(
        "bob@example.test · 1 device · active now · running “Trip ideas”",
      ),
    );
    const rows = page.all('[aria-labelledby="ocid-access-members"] > ul > li');
    expect(rows.map((row) => text(row.querySelector(".ocid-access__title")))).toEqual([
      "You",
      "member@example.test",
      "Bob",
    ]);
    expect(rows.map((row) => row.querySelectorAll(".ocid-access__role").length)).toEqual([1, 1, 1]);
    expect(text(rows[1])).toContain("Not accepted yet · expires");
    page.session.derivedTitle = "Itinerary";
    page.emit();
    const hint = rows[2]!.querySelector<HTMLElement>(".ocid-access__hint")!;
    await page.waitFor(() => expect(hint.textContent).toContain("running “Itinerary”"));
    expect(hint.title).toBe(hint.textContent);
    page.press("Remove");
    await page.settled();
    expect(page.writes()).toEqual([]);
    expect(page.text()).toContain("Their devices disconnect now, and their running tasks stop.");
    expect(page.text()).toContain(
      "Completed work and conversations stay here. They need a new invite to return.",
    );
    page.press("Remove Bob");
    await page.waitFor(() =>
      expect(targets(page)).toEqual([{ op: "remove", account_id: "acct-bob" }]),
    );
    await page.waitFor(() =>
      expect(page.text()).toContain("Bob removed · 1 connection closed · 1 task stopped"),
    );
  });

  it("gives the focus back when a removal is cancelled", async () => {
    const page = await open([linked({ invites: [], members: [member("a")] })]);
    await page.waitFor(() => expect(page.button("Remove")?.disabled).toBe(false));
    page.press("Remove");
    await page.settled();
    expect(text(document.activeElement)).toBe("Cancel");
    page.press("Cancel");
    await page.settled();
    expect(page.button("Remove a@example.test")).toBeUndefined();
    expect(document.activeElement).toBe(page.button("Remove"));
    expect(page.writes()).toEqual([]);
  });

  it("shows device provenance and confirms the full cascade before signing", async () => {
    const seen = { lastSeen: Math.floor(Date.now() / 1000) - 300 };
    const keyA = `iroh:${"a".repeat(64)}`;
    const devices = [
      device(keyA, {
        ...seen,
        deviceFp: "fp:a",
        label: "Chrome on Linux (11111111)",
        approvedBy: { kind: "invite", invite_id: "inv-1" },
      }),
      device("iroh:c", {
        ...seen,
        deviceFp: "fp:c",
        label: "Chrome on Linux (33333333)",
        approvedBy: { kind: "member_device", device_fp: "fp:b" },
      }),
      device("iroh:b", {
        ...seen,
        deviceFp: "fp:b",
        label: "Chrome on Linux (22222222)",
        approvedBy: { kind: "member_device", device_fp: "fp:a" },
      }),
      device("iroh:d", {
        ...seen,
        deviceFp: "fp:d",
        label: "Device (44444444)",
        approvedBy: { kind: "owner", by: "root" },
      }),
    ];
    const mira = member("acct-mira", {
      peerKeys: devices.map((entry) => entry.peerKey),
      displayName: "Mira",
      devices,
    });
    const page = await open(
      [
        linked({ invites: [], members: [mira] }),
        linked({
          invites: [],
          members: [{ ...mira, peerKeys: ["iroh:d"], devices: devices.slice(3) }],
        }),
      ],
      { removal: { devices: 3, connectionsClosed: 2, runsCancelled: 1 } },
    );
    await page.waitFor(() =>
      expect(page.text()).toContain("Approved by Chrome on Linux (22222222)"),
    );
    expect(page.text()).toContain("Approved via invite inv-1");
    expect(page.text()).toContain("Approved with the recovery key");
    expect(page.text()).toContain("last seen 5 min ago");
    const row = page.find(".ocid-access__device")!;
    const first = screen(row);
    first.press("Remove device");
    await page.settled();
    expect(text(row)).toContain(
      "3 devices will be removed: this device and 2 devices it approved, directly or indirectly.",
    );
    expect(page.writes()).toEqual([]);
    first.press("Cancel");
    await page.settled();
    expect(row.querySelector('[role="note"]')).toBeNull();
    first.press("Remove device");
    await page.settled();
    first.press("Remove Chrome on Linux (11111111)");
    await page.waitFor(() =>
      expect(targets(page)).toEqual([{ op: "revoke_device", peer_key: keyA }]),
    );
    await page.waitFor(() =>
      expect(page.text()).toContain(
        "Chrome on Linux (11111111) removed · 2 connections closed · 1 task stopped",
      ),
    );
    // The list is read again after the message.
    await page.waitFor(() => expect(page.all(".ocid-access__device")).toHaveLength(1));
    expect(page.text()).toContain("Device (44444444)");
  });

  it("signs a removal at the claw's current seq, not the one the page last read", async () => {
    const members = [member("acct-bob", { displayName: "Bob" })];
    const page = await open([linked({ invites: [], members, seq: 4 })]);
    await page.waitFor(() => expect(page.button("Remove")?.disabled).toBe(false));
    const current = linked({ invites: [], members, seq: 6 });
    page.request.mockImplementation(async (method) =>
      method === "openclawId.authority" ? {} : current,
    );
    page.press("Remove");
    await page.settled();
    page.press("Remove Bob");
    await page.waitFor(() => expect(page.writes()).toHaveLength(1));
    expect(page.writes()[0]![1]).toMatchObject({ statement: { body: { seq: 7 } } });
  });

  it("is read-only in a browser that is not an owner device", async () => {
    const page = await open([
      linked({
        ownerDevices: [{ devicePub: "ed25519:other", label: "Other", peerKeys: [], cert: {} }],
        members: [member("reader", { devices: [device("iroh:r")] })],
      }),
    ]);
    await page.waitFor(() => expect(page.text()).toContain("Waiting for approval"));
    expect(page.text()).toContain("reader@example.test");
    expect(page.all("button, cds-button")).toEqual([]);
  });

  it("says why an owner device cannot change anything without administrator access", async () => {
    const page = await open([linked({ members: [member("a")] })]);
    await page.waitFor(() => expect(page.button("Approve")?.disabled).toBe(false));
    page.connect({ canAdmin: false });
    await page.settled();
    for (const label of ["Approve", "Deny", "Remove", "Add node", "Create invite link"]) {
      expect(page.button(label)?.disabled, label).toBe(true);
    }
    expect(text(page.find("app-inline-alert"))).toContain("approved owner browser");
  });

  it("changes nothing when administrator access ends between the click and the change", async () => {
    const page = await open([linked()]);
    await page.waitFor(() => expect(page.button("Approve")?.disabled).toBe(false));
    const answer = page.request.getMockImplementation()!;
    page.request.mockImplementation(async (method, params) => {
      if (method === "openclawId.people") page.connect({ canAdmin: false });
      return answer(method, params);
    });
    page.press("Approve");
    await page.settled();
    await page.waitFor(() => expect(reads(page)).toBeGreaterThan(1));
    expect(page.writes()).toEqual([]);
  });

  it("debounces bursts, removes departed members, and does not poll", async () => {
    const page = await open([
      linked({ invites: [], members: [member("a")] }),
      linked({ invites: [] }),
    ]);
    await page.waitFor(() => expect(page.text()).toContain("a@example.test"));
    stopTimers();
    expect(reads(page)).toBe(1);
    page.emit();
    await pass(page, 100);
    page.emit();
    page.emit();
    await pass(page, 249);
    expect(reads(page)).toBe(1);
    await pass(page, 1);
    expect(reads(page)).toBe(2);
    expect(page.text()).not.toContain("a@example.test");
    await pass(page, 60_000);
    expect(reads(page)).toBe(2);
  });

  it("reads once more after a change during a read", async () => {
    const page = await open([linked({ invites: [] })]);
    await page.waitFor(() => expect(page.text()).toContain("No one is waiting"));
    stopTimers();
    const held = Promise.withResolvers<unknown>();
    let count = 0;
    page.request.mockImplementation(async (method) => {
      if (method !== "openclawId.people") return linked({ invites: [] });
      count += 1;
      return count === 1 ? held.promise : linked({ invites: [], members: [member("latest")] });
    });
    page.emit();
    await pass(page, 250);
    page.emit();
    page.emit();
    await pass(page, 250);
    expect(count).toBe(1);
    held.resolve(linked({ invites: [] }));
    await pass(page, 0);
    expect(count).toBe(2);
    expect(page.text()).toContain("latest@example.test");
  });

  it("reads again on reconnect and ignores the late response of the previous connection", async () => {
    const page = await open([linked({ invites: [] })]);
    await page.waitFor(() => expect(page.text()).toContain("No one is waiting"));
    stopTimers();
    const held = Promise.withResolvers<unknown>();
    let count = 0;
    page.request.mockImplementation(async (method) => {
      if (method !== "openclawId.people") return linked({ invites: [] });
      count += 1;
      return count === 1 ? held.promise : linked({ invites: [], members: [member("new")] });
    });
    page.emit();
    await pass(page, 250);
    page.connect({ connected: false });
    await pass(page, 0);
    expect(page.text()).not.toContain("Members");
    page.connect({ connected: true });
    await pass(page, 0);
    expect(count).toBe(2);
    expect(page.text()).toContain("new@example.test");
    held.resolve(linked());
    await pass(page, 0);
    expect(page.text()).toContain("new@example.test");
    expect(page.text()).not.toContain("member@example.test");
  });

  it("shows read errors and clears them after the next successful event", async () => {
    const page = await open([linked({ invites: [] })]);
    await page.waitFor(() => expect(page.text()).toContain("No one is waiting"));
    stopTimers();
    const alert = () => page.find('[role="alert"]');
    page.request.mockRejectedValueOnce(new Error("People unavailable"));
    page.emit();
    await pass(page, 250);
    expect(text(alert())).toContain("Could not load people. Refresh this page to try again.");
    expect(text(alert()!.querySelector("summary"))).toBe("Technical details");
    expect(text(alert()!.querySelector("code"))).toBe("People unavailable");
    alert()!.querySelector("details")!.open = true;
    page.request.mockRejectedValueOnce(
      Object.assign(new Error("<img src=x> private diagnostic"), {
        code: "INVALID_REQUEST",
        details: { code: "not_owner" },
      }),
    );
    page.emit();
    await pass(page, 250);
    expect(text(alert())).toContain("Only the owner can see who has access.");
    expect(alert()!.querySelector("details")!.open).toBe(false);
    expect(text(alert()!.querySelector("code"))).toContain("<img src=x>");
    expect(alert()!.querySelector("img")).toBeNull();
    page.emit();
    await pass(page, 250);
    expect(alert()).toBeNull();
  });

  it.each([false, true])(
    "refreshes an uncertain approval without a blind retry (committed=%s)",
    async (committed) => {
      const page = await open([linked()]);
      await page.waitFor(() => expect(page.button("Approve")?.disabled).toBe(false));
      const answer = page.request.getMockImplementation()!;
      let submitted = false;
      page.request.mockImplementation(async (method, params) => {
        if (method === "openclawId.authority") {
          submitted = true;
          throw new Error(
            "handoff failed Bearer private-token https://example.test/#invite-secret",
          );
        }
        return committed && submitted && method === "openclawId.people"
          ? linked({ invites: [], members: [member("member")] })
          : answer(method, params);
      });
      page.press("Approve");
      await page.waitFor(() => expect(page.find('[role="alert"]')).not.toBeNull());
      await page.waitFor(() =>
        expect(page.find(".ocid-access__row--request") === null).toBe(committed),
      );
      const alert = page.find('[role="alert"]')!;
      expect(alert.closest("li") === null).toBe(committed);
      expect(
        page.find("#ocid-nodes")?.closest("section")?.querySelector('[role="alert"]'),
      ).toBeNull();
      expect(text(alert)).toContain(
        "Could not confirm whether access was approved. Refresh this page and check the person's access before approving again.",
      );
      expect(text(alert.querySelector("code"))).toContain("handoff failed");
      expect(text(alert)).not.toMatch(/private-token|invite-secret|Try again/u);
      expect(page.button("Approve")).toBeUndefined();
      expect(page.button("Deny")).toBeUndefined();
      await page.waitFor(() => expect(page.button("Refresh")?.disabled).toBe(false));
      page.press("Refresh");
      await page.waitFor(() => expect(page.find('[role="alert"]')).toBeNull());
      expect(Boolean(page.button("Approve"))).toBe(!committed);
      expect(page.writes()).toHaveLength(1);
    },
  );

  it("releases its listeners and cancels queued reads when it goes", async () => {
    const page = await open([linked({ invites: [] })]);
    await page.waitFor(() => expect(page.text()).toContain("No one is waiting"));
    stopTimers();
    page.emit();
    const before = page.request.mock.calls.length;
    page.destroy();
    expect(page.events.get("openclawId.people.changed")?.size).toBe(0);
    expect(page.subscribers.size).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(page.request).toHaveBeenCalledTimes(before);
  });

  it("asks an agent to set up the sandbox, and checks again", async () => {
    const guest = role("guest", {
      sandbox: { ready: false, reason: "engine_unavailable", backend: "docker" },
    });
    const page = await open([linked({ invites: [], roles: [role("operator"), guest] })]);
    await page.waitFor(() => expect(page.button("Ask OpenClaw to set it up")).toBeDefined());
    // The test host cannot create a session.
    page.press("Ask OpenClaw to set it up");
    await page.waitFor(() => expect(busy(page, "Ask OpenClaw to set it up")).toBeNull());
    expect(text(page.find(".ocid-access__notice-text"))).not.toContain("is working on this");
  });

  it("switches agents to QuickJS only while they still need it", async () => {
    const guest = (ready: boolean) =>
      role("guest", {
        codeMode: ready
          ? { ready: true }
          : { ready: false, agents: [{ agentId: "main", reason: "node_executor" }] },
      });
    const page = await open([linked({ invites: [], roles: [guest(false)] })]);
    await page.waitFor(() => expect(page.button("Turn on for guests…")).toBeDefined());
    page.press("Turn on for guests…");
    await page.settled();
    page.request.mockImplementation(async () => linked({ invites: [], roles: [guest(true)] }));
    page.press("Turn on");
    await page.waitFor(() => expect(text(page.root)).not.toContain("Guests can't use Code Mode"));
    expect(page.host.config.patch).not.toHaveBeenCalled();
  });
});

describe("Remote access: links and recovery history", () => {
  it("shows no people to a client that is not an owner, and never asks for them", async () => {
    const page = await open([{ ...linked({ recoveryUses: [recoveryUse] }), owner: false }]);
    await page.waitFor(() =>
      expect(page.text()).toContain(
        "Only the owner can see who has access. Open this page from an approved owner browser.",
      ),
    );
    expect(page.request).not.toHaveBeenCalledWith("openclawId.people", {});
    expect(page.text()).not.toContain("Recovery kit history");
    expect(page.text()).not.toContain(recoveryUse.memberName);
  });

  it("keeps the recovery history of a member who is gone, and shows labels as text", async () => {
    const mira = member(recoveryUse.accountId, { displayName: recoveryUse.memberName });
    const page = await open([
      linked({ invites: [], members: [mira], recoveryUses: [recoveryUse] }),
      linked({ invites: [], members: [], recoveryUses: [recoveryUse] }),
    ]);
    const history = () => page.find('[aria-labelledby="ocid-access-recovery-uses"]');
    await page.waitFor(() =>
      expect(text(history())).toContain("Mira <Example> used a recovery kit"),
    );
    expect(text(history())).toContain("Browser added: Firefox <Linux>");
    expect(history()!.querySelector("time")?.getAttribute("datetime")).toBe(
      "2027-01-15T08:00:00.000Z",
    );
    expect(history()!.querySelector("time")?.textContent).toMatch(/2027/u);
    expect(history()!.querySelector("example, linux, a")).toBeNull();
    page.emit();
    await page.waitFor(() => expect(page.find(".ocid-access__row--member")).toBeNull());
    expect(text(history())).toContain("Mira <Example> (removed) used a recovery kit");
  });

  it("puts the linked browser first and follows other links without a new page", async () => {
    const browser = device(recoveryUse.peerKey, { label: recoveryUse.deviceLabel });
    const mira = member(recoveryUse.accountId, {
      displayName: recoveryUse.memberName,
      peerKeys: [browser.peerKey],
      devices: [device("iroh:2", { label: "Existing browser" }), browser],
      recoveryKit: true,
    });
    const other = member("other-account", { displayName: "Other Member" });
    const page = await open(
      [linked({ invites: [], members: [other, mira], recoveryUses: [recoveryUse] })],
      {},
      { member: mira.accountId, device: browser.peerKey },
    );
    const rows = () => page.all(".ocid-access__row--member");
    await page.waitFor(() => expect(rows()).toHaveLength(1));
    expect(text(rows()[0])).toContain(recoveryUse.memberName);
    expect(page.button("Create invite link")).toBeUndefined();
    expect(text(rows()[0]!.querySelector(".ocid-access__device"))).toContain(browser.label);
    expect(rows()[0]!.querySelector(".ocid-access__device")!.classList).toContain(
      "ocid-access__device--highlighted",
    );
    expect(page.find("a")?.getAttribute("href")).toBe("/console/access");
    await page.set("params", { member: other.accountId, device: "iroh:gone" });
    expect(text(rows()[0])).toContain("Other Member");
    expect(text(rows()[0])).toContain("This browser is not on this member’s device list.");
    await page.set("params", { member: "nobody" });
    expect(page.text()).toContain("This member has been removed.");
    await page.set("params", {});
    expect(page.find(".ocid-access__row--owner")).not.toBeNull();
    expect(page.request).toHaveBeenCalledTimes(2);
  });

  it("reviews the one request of a link, and says when it is gone", async () => {
    const page = await open([linked(), linked({ invites: [] })], {}, { request: "member:inv-1" });
    await page.waitFor(() => expect(page.button("Approve")).toBeDefined());
    expect(text(page.find(".ocid-access__row--request .ocid-access__title"))).toBe("Mia");
    expect(page.find<HTMLDetailsElement>("details")!.open).toBe(true);
    expect(page.text()).not.toContain("Members");
    expect(page.button("Add node")).toBeUndefined();
    page.emit();
    await page.waitFor(() =>
      expect(page.text()).toContain("This join request is no longer available here."),
    );
  });
});

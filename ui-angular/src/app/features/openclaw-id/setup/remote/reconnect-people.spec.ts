import type { FormerPeople } from "@ui/lib/openclaw-id/remote-setup.ts";
import { describe, expect, it, vi } from "vitest";
import { button, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { hasButton, isDisabled, watchClipboard } from "../../account/testing/dialog-fixture";
import { checkboxes } from "../../people/testing/controls";
import {
  active,
  fakeServices,
  hostname,
  openRemoteSetup,
  redeemed,
  step,
} from "../testing/remote-setup-fixture";

const text = () => document.body.textContent ?? "";
const links = () => [...document.querySelectorAll("cds-textarea")];
const buttons = (label: string) =>
  [...document.querySelectorAll("button")].filter((item) => item.textContent.trim() === label);
const named = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const picker = () => document.querySelector("cds-select");

function choose(label: string): void {
  picker()!.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: label } }),
  );
}

const nobody: FormerPeople = { ownerDevices: [], members: [], nodes: [], pendingInvites: 0 };
const sam = (role: string | null = "operator"): FormerPeople["members"][number] => ({
  accountId: "sam",
  label: "Sam",
  role,
  state: "not_invited",
});
const studio: FormerPeople["nodes"][number] = { name: "Studio", state: "waiting" };
const phone: FormerPeople["ownerDevices"][number] = { label: "Phone", state: "waiting" };

const reconnect = (people: Partial<FormerPeople>, services = fakeServices()) =>
  openRemoteSetup(active, { people: { ...nobody, ...people }, services });

// Port of ui/src/components/openclaw-id/remote-setup-dialog.test.tsx, the people after the upgrade.
describe("Reconnect people", () => {
  it.each([null, "archived"])("reviews a replacement for former role %s", async (role) => {
    const { actions, click, shows, settled, settle } = await reconnect({ members: [sam(role)] });
    await shows(role ?? "Unassigned");
    await click(role ? "Invite again" : "Choose role");
    await settled(() => expect(picker()?.labelText).toBe("Role for Sam"));
    expect(isDisabled(button("Invite again"))).toBe(true);
    expect(actions("inviteMember")).toEqual([]);
    choose("operator");
    await settle();
    await click("Invite again");
    await settled(() => expect(links()[0]?.label).toContain("Send this private link"));
    expect(actions("inviteMember").map(([, params]) => params)).toEqual([
      expect.objectContaining({
        audience: { kind: "account_id", value: "sam" },
        role: "operator",
      }),
    ]);
  });

  it("distinguishes same-name accounts in reconnect actions and role selection", async () => {
    const { actions, shows, settle, settled } = await reconnect({
      members: [
        { accountId: "acct-1", label: "Alex", role: "operator", state: "not_invited" },
        { accountId: "acct-2", label: "Alex", role: null, state: "not_invited" },
      ],
    });
    await shows("Choose role");
    expect(text()).toContain("Alex (acct-1)");
    expect(text()).toContain("Alex (acct-2)");
    expect(named("Invite again · Alex (acct-1)")).toBeTruthy();
    named("Choose role · Alex (acct-2)")!.click();
    await settled(() => expect(picker()?.labelText).toBe("Role for Alex (acct-2)"));
    choose("operator");
    await settle();
    named("Invite again · Alex (acct-2)")!.click();
    await settled(() => expect(links()[0]?.label).toContain("Alex (acct-2)"));
    expect(actions("inviteMember").map(([, params]) => params["audience"])).toEqual([
      { kind: "account_id", value: "acct-2" },
    ]);
  });

  it("asks before it invites an administrator", async () => {
    const services = fakeServices();
    services.confirm.mockResolvedValueOnce(false);
    const { request, actions, click, settle } = await reconnect(
      { members: [sam("admin")] },
      services,
    );
    const answer = request.getMockImplementation()!;
    request.mockImplementation(async (method, params) =>
      params["action"] === "list"
        ? {
            ...((await answer(method, params)) as object),
            roles: [{ defined: true, name: "admin", admin: true }],
          }
        : answer(method, params),
    );
    await click("Invite again");
    await settle();
    expect(services.confirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "Sam", confirmLabel: "Invite again" }),
    );
    expect(actions("inviteMember")).toEqual([]);
    await click("Invite again");
    expect(actions("inviteMember")).toHaveLength(1);
  });

  it("keeps the private link available when dismissed during invitation creation", async () => {
    const { request, actions, result, click, shows, settled, settle } = await reconnect({
      members: [sam()],
    });
    await shows("Invite again");
    const invite = Promise.withResolvers<void>();
    const answer = request.getMockImplementation()!;
    request.mockImplementation(async (method, params) => {
      if (params["action"] === "inviteMember") {
        await invite.promise;
      }
      return answer(method, params);
    });
    await click("Invite again");
    await settled(() => expect(actions("inviteMember")).toHaveLength(1));
    for (const label of ["Finish later", "Dismiss list"]) {
      expect(isDisabled(button(label))).toBe(true);
    }
    press("Escape");
    await settle();
    expect(step()).toBe("people");
    invite.resolve();
    await settled(() => expect(links()[0]?.value).toBe("https://studio.example.test/join"));
    await click("Finish later");
    expect(await result).toBe(false);
  });

  it.each([
    ["member", "Invite again", "Send this private link"],
    ["node", "Pair again", "Run this command"],
  ])("hands off only the redeemed %s invitation to Access", async (kind, action, share) => {
    const people = { ...nobody, members: [sam()], nodes: [studio] };
    const { request, invites, updatePeople, result, click, shows, settled } =
      await reconnect(people);
    await click(action);
    await settled(() => expect(links()[0]?.label).toContain(share));
    invites.unshift(redeemed(kind, "other", "unrelated"));
    updatePeople({ ...people, ownerDevices: [phone] });
    await shows("Phone");
    expect(links()).toHaveLength(1);
    expect(hasButton("Review in Access")).toBe(false);
    invites[1] = redeemed(kind, "one", kind === "member" ? "sam" : "Studio");
    await click("Refresh");
    await shows("Review in Access");
    expect(text()).not.toContain("No device is waiting");
    expect(links()).toEqual([]);
    await click("Review in Access");
    expect(await result).toEqual({ search: `?request=${kind}%3Aone` });
    expect(request).not.toHaveBeenCalledWith("openclawId.formerPeople", { dismiss: true });
  });

  it("keeps exact node requests but separates same-name requests on reopen", async () => {
    const people = { ...nobody, nodes: [studio, { ...studio }] };
    const { invites, updatePeople, result, reopen, click, settled } = await reconnect(people);
    await click("Pair again");
    await settled(() => expect(links()).toHaveLength(1));
    await click("Pair again");
    await settled(() => expect(links()).toHaveLength(2));
    const requests = ["other", "one", "two"].map((id, index) => {
      const invite = redeemed("node", id, "Studio");
      invite.pending.code = `ABCD-234${index}`;
      return invite;
    });
    invites.splice(0, invites.length, ...requests);
    updatePeople({ ...people });
    await settled(() => expect(buttons("Review in Access").length).toBeGreaterThan(0));
    await click("Review in Access");
    expect(await result).toEqual({ search: "?request=node%3Aone" });
    for (const { inviteId, pending } of requests) {
      const reopened = reopen();
      await settled(() => expect(buttons("Review in Access")).toHaveLength(3));
      expect(buttons("Pair again")).toHaveLength(2);
      const review = buttons("Review in Access").find((item) =>
        item.getAttribute("aria-label")?.includes(pending.code),
      );
      expect(review).toBeTruthy();
      review!.click();
      expect(await reopened).toEqual({ search: `?request=node%3A${inviteId}` });
    }
  });

  it.each([
    [2, 1],
    [1, 2],
  ])("does not infer a node match for %i rows and %i requests", async (rows, count) => {
    const people = { ...nobody, nodes: Array.from({ length: rows }, () => ({ ...studio })) };
    const { invites, updatePeople, settled } = await reconnect(people);
    for (let i = 0; i < count; i++) {
      invites.push(redeemed("node", `request-${i}`, "Studio"));
    }
    updatePeople({ ...people });
    await settled(() => expect(buttons("Review in Access")).toHaveLength(count));
    expect(buttons("Pair again")).toHaveLength(rows);
  });

  it.each(["member", "node"])(
    "recovers the remaining %s review after visiting Access",
    async (kind) => {
      const people = { ...nobody, members: [sam()], nodes: [studio] };
      const { invites, updatePeople, result, reopen, click, settled } = await reconnect(people);
      await click("Invite again");
      await settled(() => expect(links()).toHaveLength(1));
      await click("Pair again");
      await settled(() => expect(links()).toHaveLength(2));
      invites[0] = redeemed("member", "one", "sam");
      invites[1] = redeemed("node", "two", "Studio");
      updatePeople({ ...people });
      const review = (name: string) => named(`Review in Access · ${name}`);
      await settled(() => expect(review("Studio")).toBeTruthy());
      const keepMember = kind === "member";
      review(keepMember ? "Studio" : "Sam")!.click();
      expect(await result).toEqual({
        search: keepMember ? "?request=node%3Atwo" : "?request=member%3Aone",
      });
      invites.splice(keepMember ? 1 : 0, 1);
      const reopened = reopen();
      await settled(() => expect(review(keepMember ? "Sam" : "Studio")).toBeTruthy());
      expect(hasButton(keepMember ? "Invite again" : "Pair again")).toBe(false);
      await click("Review in Access");
      expect(await reopened).toEqual({
        search: keepMember ? "?request=member%3Aone" : "?request=node%3Atwo",
      });
    },
  );

  it.each(["expires", "is revoked"])(
    "restores Pair again when the node invitation %s",
    async (reason) => {
      const people = { ...nobody, nodes: [studio] };
      const { actions, updatePeople, invites, click, shows, settled } = await reconnect(people);
      await shows("Pair again");
      vi.useFakeTimers({
        toFake: ["Date", "setTimeout", "clearTimeout"],
        shouldAdvanceTime: true,
      });
      try {
        await click("Pair again");
        await settled(() => expect(links()[0]?.value).toContain("node join"));
        if (reason === "expires") {
          vi.advanceTimersByTime(599_000);
          await settled(() => expect(links()[0]?.value).toContain("node join"));
          vi.advanceTimersByTime(1_000);
        } else {
          updatePeople({ ...people, ownerDevices: [phone] });
          await shows("Phone");
          expect(links()[0]?.value).toContain("node join");
          invites.splice(0, 1, { inviteId: "other" });
          updatePeople({ ...people });
        }
        await shows("Pair again");
        expect(links()).toEqual([]);
        await click("Pair again");
        await settled(() => expect(links()).toHaveLength(1));
        expect(actions("inviteNode")).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("targets former accounts and nodes with new invitations and dismisses explicitly", async () => {
    const services = fakeServices();
    services.confirm.mockResolvedValueOnce(false).mockResolvedValue(true);
    const { request, actions, result, click, shows, settled } = await reconnect(
      {
        ownerDevices: [phone],
        members: [{ accountId: "morgan", label: "Morgan", role: "operator", state: "not_invited" }],
        nodes: [{ name: "Mac Studio", state: "waiting" }],
        pendingInvites: 1,
      },
      services,
    );
    await shows("Phone");
    await click("Invite again");
    await settled(() => expect(links()).toHaveLength(1));
    await click("Pair again");
    await settled(() => expect(links()).toHaveLength(2));
    expect(actions("inviteMember")[0]?.[1]).toMatchObject({
      audience: { kind: "account_id", value: "morgan" },
      role: "operator",
    });
    expect(actions("inviteNode")[0]?.[1]).toMatchObject({ label: "Mac Studio" });
    expect(links()[1]?.value).toContain("--display-name 'Mac Studio'");
    await click("Dismiss list");
    expect(request).not.toHaveBeenCalledWith("openclawId.formerPeople", { dismiss: true });
    request.mockRejectedValueOnce(new Error("Unavailable"));
    await click("Dismiss list");
    await shows("Couldn’t dismiss");
    expect(text()).toContain("Morgan");
    await click("Dismiss list");
    expect(await result).toBe(true);
    expect(request).toHaveBeenCalledWith("openclawId.formerPeople", { dismiss: true });
  });

  it("opens device approval and restores only reviewed schedules after confirmation", async () => {
    const { setScopes, request, dialogs, pendingDevice, click, tick, shows, settled } =
      await reconnect({ ownerDevices: [phone] });
    const consent = vi
      .spyOn(dialogs, "confirm")
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    setScopes(["operator.admin"]);
    await shows("Morning digest");
    await shows("No device is waiting");
    pendingDevice({
      operationId: "owner",
      code: "1234-5678",
      expiresAtMs: Date.now() + 60000,
      role: "owner",
    });
    await shows("1234-5678");
    expect(isDisabled(button("Approve device"))).toBe(true);
    await tick();
    await click("Approve device");
    await shows("Device approved");
    expect(request).toHaveBeenCalledWith("openclawId.enrollment.approve", {
      operationId: "owner",
      code: "1234-5678",
    });
    pendingDevice({
      operationId: "member",
      code: "9999-8888",
      expiresAtMs: Date.now() + 60000,
      role: "member",
      accountId: "morgan",
    });
    await shows("9999-8888");
    await click("Deny device");
    await shows("Device request denied");
    expect(request).toHaveBeenCalledWith("openclawId.enrollment.approve", {
      operationId: "member",
      code: "9999-8888",
      deny: true,
    });
    await click("Turn all back on");
    await settled(() => expect(consent).toHaveBeenCalledOnce());
    expect(request).not.toHaveBeenCalledWith("cron.reauthorize", expect.anything());
    await click("Turn all back on");
    await settled(() =>
      expect(request).toHaveBeenCalledWith("cron.reauthorize", {
        jobs: [{ id: "one", revision: "rev1" }],
      }),
    );
  });

  it("refreshes the reconnect list live and leaves the snapshot intact for later", async () => {
    const copied = watchClipboard();
    const { request, result, updatePeople, click, shows } = await reconnect({
      ownerDevices: [phone],
    });
    await shows("Waiting");
    await click("Copy address");
    expect(copied).toEqual([`https://${hostname}`]);
    updatePeople({
      ownerDevices: [{ label: "Phone", state: "reconnected" }],
      members: [{ label: "Sam", role: "reader", accountId: "sam", state: "joined" }],
      nodes: [{ name: "Studio", state: "paired" }],
      pendingInvites: 0,
    });
    await shows("Reconnected");
    await shows("Joined");
    await shows("Paired");
    await click("Finish later");
    await result;
    expect(request).not.toHaveBeenCalledWith("openclawId.formerPeople", { dismiss: true });
  });

  it("keeps the last list when it cannot be read again, and reads it on Try again", async () => {
    const { request, updatePeople, click, shows, settled } = await reconnect({
      ownerDevices: [phone],
    });
    await shows("Phone");
    const answer = request.getMockImplementation()!;
    request.mockImplementation(async (method, params) => {
      if (method === "openclawId.formerPeople") {
        throw new Error("private-detail");
      }
      return answer(method, params);
    });
    updatePeople({ ...nobody, ownerDevices: [{ label: "Tablet", state: "waiting" }] });
    await shows("Couldn’t");
    expect(text()).toContain("Phone");
    expect(text()).not.toContain("private-detail");
    request.mockImplementation(answer);
    await click("Retry");
    await shows("Tablet");
    await settled(() => expect(text()).not.toContain("Phone"));
  });

  it("does not lose device consent to activity, but resets it when the pending request changes", async () => {
    const { harness, pendingDevice, request, shows, settled, tick } = await reconnect({});
    await shows("No device is waiting");
    const device = {
      operationId: "one",
      code: "1234-5678",
      expiresAtMs: Date.now() + 60000,
      role: "owner",
    };
    pendingDevice(device);
    await shows(device.code);
    await tick();
    expect(checkboxes()[0]?.checked).toBe(true);
    const reads = () =>
      request.mock.calls.filter(([method]) => method === "openclawId.enrollment.pending").length;
    const count = reads();
    harness.emitEvent("openclawId.people.changed", { activityOnly: true });
    expect(reads()).toBe(count);
    pendingDevice({ ...device });
    await settled(() => expect(reads()).toBe(count + 1));
    expect(checkboxes()[0]?.checked).toBe(true);
    pendingDevice({ ...device, operationId: "new", code: "2345-6789" });
    await shows("2345-6789");
    expect(checkboxes()[0]?.checked).toBe(false);
  });

  it("asks before discarding a list when automation status is still unknown", async () => {
    const services = fakeServices();
    services.confirm.mockResolvedValue(false);
    const inventory = Promise.withResolvers<{ jobs: [] }>();
    const { setScopes, request, click, shows } = await openRemoteSetup(active, {
      people: nobody,
      services,
      suspended: inventory.promise,
    });
    setScopes(["operator.admin"]);
    await shows("Remote access upgraded");
    await click("Dismiss list");
    expect(services.confirm).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalledWith("openclawId.formerPeople", { dismiss: true });
    inventory.resolve({ jobs: [] });
  });
});

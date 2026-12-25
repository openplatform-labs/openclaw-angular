import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient, GatewayEventListener } from "@ui/api/gateway.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { MentionInvite, type MentionInviteControl } from "./mention-invite";

type Person = UsersMentionableResult["users"][number];

const guest = {
  name: "guest",
  defined: true,
  sessions: "invited",
  admin: false,
  requiresSandbox: false,
};
const friend: Person = {
  profileId: "profile-a",
  displayName: "friend@example.test",
  online: false,
  invitePending: true,
};

const invitation = (patch: Record<string, unknown> = {}) => ({
  inviteId: "new",
  kind: "member",
  label: "friend@example.test",
  profileId: "profile-a",
  expiresAtMs: Date.now() + 3_600_000,
  ...patch,
});

afterEach(() => vi.useRealTimers());

/** An OpenClaw ID with a membership list, which needs no signing key in this browser. */
function start(email = "friend@example.test") {
  const inventory = {
    clawId: "claw-2",
    role: "owner",
    members: [] as unknown[],
    invites: [invitation()] as unknown[],
    revision: 8,
    digest: "current",
    roles: [guest] as unknown[],
  };
  const created: Record<string, unknown>[] = [];
  let failInvite: ((params: Record<string, unknown>) => void) | undefined;
  const request = vi.fn(async (method: string, params: Record<string, unknown> = {}) => {
    if (method === "openclawId.status") {
      return { link: { linked: true, clawId: "claw-2" } };
    }
    if (method !== "openclawId.membership") {
      throw new Error("Unexpected legacy call");
    }
    if (params["action"] === "list") {
      return { ...inventory };
    }
    created.push(params);
    failInvite?.(params);
    return {
      url: "https://claw.test/join#synthetic",
      inviteId: "new",
      profileId: "profile-a",
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    };
  });
  const events = new Set<GatewayEventListener>();
  let directory: ((state: "offline" | "connected" | "changed") => void) | undefined;
  const resolvePerson = vi.fn(async (): Promise<Person | undefined> => friend);
  const finish = vi.fn<(person: Person | undefined) => void>();
  const invite = new MentionInvite(
    {
      // SAFETY: the dialog only calls request().
      client: { request } as unknown as GatewayBrowserClient,
      email,
      resolvePerson,
      subscribeEvents: (listener) => {
        events.add(listener);
        return () => events.delete(listener);
      },
      subscribeDirectory: (listener) => {
        directory = listener;
        return () => {
          directory = undefined;
        };
      },
    },
    finish,
  );
  onTestFinished(() => invite.close());
  const released: MentionInviteControl[] = [];
  invite.attachFocus((control) => released.push(control));
  return {
    invite,
    inventory,
    created,
    request,
    resolvePerson,
    finish,
    released,
    events,
    hasDirectory: () => directory !== undefined,
    directoryChanged: (state: "offline" | "connected" | "changed") => directory?.(state),
    peopleChanged: (payload: object = {}) =>
      events.forEach((listener) =>
        listener({ type: "event", event: "openclawId.people.changed", payload }),
      ),
    failInviteWith: (next: typeof failInvite) => {
      failInvite = next;
    },
    loaded: () => vi.waitFor(() => expect(invite.ownerBrowser()).toBe(true)),
    ready: () =>
      vi.waitFor(() => {
        expect(invite.busy()).toBe(false);
        expect(invite.person()).toBeDefined();
      }),
  };
}

async function created() {
  const view = start();
  await view.loaded();
  await view.invite.submit();
  await view.ready();
  return view;
}

it("invites with the least access and mentions the placeholder of the Gateway", async () => {
  const view = start();
  expect(view.invite.canSubmit()).toBe(false);
  await view.loaded();
  expect(view.invite.role()?.name).toBe("guest");
  expect(view.invite.canSubmit()).toBe(true);
  await view.invite.submit();
  await view.ready();
  expect(view.created).toEqual([
    {
      action: "inviteMember",
      revision: 8,
      digest: "current",
      audience: { kind: "email", value: "friend@example.test" },
      role: "guest",
      expiresAtMs: expect.any(Number),
      placeholder: true,
    },
  ]);
  expect(view.resolvePerson).toHaveBeenCalledWith("friend@example.test", "profile-a");
  expect(view.invite.shareUrl()).toBe("https://claw.test/join#synthetic");
  await view.invite.confirm();
  expect(view.finish).toHaveBeenCalledExactlyOnceWith(friend);
});

it("takes over an address only when it is one", async () => {
  const view = start("Dana");
  expect(view.invite.email()).toBe("");
  await view.loaded();
  expect(view.invite.canSubmit()).toBe(false);
  view.invite.setEmail("dana@example.test");
  expect(view.invite.canSubmit()).toBe(true);
});

it("needs a browser that may sign for the owner", async () => {
  const link = { linked: true, clawId: "claw-1", rootPub: "ed25519:root", ownerDevices: [] };
  const invite = new MentionInvite(
    {
      // SAFETY: the dialog only calls request().
      client: { request: async () => ({ link }) } as unknown as GatewayBrowserClient,
      email: "dana@example.test",
      resolvePerson: async () => undefined,
      subscribeEvents: () => () => true,
      subscribeDirectory: () => () => {},
    },
    vi.fn(),
  );
  onTestFinished(() => invite.close());
  await vi.waitFor(() => expect(invite.ownerBrowser()).toBe(false));
  expect(invite.formDisabled()).toBe(true);
});

it("asks before it makes an administrator and offers no role without sessions", async () => {
  const view = start();
  view.inventory.roles = [
    { ...guest, name: "admin", sessions: "write", admin: true },
    { ...guest, name: "isolated", sessions: "none" },
  ];
  await view.loaded();
  expect(view.invite.roles().map(({ name }) => name)).toEqual(["admin"]);
  await view.invite.submit();
  expect(view.created).toEqual([]);
  expect(view.invite.submitLabel()).toBe("Invite as administrator");
  expect(view.invite.adminWarning()).toBeTruthy();
  await view.invite.submit();
  expect(view.created).toHaveLength(1);
});

it("asks before inviting an email that already belongs to a member", async () => {
  const view = start("dana@example.test");
  view.inventory.members = [
    { accountId: "acct-dana", role: "guest", email: "Dana@Example.test", displayName: "Dana" },
  ];
  await view.loaded();
  await view.invite.submit();
  expect(view.invite.existingMember()).toEqual({ name: "Dana" });
  expect(view.created).toEqual([]);
  await view.invite.submit();
  expect(view.created).toHaveLength(1);
});

it("refreshes a stale membership head and waits for another confirmed submission", async () => {
  const view = start();
  await view.loaded();
  view.failInviteWith((params) => {
    if (params["revision"] === 8) {
      Object.assign(view.inventory, { revision: 9, roles: [{ ...guest, admin: true }] });
      throw Object.assign(new Error("Membership changed. Refresh the list and try again."), {
        code: "membership_changed",
      });
    }
  });
  await view.invite.submit();
  expect(view.invite.error()).toBeTruthy();
  expect(view.invite.busy()).toBe(false);
  expect(view.invite.email()).toBe("friend@example.test");
  expect(view.invite.submitLabel()).toBe("Invite as administrator");
  expect(view.created).toHaveLength(1);
  await view.invite.submit();
  expect(view.created[1]).toMatchObject({ revision: 9, role: "guest" });
});

it("does not look for the person when the link is made after Cancel", async () => {
  const view = start();
  await view.loaded();
  const submitting = view.invite.submit();
  view.invite.cancel();
  await submitting;
  expect(view.resolvePerson).not.toHaveBeenCalled();
  expect(view.finish).toHaveBeenCalledExactlyOnceWith(undefined);
});

it("shares the link while the lookup failed and retries without another link", async () => {
  const view = start();
  await view.loaded();
  view.resolvePerson.mockRejectedValueOnce(new Error("timeout"));
  await view.invite.submit();
  await vi.waitFor(() => expect(view.invite.error()).toBeTruthy());
  expect(view.invite.shareUrl()).toBe("https://claw.test/join#synthetic");
  expect(view.invite.primaryLabel()).toBe("Retry");
  view.released.length = 0;
  await view.invite.confirm();
  await view.ready();
  expect(view.invite.error()).toBeNull();
  expect(view.released).toEqual(["primary", "close"]);
  expect(view.created).toHaveLength(1);
});

it("catches up on a denial missed while disconnected", async () => {
  const view = await created();
  view.directoryChanged("offline");
  expect(view.invite.status()).toBe("offline");
  expect(view.invite.shareUrl()).toBeUndefined();
  expect(view.invite.person()).toBeUndefined();
  expect(view.released).toContain("copy");
  view.inventory.invites = [];
  view.directoryChanged("connected");
  await vi.waitFor(() => expect(view.invite.status()).toBe("unavailable"));
  expect(view.invite.statusText()).toBe("This invitation is no longer available.");
  expect(view.invite.person()).toBeUndefined();
});

it("follows the invitation when people change, except for mere activity", async () => {
  const view = await created();
  view.request.mockClear();
  view.peopleChanged({ activityOnly: true });
  expect(view.invite.busy()).toBe(false);
  view.inventory.invites = [invitation({ pending: { code: "ABC123", request: {} } })];
  view.peopleChanged();
  view.peopleChanged();
  expect(view.invite.shareUrl()).toBeUndefined();
  await vi.waitFor(() => expect(view.invite.status()).toBe("pending"));
  expect(view.request).toHaveBeenCalledOnce();
  expect(view.invite.statusText()).toBe("Their request is waiting for approval.");
});

it("expires the link on time and forgets the person", async () => {
  const view = await created();
  const { expiresAt } = view.invite.created()!;
  view.invite.close();
  expect(view.events.size).toBe(0);
  expect(view.hasDirectory()).toBe(false);

  const expiring = start();
  await expiring.loaded();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
  await expiring.invite.submit();
  await vi.advanceTimersByTimeAsync(0);
  expect(expiring.invite.shareUrl()).toBeDefined();
  expiring.inventory.invites = [];
  await vi.advanceTimersByTimeAsync((expiresAt + 5) * 1000 - Date.now());
  expect(expiring.invite.shareUrl()).toBeUndefined();
  expect(expiring.invite.person()).toBeUndefined();
});

it("ends when another account or Gateway takes over", async () => {
  const view = await created();
  view.directoryChanged("changed");
  expect(view.finish).toHaveBeenCalledExactlyOnceWith(undefined);
});

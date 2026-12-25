import { formatEd25519PublicKey } from "@openclaw/openclaw-id-protocol";
import type { Membership } from "@ui/lib/openclaw-id/membership.ts";
import type {
  Invite,
  Link,
  Member,
  MemberDevice,
  MemberRecoveryUse,
  Role,
  StatusResult,
} from "@ui/pages/access/types.ts";

/** Test support only. Port of ui/src/pages/access/people-page.test-support.tsx. */

export const CLAW = "claw-1";
const KEY = formatEd25519PublicKey(new Uint8Array(32).fill(7));

export const role = (name: string, more: Partial<Extract<Role, { defined: true }>> = {}): Role => ({
  name,
  defined: true,
  sessions: "write",
  requiresSandbox: false,
  admin: false,
  ...more,
});

export const pendingInvite: Invite = {
  inviteId: "inv-1",
  label: "member@example.test",
  role: "operator",
  audience: { kind: "email", value: "member@example.test" },
  createdAt: 1_800_000_000,
  expiresAt: 1_800_600_000,
  status: "pending",
  pending: {
    accountId: "acct-member",
    devicePub: KEY,
    peerKey: `iroh:${"c".repeat(64)}`,
    requestedAt: 1_800_000_100,
    decideBy: 1_800_086_400,
    reported: { email: "member@example.test", displayName: "Mia", locationHint: "Falkenstein, DE" },
  },
};

export const recoveryUse: MemberRecoveryUse = {
  seq: 8,
  accountId: "acct-mira",
  memberName: "Mira <Example>",
  deviceLabel: "Firefox <Linux>",
  peerKey: `iroh:${"1".repeat(64)}`,
  peerFp: `fp:${"1".repeat(64)}`,
  usedAt: 1_800_000_000,
};

export const member = (accountId: string, more: Partial<Member> = {}): Member => ({
  accountId,
  role: "viewer",
  peerKeys: [],
  email: `${accountId}@example.test`,
  ...more,
});

export const device = (peerKey: string, more: Partial<MemberDevice> = {}): MemberDevice => ({
  peerKey,
  deviceFp: null,
  label: peerKey,
  approvedBy: null,
  lastSeen: null,
  lastSeenAt: null,
  connections: 0,
  runs: [],
  ...more,
});

/** `own` is the key of this browser. */
export function linked(own: string, link: Partial<Link> = {}): StatusResult {
  return {
    status: { state: "on" },
    channel: "tunnel",
    owner: true,
    link: {
      linked: true,
      clawId: CLAW,
      hostname: "studio-e61zr.crabd.xyz",
      rootPub: KEY,
      seq: 4,
      ownerDevices: [
        { devicePub: own, label: "This browser", peerKeys: ["iroh:a"], cert: {} },
        { devicePub: "ed25519:old-laptop", label: "Old laptop", peerKeys: ["iroh:b"], cert: {} },
      ],
      roles: [role("operator"), role("viewer", { sessions: "view" })],
      members: [],
      invites: [pendingInvite],
      ...link,
    },
  };
}

const IDENTITY = {
  clawId: CLAW,
  hostname: "claw.example.test",
  generation: "gen-1",
  rootPin: "root-pin",
  bindingDigest: "binding",
  accountId: "acct-a",
};
export const HEAD = { revision: 3, digest: "reviewed" };
export const KIT = { ...IDENTITY, grantId: "grant-a", type: "ocl-v2-member-kit" };

/** What `openclawId.membership` lists, for its owner or for the member acct-a. */
export function membership(self: Membership["role"] = "owner"): Membership {
  const expiresAtMs = Date.now() + 60_000;
  const request = { claim: "", peerKey: "node", signature: "" };
  // SAFETY: the page shows and sends back the requests of invitations, it does not check them.
  return {
    ...IDENTITY,
    ...HEAD,
    role: self,
    roles: linked("").link.roles,
    existingProfiles: [{ id: "profile-1", displayName: "Friend" }],
    currentPeerKey: "current",
    members: [
      {
        accountId: "acct-a",
        role: "viewer",
        grantId: "grant-a",
        hasKit: false,
        devices: [
          { peerKey: "first", label: "First browser", enrolledAtMs: 10_000 },
          {
            peerKey: "current",
            label: "Current browser",
            approvedByPeerKey: "first",
            enrolledAtMs: 20_000,
          },
          { peerKey: "other", label: "Other browser", enrolledAtMs: 30_000 },
        ],
      },
      {
        accountId: "other-account",
        role: "operator",
        grantId: "grant-b",
        devices: [],
        hasKit: true,
      },
    ],
    nodes: [],
    invites: [
      {
        inviteId: "inv-a",
        label: "invited@example.test",
        role: "viewer",
        kind: "member",
        expiresAtMs,
        pending: {
          code: "ABCD-2345",
          request: {
            ...request,
            target: { role: "member", accountId: "acct-b", label: "Firefox" },
          },
        },
      },
      {
        inviteId: "inv-b",
        kind: "node",
        label: "Builder",
        expiresAtMs,
        pending: {
          code: "PQRS-2345",
          request: {
            ...request,
            target: {
              role: "node",
              description: {
                display_name: "Builder",
                platform: "linux",
                commands: ["system.run"],
                caps: ["browser"],
              },
            },
          },
        },
      },
    ],
  } as unknown as Membership;
}

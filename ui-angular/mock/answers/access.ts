import type { Membership } from "../../generated/repo/ui/src/lib/openclaw-id/membership.d.ts";
import type { OpenClawIdStatusResult } from "../../generated/repo/ui/src/lib/openclaw-id/types.d.ts";
import type { Role } from "../../generated/repo/ui/src/pages/access/types.d.ts";
import {
  type Answers,
  DAY,
  digest,
  type Emit,
  HOUR,
  isRecord,
  MINUTE,
  type Params,
  Refusal,
  SECOND,
  text,
  wait,
  type World,
} from "./kit.ts";

type Invite = Membership["invites"][number];
type Member = Membership["members"][number];
type JoinRequest = NonNullable<Invite["pending"]>["request"];

const CHANGED = "openclawId.people.changed";
/** So long until somebody answers an invitation that was made here. */
const JOINS_AFTER = 4 * SECOND;

const CLAW = {
  clawId: "c1a0".repeat(8),
  hostname: "studio-e61zr.example.test",
  generation: "gen-1",
  bindingDigest: digest("binding"),
};
const peer = (name: string): JoinRequest["peerKey"] => `iroh:${digest(name)}`;

const role = (name: string, more: Partial<Extract<Role, { defined: true }>> = {}): Role => ({
  name,
  defined: true,
  sessions: "write",
  requiresSandbox: false,
  admin: false,
  ...more,
});

const ROLES: Role[] = [
  role("administrator", { admin: true }),
  role("operator"),
  role("viewer", { sessions: "view" }),
  role("guest", {
    sessions: "invited",
    maxInvitedAccess: "send",
    invitedPermission: "guarded",
    requiresSandbox: true,
    sandbox: { ready: true },
    codeMode: { ready: true },
  }),
];

const changedMeanwhile = () =>
  new Refusal("Membership changed", "INVALID_REQUEST", { code: "membership_changed" });

/** Remote access with OpenClaw ID, as its owner sees it on the computer of the Gateway. */
export function accessAnswers({ now }: World): Answers {
  let revision = 7;
  let created = 0;
  let linked = [{ email: "riley@example.com", owner: true }];
  const device = (name: string, label: string, enrolledAtMs: number) => ({
    peerKey: peer(name),
    label,
    enrolledAtMs,
    approval: "owner" as const,
    removable: true,
    lastSeenAt: null,
    connections: 0,
    runs: [],
  });
  const member = (
    accountId: string,
    displayName: string,
    memberRole: string,
    approvedAt: number,
    devices: Member["devices"],
  ): Member => ({
    accountId,
    displayName,
    role: memberRole,
    email: `${displayName.toLowerCase()}@example.com`,
    grantId: `grant-${accountId}`,
    hasKit: false,
    approvedAt,
    devices,
  });
  const join = (inviteId: string, target: JoinRequest["target"]): JoinRequest => ({
    clawId: CLAW.clawId,
    generation: CLAW.generation,
    bindingDigest: CLAW.bindingDigest,
    inviteId,
    peerKey: peer(inviteId),
    // SAFETY: the page only sends the keys back; a mock has none that could sign.
    keys: { ed25519: digest(`${inviteId}-a`), mlDsa87: digest(`${inviteId}-b`) } as JoinRequest["keys"],
    target,
  });
  let members: Member[] = [
    {
      ...member("acct-mira", "Mira", "operator", now - 60 * DAY, [
        {
          ...device("mira-mac", "Chrome on macOS", now - 60 * DAY),
          connections: 1,
          lastSeenAt: now - 2 * MINUTE,
          runs: [{ runId: "mock-run-mira", sessionKey: "agent:main:main" }],
        },
        {
          ...device("mira-phone", "Safari on iPhone", now - 20 * DAY),
          approvedByPeerKey: peer("mira-mac"),
          lastSeenAt: now - 9 * HOUR,
        },
      ]),
      hasKit: true,
    },
    member("acct-sam", "Sam", "viewer", now - 12 * DAY, [
      { ...device("sam-linux", "Firefox on Linux", now - 12 * DAY), lastSeenAt: now - 3 * DAY },
    ]),
    member("acct-lee", "Lee", "guest", now - 4 * DAY, []),
  ];
  let nodes: Membership["nodes"] = [
    {
      peerKey: peer("node-studio"),
      nodeId: "node-studio",
      description: {
        display_name: "Mac Studio",
        platform: "darwin",
        commands: ["system.run", "screen.snapshot"],
        caps: ["browser", "computer", "file"],
      },
    },
  ];
  let invites: Invite[] = [
    {
      inviteId: "inv-nora",
      kind: "member",
      label: "nora@example.com",
      role: "viewer",
      expiresAtMs: now + 20 * HOUR,
    },
    {
      inviteId: "inv-kai",
      kind: "member",
      label: "kai@example.com",
      role: "operator",
      expiresAtMs: now + 3 * DAY,
    },
    {
      inviteId: "inv-builder",
      kind: "node",
      label: "Build box",
      expiresAtMs: now + 40 * MINUTE,
    },
  ];

  const status = {
    protocol: { active: "v2", offered: "v2" },
    pendingSetup: null,
    upgrade: null,
    status: {
      state: "on",
      hostname: CLAW.hostname,
      tunnel: { state: "ready", relayOnline: true },
    },
    link: { version: 2, linked: true, clawId: CLAW.clawId, hostname: CLAW.hostname },
    channel: "local_operator",
    remoteAccessSetup: "local",
    accountSignIn: null,
    owner: true,
    ownerDeviceCount: 1,
    connection: { kind: "local", accountEmail: "riley@example.com", accountName: "Riley" },
    services: {
      issuerUrl: "https://id.example.test",
      discoveryUrl: "https://discovery.example.test",
      loaderDomain: "example.test",
      clientId: "mock-client",
    },
  } satisfies OpenClawIdStatusResult;

  const digestNow = () => digest(`membership-${revision}`);
  const inventory = (): Membership => ({
    revision,
    digest: digestNow(),
    ...CLAW,
    rootPin: digest("root-pin"),
    role: "owner",
    accountId: "acct-riley",
    ownerDevices: [
      {
        ...device("riley-mac", "This computer", now - 90 * DAY),
        removable: false,
        connections: 1,
        lastSeenAt: now,
      },
    ],
    roles: ROLES,
    existingProfiles: [
      { id: "presence-colin", displayName: "Colin" },
      { id: "presence-patricia", displayName: "Patrick" },
    ],
    recoveryUses: [],
    members,
    nodes,
    invites,
  });

  const inviteOf = (params: Params): Invite => {
    const inviteId = text(params, "inviteId");
    const invite = invites.find((entry) => entry.inviteId === inviteId);
    if (!invite) {
      throw new Refusal("Unknown invitation", "INVALID_REQUEST", { code: "invite_unknown" });
    }
    return invite;
  };
  const memberOf = (params: Params): Member => {
    const accountId = text(params, "accountId");
    const found = members.find((entry) => entry.accountId === accountId);
    if (!found) throw changedMeanwhile();
    return found;
  };

  function approve(invite: Invite, code: string): void {
    const { pending } = invite;
    if (!pending) {
      throw new Refusal("Not waiting", "INVALID_REQUEST", { code: "invite_not_pending" });
    }
    if (pending.code !== code) {
      throw new Refusal("Other code", "INVALID_REQUEST", { code: "target_mismatch" });
    }
    const { target } = pending.request;
    if (target.role === "node") {
      nodes = [
        ...nodes,
        {
          peerKey: pending.request.peerKey,
          nodeId: invite.inviteId,
          description: target.description,
        },
      ];
    } else {
      const name = invite.label.split("@")[0] ?? invite.label;
      members = [
        ...members,
        {
          ...member(target.accountId, name, invite.role ?? "viewer", Date.now(), [
            { ...device(invite.inviteId, target.label, Date.now()) },
          ]),
          email: invite.label.includes("@") ? invite.label : null,
        },
      ];
    }
    invites = invites.filter((entry) => entry !== invite);
  }

  /** Somebody opens a new invitation. The app then asks on every page, so none waits from the start. */
  async function askToJoin(inviteId: string, emit: Emit): Promise<void> {
    await wait(JOINS_AFTER);
    invites = invites.map((invite): Invite => {
      if (invite.inviteId !== inviteId) return invite;
      const target: JoinRequest["target"] =
        invite.kind === "node"
          ? {
              role: "node",
              description: {
                display_name: invite.label,
                platform: "linux",
                commands: ["system.run", "fs.read"],
                caps: ["browser", "file"],
              },
            }
          : { role: "member", accountId: `acct-${inviteId}`, label: "Firefox on Windows" };
      return {
        ...invite,
        pending: { code: "ABCD-2345", request: join(inviteId, target), requestedAtMs: Date.now() },
      };
    });
    revision++;
    emit(CHANGED, {});
  }

  function change(params: Params, emit: Emit): unknown {
    if (params.revision !== revision || params.digest !== digestNow()) throw changedMeanwhile();
    const { action } = params;
    let answer: unknown = { ok: true };
    switch (action) {
      case "inviteMember":
      case "inviteNode": {
        const isNode = action === "inviteNode";
        const inviteId = `inv-new-${++created}`;
        const audience = isRecord(params.audience) ? params.audience.value : undefined;
        invites = [
          ...invites,
          {
            inviteId,
            kind: isNode ? "node" : "member",
            label: isNode ? text(params, "label") : String(audience ?? ""),
            ...(isNode ? {} : { role: text(params, "role") }),
            expiresAtMs:
              typeof params.expiresAtMs === "number" ? params.expiresAtMs : Date.now() + DAY,
          },
        ];
        void askToJoin(inviteId, emit);
        const secret = digest(inviteId).slice(0, 32);
        answer = isNode
          ? {
              inviteId,
              url: `openclaw-node://${CLAW.hostname}/join#${secret}`,
              version: "2026.6.11",
              discoveryUrl: "https://discovery.example.test",
            }
          : { inviteId, url: `https://${CLAW.hostname}/join/${inviteId}#${secret}` };
        break;
      }
      case "approve":
        approve(inviteOf(params), text(params, "code"));
        break;
      case "deny":
      case "revokeInvite": {
        const invite = inviteOf(params);
        invites = invites.filter((entry) => entry !== invite);
        break;
      }
      case "removeMember": {
        const removed = memberOf(params);
        members = members.filter((entry) => entry !== removed);
        break;
      }
      case "clearMemberKit": {
        const changed = memberOf(params);
        members = members.map((entry) => (entry === changed ? { ...entry, hasKit: false } : entry));
        break;
      }
      case "setRole": {
        const changed = memberOf(params);
        const next = text(params, "role");
        members = members.map((entry) => (entry === changed ? { ...entry, role: next } : entry));
        break;
      }
      case "removeDevice": {
        const gone = params.peerKey;
        members = members.map((entry) => ({
          ...entry,
          devices: entry.devices.filter(
            ({ peerKey, approvedByPeerKey }) => peerKey !== gone && approvedByPeerKey !== gone,
          ),
        }));
        break;
      }
      case "removeNode":
        nodes = nodes.filter(({ peerKey }) => peerKey !== params.peerKey);
        break;
      case "setRecoveryKey":
        break;
      default:
        throw new Refusal(`The mock gateway does not know the change ${String(action)}.`);
    }
    revision++;
    emit(CHANGED, {});
    return answer;
  }

  return {
    "openclawId.status": () => status,
    "openclawId.membership": (params, emit) =>
      params.action === "list" ? inventory() : change(params, emit),
    "openclawId.account": (params) => {
      if (params.action === "link_status") return { linked };
      if (params.action === "unlink") {
        linked = [];
        return { ok: true };
      }
      throw new Refusal("The mock gateway cannot sign in to OpenClaw ID.", "UNAVAILABLE");
    },
    "openclawId.formerPeople": () => null,
  };
}

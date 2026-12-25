import type {
  Membership,
  MembershipDevice,
  MembershipInvite,
} from "@ui/lib/openclaw-id/membership.ts";
import { memberDeviceRemovalKeys } from "@ui/pages/access/people-format.ts";
import type { Link, Member, MemberDevice, NodeInvite } from "@ui/pages/access/types.ts";

/** The person and device of a request, unless it asks for something else. */
export function memberTarget(pending: NonNullable<MembershipInvite["pending"]>) {
  const { target } = pending.request;
  return target.role === "member" ? target : undefined;
}

/** A device that would take this browser with it cannot be removed. */
export function devicesOf(
  rows: readonly MembershipDevice[],
  currentPeerKey?: string,
): MemberDevice[] {
  const devices: MemberDevice[] = rows.map((device) => ({
    ...device,
    current: device.peerKey === currentPeerKey,
    deviceFp: null,
    approvedBy: null,
    lastSeen: null,
    lastSeenAt: device.lastSeenAt ?? null,
    connections: device.connections ?? 0,
    runs: device.runs ?? [],
  }));
  if (currentPeerKey) {
    for (const device of devices) {
      if (memberDeviceRemovalKeys(devices, device).has(currentPeerKey)) {
        device.removable = false;
      }
    }
  }
  return devices;
}

/** A member sees only themselves. */
export function membersOf(inventory: Membership): Member[] {
  const self = inventory.role === "member";
  return inventory.members
    .filter((row) => !self || row.accountId === inventory.accountId)
    .map((row) => {
      const devices = devicesOf(row.devices, self ? inventory.currentPeerKey : undefined);
      return {
        accountId: row.accountId,
        role: row.role,
        roleDefined: self
          ? undefined
          : inventory.roles?.some((role) => role.name === row.role && role.defined),
        email: row.email,
        displayName: row.displayName,
        recoveryKit: row.hasKit,
        approvedAt: row.approvedAt,
        devices,
        peerKeys: devices.map((device) => device.peerKey),
      };
    });
}

function nodeInvite(invite: MembershipInvite): NodeInvite | undefined {
  const { pending } = invite;
  const target = pending?.request.target;
  if (invite.kind !== "node" || (target && target.role !== "node")) return undefined;
  const expiresAt = invite.expiresAtMs / 1000;
  return {
    inviteId: invite.inviteId,
    label: invite.label,
    status: pending ? "pending" : "open",
    expiresAt,
    parentPeerKey: invite.parentPeerKey,
    pending:
      pending && target
        ? {
            description: target.description,
            verificationCode: pending.code,
            peerKey: pending.request.peerKey,
            requestedAt: (pending.requestedAtMs ?? 0) / 1000,
            decideBy: expiresAt,
          }
        : undefined,
  };
}

export function nodesOf(inventory: Membership, invites: readonly MembershipInvite[]): Link {
  return {
    linked: true,
    nodes: inventory.nodes.map((node) => ({
      ...node,
      label: node.description.display_name || node.nodeId,
    })),
    nodeInvites: invites.map(nodeInvite).filter((invite) => invite !== undefined),
  };
}

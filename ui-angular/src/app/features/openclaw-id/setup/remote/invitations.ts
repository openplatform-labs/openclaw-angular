import type { FormerPeople } from "@ui/lib/openclaw-id/remote-setup.ts";
import { joinRequestSearch, type MembershipInvite } from "@ui/lib/openclaw-id/membership.ts";

export type Person = FormerPeople["members"][number] | FormerPeople["nodes"][number];

/**
 * How a request that waits in Access belongs to a row: its invitation was created here, account or
 * name say so, or nothing does. The last kind gets a row of its own.
 */
type ReviewMatch = "issued" | "inferred" | { readonly label: string; readonly code: string };

export type Invitation = { readonly inviteId: string; readonly expiresAtMs: number } & (
  | { readonly value: string; readonly review?: never }
  | { readonly review: string; readonly match: ReviewMatch; readonly value?: never }
);

export type Invitations = ReadonlyMap<string, Invitation>;

export function personKey(person: Person, index: number): string {
  return "accountId" in person ? `member:${person.accountId}` : `node:${index}:${person.name}`;
}

export function isBack({ state }: Person): boolean {
  return state === "joined" || state === "paired";
}

/** The invitations of the Gateway, sorted to the people and nodes that they are for. */
export function reconcileInvitations(
  rows: readonly Person[],
  invites: readonly MembershipInvite[],
  issued: Invitations,
): Map<string, Invitation> {
  const live = new Map(invites.map((invite) => [invite.inviteId, invite]));
  const next = new Map<string, Invitation>();
  const unmatched = new Map<string, Person>();
  const review = (key: string, invite: MembershipInvite, match: ReviewMatch) => {
    next.set(key, {
      inviteId: invite.inviteId,
      expiresAtMs: invite.expiresAtMs,
      review: joinRequestSearch(invite),
      match,
    });
  };
  for (const [index, person] of rows.entries()) {
    if (isBack(person)) {
      continue;
    }
    const key = personKey(person, index);
    const local = issued.get(key);
    const invite =
      local && (local.review === undefined || local.match === "issued")
        ? live.get(local.inviteId)
        : undefined;
    if (invite?.pending) {
      review(key, invite, "issued");
    } else if (invite && local?.value) {
      next.set(key, local);
    } else {
      unmatched.set(key, person);
    }
    if (invite) {
      live.delete(invite.inviteId);
    }
  }
  const nodeRows = Map.groupBy(unmatched, ([, person]) =>
    "name" in person ? person.name : undefined,
  );
  const requests = Map.groupBy(live.values(), (invite) =>
    invite.pending?.request.target.role === "node" ? invite.label : undefined,
  );
  for (const invite of live.values()) {
    const target = invite.pending?.request.target;
    if (!invite.pending || !target) {
      continue;
    }
    if (target.role === "member") {
      const key = `member:${target.accountId}`;
      if (unmatched.delete(key)) {
        review(key, invite, "inferred");
      }
    } else if (target.role === "node") {
      const candidates = nodeRows.get(invite.label) ?? [];
      const [only] = candidates;
      if (only && candidates.length === 1 && requests.get(invite.label)?.length === 1) {
        review(only[0], invite, "inferred");
      } else if (only) {
        review(`request:${invite.inviteId}`, invite, {
          label: invite.label,
          code: invite.pending.code,
        });
      }
    }
  }
  return next;
}

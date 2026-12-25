import {
  presenceUserLabel,
  presenceViewerLabel,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";

/** Somebody the Gateway knows only by an id. */
export function isUnresolvedPerson(person: Pick<PresenceViewer, "id" | "name">): boolean {
  return !presenceUserLabel(person).isSharedOwner && !person.name?.trim();
}

export function compactPersonLabel(person: PresenceViewer): string {
  return isUnresolvedPerson(person) && !person.id.includes("@") && person.id.length > 8
    ? `${person.id.slice(0, 8)}…`
    : presenceViewerLabel(person);
}

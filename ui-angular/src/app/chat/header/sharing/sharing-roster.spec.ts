import { describe, expect, it, vi } from "vitest";
import type { SessionMembersListEvidenceResult } from "@ui/api/types.ts";
import { projectChatSessionSharingRoster, searchRoster } from "./sharing-roster";
import {
  human,
  sharingOwner,
  sharingProps,
  sharingSession,
  sharingState,
} from "./testing/sharing-fixture";

type Permission = NonNullable<SessionMembersListEvidenceResult["permissions"]>[number];

const roster = (
  permissions: Permission[],
  patch: Parameters<typeof sharingProps>[0] = {},
) =>
  projectChatSessionSharingRoster(
    sharingProps({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState({
        owner: sharingOwner,
        identities: [
          human("owner", "Owner"),
          human("zoe", "Zoe"),
          human("adam", "Adam"),
          { type: "agent", id: "research" },
        ],
        permissions,
      }),
      ...patch,
    }),
  );
const permission = (identityId: string, patch: Partial<Permission> = {}): Permission => ({
  identityId,
  level: "read",
  options: ["read", "send"],
  ...patch,
});
const names = (rows: ReturnType<typeof roster>) => rows.map(({ identity }) => identity.id);

describe("the people of a session", () => {
  it("has the owner first and the others by name", () => {
    const rows = roster([
      permission("zoe"),
      permission("owner"),
      permission("research"),
      permission("unknown"),
      permission("adam", { invitation: "available" }),
    ]);
    expect(names(rows)).toEqual(["owner", "research", "zoe"]);
    expect(rows[0]).toMatchObject({ owner: true, fixed: true, options: [] });
    expect(rows[2]).toMatchObject({ owner: false, fixed: false, controlLabel: "Can read" });
  });

  it("shows only invited people while everyone has the same access", () => {
    const permissions = [permission("zoe", { invitation: "member" }), permission("adam")];
    const onMemberAccessChange = vi.fn();
    for (const visibility of ["shared", "draft"] as const) {
      const session = sharingSession({ visibility });
      expect(names(roster(permissions, { session, onMemberAccessChange }))).toEqual([
        "owner",
        "zoe",
      ]);
      expect(roster(permissions, { session, onMemberAccessChange })[1]?.fixed).toBe(false);
      expect(roster(permissions, { session })[1]?.fixed).toBe(true);
    }
  });

  it("has the reason that belongs to the change", () => {
    const reasons = {
      memberAddDisabledReason: "add",
      memberRemoveDisabledReason: "remove",
      memberAccessDisabledReason: "access",
    };
    const reason = (patch: Partial<Permission>) =>
      roster([permission("zoe", patch)], reasons)[1]?.disabledReason;
    expect(reason({})).toBe("add");
    expect(reason({ level: "send" })).toBe("remove");
    expect(reason({ invitation: "member" })).toBe("access");
  });

  it("finds people by every word of a name, whatever its accents are made of", () => {
    const rows = [human("1", "É Muster"), human("2", "Muster")].map((identity) => ({
      identity,
      owner: false,
      fixed: true,
      options: [],
      controlLabel: "",
    }));
    expect(names(searchRoster(rows, "  muster e\u0301 "))).toEqual(["1"]);
    expect(names(searchRoster(rows, ""))).toEqual(["1", "2"]);
    expect(names(searchRoster(rows, "human"))).toEqual(["1", "2"]);
    expect(names(searchRoster(rows, "human", false))).toEqual([]);
  });
});

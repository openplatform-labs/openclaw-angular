import { t } from "@ui/lib/reactive/i18n.ts";
import type { RoleDefinition } from "@ui/pages/roles/role-catalog.ts";

export const PERMISSION_KEYS = {
  "read-only": "readOnly",
  guarded: "guarded",
  workspace: "workspace",
  full: "full",
} as const;

export function othersLabel(definition: RoleDefinition): string {
  return t("rolesOptions.others." + definition.sessions.others + ".label");
}

/** A role in one line, for the list of roles. */
export function roleFacts(definition: RoleDefinition, agentCount: number): string {
  const { others, maxInvitedAccess } = definition.sessions;
  const parts = [
    others === "invited"
      ? othersLabel(definition) +
        " · " +
        t("rolesOptions.access." + (maxInvitedAccess ?? "read") + ".label")
      : othersLabel(definition),
  ];
  if (others !== "invited" && maxInvitedAccess) {
    parts.push(
      t("rolesPage.summaryInvitationsUpTo", {
        access: t("rolesOptions.access." + maxInvitedAccess + ".label"),
      }),
    );
  }
  if (definition.sandbox === "required") {
    parts.push(t("rolesPage.summarySandboxed"));
  }
  if (Array.isArray(definition.agents)) {
    parts.push(definition.agents.join(", ") || t("rolesPage.summaryNoAgents"));
  } else if (agentCount > 1) {
    parts.push(t("rolesPage.allAgents"));
  }
  return parts.join(" · ");
}

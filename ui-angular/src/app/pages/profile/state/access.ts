import type { ScopeUpgradeState } from "@ui/app/device-scope-upgrade-availability.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerSidebarAttentionEnglish);

export type VisibleScopeUpgrade = Exclude<ScopeUpgradeState, { phase: "hidden" }>;

const ACCESS_LEVELS = [
  ["operator.admin", "admin"],
  ["operator.write", "write"],
  ["operator.sessions.write", "sessionWrite"],
  ["operator.read", "read"],
  ["operator.sessions.read", "sessionRead"],
] as const;

/** What this connection may do, as a `profilePage.access` key. Null scopes were never reported. */
export function accessSummary(scopes: readonly string[] | null) {
  if (scopes === null) {
    return "unknown";
  }
  if (scopes.length === 0) {
    return "none";
  }
  return ACCESS_LEVELS.find(([scope]) => scopes.includes(scope))?.[1] ?? "limited";
}

export function scopeUpgradeText(state: VisibleScopeUpgrade): string {
  switch (state.phase) {
    case "guidance":
      return t(
        state.reason === "role"
          ? "connection.scopeUpgrade.roleGuidance"
          : "connection.scopeUpgrade.guidance",
      );
    case "available":
      return t("profilePage.access.adminRequestHint");
    case "requesting":
      return t("connection.scopeUpgrade.requesting");
    case "pending":
      return t("connection.scopeUpgrade.pending", {
        command: `openclaw devices approve ${state.requestId}`,
      });
    case "rejected":
      return t(
        state.expired ? "connection.scopeUpgrade.expired" : "connection.scopeUpgrade.rejected",
      );
    case "error":
      return t("connection.scopeUpgrade.error", { error: state.message });
  }
  return state satisfies never;
}

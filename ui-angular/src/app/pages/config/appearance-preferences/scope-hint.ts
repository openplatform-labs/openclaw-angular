import type { ServerUiPrefProvenance } from "@ui/app/server-prefs.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerSettingsEnglish);

/** Where a preference is stored, in words. */
export function serverUiPrefProvenanceHint(provenance: ServerUiPrefProvenance): string {
  switch (provenance) {
    case "profile":
      return t("configView.profileSyncedHint");
    case "device-local":
      return t("quickSettings.personal.browserOnly");
    case "pending":
      return t("configView.syncPendingHint");
    default:
      return t("configView.syncedHint");
  }
}

/** One sentence for a group of preferences: the one that needs the most attention. */
export function serverUiPrefsScopeHint(provenances: readonly ServerUiPrefProvenance[]): string {
  const first = (["pending", "device-local", "profile"] as const).find((provenance) =>
    provenances.includes(provenance),
  );
  return serverUiPrefProvenanceHint(first ?? "synced");
}

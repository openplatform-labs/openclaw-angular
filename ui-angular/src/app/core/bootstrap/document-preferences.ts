import type { ApplicationContext } from "@ui/app/context.ts";
import {
  rememberProfileAppearanceIdentity,
  seedProfileAppearancePrefs,
} from "@ui/app/server-prefs-profile.ts";
import { applyServerUiPrefs } from "@ui/app/server-prefs-reconcile.ts";
import { extractProfileUiPrefs, PROFILE_UI_PREFERENCE_KEYS } from "@ui/app/server-prefs-state.ts";
import type { UiSettings } from "@ui/app/settings.ts";
import { seedUserPreferences } from "@ui/app/user-prefs-cache.ts";
import { i18n, isSupportedLocale } from "@ui/i18n/index.ts";

/**
 * Applies the preferences that the page serving this document put into it, so that the first frame
 * already has the viewer's theme and language. Call it before the theme store reads `settings`.
 */
export function applyDocumentPreferences(options: {
  gateway: ApplicationContext["gateway"];
  config: Pick<ApplicationContext["config"], "preferences">;
  settings: UiSettings;
  isDocumentGateway: () => boolean;
}): () => void {
  const { gateway, settings, isDocumentGateway } = options;
  const served = isDocumentGateway() ? options.config.preferences : undefined;
  if (!served) {
    return () => undefined;
  }
  const scope = gateway.connection.gatewayUrl;
  const { profileId, entries } = served;
  rememberProfileAppearanceIdentity(scope, profileId ?? null);
  if (profileId && entries) {
    seedProfileAppearancePrefs(scope, profileId, extractProfileUiPrefs(entries));
  }
  applyServerUiPrefs(served.config ?? {}, {
    scope,
    profileId,
    navigationConfirmed: entries !== undefined,
    onApplied: (patch) => Object.assign(settings, patch),
  });
  if (isSupportedLocale(settings.locale)) {
    void i18n.setLocale(settings.locale);
  }
  let firstConnection = true;
  return gateway.subscribe((snapshot) => {
    if (snapshot.phase !== "connected" || !snapshot.client || !firstConnection) {
      return;
    }
    firstConnection = false;
    if (isDocumentGateway() && profileId && profileId === snapshot.selfUser?.id && entries) {
      seedUserPreferences(snapshot.client, profileId, PROFILE_UI_PREFERENCE_KEYS, entries);
    }
  });
}

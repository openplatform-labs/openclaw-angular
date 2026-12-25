import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { profileIdentity } from "@ui/lib/model-account-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { modelProviderErrorMessage } from "@ui/pages/model-providers/config-mutation.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";

registerEnglishCatalog(registerSettingsEnglish);

export { profileIdentity };

export function showProfileActionError(error: unknown): void {
  showToast({
    message: modelProviderErrorMessage(error),
    severity: "error",
    durationMs: 12_000,
  });
}

export function showProfileActionWarning(warning: string): void {
  showToast({
    message: formatUiExternalText(warning),
    severity: "warning",
    durationMs: 12_000,
  });
}

export function showProfileLogoutSuccess(warning?: string): void {
  if (!warning) {
    return;
  }
  showToast({ message: warning, severity: "warning" });
}

export function configOrderBusyKey(provider: string): string {
  return "config-order:" + provider;
}

export function apiKeySource(card: ModelProviderCard): string | undefined {
  if (card.apiKey?.source === "config") {
    return t("modelProviders.credentials.configKey");
  }
  if (card.apiKey?.source !== "env") {
    return undefined;
  }
  return card.apiKey.envVar
    ? t("modelProviders.credentials.envKeyNamed", { name: card.apiKey.envVar })
    : t("modelProviders.credentials.envKey");
}

export function hasProviderAccounts(cards: readonly ModelProviderCard[]): boolean {
  return cards.some((card) => card.profiles.length > 0 || Boolean(apiKeySource(card)));
}

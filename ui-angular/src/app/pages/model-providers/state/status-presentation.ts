import type {
  ProviderUsageSnapshot,
  UsageWindow,
} from "@openclaw-src/infra/provider-usage.types.ts";
import type { ModelAuthStatusProfile, ModelsProbeResult } from "@ui/api/types.ts";
import { registerProviderUsageEnglish } from "@ui/i18n/locales/en-provider-usage.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { hasRoutineOAuthExpiry, isOAuthRefreshPending } from "@ui/lib/model-auth.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ModelProviderAuthKind, ModelProviderCard } from "@ui/pages/model-providers/data.ts";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerProviderUsageEnglish);

export type StatusText = {
  kind: "ok" | "warn" | "danger" | "muted";
  label: string;
  /** More to show on demand, such as when the sign-in ends. */
  detail?: string;
};

export type ProviderUsageDetails = Pick<
  ProviderUsageSnapshot,
  "windows" | "billing" | "costHistory" | "summary" | "error"
>;

export function needsOAuthSignIn(profile: ModelAuthStatusProfile): boolean {
  return (
    profile.type === "oauth" &&
    (profile.reasonCode === "refresh_failed" ||
      profile.reasonCode === "missing_credential" ||
      (!profile.externallyManaged &&
        !isOAuthRefreshPending(profile) &&
        (profile.status === "expired" || profile.status === "expiring")))
  );
}

/** Null when there is nothing to report. `quiet` reports only what needs attention. */
export function profileStatus(
  profile: ModelAuthStatusProfile,
  providerAuthRejected: boolean,
  quiet = false,
): StatusText | null {
  const problem = profileAuthProblem(profile);
  if (problem) {
    return { kind: "danger", label: t(problem) };
  }
  if (isOAuthRefreshPending(profile)) {
    return { kind: "muted", label: t("modelProviders.status.refreshing") };
  }
  const { status } = profile;
  if (profile.externallyManaged && (status === "expired" || status === "expiring")) {
    return quiet ? null : { kind: "muted", label: t("modelProviders.status.managedExternally") };
  }
  switch (status) {
    case "ok":
      if (quiet) {
        return null;
      }
      return providerAuthRejected
        ? { kind: "muted", label: t("modelProviders.status.configured") }
        : { kind: "ok", label: t("modelProviders.status.ok") };
    case "static":
      return quiet ? null : { kind: "ok", label: t("modelProviders.status.configured") };
    case "expiring":
      return quiet && profile.expiry
        ? null
        : { kind: "warn", label: t("modelProviders.status.expiring") };
    case "expired":
      return { kind: "danger", label: t("modelProviders.status.expired") };
    default:
      return { kind: "muted", label: t("modelProviders.status.missing") };
  }
}

function profileAuthProblem(profile: ModelAuthStatusProfile): string | null {
  if (profile.type === "api_key" && profile.reconnectRequired) {
    return "modelProviders.probe.status.auth";
  }
  if (!needsOAuthSignIn(profile) || profile.status === "expiring") {
    return null;
  }
  if (profile.reasonCode === "missing_credential") {
    return "modelProviders.status.missing";
  }
  return profile.status === "expired" &&
    profile.refreshExpiresAt !== undefined &&
    profile.refreshExpiresAt <= Date.now()
    ? "modelProviders.status.signInExpired"
    : "modelProviders.status.accessUnconfirmed";
}

export function isProviderUsable(card: ModelProviderCard): boolean {
  return (
    card.configApiKeys.length > 0 ||
    Boolean(card.apiKey) ||
    card.profiles.length > 0 ||
    card.availableModelCount > 0 ||
    card.catalogStatus === "ready" ||
    card.usage !== undefined
  );
}

export function providerSignInRejected(card: ModelProviderCard): boolean {
  return (
    card.auth?.kind === "missing" &&
    card.profiles.some(
      (profile) =>
        profile.type === "api_key" &&
        profile.status === "missing" &&
        profile.reasonCode !== "setup_inactive",
    )
  );
}

export function needsAuthAttention({ auth, profiles }: ModelProviderCard): boolean {
  if (auth?.kind !== "expired" && auth?.kind !== "expiring") {
    return auth?.kind === "missing";
  }
  return !hasRoutineOAuthExpiry(auth.kind, profiles);
}

/** The provider's own status already says what its only account would. */
export function providerStatusCoversAccount(card: ModelProviderCard): boolean {
  return (
    card.profiles.length === 1 &&
    !card.apiKey &&
    card.configApiKeys.length === 0 &&
    (card.catalogStatus === "auth-rejected" || needsAuthAttention(card))
  );
}

export function hasVerifiedProvider(card: ModelProviderCard): boolean {
  return card.catalogStatus === "ready" && !needsAuthAttention(card);
}

/** Limits are then shown for each account and not for the provider. */
export function hasSeparateAccountLimits(card: ModelProviderCard): boolean {
  return (
    card.id === "openai" &&
    card.profiles.some((profile) => profile.type !== "api_key") &&
    (card.profiles.length > 1 || Boolean(card.apiKey) || card.configApiKeys.length > 0)
  );
}

export function probeStatus(result: ModelsProbeResult): StatusText | null {
  if (result.status === "skipped") {
    return null;
  }
  const partial =
    result.status === "ok" &&
    result.results.some((target) => target.status !== "ok" && target.status !== "skipped");
  return {
    kind: partial ? "warn" : result.status === "ok" ? "ok" : "danger",
    label: t(`modelProviders.probe.status.${partial ? "partial" : result.status}`),
  };
}

export function providerStatus(
  card: ModelProviderCard,
  probe?: ModelsProbeResult,
): StatusText | null {
  if (providerSignInRejected(card)) {
    return { kind: "danger", label: t("modelProviders.probe.status.auth") };
  }
  if (card.catalogStatus === "auth-rejected") {
    return { kind: "danger", label: t("modelProviders.status.denied") };
  }
  if (needsAuthAttention(card)) {
    return authStatus(card.auth);
  }
  if (card.catalogStatus === "unavailable") {
    return { kind: "warn", label: t("modelProviders.status.modelsUnavailable") };
  }
  const checked = probe && probe.status !== "no_model" ? probeStatus(probe) : null;
  if (checked && checked.kind !== "ok") {
    return checked;
  }
  if (!isProviderUsable(card)) {
    return authStatus(card.auth);
  }
  const attention = hasSeparateAccountLimits(card) ? null : providerUsageAttention(card.usage);
  if (attention || !hasVerifiedProvider(card)) {
    return attention;
  }
  return card.availableModelCount > 0
    ? { kind: "ok", label: t("modelProviders.status.ready") }
    : { kind: "muted", label: t("modelProviders.status.ok") };
}

const AUTH_STATUS: Record<ModelProviderAuthKind, StatusText> = {
  ok: { kind: "ok", label: "modelProviders.status.ok" },
  expiring: { kind: "warn", label: "modelProviders.status.expiring" },
  expired: { kind: "danger", label: "modelProviders.status.expired" },
  missing: { kind: "danger", label: "modelProviders.status.missing" },
  "api-key": { kind: "muted", label: "modelProviders.status.apiKey" },
};

function authStatus(auth: ModelProviderCard["auth"]): StatusText | null {
  if (!auth) {
    return null;
  }
  const { kind, label } = AUTH_STATUS[auth.kind];
  return {
    kind,
    label: t(label),
    ...(auth.expiryLabel
      ? { detail: t("modelProviders.expiresIn", { time: auth.expiryLabel }) }
      : {}),
  };
}

export function remainingPercent(window: UsageWindow): number {
  return Math.round(100 - Math.max(0, Math.min(100, window.usedPercent)));
}

export function remainingTone(window: UsageWindow): "warning" | "error" | null {
  const remaining = remainingPercent(window);
  return remaining <= 10 ? "error" : remaining <= 25 ? "warning" : null;
}

export function providerUsageAttention(usage: ProviderUsageDetails | undefined): StatusText | null {
  const [tightest] = (usage?.windows ?? [])
    .filter((window) => remainingTone(window) !== null)
    .toSorted((left, right) => remainingPercent(left) - remainingPercent(right));
  if (tightest) {
    const left = t("usage.providerUsage.remaining", {
      percent: String(remainingPercent(tightest)),
    });
    return {
      kind: remainingTone(tightest) === "error" ? "danger" : "warn",
      label: `${tightest.label} ${left}`,
    };
  }
  return usage?.error ? { kind: "warn", label: t("usage.providerUsage.checkFailed") } : null;
}

export function hasProviderUsageDetails(usage: ProviderUsageDetails): boolean {
  return Boolean(
    usage.windows.length > 0 ||
    usage.billing?.length ||
    usage.costHistory?.daily.length ||
    usage.error ||
    usage.summary,
  );
}

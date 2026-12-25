import type { ModelCatalogResult } from "@ui/api/types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { isMonitoredAuthProvider, providerUsageForAccount } from "@ui/lib/model-auth.ts";
import type {
  ProviderQuotaGroup,
  ProviderQuotaSelection,
  ProviderUsageDisplayProps,
} from "@ui/lib/provider-quota-summary.ts";
import { resetText } from "@ui/lib/provider-usage-format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerChatComposerEnglish);

type Provider = NonNullable<
  ProviderUsageDisplayProps["modelAuthStatusResult"]
>["providers"][number];

/** What is known about the provider of the model, under its own name and the one of its usage. */
export function sessionProviders(
  modelProvider: string | undefined,
  usage: ProviderUsageDisplayProps | undefined,
): readonly Provider[] {
  const current = modelProvider?.trim().toLowerCase();
  return current
    ? (usage?.modelAuthStatusResult?.providers ?? []).filter((provider) =>
        [provider.provider, provider.usage?.providerId].some(
          (id) => id?.trim().toLowerCase() === current,
        ),
      )
    : [];
}

/** The session is paid for by a subscription, so single costs say nothing. */
export const hasSubscription = (providers: readonly Provider[]) =>
  providers.some((provider) =>
    provider.profiles.some((profile) => profile.type === "oauth" || profile.type === "token"),
  );

/**
 * The limits of the account that the session uses. Unknown when more than one account could be
 * the one. Port of `quota` in ui/src/pages/chat/components/chat-composer-context.tsx.
 */
export function resolveQuota(
  providers: readonly Provider[],
  account: ModelCatalogResult["accountSelection"] | null | undefined,
): ProviderQuotaSelection {
  const available = providers.filter(
    (provider) => isMonitoredAuthProvider(provider) && provider.usage,
  );
  if (available.length === 0) {
    return { status: "unavailable" };
  }
  const profileId = account?.kind === "automatic" ? undefined : account?.authProfileId;
  const selected = available.filter((provider) => providerUsageForAccount(provider, profileId));
  const [provider] = selected;
  const usage = provider?.usage;
  if (
    !provider ||
    !usage ||
    selected.some((candidate) => candidate.usage?.providerId !== usage.providerId)
  ) {
    return { status: "unknown" };
  }
  const windows = usage.windows ?? [];
  const budgets = (usage.billing ?? []).flatMap((entry) =>
    entry.type === "budget" &&
    Number.isFinite(entry.used) &&
    Number.isFinite(entry.limit) &&
    entry.used >= 0 &&
    entry.limit > 0
      ? [entry]
      : [],
  );
  return windows.length === 0 && budgets.length === 0
    ? { status: "unavailable" }
    : {
        status: "known",
        group: {
          providers: [provider.provider],
          displayName: provider.displayName,
          plan: usage.plan,
          accountEmail: usage.accountEmail,
          windows,
          budgets,
        },
      };
}

export interface QuotaRow {
  readonly label: string;
  readonly usedPercent: number;
  readonly value: string;
  /** From 75 percent on, and from 90 percent on. */
  readonly level: "normal" | "warning" | "danger";
  /** Undefined for a budget, which does not start again. */
  readonly reset: { readonly text: string; readonly title: string } | undefined;
}

function windowLabel(label: string): string {
  switch (label) {
    case "5h":
      return t("chat.composer.contextUsage.limitFiveHour");
    case "Week":
      return t("chat.composer.contextUsage.limitWeekly");
    case "Day":
      return t("chat.composer.contextUsage.limitDaily");
    default: {
      const hours = /^(\d+)h$/.exec(label)?.[1];
      return hours ? t("chat.composer.contextUsage.limitHours", { hours }) : label;
    }
  }
}

function budgetAmount(amount: number, unit: string): string {
  if (/^[A-Za-z]{3}$/.test(unit)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: unit.toUpperCase(),
        maximumFractionDigits: 2,
      }).format(amount);
    } catch {
      // Three letters that are no currency are shown as they are.
    }
  }
  return `${amount.toFixed(2)} ${unit}`;
}

function quotaRow(label: string, used: number, value?: string, reset?: string): QuotaRow {
  const usedPercent = Math.max(0, Math.min(100, Math.round(used)));
  return {
    label,
    usedPercent,
    value: value ?? `${usedPercent}%`,
    level: usedPercent >= 90 ? "danger" : usedPercent >= 75 ? "warning" : "normal",
    reset: reset
      ? { text: reset, title: t("chat.composer.contextUsage.resets", { time: reset }) }
      : undefined,
  };
}

/** Port of ui/src/pages/chat/components/chat-composer-quota-metrics.tsx. */
export const resolveQuotaRows = (group: ProviderQuotaGroup): readonly QuotaRow[] => [
  ...group.windows.map((limit) =>
    quotaRow(
      windowLabel((limit.label || "").trim()),
      limit.usedPercent,
      undefined,
      resetText(limit).date ?? t("usage.common.emptyValue"),
    ),
  ),
  ...group.budgets.map(({ label, used, limit, unit }) =>
    quotaRow(
      label || t("chat.composer.contextUsage.usageCredits"),
      (used / limit) * 100,
      t("chat.composer.contextUsage.budgetValue", {
        used: budgetAmount(used, unit),
        limit: budgetAmount(limit, unit),
      }),
    ),
  ),
];

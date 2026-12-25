import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type {
  ProviderUsageSnapshot,
  UsageSummary,
} from "@openclaw-src/infra/provider-usage.types.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerProviderUsageEnglish } from "@ui/i18n/locales/en-provider-usage.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { resetText } from "@ui/lib/provider-usage-format.ts";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { remainingPercent, remainingTone } from "./status-presentation";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerProviderUsageEnglish);

const TIMEOUT_MS = 30_000;
/** Windows that keep their place while the accounts load. */
const EXPECTED_WINDOWS = ["5h", "Week"];

/** A new revision reads again. A new client or agent also drops what was read. */
export type AccountUsageScope = { client: GatewayBrowserClient; agentId: string; revision: number };

export type AccountUsageReading = {
  loading: boolean;
  snapshot?: ProviderUsageSnapshot;
  /** May be empty when the failure has no text. */
  error?: string;
};

type AccountUsageTarget = { scope: AccountUsageScope; profileIds: readonly string[] };
type AccountRead = { scope: AccountUsageScope; abort: AbortController };

const LOADING: AccountUsageReading = { loading: true };

/** Reads the limits of each account, and stops the reads with the calling injection context. */
export function createAccountUsage(
  target: () => AccountUsageTarget | null,
): (profileId: string) => AccountUsageReading {
  const reads = new Map<string, AccountRead>();
  const readings = signal<ReadonlyMap<string, AccountUsageReading>>(new Map());
  const wanted = computed(target, { equal: sameTarget });

  const publish = (profileId: string, reading: AccountUsageReading | null) =>
    readings.update((current) => {
      const next = new Map(current);
      if (reading) {
        next.set(profileId, reading);
      } else {
        next.delete(profileId);
      }
      return next;
    });
  const start = (profileId: string, scope: AccountUsageScope) => {
    const previous = reads.get(profileId);
    if (previous && sameScope(previous.scope, scope)) {
      return;
    }
    previous?.abort.abort();
    if (!previous || !sameAccount(previous.scope, scope)) {
      publish(profileId, LOADING);
    }
    const read: AccountRead = { scope, abort: new AbortController() };
    reads.set(profileId, read);
    const settle = (reading: AccountUsageReading) => {
      if (reads.get(profileId) === read) {
        publish(profileId, reading);
      }
    };
    scope.client
      .request<UsageSummary>(
        "codex.accountUsage",
        { agentId: scope.agentId, profileId },
        { signal: read.abort.signal, timeoutMs: TIMEOUT_MS },
      )
      .then(
        (summary) => settle({ loading: false, snapshot: summary.providers[0] }),
        (error: unknown) => settle({ loading: false, error: formatUiError(error) }),
      );
  };
  const stopMissing = (profileIds: ReadonlySet<string>) => {
    for (const [profileId, read] of reads) {
      if (!profileIds.has(profileId)) {
        reads.delete(profileId);
        read.abort.abort();
        publish(profileId, null);
      }
    }
  };

  effect(() => {
    const next = wanted();
    untracked(() => {
      stopMissing(new Set(next?.profileIds));
      next?.profileIds.forEach((profileId) => start(profileId, next.scope));
    });
  });
  inject(DestroyRef).onDestroy(() => {
    reads.forEach((read) => read.abort.abort());
    reads.clear();
  });
  return (profileId) => readings().get(profileId) ?? LOADING;
}

function sameAccount(left: AccountUsageScope, right: AccountUsageScope): boolean {
  return left.client === right.client && left.agentId === right.agentId;
}

function sameScope(left: AccountUsageScope, right: AccountUsageScope): boolean {
  return sameAccount(left, right) && left.revision === right.revision;
}

function sameTarget(left: AccountUsageTarget | null, right: AccountUsageTarget | null): boolean {
  if (!left || !right) {
    return left === right;
  }
  return (
    sameScope(left.scope, right.scope) &&
    left.profileIds.length === right.profileIds.length &&
    left.profileIds.every((id, index) => id === right.profileIds[index])
  );
}

export function accountCreditBalance(snapshot: ProviderUsageSnapshot | undefined) {
  const balance = snapshot?.billing?.find(
    (entry) => entry.type === "balance" && entry.unit === "credits" && !entry.label,
  );
  return balance?.type === "balance" ? balance : undefined;
}

export type UsageAccount = { id: string; name: string; reading: AccountUsageReading };

export type UsageSegment = {
  id: string;
  loading: boolean;
  /** What is left, or null when the account did not report it. */
  percent: number | null;
  tone: "warning" | "error" | null;
  detail: string;
};

export type UsageTrack = {
  label: string;
  /** False for a window that only keeps its place while accounts load. */
  reported: boolean;
  segments: readonly UsageSegment[];
};

/** Limits side by side: a track for each window, with a segment for each account. */
export function usageTracks(accounts: readonly UsageAccount[]): UsageTrack[] {
  const loading = accounts.some(({ reading }) => reading.loading);
  const reported = new Set(
    accounts.flatMap(({ reading }) =>
      (reading.snapshot?.windows ?? [])
        .filter((window) => !window.groupLabel)
        .map((window) => window.label),
    ),
  );
  return [...new Set([...EXPECTED_WINDOWS, ...reported])]
    .filter((label) => loading || reported.has(label))
    .map((label) => ({
      label,
      reported: reported.has(label),
      segments: accounts.map((account) => usageSegment(account, label)),
    }));
}

function usageSegment({ id, name, reading }: UsageAccount, label: string): UsageSegment {
  const window = reading.snapshot?.windows.find(
    (candidate) => !candidate.groupLabel && candidate.label === label,
  );
  const percent = window ? remainingPercent(window) : null;
  const reset = window && resetText(window).date;
  return {
    id,
    loading: reading.loading,
    percent,
    tone: window ? remainingTone(window) : null,
    detail: [
      name,
      label,
      percent === null
        ? (reading.error ?? reading.snapshot?.error ?? t("modelProviders.limits.notReported"))
        : t("usage.providerUsage.remaining", { percent: String(percent) }),
      reset && t("usage.providerUsage.resets", { date: reset }),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export type AccountCredit = { id: string; loading: boolean; amount: string | null; label: string };

export function accountCredits(accounts: readonly UsageAccount[]): AccountCredit[] {
  return accounts.map(({ id, name, reading }) => {
    const balance = accountCreditBalance(reading.snapshot);
    const amount = balance ? formatNumber(balance.amount, { maximumSignificantDigits: 21 }) : null;
    return {
      id,
      loading: reading.loading,
      amount,
      label: `${name}: ${amount ?? t("modelProviders.limits.notReported")}`,
    };
  });
}

/** Why the limits of an account are missing. */
export function usageFailure({ error, snapshot }: AccountUsageReading): string | null {
  const failure = error ?? snapshot?.error;
  if (failure === undefined) {
    return null;
  }
  return failure
    ? t("modelProviders.limits.readFailed", { error: failure })
    : t("usage.providerUsage.unavailable");
}

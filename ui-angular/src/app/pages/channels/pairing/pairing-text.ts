import type { ChannelsPairingAccount } from "@ui/api/types.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";

export function pairingAccountName(
  account: Pick<ChannelsPairingAccount, "accountLabel" | "accountId">,
): string {
  return account.accountLabel || account.accountId;
}

export function pairingTime(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? formatRelativeTimestamp(time) : value;
}

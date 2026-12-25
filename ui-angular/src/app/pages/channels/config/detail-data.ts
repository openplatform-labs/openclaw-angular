import { asNullableRecord, readStringField } from "@openclaw/normalization-core/record-coerce";
import type { ChannelAccountSnapshot, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { resolveChannelAccounts } from "@ui/lib/channels/index.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { channelProbe, resolveChannelDisplayState } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { channelDetailPresentations } from "../state/detail-presentation";

type ChannelStatusIssue = NonNullable<ChannelsStatusSnapshot["statusIssues"]>[number];

export function channelIssues(channelId: string, view: ChannelsProps): ChannelStatusIssue[] {
  return (
    view.channels.channelsSnapshot?.statusIssues?.filter((issue) => issue.channel === channelId) ??
    []
  );
}

export function channelAccounts(channelId: string, view: ChannelsProps): ChannelAccountSnapshot[] {
  return resolveChannelAccounts(view.channels.channelsSnapshot?.channelAccounts, channelId);
}

export function channelLastError(channelId: string, view: ChannelsProps): string | undefined {
  return readStringField(
    asNullableRecord(resolveChannelDisplayState(channelId, view).status),
    "lastError",
  );
}

export function failedProbeDetail(channelId: string, view: ChannelsProps): string | null {
  const probe = channelProbe(channelId, view);
  return probe?.ok === false
    ? formatUiExternalText([probe.status ?? "", probe.error ?? ""].filter(Boolean).join(" "))
    : null;
}

export function channelAccountTitle(channelId: string, account: ChannelAccountSnapshot): string {
  if (channelDetailPresentations.get(channelId)?.accounts?.titleSource === "botUsername") {
    const username = readStringField(
      asNullableRecord(asNullableRecord(account.probe)?.["bot"]),
      "username",
    )?.trim();
    if (username) return formatUiExternalText(`@${username}`);
  }
  return formatUiExternalText(account.name) || account.accountId;
}

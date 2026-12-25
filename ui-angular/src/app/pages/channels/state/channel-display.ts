import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ChannelStatus, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { channelSnapshotEntryIsActive, resolveChannelAccounts } from "@ui/lib/channels/index.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChannelsProps } from "./channel-props";

registerEnglishCatalog(registerSettingsEnglish);

const RECOMMENDED_CHANNEL_ORDER: string[] = [
  "whatsapp",
  "telegram",
  "discord",
  "googlechat",
  "slack",
  "signal",
  "imessage",
  "nostr",
];

export type ChannelStatusKind = "ok" | "warn" | "danger" | "accent" | "muted";

type ChannelSource = {
  channels: Pick<ChannelsProps["channels"], "channelsSnapshot">;
  presentation: Pick<ChannelsProps["presentation"], "pluginCatalog">;
};

export function resolveChannelOrder(snapshot: ChannelsStatusSnapshot | null): string[] {
  const statusOrder = snapshot?.channelMeta?.length
    ? snapshot.channelMeta.map((entry) => entry.id)
    : (snapshot?.channelOrder ?? []);
  return [...new Set([...statusOrder, ...RECOMMENDED_CHANNEL_ORDER])];
}

function resolveChannelPlugin(props: ChannelsProps, key: string) {
  return props.presentation.pluginCatalog?.plugins.find((plugin) => plugin.id === key);
}

export function resolveChannelLabel(props: ChannelsProps, key: string): string {
  const snapshot = props.channels.channelsSnapshot;
  const labels = snapshot?.channelLabels;
  return (
    resolveChannelPlugin(props, key)?.name ??
    snapshot?.channelMeta?.find((entry) => entry.id === key)?.label ??
    (labels && Object.hasOwn(labels, key) ? labels[key] : undefined) ??
    key
  );
}

/** The icon that the channel's plugin brings along. */
export function resolveChannelPicture(
  props: { presentation: Pick<ChannelsProps["presentation"], "pluginIconUrls"> },
  key: string,
): string | undefined {
  const urls = props.presentation.pluginIconUrls;
  return Object.hasOwn(urls, key) ? urls[key] : undefined;
}

export function resolveChannelDescription(props: ChannelsProps, key: string): string | null {
  return resolveChannelPlugin(props, key)?.description ?? resolveChannelDetailLabel(props, key);
}

export function resolveChannelDetailLabel(props: ChannelsProps, key: string): string | null {
  const snapshot = props.channels.channelsSnapshot;
  const labels = snapshot?.channelDetailLabels;
  const detail =
    snapshot?.channelMeta?.find((entry) => entry.id === key)?.detailLabel ??
    (labels && Object.hasOwn(labels, key) ? labels[key] : null);
  return detail && detail !== resolveChannelLabel(props, key) ? detail : null;
}

export function resolveChannelDisplayState(key: string, props: ChannelSource) {
  const snapshot = props.channels.channelsSnapshot;
  const channels = snapshot?.channels;
  const status =
    channels && Object.hasOwn(channels, key)
      ? (asNullableRecord(channels[key]) ?? undefined)
      : undefined;
  const accounts = resolveChannelAccounts(snapshot?.channelAccounts, key);
  const defaultAccountIds = snapshot?.channelDefaultAccountId;
  const defaultAccountId =
    defaultAccountIds && Object.hasOwn(defaultAccountIds, key) ? defaultAccountIds[key] : undefined;
  const defaultAccount =
    (defaultAccountId
      ? accounts.find((account) => account.accountId === defaultAccountId)
      : undefined) ??
    accounts[0] ??
    null;
  const configured =
    typeof status?.configured === "boolean"
      ? status.configured
      : typeof defaultAccount?.configured === "boolean"
        ? defaultAccount.configured
        : null;
  const running = typeof status?.running === "boolean" ? status.running : null;
  const connected = typeof status?.connected === "boolean" ? status.connected : null;

  return {
    configured,
    running,
    connected,
    status,
  };
}

export const CHANNEL_HEALTH = {
  running: { kind: "ok", labelKey: "channels.hub.stateRunning" },
  configured: { kind: "muted", labelKey: "channels.hub.stateConfigured" },
  attention: { kind: "danger", labelKey: "channels.hub.stateAttention" },
  notConfigured: { kind: "muted", labelKey: "channels.hub.stateNotConfigured" },
} as const;
export type ChannelHealth = keyof typeof CHANNEL_HEALTH;

export function channelProbe(key: string, props: ChannelSource) {
  // SAFETY: Channel plugins publish the probe summary under this schema-light status field.
  return resolveChannelDisplayState(key, props).status?.probe as ChannelStatus["probe"];
}

export function resolveChannelHealth(key: string, props: ChannelSource): ChannelHealth | null {
  const snapshot = props.channels.channelsSnapshot;
  if (!snapshot) {
    return null;
  }
  const display = resolveChannelDisplayState(key, props);
  const failed =
    snapshot.statusIssues?.some((issue) => issue.channel === key) ||
    (typeof display.status?.lastError === "string" && display.status.lastError.trim()) ||
    resolveChannelAccounts(snapshot.channelAccounts, key).some((account) => account.lastError) ||
    channelProbe(key, props)?.ok === false;
  if (failed) {
    return "attention";
  }
  if (display.running === true || display.connected === true) {
    return "running";
  }
  return channelSnapshotEntryIsActive(snapshot, key) ? "configured" : "notConfigured";
}

export function channelLastActivity(key: string, props: ChannelSource): string | null {
  const lastInbound = resolveChannelAccounts(
    props.channels.channelsSnapshot?.channelAccounts,
    key,
  ).reduce((latest, account) => Math.max(latest, account.lastInboundAt ?? 0), 0);
  return lastInbound
    ? t("channels.hub.lastMessageAgo", { ago: formatRelativeTimestamp(lastInbound) })
    : null;
}

export function booleanChannelFact(
  field: "configured" | "linked" | "running" | "connected",
  value: boolean | null | undefined,
): { label: string; value: string; kind: ChannelStatusKind } {
  return {
    label: t(`common.${field}`),
    value: t(value == null ? "common.na" : value ? "common.yes" : "common.no"),
    kind: boolStatusKind(value),
  };
}

function boolStatusKind(value: boolean | null | undefined): ChannelStatusKind {
  return value === true ? "ok" : "muted";
}

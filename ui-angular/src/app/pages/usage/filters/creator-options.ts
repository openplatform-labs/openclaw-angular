import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";
import { presenceViewerLabel } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ValueOption } from "./value-rows";

/** For creators from before identities: the gateway stored the channel and the id in the key. */
function channelCreatorLabel(key: string, id: string): string | undefined {
  let parts: unknown;
  try {
    parts = JSON.parse(key);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parts) || parts[1] !== "channel" || typeof parts[3] !== "string") {
    return undefined;
  }
  const channel = parts[3];
  const name = channel.charAt(0).toUpperCase() + channel.slice(1);
  const local = id.startsWith(`${channel}:`) ? id.slice(channel.length + 1) : id;
  const topic = /^group:[^:]+:topic:(.+)$/.exec(local)?.[1];
  if (topic) {
    return t("usage.creators.channelTopic", { channel: name, topic });
  }
  return local.startsWith("group:")
    ? t("usage.creators.channelGroup", { channel: name })
    : t("usage.creators.channelUser", { channel: name, id: local });
}

export function creatorLabel({ key, actor }: SessionUsageCreator): string {
  if (!actor) {
    return t("usage.creators.unattributed");
  }
  const { identity } = actor;
  const label = actor.label?.trim();
  if (identity?.type === "profile") {
    return presenceViewerLabel({ id: identity.id, name: label || undefined });
  }
  return (
    label ||
    (identity?.type === "legacy" && actor.id ? channelCreatorLabel(key, actor.id) : undefined) ||
    identity?.id ||
    actor.id ||
    t(actor.type === "system" ? "usage.creators.system" : "usage.common.unknown")
  );
}

function isViewer({ actor }: SessionUsageCreator, viewerId: string | null): boolean {
  if (!viewerId || !actor) {
    return false;
  }
  return actor.identity?.type === "profile"
    ? actor.identity.id === viewerId
    : actor.type === "human" && actor.id === viewerId;
}

export function creatorOptions(
  creators: readonly SessionUsageCreator[],
  selectedKey: string | null,
  viewerId: string | null,
): ValueOption[] {
  const options = creators.map((creator): ValueOption => {
    const viewer = isViewer(creator, viewerId);
    return {
      value: creator.key,
      label: viewer ? t("usage.creators.you") : creatorLabel(creator),
      secondary: viewer ? creatorLabel(creator) : undefined,
      count: creator.sessionCount,
      pinned: viewer,
      owner: creator.actor?.id ? creator.actor : undefined,
    };
  });
  // The key is opaque, so a creator without sessions in this range has no better name.
  if (selectedKey !== null && !options.some((option) => option.value === selectedKey)) {
    options.push({ value: selectedKey, label: t("usage.creators.selected") });
  }
  return options;
}

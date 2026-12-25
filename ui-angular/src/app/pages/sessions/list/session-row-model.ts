import type { SessionParticipantIdentity } from "@openclaw/gateway-protocol";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { AgentIdentityResult, GatewayAgentRow, GatewaySessionRow } from "@ui/api/types.ts";
import { normalizeAgentLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import type { AgentIdentity } from "@ui/lib/identity-avatar-view.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  formatSessionChannelLabel,
  resolveChannelSessionInfo,
  resolveSessionDisplayKind,
  resolveSessionDisplayName,
  resolveSessionTitleText,
  resolveSessionWorkContext,
  shortenOpaqueIdRuns,
} from "@ui/lib/session-display.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { isSessionWorking } from "@ui/lib/session-run-state.ts";
import {
  resolveSessionPreferredFace,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";

export type SessionFact = {
  readonly key: string;
  readonly text: string;
  readonly icon?: "gitBranch" | "server" | "globe";
  readonly mono?: boolean;
};

/** The line below the title: group, branch, computer and where the session came from. */
export function sessionFacts(row: GatewaySessionRow): SessionFact[] {
  const facts: SessionFact[] = [];
  const group = normalizeOptionalString(row.category);
  if (group) {
    facts.push({ key: "group", text: group });
  }
  const work = resolveSessionWorkContext(row);
  const branch = work?.kind === "project" ? work.branch : undefined;
  if (branch) {
    facts.push({ key: "branch", text: branch, icon: "gitBranch", mono: true });
  }
  const node = normalizeOptionalString(row.execNode);
  if (node) {
    facts.push({ key: "host", text: shortenOpaqueIdRuns(node), icon: "server", mono: true });
  }
  if (row.createdVia === "cron" || resolveSessionDisplayKind(row) === "cron") {
    facts.push({ key: "origin", text: t("sessionsView.viaAutomation") });
  } else {
    const { channel } = resolveChannelSessionInfo(row.key, row.channel);
    if (channel) {
      facts.push({
        key: "origin",
        text: t("sessionsView.viaChannel", { channel: formatSessionChannelLabel(channel) }),
      });
    }
  }
  return facts;
}

export function sessionTitle(row: GatewaySessionRow): string {
  return resolveSessionTitleText(row.key, row) ?? resolveSessionDisplayName(row.key, row);
}

export function sessionRowAgentId(row: GatewaySessionRow, fallback: string): string {
  return parseAgentSessionKey(row.key)?.agentId ?? row.agentId ?? fallback;
}

/** The person who started the session, or null for an agent and for an unknown sender. */
export function sessionCreator(row: GatewaySessionRow): SessionCreatedActor | null {
  const actor = row.createdActor ?? row.owner?.actor;
  return actor?.type === "human" && actor.id ? actor : null;
}

/** New to the person who is looking, who owns the session or takes part in it. */
export function isViewerUnread(row: GatewaySessionRow, viewerProfileId: string | null): boolean {
  if (!row.unread || !viewerProfileId) {
    return false;
  }
  const isViewer = (identity?: SessionParticipantIdentity) =>
    identity?.type === "profile" && identity.id === viewerProfileId;
  return (
    isViewer(row.createdActor?.identity) ||
    isViewer(row.owner?.actor.identity) ||
    (row.expandedParticipants ?? row.participants)?.some(({ identity }) => isViewer(identity)) ===
      true
  );
}

export type SessionRowState = "queued" | "running" | "failed" | "unread" | "idle";

export function sessionRowState(
  row: GatewaySessionRow,
  unread: boolean,
  showQueued = false,
): SessionRowState {
  if (row.status === "queued") {
    return showQueued ? "queued" : "running";
  }
  if (isSessionWorking(row)) {
    return "running";
  }
  if (row.status === "failed" || row.status === "timeout") {
    return "failed";
  }
  return unread ? "unread" : "idle";
}

export function sessionAge(row: GatewaySessionRow): string {
  return row.updatedAt ? formatRelativeTimestamp(row.updatedAt, { suffix: false }) : "";
}

/** How long a subagent worked, or when it last did. */
export function subagentDuration(row: GatewaySessionRow): string {
  const { runtimeMs } = row;
  return typeof runtimeMs === "number" && Number.isFinite(runtimeMs) && runtimeMs >= 0
    ? (formatDurationCompact(runtimeMs) ?? "")
    : sessionAge(row);
}

export function subagentModel(row: GatewaySessionRow): string | undefined {
  return normalizeOptionalString(row.modelDisplayName) ?? normalizeOptionalString(row.model);
}

/** Undefined for the global session, which has no page of its own. */
export function sessionHref(
  row: GatewaySessionRow,
  place: { agentId: string; basePath: string; mainKey?: string | null },
): string | undefined {
  return row.kind === "global"
    ? undefined
    : sessionNavigationTarget({
        face: resolveSessionPreferredFace(row),
        sessionKey: row.key,
        fallbackAgentId: place.agentId,
        basePath: place.basePath,
        row,
        mainKey: place.mainKey,
      }).href;
}

export function sessionAgentIdentity(
  id: string,
  agents: readonly GatewayAgentRow[],
  identities: Readonly<Record<string, AgentIdentityResult>>,
): AgentIdentity {
  const agent = agents.find((entry) => entry.id === id) ?? { id };
  const identity = Object.hasOwn(identities, id) ? (identities[id] ?? null) : null;
  return {
    id,
    name: normalizeAgentLabel(agent, identity),
    avatar: resolveAgentAvatarUrl(agent, identity),
    textAvatar: resolveAgentTextAvatar(agent, identity),
  };
}

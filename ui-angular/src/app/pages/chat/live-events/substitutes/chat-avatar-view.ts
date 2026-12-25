import type { AgentsListResult } from "@ui/api/types.ts";
import {
  resolveLocalUserAvatarText,
  resolveLocalUserAvatarUrl,
  resolveLocalUserName,
} from "@ui/app/user-identity.ts";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import {
  isRenderableControlUiAvatarUrl,
  resolveAgentAvatarUrl,
  resolveAssistantTextAvatar,
} from "@ui/lib/avatar.ts";
import {
  resolveChannelSenderAvatarUrl,
  type ChannelSenderAvatarSource,
} from "@ui/lib/chat/channel-sender-avatar.ts";
import { normalizeRoleForGrouping } from "@ui/lib/chat/message-normalizer.ts";
import { formatSenderLabel, type SenderIdentity } from "@ui/lib/chat/sender-label.ts";
import {
  readAvatarGatewayContext,
  registerAvatarGatewayReset,
} from "@ui/lib/identity-avatar-context.ts";
import { readCachedAvatarImageUrl, resolveAvatarImageUrl } from "@ui/lib/identity-avatar-loader.ts";
import {
  resolveIdentityAvatarView,
  type IdentityAvatarView,
} from "@ui/lib/identity-avatar-view.ts";
import { resolveAvatarInitials } from "@ui/lib/identity-avatar.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { DEFAULT_AGENT_ID } from "@ui/lib/sessions/session-key.ts";
import { isReservedSystemAgentId } from "@openclaw-src/system-agent/agent-id.ts";

/**
 * Substitute for ui/src/pages/chat/chat-avatar-view.tsx. The Solid components choose what to show
 * and draw it; these functions only choose. Call them in a computed or a template: they track the
 * language and the gateway that serves the images.
 */
export type ChatAvatarProps = {
  mediaReadAllowed?: boolean;
  role: string;
  assistant?: {
    agentId?: string | null;
    name?: string | null;
    avatar?: string | null;
    textAvatar?: string | null;
  };
  user?: { name?: string | null; avatar?: string | null };
  sender?: SenderIdentity | null;
  channelAvatar?: ChannelSenderAvatarSource;
  /** Looks up the picture of a profile that arrived without one: a ui/src ProfileDirectory. */
  profiles?: { avatarIdentity(identity: SenderIdentity): SenderIdentity };
};

/** A URL to show, a load in progress that resolves to one, or null. */
export type ChatAvatarImage = string | Promise<string | null> | null;

export type AgentChatAvatar = {
  readonly kind: "agent";
  readonly agentId: string;
  readonly name: string;
  readonly textAvatar: string | null;
  readonly image: ChatAvatarImage;
};

export type ChatAvatarModel =
  | AgentChatAvatar
  /** Another agent wrote the message; the author avatar view draws it. */
  | { readonly kind: "agent-author"; readonly sender: SenderIdentity }
  | {
      readonly kind: "sender";
      readonly label: string;
      readonly view: IdentityAvatarView;
      /** A channel photo, which needs the gateway's credentials to load. */
      readonly channelPhoto: { readonly url: string; readonly canLoad: boolean } | null;
    }
  | { readonly kind: "local-user"; readonly label: string; readonly view: IdentityAvatarView }
  | { readonly kind: "local-user-text"; readonly label: string; readonly text: string }
  | { readonly kind: "role"; readonly role: string };

export type ForwardedAvatarOptions = {
  mediaReadAllowed?: boolean;
  agentId?: string;
  agents?: AgentsListResult["agents"];
  senderAgentAvatars?: ReadonlyMap<string, string | null>;
  assistantName?: string;
  assistantAvatar?: string | null;
  assistantTextAvatar?: string | null;
};

const avatarGateway = projectSource(null, {
  read: readAvatarGatewayContext,
  subscribe: (_source, notify) => registerAvatarGatewayReset(notify),
  equality: "revision",
});

export function resolveChatAvatar(props: ChatAvatarProps): ChatAvatarModel {
  const gateway = avatarGateway.read();
  const role = normalizeRoleForGrouping(props.role);
  const { sender, assistant } = props;
  const cachedOnly = props.mediaReadAllowed === false;
  if (role === "user" && sender) {
    if (sender.identity?.type === "agent") {
      return { kind: "agent-author", sender };
    }
    const photo = resolveChannelSenderAvatarUrl(
      sender,
      props.channelAvatar,
      gateway.resourceBasePath,
    );
    const identity =
      sender.identity?.type === "profile" && !sender.profileAvatarUrl?.trim()
        ? (props.profiles?.avatarIdentity(sender) ?? sender)
        : sender;
    return {
      kind: "sender",
      label: formatSenderLabel(sender) ?? "",
      view: resolveIdentityAvatarView(identity, cachedOnly),
      channelPhoto: photo ? { url: photo, canLoad: !cachedOnly && Boolean(gateway.origin) } : null,
    };
  }
  if (role === "assistant") {
    return resolveAgentAvatar({
      id: assistant?.agentId ?? DEFAULT_AGENT_ID,
      name: assistant?.name?.trim() || t("chat.messages.agentName"),
      avatar: assistant?.avatar,
      textAvatar: assistant?.textAvatar ?? resolveAssistantTextAvatar(assistant?.avatar),
      cachedOnly,
    });
  }
  return resolveLocalAvatar(role, props.user, cachedOnly);
}

/** Null when the forwarding agent is unknown. */
export function resolveForwardedAvatar(props: {
  agentId?: string;
  options: ForwardedAvatarOptions;
}): ChatAvatarModel | null {
  const { agentId, options } = props;
  if (!agentId) {
    return null;
  }
  if (agentId === options.agentId) {
    return resolveChatAvatar({
      role: "assistant",
      mediaReadAllowed: options.mediaReadAllowed,
      assistant: {
        agentId,
        name: options.assistantName ?? t("chat.messages.agentName"),
        avatar: options.assistantAvatar ?? null,
        textAvatar: options.assistantTextAvatar,
      },
    });
  }
  avatarGateway.read();
  const senderAvatar = options.senderAgentAvatars?.get(agentId);
  const agent: AgentsListResult["agents"][number] | undefined =
    options.agents?.find((candidate) => candidate.id === agentId) ??
    (senderAvatar ? { id: agentId } : undefined);
  if (!agent) {
    return null;
  }
  const avatar = senderAvatar ?? resolveAgentAvatarUrl(agent);
  return resolveAgentAvatar({
    id: agent.id,
    name: agent.identity?.name?.trim() || agent.id,
    avatar,
    textAvatar: resolveAssistantTextAvatar(avatar) ?? resolveAgentTextAvatar(agent),
    cachedOnly: options.mediaReadAllowed === false,
  });
}

export { resolveChatAvatar as ChatAvatar, resolveForwardedAvatar as ForwardedAvatar };

function resolveAgentAvatar(agent: {
  id: string;
  name: string;
  avatar: string | null | undefined;
  textAvatar: string | null;
  cachedOnly: boolean;
}): AgentChatAvatar {
  const url = agent.avatar?.trim() || "";
  const cached = readCachedAvatarImageUrl(url);
  const showsImage =
    !isReservedSystemAgentId(agent.id) &&
    (url.startsWith("blob:") || isRenderableControlUiAvatarUrl(url) || Boolean(cached));
  return {
    kind: "agent",
    agentId: agent.id,
    name: agent.name,
    textAvatar: agent.textAvatar,
    image: showsImage ? readImage(url, agent.cachedOnly) : null,
  };
}

function resolveLocalAvatar(
  role: string,
  user: ChatAvatarProps["user"],
  cachedOnly: boolean,
): ChatAvatarModel {
  if (role !== "user") {
    return { kind: "role", role };
  }
  const label = resolveLocalUserName(user);
  const url = resolveLocalUserAvatarUrl(user);
  if (url) {
    const imageUrl = readImage(url, cachedOnly);
    return {
      kind: "local-user",
      label,
      view: {
        fallback: resolveAvatarInitials({ name: label }),
        imageUrl,
        pending: imageUrl !== null && typeof imageUrl !== "string",
      },
    };
  }
  const text = resolveLocalUserAvatarText(user);
  return text ? { kind: "local-user-text", label, text } : { kind: "role", role };
}

function readImage(url: string, cachedOnly: boolean): ChatAvatarImage {
  return cachedOnly ? readCachedAvatarImageUrl(url) : resolveAvatarImageUrl(url, url);
}

import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { GatewayEvent } from "../../../core/gateway/gateway.service";
import type { ChatRunEngine } from "../run-engine";

export type ChatLiveContext = Pick<
  ApplicationContext,
  "agentIdentity" | "agents" | "agentSelection" | "config" | "connectionBootstrap" | "gateway"
>;

export type ChatConnectionChange = {
  /** Another gateway or account: nothing of the previous connection can be resumed. */
  readonly clientReplaced: boolean;
  /** Another user, or one who may no longer read their own data. */
  readonly readerChanged: boolean;
};

/**
 * What the pane does itself when its connection or session changes. Each hook names the pane
 * features that ui/src handles at that moment; leaving one out leaves them stale.
 */
export type ChatLiveHooks = {
  /**
   * The connection changed; the run state is being reset. Reset what else belongs to it: detail
   * outputs, read acknowledgements, reply and header actions, suggestions, typing, reactions,
   * discussions, sharing, pull requests, swarm, the position in older messages.
   */
  onConnectionChanged?: (change: ChatConnectionChange) => void;
  /** Another client owns the pane now; staged attachments must follow it or be dropped. */
  onClientChanged?: (client: GatewayBrowserClient | null) => void;
  /** Connected. Bind question prompts and read header facts; stop when `isCurrent` is false. */
  onConnected?: (client: GatewayBrowserClient, isCurrent: () => boolean) => void;
  /** The connection is gone: release question prompts and renew branch demand. */
  onDisconnected?: () => void;
  /** End voice Talk. It is not part of this folder. */
  stopTalk?: (options?: { preserveConversation?: boolean }) => void;
  /** Resolves to whether the first transcript of this connection was committed. */
  onStartupHistory?: (sessionKey: string, committed: Promise<boolean>) => void;
  /** Loads the transcript of an agent's own session catalog. */
  loadCatalog?: () => Promise<unknown>;
  onAgentsLoaded?: () => void;
  /** What was cached of this session is no longer true; so is the pane's progress card. */
  onSnapshotInvalidated?: () => void;
  /** The gateway names this conversation differently; the route should follow. */
  onCanonicalSession?: (sessionKey: string) => void;
  /** Reads are possible again on the same connection, for example after a gateway update. */
  onReadsResumed?: () => void;
  /** Saves the composer before queued messages of an earlier connection are sent. */
  beforeOutboxRecovery?: () => void;
  reconcileApprovals?: () => void;

  /** The selected row was published: mark it read and follow it with suggestions. */
  onSelectedSession?: (row: GatewaySessionRow | undefined) => void;
  onSessionDeleted?: (sessionKey: string, fallbackKey: string, pending: boolean) => void;
  /** The session was replaced or removed; its open rename, move or sharing action must end. */
  retireSessionActions?: () => void;
  /** Resources of the session, such as a desktop, may have changed. */
  onSessionInvalidated?: (reason: string | undefined) => void;
  onSessionMessage?: (payload: unknown) => void;
  /**
   * Every gateway event, before the run handles it: presence, typing, suggestions, reactions,
   * question prompts, sharing and the session catalog.
   */
  onEvent?: (event: GatewayEvent) => void;
};

export type ChatLiveEventsOptions = {
  host: ChatPageHost;
  context: ChatLiveContext;
  engine: Pick<ChatRunEngine, "refresh" | "suspend"> & {
    readonly older: Pick<ChatRunEngine["older"], "reset">;
  };
  /** The reader can see this pane. */
  presented: () => boolean;
  /** Selected, presented and not a dock: a reconnect restores this pane's reply first. */
  foreground: () => boolean;
  /** The conversation the route names, or "" when it names none. */
  routeSessionKey: () => string;
  /** Set for a pane that is fixed to one agent. Otherwise the selected agent applies. */
  agentId?: () => string | undefined;
  hooks?: ChatLiveHooks;
};

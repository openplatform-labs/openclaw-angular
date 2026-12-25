import type { ChatInputRegion } from "@ui/app/chat-input-owner.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ChatPageElement, ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatLiveHooks } from "../live-events";
import type { ChatMessageCache, ChatSessionSnapshot } from "../platform/session-message-cache";
import type { ChatRunEngineOptions } from "../run-engine";
import type { ChatSendEngineInput } from "../send-engine";
import type { PaneState } from "./pane-state";

/**
 * What ui/src modules call on the page state and only the pane can answer. A command that is left
 * out is reported to the user as not available, or not offered.
 */
export type PaneHostCallbacks = Partial<
  Pick<
    ChatPageHost,
    | "createChatSession"
    | "forkChatSession"
    | "confirmConversationReset"
    | "refreshSessionPullRequests"
    | "openSessionCompanion"
    | "reviewQueuedMessageEdit"
    | "getWorkContext"
    | "isRouteSessionPending"
  >
>;

/** Resolves to whether the read committed. Undefined when there was nothing to read. */
export type ResumedRead = Promise<boolean> | undefined;

/**
 * What the owner of a PaneState supplies. The functions are asked again each time, so they may
 * read the inputs of the pane. Those that only createPaneState calls itself are marked "during
 * creation": the PaneState does not exist yet then, so they get the host.
 */
export type PaneStateOptions = {
  context: ApplicationContext;
  /** The openclaw-chat-pane element. The page events of ui/src are dispatched on it. */
  element: Pick<HTMLElement, "dispatchEvent" | "getBoundingClientRect">;
  paneId: string;
  /** The key that the route names: a session key, an alias of one, a catalog key, or "". */
  routeSessionKey: () => string;
  /** Set for a pane that is fixed to one agent. */
  agentId?: () => string | undefined;
  /** Selected in its page. Call `selectionChanged` when it changed. */
  selected: () => boolean;
  /** Call `selectionChanged` when it changed. */
  inputRegion: () => ChatInputRegion;
  /** The first value. Later ones go through `setPresented`. */
  presented: boolean;
  /** A draft that the link carries. It replaces the stored one. */
  draft?: string;
  /** The transcripts of the page, from ChatSnapshotCache. */
  messageCache?: ChatMessageCache;
  inlineCommands?: Pick<
    ChatPageElement,
    "inlineCommandPresentation" | "inlineCommandPreparationError"
  >;
  hostCallbacks?: PaneHostCallbacks;

  send: Pick<ChatSendEngineInput, "canSend" | "nativeConversation" | "onDiscarded">;
  run: Pick<
    ChatRunEngineOptions,
    | "openSession"
    | "handOffDraft"
    | "onDenied"
    | "onIncompleteRestore"
    | "onOlderReadsRetired"
    | "catalog"
  > & {
    /** True while the first reads are still put off, on top of what `presented` already stops. */
    readsDeferred?: () => boolean;
  };

  /** During creation: the cached transcript was put on screen. */
  onSnapshotApplied?: (host: ChatPageHost, snapshot: ChatSessionSnapshot) => void;
  /**
   * During creation: no transcript of `sessionKey` is in memory. May look for a stored one, and
   * apply it later if the gateway has not answered by then.
   */
  hydrateSnapshot?: (
    host: ChatPageHost,
    sessionKey: string,
    ownsSnapshot: PaneState["ownsSnapshot"],
  ) => void;
  /**
   * Takes what another pane left for this session and returns how to apply it, once the stored
   * draft is loaded. Asked during creation, when the pane is shown, and when its key changed.
   */
  takeHandoff?: (host: ChatPageHost, sessionKey: string) => (() => void) | undefined;
  /** `presented` changed. Runs before the pane resumes, or stops, anything itself. */
  onPresentationChange?: (presented: boolean) => void;
  /** The pane or its document is visible again, so reads go on. */
  onReadsResumed?: (read: ResumedRead) => void;
  /** Reads stopped, because the pane or its document is hidden. */
  onReadsSuspended?: () => void;
  /**
   * Run after the PaneState handled the same moment. They are called without their object. Some
   * run during creation, when the state of the connection is applied for the first time.
   * `onCanonicalSession` only has to change the route: the host has the key of the gateway by then.
   */
  hooks?: ChatLiveHooks;
};

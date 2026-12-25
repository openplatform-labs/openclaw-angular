import { getActiveConsumer } from "@angular/core/primitives/signals";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type { PendingSteer } from "@ui/pages/chat/chat-pending-inputs.ts";
import {
  type GroupMessage,
  prepareGroupMessage as prepareMessage,
  prepareMessageGroupFrame,
} from "@ui/pages/chat/components/chat-message-group-frame.ts";
import { resolveFileLinkOwnerOptions } from "@ui/pages/chat/components/chat-message-group-options.ts";
import type { MessageActionDetails } from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import type { ReplyLine } from "@ui/pages/chat/components/chat-reply-attribution.ts";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";
import type { MessageGroupMeta } from "../../transcript/engine/message-meta-model";
import type { TranscriptGroupOptions } from "../../transcript/engine/transcript-props";

/**
 * The options of a group as the neutral modules of ui/src take them. Their own type names files
 * with Solid views, so its declaration has no members here; the functions below give the results
 * of those modules their types back.
 */
export type NeutralGroupOptions = TranscriptGroupOptions & { readonly frameContent?: never[] };

type LoadMessage = (messageId: string) => void;
const waiting = new WeakMap<LoadMessage, Set<string>>();

/**
 * The neutral modules ask for the full text of a cut reply while a message is prepared. That
 * changes state, so here it waits until the views are done. Several parts of one message ask once.
 */
function loadAfterDrawing(load: LoadMessage): LoadMessage {
  return (messageId) => {
    if (!getActiveConsumer()) {
      load(messageId); // A click on "Retry".
      return;
    }
    const asked = waiting.get(load) ?? new Set();
    waiting.set(load, asked);
    if (!asked.has(messageId)) {
      asked.add(messageId);
      queueMicrotask(() => {
        asked.delete(messageId);
        load(messageId);
      });
    }
  };
}

/** A frame around a whole run only says that it is there: its content is a template. */
export function neutralGroupOptions(options: ChatMessageGroupOptions): NeutralGroupOptions {
  const { frameContent, onToggleAssistantMessageExpanded: load, ...rest } = options;
  return {
    ...rest,
    ...(frameContent ? { frameContent: [] } : {}),
    onToggleAssistantMessageExpanded: load && loadAfterDrawing(load),
  };
}

/** Files that a message of another session names belong to that session. */
export function ownedGroupOptions<Options extends TranscriptGroupOptions>(
  group: MessageGroup,
  options: Options,
  entryId?: string,
): Options {
  const { agentId, sessionKey, ...links } = options;
  const { fileLinkSessionKey, onFindWorkspaceFile, onOpenSidebar, onOpenWorkspaceFile } =
    resolveFileLinkOwnerOptions(
      group,
      {
        agentId,
        sessionKey,
        fileLinkSessionKey: links.fileLinkSessionKey,
        onFindWorkspaceFile: links.onFindWorkspaceFile,
        onOpenSidebar: links.onOpenSidebar,
        onOpenWorkspaceFile: links.onOpenWorkspaceFile,
      },
      entryId,
    );
  return {
    ...options,
    fileLinkSessionKey,
    onFindWorkspaceFile,
    onOpenSidebar,
    onOpenWorkspaceFile,
  };
}

export type PreparedGroupMessage = Omit<
  ReturnType<typeof prepareMessage>,
  "actions" | "pendingSteer"
> & {
  readonly actions: MessageActionDetails | null;
  readonly pendingSteer?: PendingSteer;
};

export function prepareGroupMessage(
  group: MessageGroup,
  item: GroupMessage,
  options: NeutralGroupOptions,
): PreparedGroupMessage {
  return prepareMessage(group, item, options);
}

type NeutralFrame = ReturnType<typeof prepareMessageGroupFrame>;
export type GroupFrame = Omit<
  NeutralFrame,
  | "assistantName"
  | "avatarPlacement"
  | "footerActionDetails"
  | "footerActionMessageKey"
  | "hasUserFooterActions"
  | "meta"
  | "options"
  | "pendingSteer"
  | "preparedMessages"
  | "replyLine"
  | "turnDurationMs"
> & {
  readonly assistantName: string;
  readonly avatarPlacement: NonNullable<TranscriptGroupOptions["avatarPlacement"]>;
  readonly footerActionDetails: MessageActionDetails | null;
  readonly footerActionMessageKey: string | undefined;
  readonly hasUserFooterActions: boolean;
  readonly meta: MessageGroupMeta | null;
  readonly options: NeutralGroupOptions;
  readonly pendingSteer: PendingSteer | undefined;
  readonly preparedMessages: readonly PreparedGroupMessage[];
  readonly replyLine: ReplyLine;
  readonly turnDurationMs: number | undefined;
};

export function prepareGroupFrame(
  group: MessageGroup,
  options: ChatMessageGroupOptions,
): GroupFrame {
  const neutral = neutralGroupOptions(options);
  const frame = prepareMessageGroupFrame(group, neutral);
  return {
    ...frame,
    hasUserFooterActions: Boolean(frame.hasUserFooterActions),
    options: ownedGroupOptions(group, neutral),
  };
}

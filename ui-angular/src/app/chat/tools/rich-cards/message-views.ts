import {
  InjectionToken,
  type Provider,
  type Signal,
  type TemplateRef,
  type Type,
} from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type {
  TranscriptGroupOptions,
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../transcript/engine/transcript-props";

/** The options of a message group whose content is a whole run. */
export type ChatMessageGroupOptions = TranscriptGroupOptions & {
  /** Stands in place of the messages of the group. */
  readonly frameContent?: TemplateRef<unknown>;
};

/** The receipt of a subagent in this message also says how long the run waited for it. */
export type ChatCompletionDelay = { readonly key: string; readonly elapsed: number };

type Presentation = "standalone" | "continuation";

/**
 * The views of messages that a run and the activity of another session are made of. They come from
 * the unit of the message bubbles, which itself uses this folder. The members are the inputs of
 * each component, named as the props in ui/src/pages/chat/components.
 */
export type ChatMessageViews = {
  readonly messageGroup: Type<{
    readonly group: Signal<MessageGroup>;
    readonly options: Signal<ChatMessageGroupOptions>;
  }>;
  readonly messageGroupContent: Type<{
    readonly group: Signal<MessageGroup>;
    readonly options: Signal<ChatMessageGroupOptions>;
    readonly footerReactionMessageKey: Signal<string | undefined>;
    readonly completionDelay: Signal<ChatCompletionDelay | undefined>;
  }>;
  readonly activityGroup: Type<{
    readonly groups: Signal<readonly MessageGroup[]>;
    readonly options: Signal<ChatMessageGroupOptions>;
    readonly presentation: Signal<Presentation>;
  }>;
  readonly streamGroup: Type<{
    readonly parts: Signal<readonly TranscriptStreamPart[]>;
    readonly options: Signal<TranscriptStreamOptions>;
  }>;
  readonly streamPart: Type<{
    readonly part: Signal<TranscriptStreamPart>;
    readonly options: Signal<TranscriptStreamOptions>;
    readonly presentation: Signal<Presentation>;
  }>;
  readonly forwardedAttribution: Type<{
    readonly group: Signal<MessageGroup>;
    readonly options: Signal<
      ChatMessageGroupOptions & { readonly sourceOnly?: boolean; readonly updateCount?: number }
    >;
  }>;
  readonly forwardedAvatar: Type<{
    readonly agentId: Signal<string | undefined>;
    readonly options: Signal<ChatMessageGroupOptions>;
  }>;
  readonly timestamp: Type<{ readonly timestamp: Signal<number> }>;
};

export const CHAT_MESSAGE_VIEWS = new InjectionToken<ChatMessageViews>("chat message views", {
  providedIn: "root",
  factory: () => {
    throw new Error("The chat has no message views. Provide them with provideChatMessageViews().");
  },
});

/** For the owner of the message views, or whoever puts the chat together. */
export function provideChatMessageViews(views: ChatMessageViews): Provider {
  return { provide: CHAT_MESSAGE_VIEWS, useValue: views };
}

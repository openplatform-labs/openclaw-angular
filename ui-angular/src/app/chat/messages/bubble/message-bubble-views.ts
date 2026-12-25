import type { Provider } from "@angular/core";
import { provideChatMessageViews } from "../../tools/rich-cards/message-views";
import { ActivityGroup } from "./activity-group";
import { ForwardedAvatar } from "./chat-avatar";
import { ChatTimestamp } from "./chat-timestamp";
import { ForwardedAttribution } from "./forwarded-attribution";
import { MessageGroup } from "./message-group";
import { MessageGroupContent } from "./message-group-content";
import { StreamGroup } from "./stream-group";
import { StreamPartView } from "./stream-parts";

/** Gives the views of messages to the runs and session activity of chat/tools/rich-cards. */
export function provideMessageBubbleViews(): Provider {
  return provideChatMessageViews({
    messageGroup: MessageGroup,
    messageGroupContent: MessageGroupContent,
    activityGroup: ActivityGroup,
    streamGroup: StreamGroup,
    streamPart: StreamPartView,
    forwardedAttribution: ForwardedAttribution,
    forwardedAvatar: ForwardedAvatar,
    timestamp: ChatTimestamp,
  });
}

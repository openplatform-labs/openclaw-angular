import type { Provider } from "@angular/core";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { provideMessageBubbleViews } from "../../messages/bubble/message-bubble-views";
import {
  CHAT_NOTICE_NEIGHBOURS,
  type ChatNoticeNeighbours,
} from "../../messages/notices/notice-neighbours";
import { TOOL_CARD_NEIGHBOURS, type ToolCardNeighbours } from "../../tools/cards/neighbour-views";
import { provideTranscriptPluginCards } from "../../tools/rich-cards/clawhub/clawhub-card-updates";
import { provideTranscriptViews } from "../engine/transcript-row-context";
import { TranscriptHeader } from "./transcript-header";
import { TranscriptRow } from "./transcript-row";

const toolCards: ToolCardNeighbours = {
  permissionCard: lazyComponent(() =>
    import("../../questions-approvals/questions/views/chat-permission-card").then(
      (m) => m.ChatPermissionCard,
    ),
  ),
  toolPreview: lazyComponent(() =>
    import("../../tools/rich-cards/widgets/tool-preview").then((m) => m.AssistantViewPreview),
  ),
};
const notices: ChatNoticeNeighbours = {
  skillLearned: lazyComponent(() =>
    import("../../tools/rich-cards/notices/skill-learned-notice").then(
      (m) => m.ChatSkillLearnedNotice,
    ),
  ),
};

/**
 * Everything that the rows of a transcript need. For the `providers` of the component in whose
 * injection context `createTranscript()` runs, which is the chat pane:
 *
 *     @Component({ …, providers: [provideChatTranscript()] })
 *
 * The rows look their views up there, not in ChatThread. The slots for plugins
 * (`MESSAGE_BUBBLE_NEIGHBOURS`, and `pluginNotice` and `runFailureFeedback` of
 * `CHAT_NOTICE_NEIGHBOURS`) belong to whoever has the plugin host. Pass `notices` with them.
 */
export function provideChatTranscript(
  options: { notices?: ChatNoticeNeighbours } = {},
): Provider[] {
  return [
    provideTranscriptViews({ row: TranscriptRow, header: TranscriptHeader }),
    provideMessageBubbleViews(),
    provideTranscriptPluginCards(),
    { provide: TOOL_CARD_NEIGHBOURS, useValue: toolCards },
    { provide: CHAT_NOTICE_NEIGHBOURS, useValue: { ...notices, ...options.notices } },
  ];
}

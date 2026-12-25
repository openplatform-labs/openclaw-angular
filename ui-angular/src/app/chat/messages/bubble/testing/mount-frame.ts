import { TestBed } from "@angular/core/testing";
import type { AgentRunFrameRenderItem } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { mountView } from "../../../tools/rich-cards/testing/mount-view";
import { AgentRunFrame } from "../../../tools/rich-cards/run-frame/agent-run-frame";
import type { TranscriptStreamOptions } from "../../../transcript/engine/transcript-props";
import { provideMessageBubbleViews } from "../message-bubble-views";
import type { GroupOptions } from "./mount-messages";

/** The whole frame of a run of chat/tools/rich-cards with the messages of this folder in it. */
export function showFrame(
  frame: AgentRunFrameRenderItem,
  streamOptions: TranscriptStreamOptions = {},
  group: Partial<GroupOptions> = {},
) {
  TestBed.configureTestingModule({ providers: [provideMessageBubbleViews()] });
  const inputs = (nextFrame: AgentRunFrameRenderItem, nextStream: TranscriptStreamOptions) => ({
    frame: nextFrame,
    options: {
      streamOptions: nextStream,
      partDependencies: (part: unknown) => [part, nextStream],
      renderGroupOptions: () => ({ showReasoning: false, ...group }),
      isWorkExpanded: () => false,
      onToggleWork: () => undefined,
    },
  });
  const view = mountView(AgentRunFrame, inputs(frame, streamOptions));
  return {
    host: view.host,
    set: (nextFrame: AgentRunFrameRenderItem, nextStream: TranscriptStreamOptions) =>
      view.set(inputs(nextFrame, nextStream)),
  };
}

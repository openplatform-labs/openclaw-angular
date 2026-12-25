import type {
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../transcript/engine/transcript-props";

/**
 * Substitute for ui/src/pages/chat/components/chat-message-stream-view.tsx: neutral modules use
 * only its types. The views are in stream-group.ts.
 */
export type StreamGroupPart = TranscriptStreamPart;
export type StreamGroupOptions = TranscriptStreamOptions;

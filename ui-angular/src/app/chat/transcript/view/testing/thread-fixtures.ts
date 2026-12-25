import type { TranscriptProps } from "../../engine/transcript-props";

// Test support only, without vitest, so that the gallery can use it too.

export const threadMessage = (role: string, content: string, id: number, extra = {}) => ({
  role,
  content: [{ type: "text", text: content }],
  timestamp: id * 1000,
  __openclaw: { id: `entry-${id}`, seq: id },
  ...extra,
});

export const conversation = (turns: number, from = 1) =>
  Array.from({ length: turns * 2 }, (_, index) => {
    const id = from + index;
    return index % 2 === 0
      ? threadMessage("user", `question ${id}`, id)
      : threadMessage("assistant", `answer ${id}`, id);
  });

/** Getters stay getters, as a pane may give them for streamed text. */
export function withProps(base: Partial<TranscriptProps>, next: Partial<TranscriptProps>) {
  const props: TranscriptProps = Object.create(null, {
    ...Object.getOwnPropertyDescriptors(base),
    ...Object.getOwnPropertyDescriptors(next),
  });
  return props;
}

export const threadProps = (overrides: Partial<TranscriptProps> = {}) =>
  withProps(defaultProps(), overrides);

const defaultProps = (): TranscriptProps => ({
  paneId: "pane",
  sessionKey: "agent:main:main",
  selectedSession: undefined,
  sessions: null,
  loading: false,
  messages: conversation(3),
  toolMessages: [],
  streamSegments: [],
  stream: null,
  streamStartedAt: null,
  queue: [],
  showThinking: false,
  showToolCalls: false,
  assistantName: "Molty",
  assistantAvatar: null,
});

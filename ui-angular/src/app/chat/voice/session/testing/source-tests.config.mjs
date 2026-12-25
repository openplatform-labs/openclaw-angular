/**
 * Runs the original ui/src tests of a talk session, with the real @google/genai behind Gemini Live
 * Duplex. From ui-angular:
 * `pnpm exec vitest run --config src/app/chat/voice/session/testing/source-tests.config.mjs`.
 *
 * Not listed: chimes.test.ts, which pane-source.spec.ts runs, and microphone-meter-canvas.test.tsx,
 * which mounts the Solid view. microphone-activity.spec.ts has its cases.
 */
import base from "../../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "audio",
  "consult",
  "conversation",
  "gateway-relay",
  "gateway-relay-lifecycle",
  "google-duplex",
  "google-live",
  "google-live-control",
  "google-live-timeout",
  "google-live-transcripts",
  "google-live-video",
  "input",
  "lifecycle",
  "microphone-meter",
  "ordering",
  "session",
  "session-runtime-loading",
  "shared.browser-import",
  "split",
  "startup-input",
  "transcript-queue",
  "voice-selection",
  "webrtc",
  "webrtc-control",
  "webrtc-support",
  "webrtc-video",
];

export default {
  ...base,
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/pages/chat/talk/${file}.test.ts`),
  },
};

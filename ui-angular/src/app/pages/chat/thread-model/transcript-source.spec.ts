/**
 * Runs the original tests of the transcript view model against the Angular substitutes. Each file
 * loads inside its own suite, so that its hooks do not reach the others.
 */
import { afterEach, beforeEach, describe, vi } from "vitest";
import { NodeBlob } from "../platform/testing/node-blob";

describe("chat-compaction-activity", async () => {
  await import("@ui/pages/chat/chat-compaction-activity.test.ts");
});
describe("chat-context-growth", async () => {
  await import("@ui/pages/chat/chat-context-growth.test.ts");
});
describe("chat-run-failure-streaks", async () => {
  await import("@ui/pages/chat/chat-run-failure-streaks.test.ts");
});
describe("chat-sessions-yield", async () => {
  await import("@ui/pages/chat/chat-sessions-yield.test.ts");
});
describe("chat-system-notice", async () => {
  await import("@ui/pages/chat/chat-system-notice.test.ts");
});
describe("chat-thread-grouping", async () => {
  await import("@ui/pages/chat/chat-thread-grouping.test.ts");
});
describe("chat-thread-handoff", async () => {
  await import("@ui/pages/chat/chat-thread-handoff.test.ts");
});
describe("chat-thread-inline-view", async () => {
  await import("@ui/pages/chat/chat-thread-inline-view.test.ts");
});
describe("chat-thread-inline", async () => {
  await import("@ui/pages/chat/chat-thread-inline.test.ts");
});
describe("chat-thread-live-final", async () => {
  await import("@ui/pages/chat/chat-thread-live-final.test.ts");
});
describe("chat-thread-onset", async () => {
  await import("@ui/pages/chat/chat-thread-onset.test.ts");
});
describe("chat-thread-queued-input", async () => {
  await import("@ui/pages/chat/chat-thread-queued-input.test.ts");
});
describe("chat-thread-reply-attribution", async () => {
  await import("@ui/pages/chat/chat-thread-reply-attribution.test.ts");
});
describe("chat-thread-retention", async () => {
  await import("@ui/pages/chat/chat-thread-retention.test.ts");
});
describe("chat-thread-search", async () => {
  await import("@ui/pages/chat/chat-thread-search.test.ts");
});
describe("chat-thread-tool-coalescing", async () => {
  await import("@ui/pages/chat/chat-thread-tool-coalescing.test.ts");
});
describe("chat-thread.commentary", async () => {
  await import("@ui/pages/chat/chat-thread.commentary.test.ts");
});
describe("chat-tool-activity-coalesce", async () => {
  await import("@ui/pages/chat/chat-tool-activity-coalesce.test.ts");
});
describe("chat-tool-output-identity", async () => {
  await import("@ui/pages/chat/chat-tool-output-identity.test.ts");
});
describe("scroll", async () => {
  await import("@ui/pages/chat/scroll.test.ts");
});
describe("user-message-content", async () => {
  beforeEach(() => vi.stubGlobal("Blob", NodeBlob));
  afterEach(() => vi.unstubAllGlobals());
  await import("@ui/pages/chat/user-message-content.test.ts");
});

/**
 * Runs the original tests of the transcript engine against the Angular substitutes. Each file
 * loads inside its own suite, so that its hooks do not reach the others.
 */
import { describe } from "vitest";

// The tests of ui/src mock this method, which jsdom does not have.
Element.prototype.scrollTo ??= () => undefined;

describe("chat-message-disclosure", async () => {
  await import("@ui/pages/chat/components/chat-message-disclosure.test.ts");
});
describe("chat-reply-preview", async () => {
  await import("@ui/pages/chat/components/chat-reply-preview.test.ts");
});
describe("chat-transcript-end-anchor", async () => {
  await import("@ui/pages/chat/components/chat-transcript-end-anchor.test.ts");
});
describe("chat-transcript-header", async () => {
  await import("@ui/pages/chat/components/chat-transcript-header.test.ts");
});
describe("chat-transcript-initial-range", async () => {
  await import("@ui/pages/chat/components/chat-transcript-initial-range.test.ts");
});
describe("chat-transcript-layout-owner", async () => {
  await import("@ui/pages/chat/components/chat-transcript-layout-owner.test.ts");
});
describe("chat-transcript-pr-handoff", async () => {
  await import("@ui/pages/chat/components/chat-transcript-pr-handoff.test.ts");
});

/**
 * Runs the original tests of ui/src modules against the substitutes. Each file loads inside its
 * own suite, so that its hooks do not reach the others. Files that spy on module exports cannot
 * run in this bundle: testing/source-tests.config.mjs has them.
 */
import { beforeEach, describe } from "vitest";
import { renderConfirmDialogs } from "../send-engine/testing/confirm-dialog-dom";

describe("input-history", async () => {
  await import("@ui/pages/chat/input-history.test.ts");
});
describe("chat-pane-full-message-loader", async () => {
  await import("@ui/pages/chat/chat-pane-full-message-loader.test.ts");
});
describe("composer-library-session", async () => {
  await import("@ui/pages/chat/composer-library-session.test.ts");
});
describe("chat-composer-memory-fallback", async () => {
  await import("@ui/pages/chat/chat-composer-memory-fallback.test.ts");
});
describe("attachment-api", async () => {
  await import("@ui/pages/chat/attachment-api.test.ts");
});
describe("chat-goal-replacement", async () => {
  beforeEach(renderConfirmDialogs);
  await import("@ui/pages/chat/chat-goal-replacement.test.ts");
});

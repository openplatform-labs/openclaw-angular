/**
 * Runs the original tests of ui/src modules against the substitutes, with fake-indexeddb. Each file
 * loads inside its own suite, so that its hooks do not reach the others.
 */
import { describe } from "vitest";

describe("chat-host", async () => {
  await import("@ui/pages/chat/chat-host.test.ts");
});
describe("chat-session-action-access", async () => {
  await import("@ui/pages/chat/chat-session-action-access.test.ts");
});
describe("connect-error.node", async () => {
  await import("@ui/pages/chat/connect-error.node.test.ts");
});
describe("connect-error", async () => {
  await import("@ui/pages/chat/connect-error.test.ts");
});
describe("continue-in-terminal-command", async () => {
  await import("@ui/pages/chat/continue-in-terminal-command.test.ts");
});
describe("session-message-cache-retention", async () => {
  await import("@ui/pages/chat/session-message-cache-retention.test.ts");
});
describe("session-snapshot-database", async () => {
  await import("@ui/pages/chat/session-snapshot-database.test.ts");
});
describe("session-snapshot-invalidation", async () => {
  await import("@ui/pages/chat/session-snapshot-invalidation.test.ts");
});
describe("session-snapshot-store-retention", async () => {
  await import("@ui/pages/chat/session-snapshot-store-retention.test.ts");
});

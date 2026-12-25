/**
 * Runs the original tests of the ui/src modules that this folder imports. Each file loads inside
 * its own suite, so that its hooks do not reach the others.
 */
import { describe } from "vitest";

describe("chat-session-workspace-loading", async () => {
  await import("@ui/pages/chat/components/chat-session-workspace-loading.test.ts");
});
describe("chat-session-workspace-session-files", async () => {
  await import("@ui/pages/chat/components/chat-session-workspace-session-files.test.ts");
});

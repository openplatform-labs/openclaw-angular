/**
 * Runs the original tests of ui/src/pages/chat/chat-state-*.ts and talk/chimes.ts against the page
 * state and the substitutes of this folder. Each file loads inside its own suite, so that its
 * hooks do not reach the others. testing/source-tests.config.mjs runs those that need Solid or mock
 * modules.
 */
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { afterEach, beforeEach, describe, vi } from "vitest";
import { memoryStorage } from "../send-engine/testing/chat-send-host";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  resetChatThreadState();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("chat-state-resource-layout", async () => {
  await import("@ui/pages/chat/chat-state-resource-layout.test.ts");
});
describe("chat-state-bootstrap-identity", async () => {
  await import("@ui/pages/chat/chat-state-bootstrap-identity.test.ts");
});
describe("chat-composer-recovery", async () => {
  await import("@ui/pages/chat/chat-composer-recovery.test.ts");
});
describe("talk/chimes", async () => {
  await import("@ui/pages/chat/talk/chimes.test.ts");
});

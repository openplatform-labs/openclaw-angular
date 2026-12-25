/**
 * Runs the original tests of the ui/src modules that this folder imports. Each file loads inside
 * its own suite, so that its hooks do not reach the others.
 */
import { describe } from "vitest";

describe("chat-html-preview-assets", async () => {
  await import("@ui/pages/chat/components/chat-html-preview-assets.test.ts");
});
describe("chat-html-preview-gateway-assets", async () => {
  await import("@ui/pages/chat/components/chat-html-preview-gateway-assets.test.ts");
});
describe("chat-attachment-text-reader", async () => {
  await import("@ui/pages/chat/components/chat-attachment-text-reader.test.ts");
});
describe("chat-file-link-availability", async () => {
  await import("@ui/pages/chat/components/chat-file-link-availability.test.ts");
});
describe("chat-pdf-worker", async () => {
  await import("@ui/pages/chat/components/chat-pdf-worker.test.ts");
});

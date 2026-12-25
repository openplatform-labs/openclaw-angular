/**
 * Runs the original tests of the ui/src modules that this folder uses unchanged. Each file loads
 * inside its own suite, so that its hooks do not reach the others.
 */
import { describe } from "vitest";

describe("route-loader-catalog-share", async () => {
  await import("@ui/pages/chat/route-loader-catalog-share.test.ts");
});
describe("route-prepared-identity", async () => {
  await import("@ui/pages/chat/route-prepared-identity.test.ts");
});
describe("route-resolution-handoff", async () => {
  await import("@ui/pages/chat/route-resolution-handoff.test.ts");
});
describe("route-resolution-identity", async () => {
  await import("@ui/pages/chat/route-resolution-identity.test.ts");
});
describe("route-warm-boot", async () => {
  await import("@ui/pages/chat/route-warm-boot.test.ts");
});
describe("split-layout", async () => {
  await import("@ui/pages/chat/split-layout.test.ts");
});

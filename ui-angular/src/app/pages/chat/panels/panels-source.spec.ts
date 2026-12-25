/**
 * Runs the original tests of the ui/src modules that this folder uses unchanged. Each file loads
 * inside its own suite, so that its hooks do not reach the others. Those of processes-panel-data
 * and subagents-panel-data cannot run here, since their fixtures render the Solid sidebar.
 */
import { afterAll, beforeAll, describe, vi } from "vitest";

/** What the test setup of ui/src provides. */
function provideGlobal(name: string, value: () => unknown) {
  beforeAll(() => {
    vi.stubGlobal(name, value());
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
}

describe("sidebar-layout", async () => {
  await import("@ui/pages/chat/sidebar-layout.test.ts");
});
describe("sidebar-layout-legacy-migration", async () => {
  provideGlobal("localStorage", () => window.localStorage);
  await import("@ui/pages/chat/sidebar-layout-legacy-migration.test.ts");
});
describe("sidebar-layout-persistence", async () => {
  await import("@ui/pages/chat/sidebar-layout-persistence.test.ts");
});
describe("chat-mobile-host-release", async () => {
  await import("@ui/pages/chat/chat-mobile-host-release.test.ts");
});
describe("chat-mobile-scroll-fades", async () => {
  provideGlobal(
    "ResizeObserver",
    () =>
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
  );
  await import("@ui/pages/chat/chat-mobile-scroll-fades.test.ts");
});
describe("subagents-panel-activity", async () => {
  await import("@ui/pages/chat/subagents-panel-activity.test.ts");
});
describe("board/provider", async () => {
  await import("@ui/lib/board/provider.test.ts");
});
describe("board/settings", async () => {
  await import("@ui/lib/board/settings.test.ts");
});

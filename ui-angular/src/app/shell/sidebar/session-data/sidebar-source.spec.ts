/**
 * Runs the original tests of the sidebar's session data against the substitutes in this folder.
 * Each file loads inside its own suite, so that its hooks do not reach the others.
 * session-data-controller.event-refresh.test.ts spies on a module export and needs a page without
 * animation frames: testing/source-tests.config.mjs has it.
 */
import { describe } from "vitest";

const sourceTests = {
  "app-sidebar-display-agent": () => import("@ui/components/app-sidebar-display-agent.test.ts"),
  "app-sidebar-session-archive-visibility": () =>
    import("@ui/components/app-sidebar-session-archive-visibility.test.ts"),
  "app-sidebar-session-catalog-live": () =>
    import("@ui/components/app-sidebar-session-catalog-live.test.ts"),
  "app-sidebar-session-catalog-pages": () =>
    import("@ui/components/app-sidebar-session-catalog-pages.test.ts"),
  "app-sidebar-session-catalogs": () =>
    import("@ui/components/app-sidebar-session-catalogs.test.ts"),
  "app-sidebar-session-narration-retry": () =>
    import("@ui/components/app-sidebar-session-narration-retry.test.ts"),
  "app-sidebar-session-narration": () =>
    import("@ui/components/app-sidebar-session-narration.test.ts"),
  "app-sidebar-session-projection": () =>
    import("@ui/components/app-sidebar-session-projection.test.ts"),
  "app-sidebar-session-tree.fuzz": () =>
    import("@ui/components/app-sidebar-session-tree.fuzz.test.ts"),
  "app-sidebar-session-tree": () => import("@ui/components/app-sidebar-session-tree.test.ts"),
  "app-sidebar-session-types": () => import("@ui/components/app-sidebar-session-types.test.ts"),
  "session-data-controller-events": () =>
    import("@ui/components/session-data-controller-events.test.ts"),
  "sidebar-empty-groups": () => import("@ui/components/sidebar-empty-groups.test.ts"),
  "sidebar-online-order": () => import("@ui/components/sidebar-online-order.test.ts"),
  "sidebar-snapshot-model": () => import("@ui/components/sidebar-snapshot-model.test.ts"),
  "sidebar-snapshot": () => import("@ui/components/sidebar-snapshot.test.ts"),
};

for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}

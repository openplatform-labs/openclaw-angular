/**
 * Runs the original tests of the session operations against the substitutes of this package. Each
 * file loads inside its own suite, so that its hooks do not reach the others. The rest is
 * in testing/source-tests.config.mjs.
 */
import { describe } from "vitest";

const sourceTests = {
  "session-organizer-appearance": () =>
    import("@ui/components/session-organizer-appearance.test.ts"),
  "session-organizer-create-child": () =>
    import("@ui/components/session-organizer-create-child.test.ts"),
  "session-organizer-involvement": () =>
    import("@ui/components/session-organizer-involvement.test.ts"),
  "session-organizer-owner-assignment": () =>
    import("@ui/components/session-organizer-owner-assignment.test.ts"),
};

for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}

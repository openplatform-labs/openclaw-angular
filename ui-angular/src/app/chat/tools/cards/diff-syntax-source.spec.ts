/** Runs the original tests of the parser that colours and folds a diff, with the packages here. */
import { describe } from "vitest";

describe("session-diff-folds", async () => {
  await import("@ui/lib/chat/session-diff-folds.test.ts");
});

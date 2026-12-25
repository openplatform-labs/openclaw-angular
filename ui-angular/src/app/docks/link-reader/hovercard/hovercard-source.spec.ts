/**
 * Runs the original tests of the hovercard, with our cards in place of the Solid ones. Each file
 * loads inside its own suite, so that its hooks do not reach the others.
 */
import "../testing/page.setup";
import { describe } from "vitest";
import { setupPreviewDrawing } from "../testing/draw-previews";

const sourceTests = {
  "link-reader-hovercard": () => import("@ui/components/link-reader-hovercard.test.ts"),
  "link-reader-hovercard-interactions": () =>
    import("@ui/components/link-reader-hovercard-interactions.test.ts"),
  "link-reader-hovercard-prefetch": () =>
    import("@ui/components/link-reader-hovercard-prefetch.test.ts"),
  "link-reader-hovercard-seeds": () => import("@ui/components/link-reader-hovercard-seeds.test.ts"),
  "link-reader-mutations": () => import("@ui/components/link-reader-mutations.test.ts"),
};

setupPreviewDrawing();
for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}

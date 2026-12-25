/**
 * Runs the original tests of the panel, with our component in place of the Solid one. Each file
 * loads inside its own suite, so that its hooks do not reach the others.
 */
import "../testing/page.setup";
import { describe } from "vitest";
import { setupPreviewDrawing } from "../testing/draw-previews";

const sourceTests = {
  "link-reader-metadata": () => import("@ui/components/link-reader-metadata.test.ts"),
  "link-reader-panel": () => import("@ui/components/link-reader-panel.test.ts"),
  "link-reader-panel-images": () => import("@ui/components/link-reader-panel-images.test.ts"),
  "link-reader-panel-lifecycle": () => import("@ui/components/link-reader-panel-lifecycle.test.ts"),
};

setupPreviewDrawing();
for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}

import { describe } from "vitest";
import "./testing/source-panel-element";

/** The original test, against the panel of this folder. See scripts/substitutes.json. */
describe("desktop-panel-presentation", async () => {
  await import("@ui/components/desktop/desktop-panel-presentation.test.ts");
});

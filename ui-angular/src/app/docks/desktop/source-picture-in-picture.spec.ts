import { describe } from "vitest";
import "./testing/source-panel-element";

/** The original test, against the panel of this folder. See scripts/substitutes.json. */
describe("desktop-picture-in-picture", async () => {
  await import("@ui/components/desktop/desktop-picture-in-picture.test.ts");
});

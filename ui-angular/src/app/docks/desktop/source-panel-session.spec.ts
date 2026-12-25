import { describe } from "vitest";
import "./testing/source-panel-element";

/** The original test, against the panel of this folder. See scripts/substitutes.json. */
describe("desktop-panel-session", async () => {
  await import("@ui/components/desktop/desktop-panel-session.test.ts");
});

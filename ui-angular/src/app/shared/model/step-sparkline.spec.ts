import { Component } from "@angular/core";
import { describe, expect, it } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { steppedPath, StepSparkline } from "./step-sparkline";

@Component({
  imports: [StepSparkline],
  template: `<app-step-sparkline label="Daily cost" [values]="[2, 1]" />`,
})
class Host {}

describe("StepSparkline", () => {
  it("draws one flat step for each value", () => {
    expect(steppedPath([2, 1])).toBe("M0 3.0 H60.0 V15.0 H120.0");
  });

  it("draws what is not an amount as zero", () => {
    expect(steppedPath([2, Number.NaN, -0])).toBe("M0 3.0 H40.0 V27.0 H80.0 V27.0 H120.0");
    expect(steppedPath([])).toBe("M0 27 H120");
    expect(steppedPath([0, -3, Number.POSITIVE_INFINITY])).toBe("M0 27 H120");
  });

  it("is a picture with a name", async () => {
    const page = await renderPage(Host);
    const picture = page.get('[role="img"]');
    expect(picture.getAttribute("aria-label")).toBe("Daily cost");
    expect(picture.querySelector("path")!.getAttribute("d")).toContain("M0 3.0");
    page.fixture.destroy();
  });
});

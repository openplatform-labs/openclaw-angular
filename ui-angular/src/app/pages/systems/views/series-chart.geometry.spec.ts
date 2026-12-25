import { expect, it } from "vitest";
import { areaPath, chartScale, linePath, scaleY } from "./series-chart.geometry";

const points = [
  { at: 0, value: 1 },
  { at: 10, value: 2 },
  { at: 11, value: null },
  { at: 20, value: 4 },
];
const range = { points: [points], from: 0, to: 20, width: 200, height: 56 };

it("breaks lines and areas where nothing was reported", () => {
  const scale = chartScale(range);
  expect(linePath(scale, points)).toMatch(/^M0\.0,[\d.]+L100\.0,[\d.]+M200\.0,[\d.]+$/u);
  // One point has no area.
  expect(areaPath(scale, points)).toMatch(/^M0\.0,56L0\.0,[\d.]+L100\.0,[\d.]+L100\.0,56Z$/u);
});

it("keeps quiet machines low and leaves room above the highest value", () => {
  const quiet = chartScale({ ...range, floorMax: 40, limit: 8 });
  expect(quiet.max).toBeCloseTo(43.2);
  expect(scaleY(quiet, 0)).toBe(54);
  expect(scaleY(quiet, 4)).toBeGreaterThan(48);
  expect(chartScale({ ...range, points: [] }).max).toBe(1);
  expect(chartScale({ ...range, from: 5, to: 5 }).span).toBe(1);
});

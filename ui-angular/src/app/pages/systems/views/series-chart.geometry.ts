import type { SeriesPoint } from "@ui/pages/systems/systems-telemetry.ts";

export type ChartScale = Readonly<{
  min: number;
  max: number;
  from: number;
  span: number;
  width: number;
  height: number;
}>;

export type ChartRange = Readonly<{
  points: readonly (readonly SeriesPoint[])[];
  from: number;
  to: number;
  width: number;
  height: number;
  /** The scale never shrinks below this value, so a quiet machine reads as quiet. */
  floorMax?: number;
  limit?: number;
}>;

export function chartScale(range: ChartRange): ChartScale {
  let peak = Math.max(0, range.floorMax ?? 0, range.limit ?? 0);
  for (const points of range.points) {
    for (const { value } of points) {
      if (value !== null && value > peak) peak = value;
    }
  }
  return {
    min: 0,
    max: peak > 0 ? peak * 1.08 : 1,
    from: range.from,
    span: Math.max(1, range.to - range.from),
    width: range.width,
    height: range.height,
  };
}

export const scaleX = (scale: ChartScale, at: number) =>
  ((at - scale.from) / scale.span) * scale.width;
export const scaleY = (scale: ChartScale, value: number) =>
  scale.height -
  2 -
  ((Math.max(scale.min, value) - scale.min) / (scale.max - scale.min)) * (scale.height - 6);

const position = (scale: ChartScale, at: number, value: number) =>
  `${scaleX(scale, at).toFixed(1)},${scaleY(scale, value).toFixed(1)}`;

/** A line that ends where nothing was reported and starts anew after it. */
export function linePath(scale: ChartScale, points: readonly SeriesPoint[]): string {
  let path = "";
  let open = false;
  for (const { at, value } of points) {
    if (value === null) {
      open = false;
    } else {
      path += `${open ? "L" : "M"}${position(scale, at, value)}`;
      open = true;
    }
  }
  return path;
}

/** The area under each unbroken part of the line. */
export function areaPath(scale: ChartScale, points: readonly SeriesPoint[]): string {
  let path = "";
  let run: { at: number; value: number }[] = [];
  const close = () => {
    const [first] = run;
    const last = run.at(-1);
    if (first && last && run.length > 1) {
      path += `M${scaleX(scale, first.at).toFixed(1)},${scale.height}`;
      path += run.map(({ at, value }) => `L${position(scale, at, value)}`).join("");
      path += `L${scaleX(scale, last.at).toFixed(1)},${scale.height}Z`;
    }
    run = [];
  };
  for (const { at, value } of points) {
    if (value === null) {
      close();
    } else {
      run.push({ at, value });
    }
  }
  close();
  return path;
}

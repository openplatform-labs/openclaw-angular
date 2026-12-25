export type Point = { readonly x: number; readonly y: number };
export type Side = "left" | "right" | "top" | "bottom";

/** Pointer noise at the start of the way must not count as leaving it. */
const APEX_SLACK = 4;

function inPolygon(polygon: readonly Point[], { x, y }: Point): boolean {
  let inside = false;
  let previous = polygon.at(-1);
  for (const current of polygon) {
    if (
      previous &&
      current.y > y !== previous.y > y &&
      x < ((previous.x - current.x) * (y - current.y)) / (previous.y - current.y) + current.x
    ) {
      inside = !inside;
    }
    previous = current;
  }
  return inside;
}

export function sideOf(anchor: DOMRect, surface: DOMRect): Side {
  if (surface.left >= anchor.right - 1) return "right";
  if (surface.right <= anchor.left + 1) return "left";
  return surface.top >= anchor.top ? "bottom" : "top";
}

/** Whether a pointer that left the trigger at `apex` is still on its way to the surface. */
export function isOnTheWay(
  apex: Point,
  { left, top, right, bottom }: DOMRect,
  side: Side,
  point: Point,
): boolean {
  const { x, y } = apex;
  const topLeft = { x: left, y: top };
  const topRight = { x: right, y: top };
  const bottomRight = { x: right, y: bottom };
  const bottomLeft = { x: left, y: bottom };
  const area = {
    left: [{ x: x + APEX_SLACK, y }, bottomRight, bottomLeft, topLeft, topRight],
    right: [{ x: x - APEX_SLACK, y }, topLeft, topRight, bottomRight, bottomLeft],
    bottom: [{ x, y: y - APEX_SLACK }, topRight, bottomRight, bottomLeft, topLeft],
    top: [{ x, y: y + APEX_SLACK }, bottomLeft, topLeft, topRight, bottomRight],
  }[side];
  return inPolygon(area, point);
}

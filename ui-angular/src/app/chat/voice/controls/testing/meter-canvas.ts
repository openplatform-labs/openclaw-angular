import { onTestFinished, vi } from "vitest";

/** The highest bar of the meter, in pixels. */
export const barHeight = (level: number) => 2 + 16 * Math.min(1, level) ** 1.8;

/**
 * Gives the canvases of jsdom a size, a context that remembers the last frame, and frames that the
 * test draws.
 */
export function prepareMeterCanvas() {
  const drawn = new Map<HTMLCanvasElement, number[]>();
  const frames = new Map<number, FrameRequestCallback>();
  let lastFrame = 0;
  let now = performance.now();
  const size = (property: "offsetWidth" | "offsetHeight", value: number) => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, property);
    Object.defineProperty(HTMLElement.prototype, property, { configurable: true, value });
    onTestFinished(() => {
      if (own) {
        Object.defineProperty(HTMLElement.prototype, property, own);
      }
    });
  };
  size("offsetWidth", 58);
  size("offsetHeight", 20);
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockImplementation(function (this: HTMLCanvasElement) {
      const context = {
        fillStyle: "",
        setTransform: () => undefined,
        clearRect: () => void drawn.set(this, []),
        beginPath: () => undefined,
        roundRect: (_x: number, _y: number, _width: number, height: number) =>
          void drawn.get(this)?.push(height),
        fill: () => undefined,
      };
      // SAFETY: the meter uses only these operations.
      return context as unknown as CanvasRenderingContext2D;
    });
  const { requestAnimationFrame, cancelAnimationFrame } = window;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    // Angular and the overlays wait for frames too. The function of the meter is called draw.
    if (!/^draw\d*$/u.test(callback.name)) {
      return requestAnimationFrame.call(window, callback);
    }
    frames.set((lastFrame -= 1), callback);
    return lastFrame;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    if (!frames.delete(id)) {
      cancelAnimationFrame.call(window, id);
    }
  });
  onTestFinished(() => void vi.restoreAllMocks());
  return {
    /** How often a meter was made. */
    meters: () => getContext.mock.calls.length,
    /** The meter waits for a frame to draw. */
    scheduled: () => frames.size > 0,
    /** Draws until the newest bar is on the canvas, and returns the highest one. */
    draw(canvas: HTMLCanvasElement): number {
      for (let frame = 0; frame < 2; frame += 1) {
        now = Math.max(now, performance.now()) + 70;
        const callbacks = [...frames.values()];
        frames.clear();
        for (const callback of callbacks) {
          callback(now);
        }
      }
      return Math.max(0, ...(drawn.get(canvas) ?? []));
    },
  };
}

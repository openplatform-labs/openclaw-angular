import { onTestFinished, vi } from "vitest";

/** Test support only: what a canvas makes of any image. jsdom neither draws nor measures them. */
export const DRAWN = "data:image/webp;base64,YXZhdGFy";

export function drawAvatars(): void {
  const canvas = HTMLCanvasElement.prototype;
  const getContext = vi.spyOn(canvas, "getContext");
  // SAFETY: the picture is only cleared and drawn.
  getContext.mockReturnValue({ clearRect() {}, drawImage() {} } as unknown as null);
  const toDataURL = vi.spyOn(canvas, "toDataURL").mockReturnValue(DRAWN);
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: async () => undefined,
  });
  const box = { x: 0, y: 0, width: 120, height: 105 };
  Object.defineProperties(SVGElement.prototype, {
    getBBox: { configurable: true, value: () => box },
    viewBox: { configurable: true, value: { baseVal: box } },
  });
  onTestFinished(() => {
    getContext.mockRestore();
    toDataURL.mockRestore();
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
    Reflect.deleteProperty(SVGElement.prototype, "getBBox");
    Reflect.deleteProperty(SVGElement.prototype, "viewBox");
  });
}

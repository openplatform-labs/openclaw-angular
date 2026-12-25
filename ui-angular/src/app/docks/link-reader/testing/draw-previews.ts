import { afterEach, beforeEach } from "vitest";
import { drawPreviewsWith } from "../hovercard/link-reader-preview-root";
import { drawInMicrotasks } from "./draw-in-microtasks";

/** For specs that show the cards without the provider of the application around them. */
export function setupPreviewDrawing(): void {
  let release: (() => void) | undefined;
  beforeEach(() => {
    release = drawPreviewsWith(drawInMicrotasks());
  });
  afterEach(() => release?.());
}

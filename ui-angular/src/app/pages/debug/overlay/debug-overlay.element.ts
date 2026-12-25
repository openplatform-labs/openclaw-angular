import type {
  DebugOverlayElement as Contract,
  DebugOverlayMode,
} from "@ui/pages/debug/debug-overlay-state.ts";

export const DEBUG_OVERLAY_TAG = "openclaw-debug-overlay";

/** The element behind DebugOverlay: ui/src finds it by its tag, and opens and toggles it. */
export class DebugOverlayElement extends HTMLElement implements Contract {
  controller: { open(mode: DebugOverlayMode): void; toggle(): void } | undefined;

  readonly open = (mode: DebugOverlayMode): void => this.controller?.open(mode);

  readonly toggle = (): void => this.controller?.toggle();
}

if (!customElements.get(DEBUG_OVERLAY_TAG)) {
  customElements.define(DEBUG_OVERLAY_TAG, DebugOverlayElement);
}

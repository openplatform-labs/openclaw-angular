/** Runs the original tests of the modules that the editor uses unchanged. */
import { afterEach, beforeEach, describe, vi } from "vitest";

describe("chat-composer-dom", async () => {
  beforeEach(() => {
    const read = getComputedStyle;
    // jsdom 31 has no computed style for an element outside the document, jsdom 30 of ui/src had.
    vi.stubGlobal("getComputedStyle", (element: HTMLElement, pseudo?: string) =>
      element.isConnected ? read(element, pseudo) : element.style,
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => void vi.unstubAllGlobals());
  await import("@ui/pages/chat/components/chat-composer-dom.test.ts");
});

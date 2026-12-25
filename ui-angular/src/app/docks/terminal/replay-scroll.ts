import type { TerminalSessionTab } from "./renderer";

/**
 * Scrolls the output of a shell that ended with one finger. The emulator takes the touches of a
 * running shell itself.
 */
export function createReplayScroll(activeTab: () => TerminalSessionTab | undefined) {
  let gesture: { tabId: string; x: number; y: number; scrolling: boolean } | undefined;
  const replayTab = () => {
    const tab = activeTab();
    return tab?.status === "exited" ? tab : undefined;
  };
  return {
    start(event: TouchEvent): void {
      const tab = replayTab();
      const touch = event.touches.item(0);
      gesture =
        tab &&
        event.target instanceof Node &&
        tab.host.contains(event.target) &&
        event.touches.length === 1 &&
        touch
          ? { tabId: tab.id, x: touch.clientX, y: touch.clientY, scrolling: false }
          : undefined;
    },
    move(event: TouchEvent): void {
      const tab = replayTab();
      const touch = event.touches.item(0);
      if (!gesture || !tab || gesture.tabId !== tab.id || event.touches.length !== 1 || !touch) {
        gesture = undefined;
        return;
      }
      const delta = gesture.y - touch.clientY;
      if (!gesture.scrolling) {
        if (Math.abs(delta) < Math.max(8, Math.abs(gesture.x - touch.clientX))) {
          return;
        }
        gesture.scrolling = true;
      }
      const { terminal } = tab.controller;
      const lineHeight = terminal.renderer?.getMetrics().height;
      if (!lineHeight) {
        return;
      }
      const lines = Math.trunc(delta / lineHeight);
      if (lines) {
        terminal.scrollLines(lines);
        gesture.y -= lines * lineHeight;
      }
    },
    /** For the end of the touch, and when the system takes it. */
    finish(): void {
      gesture = undefined;
    },
  };
}
